// Standalone, idempotent Ranked v7 + LinkCredits Sepolia deployer.
// Provisions all 8 Ranked v7 contracts + LinkCredits into /secrets manifests
// without creating any match or lobby entry. Defaults to dry-run; pass --broadcast
// explicitly to send Sepolia transactions.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { deploymentArgs, deploymentSteps, provision } from './provision.mjs';

export const V7_MANIFEST = '/secrets/ranked-v7-deployment.json';
export const LINK_CREDITS_MANIFEST = '/secrets/ranked-link-credits.json';
export const PROVISION_OWNER = 'provision-v7-clean';
const MAX_BLOCK_GAS = 16_777_216n;
const V7_ARENA_MAX_GAS = 30_000_000n;
const ADDRESS_RE = /^0x[0-9a-f]{40}$/i;

export function artifactPath(name) {
  const src = name.startsWith('RankArena')
    ? 'RankArena'
    : ['GameAccount', 'NpcController'].includes(name)
      ? 'GameFactory'
      : name;
  return new URL('./compiled/' + src + '.sol/' + name + '.json', import.meta.url);
}

export function buildDeploymentPlan(existingAddresses = {}, existingReceiver = null) {
  const steps = deploymentSteps(7);
  const pendingCore = steps.filter(name => !existingAddresses?.[name]);
  const needLinkCredits = !existingReceiver?.address;
  return {
    steps,
    completedCore: steps.filter(name => Boolean(existingAddresses?.[name])),
    pendingCore,
    needLinkCredits,
    totalPending: pendingCore.length + (needLinkCredits ? 1 : 0),
  };
}

export function verifyManifestComplete(v7State, linkState) {
  const missing = deploymentSteps(7).filter(name => !ADDRESS_RE.test(v7State?.addresses?.[name] ?? ''));
  const hasReceiver = Boolean(linkState?.address && ADDRESS_RE.test(linkState.address));
  return {
    ok: missing.length === 0 && hasReceiver,
    missing,
    hasReceiver,
  };
}

async function loadArtifact(name) {
  return JSON.parse(await readFile(artifactPath(name), 'utf8'));
}

function gasLimitWithMargin(name, estimate, marginPct = 15n) {
  const ceiling = name === 'RankArenaV7' ? V7_ARENA_MAX_GAS : MAX_BLOCK_GAS;
  const bumped = (estimate * (100n + marginPct)) / 100n;
  return bumped > ceiling ? ceiling : bumped;
}

async function deployContract(e, wallet, provider, linkedFactory, name, addresses, constructorArgs) {
  const artifact = await loadArtifact(name);
  const factory = linkedFactory(artifact, addresses).connect(wallet);
  const deployTx = await factory.getDeployTransaction(...constructorArgs);
  const estimated = await provider.estimateGas({ ...deployTx, from: wallet.address });
  const gasLimit = gasLimitWithMargin(name, estimated, 15n);
  const feeData = await provider.getFeeData();
  const overrides = { gasLimit };
  if (feeData.maxFeePerGas != null) overrides.maxFeePerGas = (feeData.maxFeePerGas * 120n) / 100n;
  if (feeData.maxPriorityFeePerGas != null) overrides.maxPriorityFeePerGas = feeData.maxPriorityFeePerGas;

  console.log(`[deploy] ${name} (estimated gas: ${estimated}, limit: ${gasLimit})...`);
  const contract = await factory.deploy(...constructorArgs, overrides);
  const tx = contract.deploymentTransaction();
  console.log(`[tx]     ${name} hash: ${tx.hash}`);
  const receipt = await tx.wait(1);
  assert.equal(receipt.status, 1, `Deployment failed for ${name}`);
  const deployed = e.getAddress(await contract.getAddress());
  console.log(`[ok]     ${name} -> ${deployed} (block ${receipt.blockNumber}, gasUsed ${receipt.gasUsed})`);
  return { address: deployed, hash: tx.hash, block: receipt.blockNumber, gasUsed: receipt.gasUsed };
}

