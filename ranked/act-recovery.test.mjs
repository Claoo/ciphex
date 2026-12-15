import assert from 'node:assert/strict';
import test from 'node:test';
import {ZeroHash} from 'ethers';
import {verifyActRetry} from './act-recovery.mjs';
import {PublicationReadError} from './publication.mjs';

const frame={step:13,slot:13};
const provider={send:async()=> '0xbc4643'};
function game(overrides={}){
 const state={step:13n,slot:13n,pending:ZeroHash,ready:true,ended:false,...overrides};
 return Object.fromEntries(Object.entries(state).map(([field,value])=>[field,async({blockTag})=>{
  assert.equal(blockTag,Number('0xbc4643'));
  return value;
 }]));
}
test('allows an NPC retry only if the confirmed frame is still idle',async()=>{
 await verifyActRetry(provider,game(),frame);
 await assert.rejects(verifyActRetry(provider,game({step:12n}),frame),PublicationReadError);
 for(const change of [{step:14n},{slot:14n},{pending:'0x'+'1'.repeat(64)},{ended:true},{ready:false}])
  await assert.rejects(verifyActRetry(provider,game(change),frame),/Order retry state mismatch/);
});
