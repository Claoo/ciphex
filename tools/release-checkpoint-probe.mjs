// Disposable synthetic checkpoint compatibility only. Never mount production data.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile,readdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {request} from 'node:http';
import {createHash} from 'node:crypto';
const phase=process.argv[2];
assert(['old-before','candidate','old-after'].includes(phase));
const {boardFor}=await import('/runner/ranked/public/openings.mjs');
const root='/secrets',maker='0x'+'1'.repeat(40),stamp=1700000000000;
const write=async(p,x)=>writeFile(p,JSON.stringify(x,null,2)+'\n');
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const fixtures=[];
for(const version of [7,8,9])for(const mode of ['complete','input']){
 const id=`ranked-probe-v${version}-${mode}`,config={version,humans:1,npcs:1,rounds:15,seed:42,funding:'players',visibility:'public'};
 fixtures.push({id,config,mode});
}
if(phase==='old-before'){
 await mkdir('/matches/treasury',{recursive:true});
 await write('/matches/treasury/transactions.json',{receipts:[],pending:null,queued:[]});
 await write(root+'/ranked-lobby.json',fixtures.map(({id,config})=>({id,config,maker,state:'started',revision:2,created:stamp,gasWei:'1000000',seats:[{address:maker,code:'synthetic-code',invite:null}]})));
 for(const {id,config,mode} of fixtures){
  const m=boardFor(config),owners=m.initial,balances=owners.map(o=>o<2?10:1),fragments=owners.map(()=>0);
  const views=[0,1].map(seat=>({balances:balances.map((v,i)=>owners[i]===seat?v:null),fragments:fragments.map((v,i)=>owners[i]===seat?v:null),reserve:10,types:0,known:0,paid:0}));
  const frames=[{step:0,alive:3,slot:0,ended:false,winner:2,owners,move:null,views,at:stamp,observer:{balances,fragments}}];
  if(mode==='complete')frames.push({...frames[0],step:1,slot:2,ended:true,winner:2,at:stamp+1000,move:{seat:0,kind:0,target:0,sources:[],result:1}});
  await mkdir(root+'/'+id,{recursive:true});
  await write(root+'/'+id+'/state.json',{since:stamp,changed:stamp+1000,stage:mode,keys:[1,2,3].map(n=>'0x'+n.toString(16).padStart(64,'0')),npcMemory:[{}],frames,match:'0x'+'2'.repeat(40),addresses:{},accounts:[],history:[],pending:null,...(mode==='complete'?{settlement:{payouts:[{paid:0,prize:0},{paid:0,prize:0}],sponsor:{paid:0}}}:{})});
 }
}
if(phase==='candidate'){
 const {reconstructObserver}=await import('/runner/ranked/replay-archive.mjs');
 for(const f of fixtures.filter(f=>f.mode==='complete')){
  const path=root+'/'+f.id+'/state.json',s=await read(path);
  const observers=reconstructObserver(boardFor(f.config),s.frames,s.frames.at(-1).observer,{version:f.config.version});
  s.frames.forEach((v,i)=>v.observer=observers[i]);s.replaySchema=2;
  await write(path,s);
 }
 await write('/matches/support-reports.json',{schema:1,reports:[]});
}
async function digestTree(dir){const out={};for(const e of await readdir(dir,{withFileTypes:true})){const p=dir+'/'+e.name;if(e.isDirectory())Object.assign(out,await digestTree(p));else out[p]=createHash('sha256').update(await readFile(p)).digest('hex');}return out;}
const before={...await digestTree('/secrets'),...await digestTree('/matches')};
const server=spawn(process.execPath,['../arena/server.mjs'],{cwd:'/runner/ranked',stdio:['ignore','pipe','pipe']});
let logs='';for(const s of [server.stdout,server.stderr])s.on('data',b=>logs=(logs+b).slice(-5000));
function send(body){return new Promise((resolve,reject)=>{
 const r=request('http://127.0.0.1:8082/api',{method:'POST',headers:{Host:'127.0.0.1:18869',Origin:'http://127.0.0.1:18869','X-Ranked':'1','Content-Type':'application/json'},timeout:3000},res=>{let b='';res.on('data',x=>b+=x);res.on('end',()=>{try{assert.equal(res.statusCode,200);resolve(JSON.parse(b));}catch(e){reject(e);}});});
 r.on('error',reject);r.on('timeout',()=>r.destroy(Error('timeout')));r.end(JSON.stringify(body));
});}
try{
 let list;
 for(let i=0;i<80;i++){if(server.exitCode!==null)throw Error('Boot failed: '+logs);try{list=await send({op:'list',scope:'jury'});if(list.games)break;}catch{}await new Promise(r=>setTimeout(r,250));}
 assert.equal(list?.games?.length,6,'Six synthetic tables must resume: '+logs);
 const publicChecks=[];
 for(const f of fixtures){
  const dto=await send({op:'view',id:f.id});assert(!dto.error,JSON.stringify(dto));assert.equal(dto.config.version,f.config.version);assert.equal(dto.stage,f.mode);
  assert.equal(dto.canAct,false);assert.equal(dto.seat,-1);
  assert(!('keys' in dto)&&!('npcMemory' in dto));
  if(f.mode==='input')for(const frame of dto.frames)assert(!frame.views&&!frame.observer&&!frame.private,'Live unauthenticated perspective leaked');
  else{assert.equal(dto.frames.length,2);assert.equal(dto.frames[1].observer.balances.length,boardFor(f.config).cells.length);}
  publicChecks.push({id:f.id,config:dto.config,stage:dto.stage,frames:dto.frames,finish:dto.finish?.winner??null,complete:dto.complete});
 }
 if(phase==='old-before')await write('/matches/probe-baseline.json',publicChecks);
 else assert.deepEqual(publicChecks,await read('/matches/probe-baseline.json'),'Public checkpoint facts changed');
 const after={...await digestTree('/secrets'),...await digestTree('/matches')};delete after['/matches/probe-baseline.json'];delete before['/matches/probe-baseline.json'];
 assert.deepEqual(after,before,'Boot/view rewrote persisted checkpoint data');
 console.log(JSON.stringify({status:'PASS',phase,synthetic:true,versions:[7,8,9],completed:3,waitingHuman:3,publicPrivacy:true,persistedDataUnchanged:true,network:'none',actualChainTransactions:false}));
}finally{server.kill('SIGTERM');await new Promise(resolve=>{if(server.exitCode!==null)return resolve();server.once('exit',resolve);setTimeout(()=>{server.kill('SIGKILL');resolve();},2000).unref();});}
