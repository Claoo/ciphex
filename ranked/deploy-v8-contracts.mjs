// Standalone, idempotent, nonce-safe Ranked v8 Sepolia deployer for GameFactoryV8 and MatchCheckoutV8.
// Reuses the already-deployed RankArenaV7 implementation from /secrets/ranked-v7-deployment.json
// without redeploying the 6 shared libraries or breaking signerQueue / transactions.json nonce continuity.
// Defaults to dry-run; pass --broadcast explicitly to send Sepolia transactions.
// IMPORTANT: Run --broadcast only while ciphex-app-1 is stopped (zero pending transactions in transactions.json)
// so only one writer updates /matches/treasury/transactions.json.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const V7_MANIFEST = '/secrets/ranked-v7-deployment.json';
export const V8_MANIFEST = '/secrets/ranked-v8-deployment.json';
export const TREASURY_DIR = '/matches/treasury';
export const TREASURY_JOURNAL = '/matches/treasury/transactions.json';
const ADDRESS_RE = /^0x[0-9a-f]{40}$/i;

export function buildV8DeploymentPlan(existing = {}) {
  const state = existing ?? {};
  const needFactory = !ADDRESS_RE.test(state.factoryV8 ?? '');
  const needCheckout = !ADDRESS_RE.test(state.checkoutV8 ?? '');
  const pending = [
    ...(needFactory ? ['GameFactoryV8'] : []),
    ...(needCheckout ? ['MatchCheckoutV8'] : []),
  ];
  const completed = [
    ...(!needFactory ? ['GameFactoryV8'] : []),
    ...(!needCheckout ? ['MatchCheckoutV8'] : []),
  ];
  return {
    steps: ['GameFactoryV8', 'MatchCheckoutV8'],
    completed,
    pending,
    needFactory,
    needCheckout,
    totalPending: pending.length,
  };
}

export function verifyV8Manifest(state = {}) {
  const required = ['factoryV8', 'checkoutV8'];
  const missing = required.filter(key => !ADDRESS_RE.test(state?.[key] ?? ''));
  return {
    ok: missing.length === 0,
    missing,
  };
}

async function loadArtifact(name) {
  return JSON.parse(await readFile(new URL('./compiled/' + name + '.sol/' + name + '.json', import.meta.url), 'utf8'));
}

