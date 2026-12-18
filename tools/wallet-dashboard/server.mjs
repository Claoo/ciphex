// Local-only Admin & Sponsor Wallet Dashboard for cipheX on Ethereum Sepolia.
// Runs inside the ciphex container on 127.0.0.1:18880. Never logs or exposes private keys.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { Contract, JsonRpcProvider, Wallet, formatEther, getAddress, ZeroHash } from 'ethers';
import { createConfig, memoryStorage, ZamaSDK } from '@zama-fhe/sdk';
import { EthersProvider } from '@zama-fhe/sdk/ethers';
import { sepolia } from '@zama-fhe/sdk/chains';
import { node } from '@zama-fhe/sdk/node';
import { makeClient } from '/runner/dist/client.js';

const PORT = Number(process.env.WALLET_PORT ?? 18880);
const RPC = process.env.SOLO_RPC ?? 'https://ethereum-sepolia-rpc.publicnode.com';
const ADMIN = getAddress(process.env.CIPHEX_ADMIN ?? '0x9A055E45b4Ea63A05B5092d78e613F6A881De36E');
const BACKING = getAddress(process.env.CIPHEX_BACKING ?? '0x9216F67a276B4bf1D883C4Ec24095C2bc53C2ef4');
const WRAPPER = getAddress(process.env.CIPHEX_WRAPPER ?? '0xf2D628d2598aF4eAF94CB76a437Ff86CA78FfbFB');
const KEEPER_FILE = process.env.SOLO_KEEPER_FILE ?? '/run/secrets/keeper';

const keeperKey = (await readFile(KEEPER_FILE, 'utf8')).trim();
const SPONSOR = getAddress(new Wallet(keeperKey).address);

const provider = new JsonRpcProvider(RPC, undefined, { batchMaxCount: 1 });
const erc20 = new Contract(BACKING, ['function balanceOf(address) view returns (uint256)'], provider);
const erc7984 = new Contract(WRAPPER, ['function confidentialBalanceOf(address) view returns (bytes32)'], provider);

let sponsorClient;
async function getSponsorClient() {
  sponsorClient ??= await makeClient(RPC, keeperKey);
  return sponsorClient;
}

function formatCredits(raw) {
  const v = BigInt(raw);
  const whole = v / 1_000_000n;
  const frac = String(v % 1_000_000n).padStart(6, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : String(whole);
}

async function readPublicBalances(address) {
  const [ethWei, zamaWei, cHandle] = await Promise.all([
    provider.getBalance(address),
    erc20.balanceOf(address),
    erc7984.confidentialBalanceOf(address),
  ]);
  return {
    address,
    sepEth: formatEther(ethWei),
    zamaMock: formatEther(zamaWei),
    cZamaHandle: cHandle,
    cZamaZero: cHandle === ZeroHash,
  };
}

// Pending MetaMask EIP-712 user-decryption sessions (local-only, short TTL)
const decryptJobs = new Map();

function makeBrowserBridgeSigner(address, onChallenge) {
  const account = { address, chainId: 11155111 };
  return {
    walletAccount: {
      getSnapshot: () => account,
      isReady: () => true,
      subscribe: () => () => {},
    },
    requireWalletAccount: () => account,
    signTypedData: typedData => onChallenge(typedData),
    writeContract: async () => { throw Error('BrowserBridgeSigner only supports signTypedData'); },
    dispose: () => {},
  };
}

function serializeBigInt(obj) {
  return JSON.parse(JSON.stringify(obj, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));
}

async function startAdminDecrypt(handle) {
  if (handle === ZeroHash) return { done: true, cZamaMock: '0' };
  const jobId = randomBytes(12).toString('hex');
  let resolveChallenge, resolveSig, rejectSig;
  const challengePromise = new Promise(res => { resolveChallenge = res; });
  const sigPromise = new Promise((res, rej) => { resolveSig = res; rejectSig = rej; });

  const signer = makeBrowserBridgeSigner(ADMIN, async typedData => {
    resolveChallenge(typedData);
    return await sigPromise;
  });

  const sdk = new ZamaSDK(createConfig({
    chains: [{ ...sepolia, network: RPC }],
    provider: new EthersProvider({ provider }),
    signer,
    storage: memoryStorage,
    relayers: { [sepolia.id]: node({ timeout: 120_000, debug: false }) },
  }));

  const resultPromise = sdk.decryption
    .decryptValues([{ encryptedValue: handle, contractAddress: WRAPPER }])
    .then(out => {
      const clear = out[handle];
      if (clear === undefined) throw Error('Decryption returned no value');
      return formatCredits(clear);
    })
    .finally(() => {
      try { sdk.terminate(); } catch {}
    });

  decryptJobs.set(jobId, {
    resolveSig,
    rejectSig,
    resultPromise,
    expires: Date.now() + 180_000,
  });

  const typedData = await Promise.race([
    challengePromise,
    resultPromise.then(val => ({ __alreadyDone: val })),
  ]);

  if (typedData?.__alreadyDone !== undefined) {
    decryptJobs.delete(jobId);
    return { done: true, cZamaMock: typedData.__alreadyDone };
  }

  return { done: false, jobId, typedData: serializeBigInt(typedData) };
}

async function readBody(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 64_000) throw Error('Payload too large');
  }
  return raw ? JSON.parse(raw) : {};
}

