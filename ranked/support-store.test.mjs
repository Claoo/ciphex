import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createSupportStore} from './support-store.mjs';
import {recoveryDecision} from './maintenance-policy.mjs';
test('Reports persist, are private to the reporter/operator, and updates require server-authorized operator access',async()=>{
 const folder=await mkdtemp(path.join(tmpdir(),'ciphex-support-'));
 try{const file=path.join(folder,'reports.json'),store=await createSupportStore(file),body={op:'supportCreate',reporterToken:'a'.repeat(64),requestId:'request-123',kind:'stuck',matchId:'ranked-test',title:'Match appears stuck',description:'The confirmed move did not advance.'};
  const {report}=await store.api(body);assert.equal((await store.api(body)).report.id,report.id);assert.equal(report.tokenHash,undefined);
  assert.equal((await store.api({op:'supportList',reporterToken:'b'.repeat(64)})).reports.length,0);
  assert.equal((await store.api({op:'supportList',reporterToken:body.reporterToken})).reports.length,1);
  await assert.rejects(store.api({op:'supportUpdate',id:report.id,status:'resolved',note:'Resolved by player',admin:true}),/Operator/);
  await store.api({op:'supportUpdate',id:report.id,status:'triaged',note:'Inspecting current chain state.'},{admin:true,actor:'0xoperator'});
  const again=await createSupportStore(file),rows=(await again.api({op:'supportList'},{admin:true})).reports;assert.equal(rows.length,1);assert.equal(rows[0].history[0].actor,'0xoperator');assert.equal(rows[0].status,'triaged');
  await assert.rejects(store.api({...body,requestId:'other-id',matchId:'../secret'}),/Invalid match/);
 }finally{await rm(folder,{recursive:true,force:true});}
});
test('Report queue rejects oversized payloads and enforces a submission rate',async()=>{
 const folder=await mkdtemp(path.join(tmpdir(),'ciphex-support-'));
 try{const store=await createSupportStore(path.join(folder,'r.json'));
  const body={op:'supportCreate',reporterToken:'a'.repeat(64),kind:'feature',title:'Feature suggestion',description:'Please add another view.'};
  await assert.rejects(store.api({...body,requestId:'request-bad',description:'x'.repeat(6001)}),/description/);
  for(let i=0;i<8;i++)await store.api({...body,requestId:'request-'+i});await assert.rejects(store.api({...body,requestId:'request-9'}),/Too many/);
 }finally{await rm(folder,{recursive:true,force:true});}
});
test('Maintenance retries only known recoverable pauses, never active players, revert or mismatched state',()=>{
 assert.equal(recoveryDecision({stage:'act 41',pause:'Sponsor has insufficient gas funds.'}).canRetry,true);
 assert.equal(recoveryDecision({stage:'seed 0',pause:'Setup paused',setupReady:true}).canRetry,true);
 for(const x of [{stage:'input'},{stage:'act 41',pause:'gas estimate',busy:true},{stage:'act 41',pause:'gas estimate',unresolved:true},{stage:'act 41',pause:'gas state differs; review'},{stage:'publish 5',pause:'Confirmed result paused for review'},{finished:true,setupReady:true}])assert.equal(recoveryDecision(x).canRetry,false);
});
