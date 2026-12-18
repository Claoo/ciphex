import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
const exec=promisify(execFile);
async function run(limit,expected){
 const folder=await mkdtemp(join(tmpdir(),'ciphex-capacity-test-')),out=join(folder,'report.json');
 let exit=0;
 try{await exec(process.execPath,[...process.execArgv.filter(x=>x!=='--test'),'tools/adaptive-release/capacity-probe.mjs','--out='+out],{cwd:resolve('.'),env:{...process.env,CIPHEX_MAX_MATCHES:String(limit),CIPHEX_EXPECT_LIMIT:String(expected)},maxBuffer:2e6});}
 catch(error){exit=error.code;}
 return {exit,report:JSON.parse(await readFile(out,'utf8'))};
}
test('isolated production dispatcher admits ten concurrent starts and queues paid eleventh until release',async()=>{
 const {exit,report}=await run(10,10);assert.equal(exit,0);assert.equal(report.status,'PASS');
 assert.equal(report.admitted,10);assert.equal(report.rejected,1);assert.equal(report.paidQueued.active,10);
 assert(report.paidAdmittedAfterCompletion&&report.retiredLiabilityPreserved&&report.retiredWorkerGuarded);
 assert.equal(report.maximumConcurrentAdmissionWorkers,1);assert.equal(report.networkRequests,0);assert.equal(report.signerInvocations,0);
});
test('probe reads actual capacity environment rather than hard-coding ten',async()=>{
 const {exit,report}=await run(3,3);assert.equal(exit,0);assert.equal(report.configuredLimit,3);assert.equal(report.concurrentRequests,4);assert.equal(report.admitted,3);assert.equal(report.rejected,1);
 const wrong=await run(3,10);assert.notEqual(wrong.exit,0);assert.match(wrong.report.error,/Configured runtime capacity differs/);
});
test('unsupported capacity refuses before running the probe',async()=>{
 const {exit,report}=await run(11,11);assert.notEqual(exit,0);assert.match(report.error,/CIPHEX_MAX_MATCHES must be an integer from 1 to 10/);
});
