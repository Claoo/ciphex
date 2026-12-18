import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile as readSource} from 'node:fs/promises';
const source=await readSource(new URL('./fund.mjs',import.meta.url),'utf8');
const body=source.slice(source.indexOf('async function main(){'),source.lastIndexOf('main().catch'))+';main';
const sponsor='0x'+'1'.repeat(40),recipient='0x'+'2'.repeat(40),J='/matches/treasury/transactions.json';
const parseEther=s=>{const [a,b='']=s.split('.');return BigInt(a)*10n**18n+BigInt(b.padEnd(18,'0'));};
function fixture(options={}){
 const calls=[],files=new Map([['/staging/keeper','staging-key'],['/run/secrets/keeper','sponsor-key'],[J,JSON.stringify(options.journal??{receipts:[{preflight:{nonce:8}}],pending:null})]]);
 const receipt={from:sponsor,hash:'hash',status:1,blockNumber:100,gasUsed:21000n,fee:21000n};
 class Wallet{constructor(key){this.address=key==='staging-key'?recipient:sponsor;}async signTransaction(tx){calls.push('sign');return JSON.stringify({...tx,from:sponsor},(_,v)=>typeof v==='bigint'?String(v):v);}}
 class Provider{async getNetwork(){return {chainId:11155111n};}async getBalance(){return parseEther('1');}async estimateGas(){return options.estimate??21000n;}async getFeeData(){return {maxFeePerGas:options.fee??1n,maxPriorityFeePerGas:1n};}async getTransactionCount(){return options.nonce??9;}async getTransactionReceipt(hash){return hash===options.retry?{status:options.priorStatus??0,from:sponsor}:null;}async getTransaction(hash){return hash===options.retry?{from:sponsor,to:options.priorTo??recipient,value:parseEther('0.02'),chainId:11155111n}:{hash:'hash'};}async broadcastTransaction(){assert(JSON.parse(files.get(J)).pending,'persist must precede broadcast');calls.push('broadcast');}async waitForTransaction(){return options.timeout?null:receipt;}}
 const c={Wallet,Transaction:{from(raw){const t=JSON.parse(raw);return {...t,value:BigInt(t.value),chainId:BigInt(t.chainId)};}},JsonRpcProvider:Provider,parseEther,formatEther:String,keccak256:raw=>raw==='tampered'?'wrong':'hash',console:{log:()=>{}},process:{argv:['node','fund',...(options.dry?[]:['--apply'])],env:{CIPHEX_STAGING_EXCLUSIVE:'1'},exit:code=>{throw {exit:code};}},mkdir:async()=>{},chmod:async()=>{},open:async()=>{throw Error('not initializing in tests');},readFile:async p=>{if(!files.has(p))throw Error('missing');return files.get(p);},writeFile:async(p,b)=>{calls.push('write');files.set(p,b);},rename:async(a,b)=>{calls.push('persist');files.set(b,files.get(a));files.delete(a);}};
 if(options.retry)c.process.argv.push('--retry-reverted='+options.retry);
 if(options.fundingId)c.process.argv.push('--funding-id='+options.fundingId);
 if(options.amount)c.process.argv.push('--amount='+options.amount);
 const main=vm.runInNewContext(body,c);return {calls,files,run:async()=>{try{return await main();}catch(e){if(e.exit===0)return;throw e;}}};
}
test('dry-run does not sign, write journal or broadcast',async()=>{const f=fixture({dry:true});await f.run();assert.deepEqual(f.calls,[]);});
test('successful funding persists pending before broadcast and receipt after',async()=>{const f=fixture();await f.run();assert(f.calls.indexOf('persist')<f.calls.indexOf('broadcast'));const j=JSON.parse(f.files.get(J));assert.equal(j.pending,null);assert.equal(j.receipts.at(-1).hash,'hash');});
test('recorded funding never signs again',async()=>{const f=fixture({journal:{receipts:[{label:'staging-fund:'+recipient+':v1',status:1,hash:'hash'}],pending:null}});await f.run();assert.deepEqual(f.calls,[]);});
test('timeout preserves pending and retry does not sign a second transfer',async()=>{const a=fixture({timeout:true});await assert.rejects(a.run(),/Pending receipt/);const journal=JSON.parse(a.files.get(J));assert(journal.pending);const b=fixture({journal});await b.run();assert(!b.calls.includes('sign'));assert(b.calls.includes('broadcast'));});
test('unexpected remote nonce and excessive fee fail before signing',async()=>{for(const opts of [{nonce:10},{fee:parseEther('0.001')}]){const f=fixture(opts);await assert.rejects(f.run());assert(!f.calls.includes('sign'));}});
test('raw hash, recipient and sender mismatches never broadcast',async()=>{
 const a=fixture({timeout:true});await assert.rejects(a.run());const original=JSON.parse(a.files.get(J));
 for(const change of [p=>p.raw='tampered',p=>{const t=JSON.parse(p.raw);t.to=sponsor;p.raw=JSON.stringify(t);},p=>{const t=JSON.parse(p.raw);t.from=recipient;p.raw=JSON.stringify(t);},p=>{p.preflight.nonce=99;}]){
  const j=structuredClone(original);change(j.pending);const f=fixture({journal:j});await assert.rejects(f.run());assert(!f.calls.includes('broadcast'));
 }
});
test('new-account estimate above old 26000 cap is respected with 25 percent margin',async()=>{const f=fixture({estimate:207391n});await f.run();const j=JSON.parse(f.files.get(J));assert.equal(j.receipts.at(-1).preflight.estimate,'207391');assert.equal(j.receipts.at(-1).preflight.limit,'259239');});
test('explicit confirmed revert retry preserves original and appends v2',async()=>{const hash='0x'+'a'.repeat(64),prior={label:'staging-fund:'+recipient+':v1',hash,status:0,preflight:{nonce:8}};const f=fixture({retry:hash,journal:{receipts:[prior],pending:null}});await f.run();const j=JSON.parse(f.files.get(J));assert.deepEqual(j.receipts[0],prior);assert.equal(j.receipts[1].label,'staging-fund:'+recipient+':v2');});
test('retry rejects chain success, wrong recipient, or missing original journal receipt',async()=>{const hash='0x'+'a'.repeat(64),prior={label:'staging-fund:'+recipient+':v1',hash,status:0,preflight:{nonce:8}};for(const opt of [{priorStatus:1},{priorTo:sponsor},{journal:{receipts:[],pending:null}}]){const f=fixture({retry:hash,journal:{receipts:[prior],pending:null},...opt});await assert.rejects(f.run());assert(!f.calls.includes('sign'));assert(!f.calls.includes('broadcast'));}});
test('explicit funding id permits bounded topup with deterministic independent label',async()=>{const id='release-tests-20261218',f=fixture({fundingId:id,amount:'0.10'});await f.run();const j=JSON.parse(f.files.get(J));assert.equal(j.receipts.at(-1).label,'staging-fund:'+recipient+':'+id);const second=fixture({fundingId:id,amount:'0.10',journal:j});await second.run();assert.deepEqual(second.calls,[]);});
test('topup id cannot bypass amount bounds or combine with reverted retry',async()=>{for(const opts of [{amount:'0.10'},{fundingId:'release-tests',amount:'0.21'},{fundingId:'release-tests',retry:'0x'+'a'.repeat(64)},{fundingId:'../bad'}]){const f=fixture(opts);await assert.rejects(f.run());assert.deepEqual(f.calls,[]);}});
