import test from 'node:test';
import assert from 'node:assert/strict';
import {availableGasBalance,checkGasFunding,networkGasLimit} from './gas-policy.mjs';
import {capacity,guardFor} from './capacity.mjs';

const id='ranked-81f480ebfdd4433810aa7d99';
const job={id,gasWei:'33182400000',rankedStake:100};
const history=[{label:id+':publish 40',status:1,costWei:'19900000000',preflight:{nonce:40}}];

test('network ceiling admits large setup, caps only margin and rejects missing or insufficient network capacity',()=>{
 const block={number:123,hash:'0x'+'ab'.repeat(32),gasLimit:60_000_000n};
 assert.equal(networkGasLimit(15_189_263n,18_986_579n,block).gasLimit,18_986_579n);
 assert.equal(networkGasLimit(55_000_000n,68_750_000n,block).gasLimit,60_000_000n);
 assert.throws(()=>networkGasLimit(60_000_001n,75_000_002n,block),{code:'TRANSACTION_GAS_LIMIT'});
 for(const value of [null,{}, {...block,gasLimit:0n},{...block,gasLimit:'60000000'},{...block,hash:null},{...block,number:-1}])
  assert.throws(()=>networkGasLimit(1n,2n,value),{code:'NETWORK_GAS_LIMIT_UNAVAILABLE'});
});
test('existing Lyra act 41 continues across a 110x gas-price increase without rewriting its quote',()=>{
 const cost=5_000_000n*7_001n;
 assert(19_900_000_000n+cost>BigInt(job.gasWei));
 assert.doesNotThrow(()=>guardFor([job])({label:id+':act 41',cost,nonce:41,estimate:4_000_000n,receipts:history}));
 assert.doesNotThrow(()=>checkGasFunding({gasLimit:5_000_000n,ceiling:16_777_216n,cost,balance:10n**18n,spent:6n*10n**15n}));
 const overspent=[{...history[0],costWei:'9900000000000000'}];
 assert.equal(capacity([job],overspent,10n**18n).available,10n**18n);
 assert.equal(job.gasWei,'33182400000');
});
test('balance accounts for all pending maximum costs, stops before signing, and resumes after refill',()=>{
 const pending=[{preflight:{maxCostWei:'70'}},{preflight:{maxCostWei:'20'}}];
 assert.equal(availableGasBalance(100n,pending),10n);
 assert.equal(capacity([job],history,100n,pending).available,10n);
 assert.equal(availableGasBalance(80n,pending),0n);
 const tx={gasLimit:100n,ceiling:200n,cost:11n,balance:100n,reserved:90n};
 assert.throws(()=>checkGasFunding(tx),{code:'SPONSOR_GAS_FUNDS'});
 assert.doesNotThrow(()=>checkGasFunding({...tx,balance:101n}));
 assert.doesNotThrow(()=>checkGasFunding({...tx,reserved:0n}));
});
test('technical gas limits, explicit standalone budgets, nonce and retired-match guards remain enforced',()=>{
 const tx={gasLimit:201n,ceiling:200n,cost:1n,balance:10n**18n};
 assert.throws(()=>checkGasFunding(tx),{code:'TRANSACTION_GAS_LIMIT'});
 assert.throws(()=>checkGasFunding({...tx,gasLimit:100n,budget:10n,spent:10n}),{code:'KEEPER_GAS_BUDGET'});
 const next={label:id+':act 41',nonce:41,estimate:1_000_000n,receipts:history};
 assert.throws(()=>guardFor([{...job,retired:true}])(next),/retired/);
 assert.throws(()=>guardFor([])(next),/not registered/);
 assert.throws(()=>guardFor([job])({...next,nonce:42}),/nonce/);
 assert.throws(()=>guardFor([job])({...next,label:id+':publish 40'}),/Review required/);
});
