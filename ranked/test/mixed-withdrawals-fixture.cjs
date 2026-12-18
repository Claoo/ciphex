const assert = require('node:assert/strict');

// Crux permutation seed 42, FheRand fixture ciphex/mixed-withdrawals/v1.
// These routes are scenario setup, not an NPC policy or a balance benchmark.
// U stays connected to home 40 and never reconnects the enclave at 32.
// The puzzle route leaves the neutral enclave and the enemy spearhead intact,
// so settlement must account for their units instead of hiding them in a capture.
const retreatRoute = Object.freeze([40, 8, 36, 45, 1]);
const puzzleRoute = Object.freeze([38, 12, 45, 17, 18, 34, 30, 42, 13, 48, 4]);
const entropy = Object.freeze({calls: 142, hash: '5762bc54044378b7461e5c675040798f4d8ea95fc3ac0f2b7808ded0805ca4a1'});

async function advanceFixtureRoute({game, map, seat, route, index, passUntil, read16, actor}) {
  assert(index >= 0 && index + 1 < route.length, 'Fixture route exhausted before its objective');
  assert.equal(route[0], map.homes[seat], 'Fixture capital permutation changed');
  await passUntil(game, seat, map.n, map.n);
  assert.equal(await game.ended(), false, 'Fixture exhausted the original round limit');
  const source = route[index], target = route[index + 1];
  assert(map.links[source].includes(target), 'Fixture attack must be adjacent');
  const owners = await game.board();
  assert.equal(owners[source], BigInt(seat), 'Fixture source must belong to actor');
  assert.notEqual(owners[target], BigInt(seat), 'Fixture step must capture a new system');
  const [values] = await game.cells();
  const available = await read16(game, values[source], seat);
  assert(available > 1, 'Fixture must leave one unit at source');
  const move = await actor(game, seat, 1, target, Uint8Array.of(source), [available - 1]);
  assert.equal(move.result & 3, 3, `Fixture attack ${source}→${target} must actually capture`);
  assert.equal((await game.board())[target], BigInt(seat));
  return move;
}

module.exports = {retreatRoute, puzzleRoute, entropy, advanceFixtureRoute};
