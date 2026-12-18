// Standalone, idempotent, nonce-safe Ranked v9 Sepolia deployer.
// Deploys RankBoardV9, RankSecretsV9, SettlementV9, RankCombatV9, RankAwardsV9,
// RankArenaV9 (reusing existing RankEntry from /secrets/ranked-v7-deployment.json),
// and GameFactoryV8(RankArenaV9) saved as GameFactoryV9 (reusing MatchCheckoutV8,
// LinkCredits, ZAMAMock, and cZAMAMock).
//
// Defaults to dry-run; pass --broadcast explicitly to send Sepolia transactions.
// IMPORTANT: Run --broadcast only while ciphex-app-1 is stopped (zero pending
// transactions in /matches/treasury/transactions.json) so only one writer updates
// the signerQueue journal.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const V7_MANIFEST = '/secrets/ranked-v7-deployment.json';
export const V8_MANIFEST = '/secrets/ranked-v8-deployment.json';
export const V9_MANIFEST = '/secrets/ranked-v9-deployment.json';
export const LINK_CREDITS_MANIFEST = '/secrets/ranked-link-credits.json';
export const TREASURY_DIR = '/matches/treasury';
export const TREASURY_JOURNAL = '/matches/treasury/transactions.json';

export const V9_STEPS = [
  'RankBoardV9',
  'RankSecretsV9',
  'SettlementV9',
  'RankCombatV9',
  'RankAwardsV9',
  'RankArenaV9',
  'GameFactoryV9',
];

const ADDRESS_RE = /^0x[0-9a-f]{40}$/i;
const PLACEHOLDER_LIB = '0x0000000000000000000000000000000000000001';
const EIP7825_MAX_GAS = 16_777_216n;
const V9_LARGE_MAX_GAS = 30_000_000n;
const ceilingFor = name =>
  name === 'RankArenaV9' || name === 'RankSecretsV9' || name === 'RankBoardV9'
    ? V9_LARGE_MAX_GAS
    : EIP7825_MAX_GAS;

export function artifactPath(name) {
  const src = name === 'GameFactoryV9' ? 'GameFactoryV8' : name;
  const contractName = name === 'GameFactoryV9' ? 'GameFactoryV8' : name;
  return new URL('./compiled/' + src + '.sol/' + contractName + '.json', import.meta.url);
}

export function buildV9DeploymentPlan(existing = {}) {
  const addrs = existing?.addresses ?? existing ?? {};
  const pending = V9_STEPS.filter(name => !ADDRESS_RE.test(addrs?.[name] ?? ''));
  const completed = V9_STEPS.filter(name => ADDRESS_RE.test(addrs?.[name] ?? ''));
  return {
    steps: [...V9_STEPS],
    completed,
    pending,
    totalPending: pending.length,
  };
}

export function verifyV9Manifest(state = {}) {
  const required = [...V9_STEPS, 'RankEntry'];
  const addrs = state?.addresses ?? {};
  const missing = required.filter(key => !ADDRESS_RE.test(addrs?.[key] ?? ''));
  return {
    ok: missing.length === 0,
    missing,
  };
}

async function loadArtifact(name) {
  return JSON.parse(await readFile(artifactPath(name), 'utf8'));
}

function constructorArgsFor(name, addresses, sponsor, wrapper) {
  if (name === 'RankArenaV9') return [sponsor, wrapper];
  if (name === 'GameFactoryV9') return [addresses.RankArenaV9];
  return [];
}

function estimateLibsFor(addresses, codePlaceholder = PLACEHOLDER_LIB) {
  const out = { ...addresses };
  for (const name of [...V9_STEPS, 'RankEntry']) {
    if (!ADDRESS_RE.test(out[name] ?? '')) out[name] = name === 'RankArenaV9' ? codePlaceholder : PLACEHOLDER_LIB;
  }
  return out;
}

async function deployViaLedger(ledger, e, linkedFactory, name, addresses, constructorArgs) {
  const artifact = await loadArtifact(name);
  const factory = linkedFactory(artifact, addresses);
  const deployTx = await factory.getDeployTransaction(...constructorArgs);
  const label = 'v9:deploy ' + name;
  console.log(`[deploy] ${name} via signerQueue (${label})...`);
  const receipt = await ledger.send(label, { data: deployTx.data });
  assert.equal(receipt.status, 1, `Deployment failed for ${name}`);
  assert(receipt.contractAddress && e.isAddress(receipt.contractAddress), `Missing contractAddress for ${name}`);
  const deployed = e.getAddress(receipt.contractAddress);
  console.log(
    `[ok]     ${name} -> ${deployed} (nonce ${receipt.preflight?.nonce}, block ${receipt.block}, gasUsed ${receipt.gasUsed})`
  );
  return { address: deployed, hash: receipt.hash, block: receipt.block, gasUsed: receipt.gasUsed };
}

