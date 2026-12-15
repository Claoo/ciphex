import assert from 'node:assert/strict';
import test from 'node:test';
import {creditAmount,creditUnits} from './public/credits.mjs';

test('credit amounts round-trip in ERC-7984 units without a float',()=>{
 assert.equal(creditUnits('32.5'),32500000n);
 assert.equal(creditUnits('32,5'),32500000n);
 assert.equal(creditUnits('0.000001'),1n);
 assert.equal(creditAmount(32500000n),'32.5');
 assert.equal(creditAmount((1n<<64n)-1n),'18446744073709.551615');
 assert.equal(creditUnits('18446744073709.551615'),(1n<<64n)-1n);
});

test('invalid, rounded or overflowing credit amounts are rejected',()=>{
 for(const value of ['','0','-1','1e2','1.0000001','1,000,000','1,5.2','18446744073709.551616'])assert.throws(()=>creditUnits(value));
});
