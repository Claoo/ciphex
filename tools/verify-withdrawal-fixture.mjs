// Verify that fixture stabilization retains the original assertions and limits.
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const root = new URL('../', import.meta.url);
const require = createRequire(new URL('artifacts/optimization-bench-20261218/package.json', root));
const ts = require('typescript');
const read = p => readFile(new URL(p, root), 'utf8');
const original = await read('artifacts/optimization-bench-20261218/test/SupplyLineV9.optimized.cjs');
const current = await read('artifacts/backend-implementation/hardhat/test/SupplyLineV9.adaptive.cjs');
function assertions(text) {
  const tree = ts.createSourceFile('test.cjs', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const printer = ts.createPrinter({removeComments: true});
  const statements = [];
  const hasExpect = node => !ts.isFunctionLike(node) && ((ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'expect') || ts.forEachChild(node, hasExpect));
  const walk = node => {
    if (ts.isExpressionStatement(node) && hasExpect(node.expression)) statements.push(printer.printNode(ts.EmitHint.Expression, node.expression, tree));
    ts.forEachChild(node, walk);
  };
  walk(tree);
  return statements;
}
const before = assertions(original), after = assertions(current), remaining = after.slice();
for (const statement of before) {
  const index = remaining.indexOf(statement);
  assert(index >= 0, 'Original assertion changed or removed: ' + statement);
  remaining.splice(index, 1);
}
for (const limit of ['stepTry < 30', 'iter < 90', 'createSponsoredMatch("conserve-q2a", 4, 4, 50, 42)']) {
  assert(original.includes(limit) && current.includes(limit), 'Original fixture limit changed: ' + limit);
}
assert(!/\b(?:it|describe)\.(?:skip|only)\s*\(/.test(current), 'Fixture must run in the full suite');
const hashes = JSON.parse(await read('artifacts/backend-implementation/source-hashes.json'));
const contracts = {};
for (const [file, hash] of Object.entries(hashes).filter(([p]) => p.startsWith('ranked/contracts/'))) {
  const actual = createHash('sha256').update(await readFile(new URL(file, root))).digest('hex');
  assert.equal(actual, hash, 'Production contract source changed: ' + file);
  contracts[file] = actual;
}
const evidence = {originalAssertions: before.length,retainedAssertions: before.length,addedAssertions: remaining.length,
  unchangedLimits: {rounds: 50,retreatSteps: 30,puzzleSteps: 90},contracts,
  generatedTestHash: createHash('sha256').update(current).digest('hex')};
await writeFile(new URL('artifacts/backend-implementation/fixture-preservation.json', root), JSON.stringify(evidence, null, 2));
console.log(JSON.stringify(evidence));
