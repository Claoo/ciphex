// Transaction-free acceptance of the packaged production HTTP admission path.
// Run with --network=none and a disposable /tmp. No signer module is imported.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile,writeFile,mkdir,mkdtemp} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const sha=s=>createHash('sha256').update(s).digest('hex');
const fileHere=fileURLToPath(import.meta.url);
function exact(source,begin,end){const a=source.indexOf(begin),b=end?source.indexOf(end,a+begin.length):source.length;assert(a>=0&&b>a,'Production function boundary changed');return source.slice(a,b).trim().replace(/^export /,'');}

export async function probe({root=resolve(dirname(fileHere),'../..'),expectedLimit=10}={}){
 const load=p=>import(pathToFileURL(join(root,p)).href);
 const [{capacity,serialQueue,guardFor,slots},roomsModule,openings,profile,deployments,provision,{matchBudget}]=await Promise.all([
  load('arena/capacity.mjs'),load('ranked/rooms.mjs'),load('ranked/public/openings.mjs'),load('ranked/public/profiles.mjs'),load('ranked/adaptive-deployment.mjs'),load('ranked/provision.mjs'),load('ranked/admission.mjs')]);
 assert.equal(slots,expectedLimit,'Configured runtime capacity differs');
 let e;try{e=await load('node_modules/ethers/lib.esm/index.js');}catch(error){if(error.code!=='ERR_MODULE_NOT_FOUND')throw error;e=await import('ethers');}
 const paths=['ranked/server.mjs','arena/server.mjs','arena/capacity.mjs','ranked/admission.mjs','ranked/rooms.mjs','arena/treasury.mjs'];
 const sources=Object.fromEntries(await Promise.all(paths.map(async p=>[p,await readFile(join(root,p),'utf8')])));
 const source=sources['ranked/server.mjs'];
 const functions={
  registration:exact(source,'function registration(room){','export const entries='),
  sponsorPricing:exact(source,'function sponsorPricing(fresh){','async function roomBudget('),
  roomBudget:exact(source,'async function roomBudget(','async function admitPaidRooms('),
  admitPaidRooms:exact(source,'async function admitPaidRooms(','async function directoryApi('),
  directoryApi:exact(source,'async function directoryApi(','export async function start('),
  start:exact(source,'export async function start('),
  status:exact(sources['arena/server.mjs'],'async function status(){','await ranked.start('),
 };
 assert(/signerQueue\(provider,\{[^\n]*window:5\}/.test(sources['arena/treasury.mjs']),'Sender window changed; review separately');
 const folder=await mkdtemp(join(tmpdir(),'ciphex-capacity-probe-'));
 const address=n=>e.getAddress('0x'+n.toString(16).padStart(40,'0'));
 const actor=address(1),payer=address(2),checkout=address(3),token=address(4),backing=address(5);
 const deployment={schema:1,verified:true,deploymentId:'fixture-capacity-no-chain',chainId:11155111,rulesetId:profile.ADAPTIVE,factory:address(6),model:address(7),checkout,token,backing,keeper:payer};
 const entries=[],tables=new Map(),storage=new Map(),intervals=[],writes=[],workerCalls=[];
 let handler,workersConstructing=0,maximumWorkersConstructing=0,roomSequence=0;
 const directory='/secrets/ranked-lobby.json',bankPath='/matches/treasury';
 const fixtureRoom=(funding='sponsor')=>{
  const seats=2+(roomSequence%7),room=deployments.createDeploymentRoom(actor,{humans:1,npcs:seats-1,visibility:'public',funding,...profile.selectMode(seats)},payer,9,deployment);
  room.id='ranked-'+(++roomSequence).toString(16).padStart(24,'0');room.config.seed=42;return room;
 };
 const initialRooms=Array.from({length:expectedLimit+1},()=>fixtureRoom());
 const readRecord=async(path,fallback=null)=>structuredClone(storage.has(path)?storage.get(path):fallback);
 const writeRecord=async(path,value)=>{
  assert.equal(path,directory,'Unexpected fixture write');const copy=structuredClone(value);storage.set(path,copy);
  await writeFile(join(folder,'ranked-lobby.json'),JSON.stringify(copy,null,2));writes.push({path,rooms:copy.length});
 };
 storage.set(directory,structuredClone(initialRooms));storage.set(bankPath+'/transactions.json',{receipts:[],pending:null});
 const provider={getFeeData:async()=>({gasPrice:1n,maxFeePerGas:3n,maxPriorityFeePerGas:1n}),getBalance:async()=>10n**24n};
 const context=vm.createContext({assert,Error,URL,console,Date,JSON,Promise,Map,Set,Number,String,BigInt,Uint8Array,structuredClone,
  ...roomsModule,...openings,...provision,e,ADAPTIVE:profile.ADAPTIVE,matchBudget,capacity,
  provider,payer,mock:backing,wrap:token,enabled:true,bankPath,readRecord,writeRecord,
  treasuryBalance:async()=>1e9,pricing:null,rooms:initialRooms,entries,tables,retired:new Set(),directory,
  ranked:{entries},logins:new Map([['fixture-login',{address:actor,expires:Date.now()+3600000}]]),challenges:new Map(),
  maintainers:new Set(),organizers:new Set([actor]),v8Contracts:null,v9Contracts:null,currentAdaptive:deployment,
  configuredV8:false,configuredV9:false,manifests:{7:'/secrets/ranked-v7-deployment.json'},
  creditReceiver:()=>null,credits:null,fhe:{stats:()=>({source:'isolated-capacity-fixture'})},
  adaptiveFor:config=>deployments.resolveDeployment(config,[deployment]),publicDeployment:deployments.publicDeployment,
  verify:(body,who,op)=>{assert.equal(who,actor);assert.equal(op,'start');assert.equal(body.key,'fixture-auth-bypass-no-signature');},
  challenge:()=>{throw Error('Authentication is outside this probe');},
  at:(name,target)=>{assert(['GameFactoryV9','MatchCheckoutV8'].includes(name));assert([deployment.factory,checkout].includes(target));return {createV8:{estimateGas:async()=>250000n},orders:async()=>({payer:actor,settled:false})};},
  makeTable:async entry=>{
   workersConstructing++;maximumWorkersConstructing=Math.max(maximumWorkersConstructing,workersConstructing);
   await new Promise(r=>setTimeout(r,3));workersConstructing--;workerCalls.push(entry.id);
   return {resume:async()=>{},paymentPending:()=>false,summary:()=>({id:entry.id,users:entry.users,config:entry.config,stage:entry.completed?'complete':'input'})};
  },
  setInterval:fn=>{intervals.push(fn);return {unref(){}};},setTimeout:()=>({unref(){}}),
  createServer:fn=>{handler=fn;return {listen(port,host){assert.equal(port,8082);assert.equal(host,'0.0.0.0');}};},
  servePublic:async()=>{throw Error('Static routing is outside this probe');},
 });
 vm.runInContext(Object.values(functions).join('\n\n'),context,{filename:'packaged-production-admission.mjs'});
 const commands=serialQueue();await context.start(()=>{throw Error('Signing is forbidden');},context.status,commands);
 assert.equal(typeof handler,'function');assert.equal(intervals.length,1);
 const api=async body=>{
  const request={url:'/api',method:'POST',headers:{host:'127.0.0.1:18869',origin:'http://127.0.0.1:18869','x-ranked':'1'},async *[Symbol.asyncIterator](){yield JSON.stringify({login:'fixture-login',...body});}};
  let code=200,text;
  const response={headersSent:false,setHeader(){},writeHead(c){code=c;return this;},end(s){text=s;this.headersSent=true;return this;},destroy(){throw Error('Unexpected stream destruction');}};
  await handler(request,response);assert.equal(code,200,'Production handler rejected fixture');assert(text!==undefined);return JSON.parse(text);
 };
 const first=await api({op:'list'});assert.deepEqual(first.capacity,{limit:expectedLimit,active:0});assert.equal(first.free,expectedLimit);
 const starts=await Promise.all(initialRooms.map(r=>api({op:'start',id:r.id,revision:0,gas:'1000000000000',key:'fixture-auth-bypass-no-signature'})));
 const admitted=starts.filter(x=>x.id),rejected=starts.filter(x=>x.error);
 assert.equal(admitted.length,expectedLimit);assert.equal(rejected.length,1);assert.equal(rejected[0].error,'All match slots are in use.');
 assert.equal(entries.length,expectedLimit);assert.equal(maximumWorkersConstructing,1,'Production admission was not serialized');
 const full=await api({op:'list'});assert.deepEqual(full.capacity,{limit:expectedLimit,active:expectedLimit});assert.equal(full.free,0);
 const waiting=context.rooms.find(r=>r.state==='waiting');assert(waiting);
 const quote=await api({op:'quote',id:waiting.id,revision:0});assert.equal(quote.error,'All match slots are in use.');
 // Receipt identity and FHE are intentionally fixture inputs. Exercise the exact
 // paid-room activation function and timer/command lock, without any real funds.
 waiting.config.funding='maker';waiting.state='paying';waiting.gasWei='1000';
 waiting.checkout={v8:true,to:checkout,hash:'0x'+'11'.repeat(32),orderKey:'0x'+'22'.repeat(32),confirmed:{hash:'fixture-confirmed-payment'}};
 intervals[0]();await commands(async()=>{});
 assert.equal(context.rooms.find(r=>r.id===waiting.id).state,'paying');assert.equal(entries.length,expectedLimit);
 const paidQueued={id:waiting.id,state:'paying',active:(await context.status()).active};
 entries[0].completed=true;intervals[0]();await commands(async()=>{});
 assert.equal(context.rooms.find(r=>r.id===waiting.id).state,'started');assert.equal(entries.length,expectedLimit+1);
 const afterCompletion=await api({op:'list'});assert.deepEqual(afterCompletion.capacity,{limit:expectedLimit,active:expectedLimit});assert.equal(afterCompletion.free,0);
 const heldBefore=(await context.status()).held;
 entries[1].retired=true;context.retired.add(entries[1].id);
 const retiredStatus=await context.status();assert.equal(retiredStatus.active,expectedLimit-1);assert.equal(retiredStatus.held,heldBefore);
 assert.throws(()=>guardFor(entries)({label:entries[1].id+':act 1',nonce:1,estimate:100000n,receipts:[]}),/retired/);
 const retiredListing=await api({op:'list'});assert(!retiredListing.games.some(g=>g.id===entries[1].id));
 const replacement=fixtureRoom();context.rooms.push(replacement);
 const replacementResult=await api({op:'start',id:replacement.id,revision:0,gas:'1000000000000',key:'fixture-auth-bypass-no-signature'});assert.equal(replacementResult.id,replacement.id);
 const final=await api({op:'list'});assert.equal(final.capacity.active,expectedLimit);assert.equal(final.free,0);
 return {status:'PASS',at:new Date().toISOString(),kind:'packaged-production-code-isolated-fixtures',harnessHash:sha(await readFile(fileHere,'utf8')),configuredLimit:slots,environmentLimit:process.env.CIPHEX_MAX_MATCHES??null,
  sourceHashes:Object.fromEntries(Object.entries(sources).map(([name,value])=>[name,sha(value)])),functionHashes:Object.fromEntries(Object.entries(functions).map(([name,value])=>[name,sha(value)])),
  concurrentRequests:starts.length,admitted:admitted.length,rejected:rejected.length,rejection:rejected[0].error,maximumConcurrentAdmissionWorkers:maximumWorkersConstructing,
  fullCapacity:full.capacity,fullFree:full.free,eleventhQuote:quote.error,paidQueued,paidAdmittedAfterCompletion:true,retiredLiabilityPreserved:true,retiredWorkerGuarded:true,replacementAdmitted:true,
  finalCapacity:final.capacity,senderWindow:5,senderWindowEvidence:'Static assertion on packaged treasury source; signer never invoked.',
  fixtureStorage:folder,lobbyWrites:writes.length,workerStubCalls:workerCalls.length,networkRequests:0,signerInvocations:0,
  substitutions:['synthetic authenticated actor; signature verification deliberately bypassed','verified deployment supplied as a fixture; on-chain startup validation is outside this probe','fixed RPC fees/balance and contract estimate/order responses','preconfirmed synthetic checkout receipt','worker construction/resume stub; no contracts, transactions, FHE or NPC execution','disposable fixture persistence; HTTP handler invoked in memory, no listener'],
  claims:[`Production HTTP dispatcher and admission serialization accept ${expectedLimit} and reject request ${expectedLimit+1} with the configured limit.`,`Production paid-room activation queues at ${expectedLimit} and admits after a slot is released.`,'Retiring an unsettled entry frees a slot, preserves its financial hold and blocks signing.'],
  notProven:['Ten concurrent real FHE games or RPC/VM throughput.','Real wallet authentication, paid receipt verification, settlement or gas consumption.','Sustained play through the configured round limit.']};
}
if(process.argv[1]&&resolve(process.argv[1])===fileHere){
 const out=process.argv.find(a=>a.startsWith('--out='))?.slice(6)??'artifacts/release-candidate/adaptive-capacity/probe.json';
 let report;try{report=await probe({root:process.env.CIPHEX_PROBE_ROOT||undefined,expectedLimit:Number(process.env.CIPHEX_EXPECT_LIMIT??10)});}catch(error){report={status:'FAIL',at:new Date().toISOString(),error:error.stack};process.exitCode=1;}
 await mkdir(dirname(resolve(out)),{recursive:true});await writeFile(out,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
}
