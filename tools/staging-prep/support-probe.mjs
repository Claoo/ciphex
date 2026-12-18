// Isolated staging HTTP probe; no chain writes, no retry capable of reaching run().
import assert from 'node:assert/strict';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {localApi} from './http-client.mjs';
let phase='PREPARE';
const denied=new Set(['Operator access required','Operator access required.']);
async function rejects(api,body,reasons=denied){let failure;try{await api(body);}catch(error){failure=error;}assert(failure&&reasons.has(failure.apiReason),'STAGING_SUPPORT_EXPECTED_DENIAL');}
export async function probeSupport({api,operatorLogin,otherLogin,strangerLogin,reporterToken,requestId,matchId}){
 const checks=[];
 phase='VERIFY_OPERATOR_ROLE';const own=await api({op:'supportList',login:operatorLogin});assert.equal(own.admin,true,'STAGING_OPERATOR_NOT_CONFIGURED');checks.push('configured-operator');
 phase='VERIFY_NEGATIVE_ROLES';
 for(const [role,login] of [['anonymous',undefined],['invalid-session','invalid-staging-session-token'],['non-maintainer',otherLogin]]){
  const list=await api({op:'supportList',login});assert.equal(list.admin,false,'STAGING_SUPPORT_ROLE_LEAK');if(role!=='non-maintainer')assert.equal(list.reports.length,0,'STAGING_SUPPORT_PRIVATE_LEAK');
  for(const op of ['supportUpdate','supportDiagnose','supportRetry'])await rejects(api,{op,login,id:'nonexistent-staging-probe',matchId,status:'closed',note:'Staging authorization denial probe'});
  checks.push(role+'-denied');
 }
 phase='CREATE_PRIVATE_STAGING_REPORT';
 const payload={op:'supportCreate',login:otherLogin,reporterToken,requestId,kind:'bug',title:'STAGING ONLY authorization and privacy probe',description:'Automated release-gate evidence. No customer issue and no recovery requested. The report is closed after privacy checks.',matchId};
 const {report}=await api(payload);assert(report.id&&report.status);assert(!('tokenHash' in report),'STAGING_SUPPORT_TOKEN_HASH_EXPOSED');
 assert.equal((await api(payload)).report.id,report.id,'STAGING_SUPPORT_CREATE_NOT_IDEMPOTENT');checks.push('report-idempotent');
 phase='VERIFY_REPORT_PRIVACY';
 for(const login of [undefined,'invalid-staging-session-token',strangerLogin]){const list=await api({op:'supportList',login});assert(!list.reports.some(r=>r.id===report.id),'STAGING_SUPPORT_PRIVATE_LEAK');}
 const owner=await api({op:'supportList',login:otherLogin}),tokenOwner=await api({op:'supportList',reporterToken}),admin=await api({op:'supportList',login:operatorLogin});
 for(const list of [owner,tokenOwner,admin]){assert(list.reports.some(r=>r.id===report.id),'STAGING_SUPPORT_REPORT_NOT_VISIBLE');assert(list.reports.every(r=>!('tokenHash' in r)),'STAGING_SUPPORT_TOKEN_HASH_EXPOSED');}
 await rejects(api,{op:'supportUpdate',login:otherLogin,id:report.id,status:'resolved',note:'Should be rejected'});checks.push('private-report-access');
 phase='READ_ONLY_RECOVERY_DIAGNOSIS';
 const diagnosis=await api({op:'supportDiagnose',login:operatorLogin,matchId});assert.equal(diagnosis.id,matchId);assert.equal(typeof diagnosis.canRetry,'boolean');
 // Never send an operator retry with a matching report, even after canRetry=false:
 // worker state could change between diagnosis and request. An unmatched ID is
 // guaranteed to fail before the retry guard and cannot schedule any chain work.
 await rejects(api,{op:'supportRetry',login:operatorLogin,id:'no-such-staging-report-'+requestId,matchId},new Set(['Matching report required.']));checks.push('unmatched-recovery-denied');
 const closed=await api({op:'supportUpdate',login:operatorLogin,id:report.id,status:'closed',note:'Staging-only authorization/privacy probe completed; no recovery or on-chain operation was requested.'});assert.equal(closed.report.status,'closed');checks.push('operator-update');
 return {status:'PASS',matchId,reportId:report.id,checks,diagnosis:{stage:diagnosis.stage,busy:diagnosis.busy,canRetry:diagnosis.canRetry},limits:['Invalid login tested; actual time-expiry not simulated.','Recovery diagnosis read-only; active/pending retry denial is covered by policy tests, not a race-prone live retry.','Closed staging report retained; API has no delete operation.']};
}
async function main(){
 if(!process.argv.includes('--apply')){console.log(JSON.stringify({mode:'prepared-only',scope:'staging support operator allow/deny and private reports',chainWrites:false,stagingReport:'create idempotently and close; retained as evidence'}));return;}
 assert.equal(process.env.CIPHEX_STAGING_EXCLUSIVE,'1');phase='LOAD_STAGING_ACTOR';
 const e=await import('/runner/node_modules/ethers/lib.esm/index.js');
 const info=JSON.parse(await readFile('/staging/actor-info.json','utf8')),deployment=JSON.parse(await readFile('/staging/deployment.json','utf8'));
 assert.equal(deployment.kind,'fresh-v9-staging-v1');assert.equal(deployment.chainId,11155111);
 const actor=new e.Wallet((await readFile('/staging/actor','utf8')).trim());assert.equal(actor.address.toLowerCase(),info.actor.toLowerCase());assert.notEqual(actor.address.toLowerCase(),deployment.keeper.toLowerCase());
 const flow=JSON.parse(await readFile('/staging/full-flow-state.json','utf8'));assert(/^ranked-[a-zA-Z0-9-]+$/.test(flow.id),'STAGING_MATCH_REQUIRED');
 const path='/staging/support-probe-state.json';let state;try{state=JSON.parse(await readFile(path,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;state={actor:actor.address,matchId:flow.id,otherKey:e.Wallet.createRandom().privateKey,reporterToken:e.hexlify(e.randomBytes(32)).slice(2),requestId:'staging-support-'+e.hexlify(e.randomBytes(12)).slice(2)};await writeFile(path,JSON.stringify(state,null,2)+'\n',{mode:0o600,flag:'wx'});}
 assert.equal(state.actor,actor.address);assert.equal(state.matchId,flow.id);const other=new e.Wallet(state.otherKey);assert.notEqual(other.address.toLowerCase(),actor.address.toLowerCase());
 const api=localApi();async function login(wallet){const c=await api({op:'challenge',address:wallet.address});assert(c.message.includes('Chain ID: 11155111')&&c.message.includes(wallet.address));return (await api({op:'identify',address:wallet.address,key:c.key,signature:await wallet.signMessage(c.message)})).login;}
 phase='SIGN_STAGING_IDENTITIES';const operatorLogin=await login(actor),otherLogin=await login(other),strangerLogin=await login(e.Wallet.createRandom());
 const result=await probeSupport({api,operatorLogin,otherLogin,strangerLogin,...state});
 await writeFile('/staging/support-probe-evidence.json.tmp',JSON.stringify(result,null,2)+'\n',{mode:0o600});await rename('/staging/support-probe-evidence.json.tmp','/staging/support-probe-evidence.json');console.log(JSON.stringify(result));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(error=>{console.error(JSON.stringify({status:'STAGING_SUPPORT_STOPPED',phase,reason:/^STAGING_[A-Z_]+$/.test(error.message??'')?error.message:'VALIDATION_OR_API_FAILURE'}));process.exitCode=1;});
