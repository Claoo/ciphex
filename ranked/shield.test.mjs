import test from 'node:test';
import assert from 'node:assert/strict';
import {checkFundingTurn,estimateForLabel} from '../arena/funding.mjs';
import {outstanding} from '../arena/capacity.mjs';

const approval={label:'first:approve',status:1};
const revert=Object.assign(new Error('execution reverted'),{code:'CALL_EXCEPTION',action:'estimateGas'});
const call=Object.freeze({from:'sponsor',to:'wrapper',data:'same match and amount'});
test('the first open approval blocks other matches without classifying the wait as a revert',()=>{
 const owners=outstanding([approval]);
 checkFundingTurn(owners,'first');
 assert.throws(()=>checkFundingTurn(owners,'second'),/Waiting for another match/);
 checkFundingTurn(outstanding([approval,{label:'first:shield',status:1}]),'second');
});
test('a stale gas simulation can recover before signing',async()=>{
 const waits=[],calls=[];
 const provider={async estimateGas(tx){calls.push(tx);if(calls.length===1)throw revert;return 700n}};
 assert.equal(await estimateForLabel(provider,call,'first:shield',[approval],ms=>waits.push(ms)),700n);
 assert.deepEqual(waits,[1500]);
 assert.deepEqual(calls,[call,call]);
});
test('persistent estimation failures remain bounded',async()=>{
 const waits=[];
 const provider={async estimateGas(){throw revert}};
 await assert.rejects(estimateForLabel(provider,call,'first:shield',[approval],ms=>waits.push(ms)),err=>err===revert);
 assert.deepEqual(waits,[1500,3000]);
});
test('missing approval, other operations and send errors never retry here',async()=>{
 for(const [label,rows,err] of [
  ['second:shield',[approval],revert],['first:approve',[],revert],
  ['first:shield',[{...approval,status:0}],revert],
  ['first:shield',[approval],{...revert,action:'sendTransaction'}],
  ['first:act 1',[approval],revert]
 ]){
  let count=0;
  const provider={async estimateGas(){count++;throw err}};
  await assert.rejects(estimateForLabel(provider,call,label,rows,()=>assert.fail('unexpected delay')),e=>e===err);
  assert.equal(count,1);
 }
});
