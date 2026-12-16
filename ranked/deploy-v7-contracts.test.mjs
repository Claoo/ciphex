import test from 'node:test';
import assert from 'node:assert/strict';
import { artifactPath, buildDeploymentPlan, verifyManifestComplete } from './deploy-v7-contracts.mjs';
import { deploymentSteps } from './provision.mjs';

test('artifactPath maps RankArenaV7, GameFactory, and LinkCredits to compiled artifacts', () => {
  assert.match(artifactPath('RankArenaV7').href, /\/compiled\/RankArena\.sol\/RankArenaV7\.json$/);
  assert.match(artifactPath('GameFactory').href, /\/compiled\/GameFactory\.sol\/GameFactory\.json$/);
  assert.match(artifactPath('LinkCredits').href, /\/compiled\/LinkCredits\.sol\/LinkCredits\.json$/);
  assert.match(artifactPath('RankBoard').href, /\/compiled\/RankBoard\.sol\/RankBoard\.json$/);
});

test('buildDeploymentPlan plans all 8 v7 contracts + LinkCredits on a clean server', () => {
  const plan = buildDeploymentPlan({}, null);
  assert.deepEqual(plan.pendingCore, deploymentSteps(7));
  assert.equal(plan.pendingCore.length, 8);
  assert.equal(plan.needLinkCredits, true);
  assert.equal(plan.totalPending, 9);
});

test('buildDeploymentPlan resumes cleanly when partial contracts already exist', () => {
  const existing = {
    RankBoard: '0x0000000000000000000000000000000000000001',
    RankSecrets: '0x0000000000000000000000000000000000000002',
  };
  const plan = buildDeploymentPlan(existing, null);
  assert.equal(plan.completedCore.length, 2);
  assert.equal(plan.pendingCore.length, 6);
  assert.equal(plan.needLinkCredits, true);
  assert.equal(plan.totalPending, 7);
});

test('verifyManifestComplete validates all 8 core addresses and LinkCredits', () => {
  const addresses = Object.fromEntries(
    deploymentSteps(7).map((name, i) => [name, '0x' + String(i + 1).padStart(40, '0')]),
  );
  const partial = verifyManifestComplete({ addresses }, null);
  assert.equal(partial.ok, false);
  assert.equal(partial.missing.length, 0);
  assert.equal(partial.hasReceiver, false);

  const complete = verifyManifestComplete(
    { addresses },
    { address: '0x0000000000000000000000000000000000000009' },
  );
  assert.equal(complete.ok, true);
  assert.equal(complete.missing.length, 0);
  assert.equal(complete.hasReceiver, true);
});
