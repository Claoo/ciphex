import assert from 'node:assert/strict';
import { test } from 'node:test';
import { confirmedKmsRetry } from './kms-retry.mjs';

const receipt={hash:'0x12',status:1,block:12340023};
const state={stage:'kms',step:12,order:{kind:1},receipt,error:{code:'CALL_EXCEPTION',data:null,shortMessage:'missing revert data'}};

test('bounds retries and returns the original act receipt for each restart of play',()=>{
 const retry=confirmedKmsRetry();
 assert.equal(retry.actReceipt(12,receipt),receipt);
 assert.equal(retry.actReceipt(12,null),null);
 assert.deepEqual([0,1,2,3].map(()=>retry.classify(state).delay),[3000,6000,12000,24000]);
 assert.equal(retry.actReceipt(12,receipt),receipt);
 assert.equal(retry.classify(state).delay,null);
 retry.reset();
 assert.equal(retry.classify(state).delay,3000);
});

test('never returns to the submission path if the original receipt disappears or changes',()=>{
 const retry=confirmedKmsRetry();
 retry.classify(state);
 for(const [step,record] of [[13,receipt],[12,null],[12,{...receipt,hash:'0x13'}],[12,{...receipt,status:0}],[12,{...receipt,block:12340024}]])
  assert.throws(()=>retry.actReceipt(step,record),/Order retry state mismatch/);
});

test('keeps already published results and unrelated calls outside the retry policy',()=>{
 const retry=confirmedKmsRetry();
 for(const patch of [{stage:'act 12'},{published:{hash:'0x13'}},{order:{kind:4}},{error:{code:'CALL_EXCEPTION',data:'0xdead',shortMessage:'execution reverted'}},
  {error:new Error('Publication step advanced outside the local journal')}])assert.equal(retry.classify({...state,...patch}),null);
 assert.equal(retry.classify({...state,receipt:null}).delay,null);
 assert.equal(retry.classify({...state,error:{code:'DECRYPTION_FAILED'}}).delay,3000);
 assert.equal(retry.classify({...state,error:{...state.error,data:'0x'}}).delay,6000);
});
