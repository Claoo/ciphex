import test from 'node:test';
import assert from 'node:assert/strict';
import { buildV8DeploymentPlan, verifyV8Manifest } from './deploy-v8-contracts.mjs';

const FACTORY_ADDR = '0x674B1BD5C9655f88b96badFcbC59dC1693d283F9';
const CHECKOUT_ADDR = '0xF0dfc929e62D8c9dcBBf5dAb36970F4C1816C1fF';

test('buildV8DeploymentPlan handles empty, partial, complete, and malformed manifest states', () => {
  assert.deepEqual(buildV8DeploymentPlan(), {
    steps: ['GameFactoryV8', 'MatchCheckoutV8'],
    completed: [],
    pending: ['GameFactoryV8', 'MatchCheckoutV8'],
    needFactory: true,
    needCheckout: true,
    totalPending: 2,
  });

  assert.deepEqual(buildV8DeploymentPlan(null), {
    steps: ['GameFactoryV8', 'MatchCheckoutV8'],
    completed: [],
    pending: ['GameFactoryV8', 'MatchCheckoutV8'],
    needFactory: true,
    needCheckout: true,
    totalPending: 2,
  });

  assert.deepEqual(buildV8DeploymentPlan({ factoryV8: FACTORY_ADDR }), {
    steps: ['GameFactoryV8', 'MatchCheckoutV8'],
    completed: ['GameFactoryV8'],
    pending: ['MatchCheckoutV8'],
    needFactory: false,
    needCheckout: true,
    totalPending: 1,
  });

  assert.deepEqual(buildV8DeploymentPlan({ checkoutV8: CHECKOUT_ADDR }), {
    steps: ['GameFactoryV8', 'MatchCheckoutV8'],
    completed: ['MatchCheckoutV8'],
    pending: ['GameFactoryV8'],
    needFactory: true,
    needCheckout: false,
    totalPending: 1,
  });

  assert.deepEqual(
    buildV8DeploymentPlan({ factoryV8: FACTORY_ADDR.toLowerCase(), checkoutV8: CHECKOUT_ADDR }),
    {
      steps: ['GameFactoryV8', 'MatchCheckoutV8'],
      completed: ['GameFactoryV8', 'MatchCheckoutV8'],
      pending: [],
      needFactory: false,
      needCheckout: false,
      totalPending: 0,
    }
  );

  assert.deepEqual(
    buildV8DeploymentPlan({ factoryV8: '0x1234', checkoutV8: 'not-an-address' }),
    {
      steps: ['GameFactoryV8', 'MatchCheckoutV8'],
      completed: [],
      pending: ['GameFactoryV8', 'MatchCheckoutV8'],
      needFactory: true,
      needCheckout: true,
      totalPending: 2,
    }
  );
});

test('verifyV8Manifest validates required v8 contract addresses', () => {
  assert.deepEqual(verifyV8Manifest(), {
    ok: false,
    missing: ['factoryV8', 'checkoutV8'],
  });

  assert.deepEqual(verifyV8Manifest(null), {
    ok: false,
    missing: ['factoryV8', 'checkoutV8'],
  });

  assert.deepEqual(verifyV8Manifest({ factoryV8: FACTORY_ADDR }), {
    ok: false,
    missing: ['checkoutV8'],
  });

  assert.deepEqual(verifyV8Manifest({ checkoutV8: CHECKOUT_ADDR }), {
    ok: false,
    missing: ['factoryV8'],
  });

  assert.deepEqual(verifyV8Manifest({ factoryV8: '0xdeadbeef', checkoutV8: '' }), {
    ok: false,
    missing: ['factoryV8', 'checkoutV8'],
  });

  assert.deepEqual(
    verifyV8Manifest({ factoryV8: FACTORY_ADDR, checkoutV8: CHECKOUT_ADDR }),
    {
      ok: true,
      missing: [],
    }
  );
});
