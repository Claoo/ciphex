FROM node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070 AS base
RUN mkdir -p /workspace/ranked /runner/ranked /matches /secrets && chown -R node:node /workspace /runner /matches /secrets
USER node

FROM base AS tests
WORKDIR /workspace
COPY --chown=node:node toolchain/contracts/package*.json ./
RUN npm ci --no-audit --no-fund
COPY --chown=node:node arena/hardhat.config.cjs ./arena/
WORKDIR /workspace/ranked
COPY --chown=node:node ranked/hardhat.config.cjs ./
COPY --chown=node:node ranked/contracts ./contracts/
RUN npx --no-install hardhat --config hardhat.config.cjs compile
COPY --chown=node:node ranked ./
COPY --chown=node:node tools/adaptive-release/export-artifacts.mjs tools/adaptive-release/model.mjs /workspace/tools/adaptive-release/
RUN node /workspace/tools/adaptive-release/export-artifacts.mjs /workspace/ranked/artifacts/contracts /workspace/ranked/artifacts/adaptive-release-artifacts.json
COPY --chown=node:node tools/build-adaptive.mjs /workspace/tools/
COPY --chown=node:node toolchain/adaptive-sources /workspace/toolchain/adaptive-sources/
COPY --chown=node:node design/board-probe/backend-anchor-evidence.json design/board-probe/catalog.compiled.json /workspace/design/board-probe/
RUN node /workspace/tools/build-adaptive.mjs --check
COPY --chown=node:node arena/capacity.mjs arena/funding.mjs arena/gas-policy.mjs ../arena/

FROM base AS browser
WORKDIR /runner
COPY --chown=node:node toolchain/runtime/package*.json ./
RUN npm ci --no-audit --no-fund
COPY --chown=node:node toolchain/runtime/tsconfig.json ./
COPY --chown=node:node toolchain/runtime/src ./src/
COPY --chown=node:node ranked/browser.mjs ./
RUN npm run build \
 && npm install --prefix /tmp/ciphex-build --no-audit --no-fund --ignore-scripts esbuild@0.27.2 \
 && /tmp/ciphex-build/node_modules/.bin/esbuild browser.mjs --bundle --platform=browser --format=esm --external:node:url --outfile=encrypt.js

FROM base AS app
WORKDIR /runner
COPY --chown=node:node toolchain/runtime/package.json ./
COPY --from=browser --chown=node:node /runner/dist ./dist/
COPY --from=browser --chown=node:node /runner/node_modules ./node_modules/
COPY --chown=node:node arena ./arena/
COPY --chown=node:node ranked ./ranked/
COPY --from=tests --chown=node:node /workspace/ranked/artifacts/contracts ./ranked/compiled/
COPY --from=tests --chown=node:node /workspace/ranked/artifacts/adaptive-release-artifacts.json ./ranked/compiled/adaptive-release-artifacts.json
COPY --from=browser --chown=node:node /runner/encrypt.js ./ranked/public/
RUN cp node_modules/ethers/dist/ethers.min.js ranked/public/ethers.mjs
WORKDIR /runner/ranked
ENV HOME=/tmp/ciphex XDG_CACHE_HOME=/tmp/ciphex/cache
ENTRYPOINT ["node"]
CMD ["../arena/server.mjs"]