const staticTypes = {
  html: 'text/html; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
};

createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  try {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
    if (req.method === 'GET' && url.pathname === '/') {
      res.setHeader('Content-Type', staticTypes.html);
      return res.end(await readFile('/runner/dashboard/index.html'));
    }
    if (req.method === 'GET' && url.pathname === '/app.mjs') {
      res.setHeader('Content-Type', staticTypes.mjs);
      return res.end(await readFile('/runner/dashboard/app.mjs'));
    }
    if (req.method === 'GET' && url.pathname === '/ethers.mjs') {
      res.setHeader('Content-Type', staticTypes.mjs);
      return res.end(await readFile('/runner/ranked/public/ethers.mjs'));
    }
    if (req.method === 'GET' && url.pathname === '/encrypt.js') {
      res.setHeader('Content-Type', staticTypes.js);
      return res.end(await readFile('/runner/ranked/public/encrypt.js'));
    }
    if (req.method === 'GET' && url.pathname === '/api/balances') {
      const [admin, sponsor] = await Promise.all([
        readPublicBalances(ADMIN),
        readPublicBalances(SPONSOR),
      ]);
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({
        chainId: 11155111,
        rpc: RPC,
        backing: BACKING,
        wrapper: WRAPPER,
        admin,
        sponsor,
      }));
    }
    if (req.method === 'POST' && url.pathname === '/api/decrypt-sponsor') {
      const handle = await erc7984.confidentialBalanceOf(SPONSOR);
      if (handle === ZeroHash) {
        res.setHeader('Content-Type', 'application/json');
        return res.end(JSON.stringify({ cZamaMock: '0', handle }));
      }
      const client = await getSponsorClient();
      const out = await client.sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: WRAPPER }]);
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ cZamaMock: formatCredits(out[handle]), handle }));
    }
    if (req.method === 'POST' && url.pathname === '/api/decrypt-admin/start') {
      const handle = await erc7984.confidentialBalanceOf(ADMIN);
      const data = await startAdminDecrypt(handle);
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify(data));
    }
    if (req.method === 'POST' && url.pathname === '/api/decrypt-admin/finish') {
      const { jobId, signature } = await readBody(req);
      const job = decryptJobs.get(jobId);
      if (!job || job.expires < Date.now()) {
        decryptJobs.delete(jobId);
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Decrypt session expired. Try again.' }));
      }
      decryptJobs.delete(jobId);
      job.resolveSig(signature);
      const cZamaMock = await job.resultPromise;
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ cZamaMock }));
    }
    res.writeHead(404);
    res.end('Not found');
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: err?.shortMessage ?? err?.message ?? String(err) }));
  }
}).listen(PORT, '0.0.0.0', () => {
  console.log(`cipheX Local Wallet Dashboard running at http://127.0.0.1:${PORT}`);
  console.log(`Admin:   ${ADMIN}`);
  console.log(`Sponsor: ${SPONSOR}`);
});
