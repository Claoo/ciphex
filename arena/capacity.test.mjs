import test from 'node:test';
import assert from 'node:assert/strict';
import {capacity,matchLimit,slots,guardFor} from './capacity.mjs';
import {transactionGasCeiling} from './gas-policy.mjs';

test('ten independent reservations fill admission; an eleventh is refused until one completes',()=>{
 assert.equal(slots,10);
 const jobs=Array.from({length:10},(_,i)=>({id:'ranked-'+i,rankedStake:100}));
 for(let n=0;n<=10;n++){
  const c=capacity(jobs.slice(0,n),[],1000n);
  assert.equal(c.limit,10);assert.equal(c.active,n);assert.equal(c.free,10-n);
  assert.equal(c.held,n*100);
 }
 assert.throws(()=>capacity([...jobs,{id:'eleventh',rankedStake:100}],[]),/Invalid pool reservations/);
 jobs[0].completed=true;
 assert.equal(capacity(jobs,[]).free,1);
 assert.equal(capacity([...jobs,{id:'eleventh',rankedStake:100}],[]).free,0);
});

test('retirement frees an admission slot but preserves the outstanding financial liability',()=>{
 const job={id:'old',retired:true,rankedStake:100};
 const c=capacity([job],[{label:'old:shield',status:1}],1000n);
 assert.equal(c.free,10);assert.equal(c.held,100);assert.equal(c.fundedStake,100);
 assert.throws(()=>guardFor([job])({label:'old:act 1',receipts:[],nonce:0,estimate:1n}),/retired/);
});

test('capacity configuration rejects ambiguous or excessive limits',()=>{
 for(const value of ['0','11','5.5','-1','1e1','010','NaN','',null])assert.throws(()=>matchLimit(value));
 assert.equal(matchLimit('10'),10);assert.equal(matchLimit('1'),1);
});

test('large adaptive gas ceilings apply only to named contract creations',()=>{
 const label='adaptive-sepolia-release-1:deploy RankArenaV9Adaptive';
 assert.equal(transactionGasCeiling(label,null),30_000_000n);
 assert.equal(transactionGasCeiling(label,'0x123'),16_777_216n);
 assert.equal(transactionGasCeiling(label+' arbitrary',null),16_777_216n);
 assert.equal(transactionGasCeiling('adaptive-sepolia-release-1:act 1',null),16_777_216n);
 assert.equal(transactionGasCeiling('adaptive-sepolia-release-1:deploy MatchCheckoutV8',null),16_777_216n);
});
