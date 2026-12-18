const assert = require('node:assert/strict');
const path = require('node:path');
const {withDeterministicFheFixture} = require('./deterministic-fhe-fixture.cjs');

describe('local FHE fixture isolation', function () {
  const math = require(path.join(path.dirname(require.resolve('@fhevm/mock-utils/package.json')), '_cjs/utils/math.js'));
  const original = math.getRandomBigInt;

  it('reproduces bounded entropy and restores the original random source', async function () {
    let first, second;
    const a = await withDeterministicFheFixture('isolation-check', async () => {
      first = [1, 16, 24, 256].map(bits => math.getRandomBigInt(bits));
      first.forEach((value, i) => assert(value >= 0n && value < (1n << BigInt([1, 16, 24, 256][i]))));
    });
    assert.equal(math.getRandomBigInt, original);
    const b = await withDeterministicFheFixture('isolation-check', async () => {
      second = [1, 16, 24, 256].map(bits => math.getRandomBigInt(bits));
    });
    assert.deepEqual(first, second);
    assert.deepEqual(a, b);
    assert.equal(math.getRandomBigInt, original);
  });

  it('restores entropy on failure and refuses overlapping scopes', async function () {
    const failure = new Error('intentional fixture failure');
    await assert.rejects(withDeterministicFheFixture('failure-check', async () => {
      await assert.rejects(withDeterministicFheFixture('nested', async () => {}), /cannot overlap/);
      math.getRandomBigInt(16);
      throw failure;
    }), error => error === failure);
    assert.equal(math.getRandomBigInt, original);
    await withDeterministicFheFixture('after-failure', async () => { math.getRandomBigInt(16); });
    assert.equal(math.getRandomBigInt, original);
  });
});