async function runCli(argv = process.argv.slice(2)) {
  const { ethers: e } = await import('ethers');
  const { ensureSepolia, newProvider, readRecord, signerQueue, writeRecord } = await import('../arena/chain.mjs');
  const { fees } = await import('../arena/capacity.mjs');
  const { linkedFactory } = await import('../arena/deployment.mjs');

  const broadcast = argv.includes('--broadcast');
  const dryRun = !broadcast || argv.includes('--dry-run');

  const sponsor = process.env.CIPHEX_SPONSOR ? e.getAddress(process.env.CIPHEX_SPONSOR) : null;
  const backing = process.env.CIPHEX_BACKING ? e.getAddress(process.env.CIPHEX_BACKING) : null;
  const wrapper = process.env.CIPHEX_WRAPPER ? e.getAddress(process.env.CIPHEX_WRAPPER) : null;
  assert(sponsor, 'Set CIPHEX_SPONSOR');
  assert(backing, 'Set CIPHEX_BACKING');
  assert(wrapper, 'Set CIPHEX_WRAPPER');

  const v7 = await readRecord(V7_MANIFEST);
  const v8 = await readRecord(V8_MANIFEST);
  const linkCredits = await readRecord(LINK_CREDITS_MANIFEST);
  const existing = (await readRecord(V9_MANIFEST)) ?? {};

  const rankEntry = existing?.addresses?.RankEntry ?? v7?.addresses?.RankEntry ?? null;
  assert(ADDRESS_RE.test(rankEntry ?? ''), 'Missing RankEntry in /secrets/ranked-v7-deployment.json');

  const provider = newProvider();
  await ensureSepolia(provider);

  const journal = (await readRecord(TREASURY_JOURNAL, { receipts: [], pending: null })) ?? { receipts: [], pending: null };
  const pendingCount = Array.isArray(journal.pending) ? journal.pending.length : journal.pending ? 1 : 0;
  const lastReceipt = journal.receipts?.at(-1) ?? null;

  const currentAddresses = {
    ...(existing.addresses ?? {}),
    RankEntry: e.getAddress(rankEntry),
  };
  const plan = buildV9DeploymentPlan({ addresses: currentAddresses });

  const [feeData, balance, remoteNonce] = await Promise.all([
    provider.getFeeData(),
    provider.getBalance(sponsor),
    provider.send('eth_getTransactionCount', [sponsor, 'pending']).then(Number),
  ]);
  const gasPrice = feeData.maxFeePerGas ?? feeData.gasPrice ?? 0n;

  const estLibs = estimateLibsFor(currentAddresses, wrapper);
  const estimates = {};
  let totalEstGas = 0n;
  for (const name of plan.pending) {
    const art = await loadArtifact(name);
    const factory = linkedFactory(art, estLibs);
    const args = constructorArgsFor(name, estLibs, sponsor, wrapper);
    const tx = await factory.getDeployTransaction(...args);
    const est = await provider.estimateGas({ from: sponsor, data: tx.data, value: 0n });
    const maxGas = ceilingFor(name);
    assert(est < maxGas, `${name} estimated gas (${est}) exceeds ceiling ${maxGas}`);
    estimates[name] = est;
    totalEstGas += est;
  }

  console.log('=== cipheX Ranked v9 Contract Provisioning (signerQueue-synced) ===');
  console.log(`Mode:            ${dryRun ? 'DRY RUN (no transactions broadcast)' : 'LIVE BROADCAST (Sepolia 11155111)'}`);
  console.log(`Sponsor:         ${sponsor}`);
  console.log(`Sponsor balance: ${e.formatEther(balance)} SepETH`);
  console.log(
    `On-chain nonce:  ${remoteNonce} (journal receipts: ${journal.receipts?.length ?? 0}, last nonce: ${lastReceipt?.preflight?.nonce ?? 'none'}, pending: ${pendingCount})`
  );
  console.log(`Reused RankEntry:${currentAddresses.RankEntry}`);
  if (v8?.checkoutV8) console.log(`Reused Checkout: MatchCheckoutV8 ${v8.checkoutV8}`);
  if (linkCredits?.address) console.log(`Reused Credits:  LinkCredits ${linkCredits.address}`);
  console.log(`Reused Assets:   ZAMAMock ${backing}, cZAMAMock ${wrapper}`);
  for (const name of V9_STEPS) {
    const status = currentAddresses[name]
      ? currentAddresses[name]
      : `pending (est. ${estimates[name]} gas)`;
    console.log(`${(name + ':').padEnd(16)} ${status}`);
  }
  console.log(
    `Est. total gas:  ${totalEstGas} (~${e.formatEther(totalEstGas * gasPrice)} SepETH at ${gasPrice} wei/gas)`
  );

  if (dryRun) {
    console.log('\nDry run complete. Stop ciphex-app-1 briefly (zero pending txs) and re-run with --broadcast to deploy safely.');
    return;
  }

  assert.equal(pendingCount, 0, 'Refusing to broadcast while /matches/treasury/transactions.json has pending transactions.');
  if (lastReceipt?.preflight?.nonce !== undefined) {
    assert.equal(
      remoteNonce,
      lastReceipt.preflight.nonce + 1,
      `Sponsor nonce (${remoteNonce}) is out of sync with journal last nonce (${lastReceipt.preflight.nonce}).`
    );
  }

  await mkdir('/secrets', { recursive: true, mode: 0o700 });
  await mkdir(TREASURY_DIR, { recursive: true });
  const ledger = await signerQueue(provider, {
    deploymentMargin: 15n,
    evidence: TREASURY_DIR,
    budget: rows => fees(rows) + e.parseEther('0.5'),
  });
  assert.equal(e.getAddress(ledger.address), sponsor, 'Keeper address mismatch');
  await ledger.reconcile();

  const state = {
    ...existing,
    backing,
    wrapper,
    checkoutV8: v8?.checkoutV8 ?? existing.checkoutV8 ?? null,
    linkCredits: linkCredits?.address ?? existing.linkCredits ?? null,
    addresses: { ...currentAddresses },
    txs: { ...(existing.txs ?? {}) },
  };

  for (const name of plan.pending) {
    const args = constructorArgsFor(name, state.addresses, sponsor, wrapper);
    const res = await deployViaLedger(ledger, e, linkedFactory, name, state.addresses, args);
    state.addresses[name] = res.address;
    state.txs[name] = { hash: res.hash, block: res.block, gasUsed: String(res.gasUsed) };
    if (name === 'RankArenaV9') state.modelV9 = res.address;
    if (name === 'GameFactoryV9') state.factoryV9 = res.address;
    await writeRecord(V9_MANIFEST, state);
  }

  // Verify on-chain invariants
  const arenaArt = await loadArtifact('RankArenaV9');
  const factoryArt = await loadArtifact('GameFactoryV9');
  const arenaContract = new e.Contract(state.addresses.RankArenaV9, arenaArt.abi, provider);
  const factoryContract = new e.Contract(state.addresses.GameFactoryV9, factoryArt.abi, provider);
  assert.equal(
    e.getAddress(await factoryContract.model()),
    state.addresses.RankArenaV9,
    'GameFactoryV9.model() mismatch'
  );
  assert.equal(
    e.getAddress(await factoryContract.keeper()),
    sponsor,
    'GameFactoryV9.keeper() mismatch'
  );
  assert.equal(e.getAddress(await arenaContract.keeper()), sponsor, 'RankArenaV9.keeper() mismatch');
  assert.equal(e.getAddress(await arenaContract.token()), wrapper, 'RankArenaV9.token() mismatch');

  const verified = verifyV9Manifest(state);
  assert(verified.ok, `Incomplete v9 manifest: ${verified.missing.join(', ')}`);

  console.log('\n=== Ranked v9 Provisioning Complete (journal synced) ===');
  console.log(`RankArenaV9:   ${state.addresses.RankArenaV9}`);
  console.log(`GameFactoryV9: ${state.addresses.GameFactoryV9}`);
  console.log(`Manifest:      ${V9_MANIFEST}`);
}

const isEntrypoint = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isEntrypoint) {
  runCli().catch(err => {
    console.error('[error]', err?.shortMessage ?? err?.message ?? err);
    process.exit(1);
  });
}