async function runCli(argv = process.argv.slice(2)) {
  const { ethers: e } = await import('ethers');
  const { ensureSepolia, keeperWallet, newProvider, readRecord, writeRecord } = await import('../arena/chain.mjs');
  const { linkedFactory } = await import('../arena/deployment.mjs');
  const broadcast = argv.includes('--broadcast');
  const dryRun = !broadcast || argv.includes('--dry-run');
  const skipLinkCredits = argv.includes('--skip-link-credits');

  const sponsor = process.env.CIPHEX_SPONSOR ? e.getAddress(process.env.CIPHEX_SPONSOR) : null;
  const backing = process.env.CIPHEX_BACKING ? e.getAddress(process.env.CIPHEX_BACKING) : null;
  const wrapper = process.env.CIPHEX_WRAPPER ? e.getAddress(process.env.CIPHEX_WRAPPER) : null;
  assert(sponsor, 'Set CIPHEX_SPONSOR to your dedicated Sepolia sponsor address');
  assert(backing, 'Set CIPHEX_BACKING to the 18-decimal backing token address');
  assert(wrapper, 'Set CIPHEX_WRAPPER to the ERC-7984 wrapper address');

  const provider = newProvider();
  await ensureSepolia(provider);

  const backingContract = new e.Contract(
    backing,
    ['function decimals() view returns(uint8)'],
    provider,
  );
  const wrapperContract = new e.Contract(
    wrapper,
    ['function underlying() view returns(address)', 'function rate() view returns(uint256)'],
    provider,
  );
  assert.equal(await backingContract.decimals(), 18n, 'Backing token must have 18 decimals');
  assert.equal(e.getAddress(await wrapperContract.underlying()), backing, 'Wrapper underlying mismatch');
  assert.equal(await wrapperContract.rate(), 10n ** 12n, 'Wrapper rate must be 1e12');

  const v7Existing = await readRecord(V7_MANIFEST);
  const linkExisting = await readRecord(LINK_CREDITS_MANIFEST);
  const plan = buildDeploymentPlan(v7Existing?.addresses, skipLinkCredits ? { address: 'skipped' } : linkExisting);

  const [feeData, balance] = await Promise.all([provider.getFeeData(), provider.getBalance(sponsor)]);
  const gasPrice = feeData.maxFeePerGas ?? feeData.gasPrice ?? 0n;
  const roughGas = plan.pendingCore.reduce(
    (sum, name) => sum + (name === 'RankArenaV7' ? 14_000_000n : name === 'GameFactory' ? 6_000_000n : 4_500_000n),
    plan.needLinkCredits ? 2_500_000n : 0n,
  );
  const estimatedEth = e.formatEther(roughGas * gasPrice);

  console.log('=== cipheX Ranked v7 Clean Contract Provisioning ===');
  console.log(`Mode:            ${dryRun ? 'DRY RUN (no transactions broadcast)' : 'LIVE BROADCAST (Sepolia 11155111)'}`);
  console.log(`Sponsor:         ${sponsor}`);
  console.log(`Sponsor balance: ${e.formatEther(balance)} SepETH`);
  console.log(`Backing token:   ${backing}`);
  console.log(`ERC-7984 wrap:   ${wrapper}`);
  console.log(`Completed core:  ${plan.completedCore.length ? plan.completedCore.join(', ') : '(none)'}`);
  console.log(`Pending core:    ${plan.pendingCore.length ? plan.pendingCore.join(', ') : '(none)'}`);
  console.log(`LinkCredits:     ${skipLinkCredits ? 'skipped' : plan.needLinkCredits ? 'pending' : linkExisting.address}`);
  console.log(`Est. max gas:    ${roughGas} (~${estimatedEth} SepETH at ${gasPrice} wei/gas)`);

  if (dryRun) {
    console.log('\nDry run complete. Re-run with --broadcast after confirming balance and parameters.');
    return;
  }

  const wallet = await keeperWallet(provider);
  assert.equal(
    e.getAddress(wallet.address),
    sponsor,
    'Keeper key address does not match CIPHEX_SPONSOR',
  );
  assert(balance > 0n, 'Sponsor wallet has 0 SepETH');

  await mkdir('/secrets', { recursive: true, mode: 0o700 });

  const addresses = await provision(
    PROVISION_OWNER,
    () => readRecord(V7_MANIFEST),
    data => writeRecord(V7_MANIFEST, data),
    async (name, deployedSoFar) => {
      const ctorArgs = deploymentArgs(name, deployedSoFar, sponsor, wrapper, 7);
      const { address } = await deployContract(e, wallet, provider, linkedFactory, name, deployedSoFar, ctorArgs);
      return address;
    },
    { version: 7, base: {} },
  );

  // Verify on-chain factory invariants before deploying LinkCredits.
  const factoryArtifact = await loadArtifact('GameFactory');
  const factoryContract = new e.Contract(addresses.GameFactory, factoryArtifact.abi, provider);
  assert.equal(e.getAddress(await factoryContract.model()), addresses.RankArenaV7, 'GameFactory.model() mismatch');
  assert.equal(e.getAddress(await factoryContract.keeper()), sponsor, 'GameFactory.keeper() mismatch');

  let linkRecord = linkExisting;
  if (!skipLinkCredits && !linkRecord?.address) {
    const deployed = await deployContract(
      e,
      wallet,
      provider,
      linkedFactory,
      'LinkCredits',
      {},
      [wrapper, addresses.GameFactory, e.ZeroAddress],
    );
    const linkArtifact = await loadArtifact('LinkCredits');
    const linkContract = new e.Contract(deployed.address, linkArtifact.abi, provider);
    assert.equal(e.getAddress(await linkContract.token()), wrapper, 'LinkCredits.token() mismatch');
    assert.equal(e.getAddress(await linkContract.factory()), addresses.GameFactory, 'LinkCredits.factory() mismatch');
    assert.equal(e.getAddress(await linkContract.legacy()), e.ZeroAddress, 'LinkCredits.legacy() mismatch');

    linkRecord = {
      address: deployed.address,
      factory: addresses.GameFactory,
      wrapper,
      legacy: e.ZeroAddress,
      hash: deployed.hash,
      block: deployed.block,
    };
    await writeRecord(LINK_CREDITS_MANIFEST, linkRecord);
  }

  console.log('\n=== Provisioning Complete (Zero Games Created) ===');
  console.log(`RankArenaV7: ${addresses.RankArenaV7}`);
  console.log(`GameFactory: ${addresses.GameFactory}`);
  if (linkRecord?.address) console.log(`LinkCredits: ${linkRecord.address}`);
  console.log(`Manifests:   ${V7_MANIFEST}${linkRecord?.address ? ', ' + LINK_CREDITS_MANIFEST : ''}`);
}

const isEntrypoint = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isEntrypoint) {
  runCli().catch(err => {
    console.error('[error]', err?.shortMessage ?? err?.message ?? err);
    process.exit(1);
  });
}
