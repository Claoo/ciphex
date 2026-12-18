import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';import os from 'node:os';import path from 'node:path';
import {createSupportStore} from '../../ranked/support-store.mjs';import {recoveryDecision} from '../../ranked/maintenance-policy.mjs';import {probeSupport} from './support-probe.mjs';
test('probe checks real support-store privacy/idempotency and never submits a matching retry',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'ciphex-staging-support-'));try{
  const store=await createSupportStore(path.join(dir,'reports.json')),calls=[];
  const api=async b=>{calls.push(b);const actor={operator:'0xoperator',owner:'0xowner',stranger:'0xstranger'}[b.login],admin=b.login==='operator';try{
   if(b.op==='supportDiagnose'||b.op==='supportRetry'){if(!admin)throw Error('Operator access required.');if(b.op==='supportRetry')throw Error('Matching report required.');return {id:b.matchId,stage:'input',busy:false,...recoveryDecision({busy:false,finished:false,stage:'input',pause:''})};}
   return await store.api(b,{actor,admin});
  }catch(error){error.apiReason=error.message;throw error;}};
  const args={api,operatorLogin:'operator',otherLogin:'owner',strangerLogin:'stranger',reporterToken:'a'.repeat(64),requestId:'staging-probe-idempotent',matchId:'ranked-staging'};
  const result=await probeSupport(args),again=await probeSupport(args);assert.equal(result.status,'PASS');assert.equal(again.reportId,result.reportId);assert.equal(result.diagnosis.canRetry,false);
  assert(calls.filter(b=>b.op==='supportRetry'&&b.login==='operator').every(b=>b.id!==result.reportId));
  const reports=await store.api({op:'supportList'},{admin:true});assert.equal(reports.reports.length,1);assert.equal(reports.reports[0].status,'closed');
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('probe fails closed if anonymous role is promoted',async()=>{
 const api=async b=>({admin:true,reports:[]});await assert.rejects(probeSupport({api,operatorLogin:'operator'}),/STAGING_SUPPORT_ROLE_LEAK/);
});
test('recovery policy denies active human input, busy worker and unresolved transactions',()=>{
 for(const extra of [{stage:'input',pause:''},{busy:true,stage:'act 2',pause:'gas budget'},{unresolved:true,stage:'act 2',pause:'gas budget'}])assert.equal(recoveryDecision({busy:false,finished:false,setupReady:false,unresolved:false,agreed:false,...extra}).canRetry,false);
});