async function deployViaLedger(e, ledger, name, constructorArgs) {
  const artifact = await loadArtifact(name);
  const factory = new e.ContractFactory(artifact.abi, artifact.bytecode);
  const deployTx = await factory.getDeployTransaction(...constructorArgs);
  const label = 'v8:deploy ' + name;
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

  const broadcast = argv.includes('--broadcast');
  const dryRun = !broadcast || argv.includes('--dry-run');

  const sponsor = process.env.CIPHEX_SPONSOR ? e.getAddress(process.env.CIPHEX_SPONSOR) : null;
  const backing = process.env.CIPHEX_BACKING ? e.getAddress(process.env.CIPHEX_BACKING) : null;
  const wrapper = process.env.CIPHEX_WRAPPER ? e.getAddress(process.env.CIPHEX_WRAPPER) : null;
  assert(sponsor, 'Set CIPHEX_SPONSOR');
  assert(backing, 'Set CIPHEX_BACKING');
  assert(wrapper, 'Set CIPHEX_WRAPPER');

  const v7 = await readRecord(V7_MANIFEST);
  const model = v7?.addresses?.RankArenaV7 ? e.getAddress(v7.addresses.RankArenaV7) : null;
  assert(model, 'Missing RankArenaV7 in /secrets/ranked-v7-deployment.json');

  const provider = newProvider();
  await ensureSepolia(provider);
  const existing = (await readRecord(V8_MANIFEST)) ?? {};
  const journal = (await readRecord(TREASURY_JOURNAL, { receipts: [], pending: null })) ?? { receipts: [], pending: null };
  const pendingCount = Array.isArray(journal.pending) ? journal.pending.length : journal.pending ? 1 : 0;
  const lastReceipt = journal.receipts?.at(-1) ?? null;

  const plan = buildV8DeploymentPlan(existing);
  const { needFactory, needCheckout } = plan;
  const [feeData, balance, remoteNonce] = await Promise.all([
    provider.getFeeData(),
    provider.getBalance(sponsor),
    provider.send('eth_getTransactionCount', [sponsor, 'pending']).then(Number),
  ]);
  const gasPrice = feeData.maxFeePerGas ?? feeData.gasPrice ?? 0n;

  // Estimate exact deployment gas against live Sepolia
  let estFactory = 0n;
  let estCheckout = 0n;
  if (needFactory) {
    const art = await loadArtifact('GameFactoryV8');
    const tx = await new e.ContractFactory(art.abi, art.bytecode).getDeployTransaction(model);
    estFactory = await provider.estimateGas({ from: sponsor, data: tx.data, value: 0n });
  }
  if (needCheckout) {
    const art = await loadArtifact('MatchCheckoutV8');
    const tx = await new e.ContractFactory(art.abi, art.bytecode).getDeployTransaction(backing, wrapper, sponsor);
    estCheckout = await provider.estimateGas({ from: sponsor, data: tx.data, value: 0n });
  }
  const totalEstGas = estFactory + estCheckout;

  console.log('=== cipheX Ranked v8 Contract Provisioning (signerQueue-synced) ===');
  console.log(`Mode:            ${dryRun ? 'DRY RUN (no transactions broadcast)' : 'LIVE BROADCAST (Sepolia 11155111)'}`);
  console.log(`Sponsor:         ${sponsor}`);
  console.log(`Sponsor balance: ${e.formatEther(balance)} SepETH`);
  console.log(`On-chain nonce:  ${remoteNonce} (journal receipts: ${journal.receipts?.length ?? 0}, last nonce: ${lastReceipt?.preflight?.nonce ?? 'none'}, pending: ${pendingCount})`);
  console.log(`Reused model:    RankArenaV7 ${model}`);
  console.log(`GameFactoryV8:   ${needFactory ? `pending (est. ${estFactory} gas)` : existing.factoryV8}`);
  console.log(`MatchCheckoutV8: ${needCheckout ? `pending (est. ${estCheckout} gas)` : existing.checkoutV8}`);
  console.log(`Est. total gas:  ${totalEstGas} (~${e.formatEther(totalEstGas * gasPrice)} SepETH at ${gasPrice} wei/gas)`);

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
    budget: rows => fees(rows) + e.parseEther('0.25'),
  });
  assert.equal(e.getAddress(ledger.address), sponsor, 'Keeper address mismatch');
  await ledger.reconcile();

  const state = { ...existing, model, backing, wrapper };
  if (needFactory) {
    const res = await deployViaLedger(e, ledger, 'GameFactoryV8', [model]);
    state.factoryV8 = res.address;
    state.factoryV8Tx = res.hash;
    state.factoryV8Block = res.block;
    await writeRecord(V8_MANIFEST, state);
  }
  if (needCheckout) {
    const res = await deployViaLedger(e, ledger, 'MatchCheckoutV8', [backing, wrapper, sponsor]);
    state.checkoutV8 = res.address;
    state.checkoutV8Tx = res.hash;
    state.checkoutV8Block = res.block;
    await writeRecord(V8_MANIFEST, state);
  }

  // Verify on-chain invariants
  const factoryArt = await loadArtifact('GameFactoryV8');
  const checkoutArt = await loadArtifact('MatchCheckoutV8');
  const f = new e.Contract(state.factoryV8, factoryArt.abi, provider);
  const c = new e.Contract(state.checkoutV8, checkoutArt.abi, provider);
  assert.equal(e.getAddress(await f.model()), model, 'GameFactoryV8.model() mismatch');
  assert.equal(e.getAddress(await f.keeper()), sponsor, 'GameFactoryV8.keeper() mismatch');
  assert.equal(e.getAddress(await c.keeper()), sponsor, 'MatchCheckoutV8.keeper() mismatch');
  assert.equal(e.getAddress(await c.backing()), backing, 'MatchCheckoutV8.backing() mismatch');
  assert.equal(e.getAddress(await c.wrapper()), wrapper, 'MatchCheckoutV8.wrapper() mismatch');
  const verified = verifyV8Manifest(state);
  assert(verified.ok, `Incomplete v8 manifest: ${verified.missing.join(', ')}`);

  console.log('\n=== Ranked v8 Provisioning Complete (journal synced) ===');
  console.log(`GameFactoryV8:   ${state.factoryV8}`);
  console.log(`MatchCheckoutV8: ${state.checkoutV8}`);
}

const isEntrypoint = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isEntrypoint) {
  runCli().catch(err => {
    console.error('[error]', err?.shortMessage ?? err?.message ?? err);
    process.exit(1);
  });
}
