// Test-only adapter for the pinned FHE mock. Never imported by application code.
// It controls only FheRand clear inputs, not ciphertext handles, ACL, proofs,
// arithmetic, settlement, or transaction validation. Nothing is written to node_modules.
const assert = require('node:assert/strict');
const path = require('node:path');
const {createHash} = require('node:crypto');
let active = false;

async function withDeterministicFheFixture(label, run) {
  const {ethers, fhevm, network} = require('hardhat');
  assert.equal(fhevm.isMock, true, 'Deterministic fixtures require the FHE mock');
  assert.equal(network.name, 'hardhat', 'Fixtures require the in-process local network');
  assert.equal((await ethers.provider.getNetwork()).chainId, 31337n);
  const mockRoot = path.dirname(require.resolve('@fhevm/mock-utils/package.json'));
  const pluginRoot = path.dirname(require.resolve('@fhevm/hardhat-plugin'));
  const math = require(path.join(mockRoot, '_cjs/utils/math.js'));
  const {fhevmContext} = require(path.join(pluginRoot, 'internal/EnvironmentExtender.js'));
  const coprocessor = fhevmContext.get().coprocessor;
  assert.equal(active, false, 'FHE fixture scopes cannot overlap');
  active = true;
  // Drain earlier transactions before replacing the mock's entropy source.
  try { await coprocessor.awaitCoprocessor(); } catch (error) { active = false; throw error; }
  const original = math.getRandomBigInt;
  const transcript = [];
  math.getRandomBigInt = bits => {
    assert(Number.isInteger(bits) && bits > 0 && bits <= 256, 'Unexpected mock random width');
    const digest = createHash('sha256').update(`${label}:${transcript.length}:${bits}`).digest('hex');
    const value = BigInt('0x' + digest) & ((1n << BigInt(bits)) - 1n);
    transcript.push([bits, value.toString()]);
    return value;
  };
  try {
    await run();
    await coprocessor.awaitCoprocessor();
    assert(transcript.length > 0, 'Fixture did not intercept FheRand');
    return {calls: transcript.length, hash: createHash('sha256').update(JSON.stringify(transcript)).digest('hex')};
  } finally {
    try { await coprocessor.awaitCoprocessor(); }
    finally {
      math.getRandomBigInt = original;
      active = false;
      assert.equal(math.getRandomBigInt, original);
    }
  }
}

module.exports = {withDeterministicFheFixture};
