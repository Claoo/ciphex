import test from 'node:test';
import assert from 'node:assert/strict';
import { guardFor, maxPublishReverts, unresolvedRevert } from '../arena/capacity.mjs';

const id = 'ranked-aff09e032baa5e52a0a64d52';
const entries = [{ id, gasWei: '2000000000000000', retired: false }];

test('unresolvedRevert permits up to maxPublishReverts failed publish receipts and clears once confirmed', () => {
  const act = { label: 'act 36', status: 1, costWei: '57000000' };
  const rev = { label: 'publish 36', status: 0, costWei: '7100000' };
  const ok = { label: 'publish 36', status: 1, costWei: '15000000' };

  assert.equal(unresolvedRevert([act, rev]), false);
  assert.equal(unresolvedRevert([act, rev, rev, rev]), false);
  assert.equal(unresolvedRevert([act, rev, rev, rev, rev]), true);
  assert.equal(unresolvedRevert([act, rev, ok]), false);
  assert.equal(unresolvedRevert([act, rev, rev, rev, ok]), false);
});

test('unresolvedRevert still blocks any reverted non-publish receipt', () => {
  assert.equal(unresolvedRevert([{ label: 'act 36', status: 0, costWei: '1' }]), true);
  assert.equal(unresolvedRevert([{ label: 'seed 0', status: 0, costWei: '1' }]), true);
  assert.equal(unresolvedRevert([{ label: 'settle', status: 0, costWei: '1' }]), true);
});

test('guardFor allows bounded publish retries, rejects duplicates and non-publish reverts, and enforces gas budget', () => {
  const guard = guardFor(entries);
  const base = { label: id + ':act 36', status: 1, costWei: '100', preflight: { nonce: 10 } };
  const rev = nonce => ({ label: id + ':publish 36', status: 0, costWei: '100', preflight: { nonce } });

  // 1..maxPublishReverts prior reverted publish receipts are allowed
  assert.doesNotThrow(() =>
    guard({ label: id + ':publish 36', cost: 1000n, nonce: 12, estimate: 700000n, receipts: [base, rev(11)] }),
  );
  const threeReverts = [base, rev(11), rev(12), rev(13)];
  assert.equal(threeReverts.length - 1, maxPublishReverts);
  assert.doesNotThrow(() =>
    guard({ label: id + ':publish 36', cost: 1000n, nonce: 14, estimate: 700000n, receipts: threeReverts }),
  );

  // Exceeding maxPublishReverts is rejected
  assert.throws(
    () =>
      guard({
        label: id + ':publish 36',
        cost: 1000n,
        nonce: 15,
        estimate: 700000n,
        receipts: [...threeReverts, rev(14)],
      }),
    /Reverted receipt\. Review required/,
  );

  // An in-flight pending publish (no status field) cannot be duplicated
  assert.throws(
    () =>
      guard({
        label: id + ':publish 36',
        cost: 1000n,
        nonce: 12,
        estimate: 700000n,
        receipts: [base, { label: id + ':publish 36', costWei: '100', preflight: { nonce: 11 } }],
      }),
    /Reverted receipt\. Review required/,
  );

  // Non-publish revert is still strictly blocked
  assert.throws(
    () =>
      guard({
        label: id + ':act 36',
        cost: 1000n,
        nonce: 12,
        estimate: 700000n,
        receipts: [{ label: id + ':act 36', status: 0, costWei: '100', preflight: { nonce: 11 } }],
      }),
    /Reverted receipt\. Review required/,
  );
});
