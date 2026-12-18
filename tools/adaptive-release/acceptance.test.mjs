import test from 'node:test';
import assert from 'node:assert/strict';
import {cases,pin,privacy,nextOrder,numericHistory} from './acceptance-model.mjs';
import {actorJournal} from './actor-journal.mjs';
import {boardFor} from '../../ranked/public/openings.mjs';
import {validate} from '../../ranked/public/rules.mjs';
import {projectReplay} from '../../ranked/public/replay.mjs';
import {topologyCatalog} from '../../ranked/public/topology-catalog.mjs';
import {sha} from './model.mjs';
const addr=n=>'0x'+String(n).padStart(40,'0');
function history(){
 const config={version:9,rulesetId:'ranked-v9-adaptive-1',humans:2,npcs:0,rounds:20,mode:'blitz',seed:42},map=boardFor(config),home=map.homes[0],target=map.links[home].find(i=>i>=0&&map.initial[i]===2);
 const owners=map.initial.slice(),balances=map.cells.map((_,i)=>owners[i]<2?10:1),frames=[];
 function frame(step,move,reserve){frames.push({step,move,owners:owners.slice(),alive:3,slot:step,observer:{balances:balances.slice(),fragments:balances.map(()=>1024)},views:[0,1].map(seat=>({balances:Object.fromEntries(balances.flatMap((v,i)=>owners[i]===seat?[[i,v]]:[])),found:step&&seat===0?{[target]:1024}:{},types:step&&seat===0?1024:0,reserve:seat===0?reserve:15}))});}
 frame(0,null,15);owners[target]=0;balances[home]-=9;balances[target]+=9;frame(1,{seat:0,kind:1,target,result:3,sources:[home]},15);
 balances[home]+=1;frame(2,{seat:0,kind:3,target:home,result:1,sources:[255]},14);
 balances[target]-=1;balances[home]+=1;frame(3,{seat:0,kind:2,target:home,result:1,sources:[target]},14);
 return {map,game:{id:'fixture',config,complete:true,frames},orders:[{step:0,seat:0,kind:1,target,parts:[[home,9]]},{step:1,seat:0,kind:3,target:home,parts:[[255,1]]},{step:2,seat:0,kind:2,target:home,parts:[[target,1]]}]};
}
test('pins effective per-map topology and rejects legacy or wrong rounds',()=>{const t=topologyCatalog.topologies[0],manifest={deploymentId:'adaptive-test',topologyHash:topologyCatalog.hash};const v={config:{deploymentId:manifest.deploymentId,rulesetId:'ranked-v9-adaptive-1',rounds:20,mode:'blitz',humans:2,npcs:0,topologyId:t.id,topologyRevision:t.revision,topologyHash:t.hash}};pin(v,manifest,cases.gemini);for(const patch of [{rounds:15},{rulesetId:'ranked-v9-legacy'},{topologyHash:manifest.topologyHash}])assert.throws(()=>pin({config:{...v.config,...patch}},manifest,cases.gemini));});
test('live privacy rejects observers, other views and private public amounts',()=>{privacy({complete:false,frames:[{move:null}]});for(const frame of [{observer:{}},{views:[]},{private:{}},{move:{amount:4}}])assert.throws(()=>privacy({complete:false,frames:[frame]}));});
test('encrypted test plan uses legal attack, reinforce and transfer then explicit withdrawal',()=>{const {map,game}=history();const own=i=>({...game.frames[i],private:game.frames[i].views[0]});assert.equal(nextOrder(map,own(0),0,[],validate).kind,1);assert.equal(nextOrder(map,own(1),0,[1],validate).kind,3);assert.equal(nextOrder(map,own(2),0,[1,3],validate).kind,2);assert.equal(nextOrder(map,own(3),0,[1,2,3],validate).kind,4);assert.equal(nextOrder(map,own(0),1,[],validate).kind,0);});
test('numeric replay compares all cells/perspectives and actual funded unit arithmetic',()=>{const f=history(),report=numericHistory(f.game,f.map,f.orders,projectReplay);assert.deepEqual(report.encryptedKinds,[1,2,3]);assert(report.comparisons>100);const bad=structuredClone(f.game);bad.frames[2].observer.balances[f.orders[1].target]++;assert.throws(()=>numericHistory(bad,f.map,f.orders,projectReplay),/Target balance/);const wrongProjection=(...args)=>({...projectReplay(...args),units:[]});assert.throws(()=>numericHistory(f.game,f.map,f.orders,wrongProjection));});
function actorFixture(){
 const encode=v=>JSON.stringify(v,(_,x)=>typeof x==='bigint'?{bigint:String(x)}:x),decode=s=>JSON.parse(s,(_,x)=>x?.bigint?BigInt(x.bigint):x),hash=s=>'0x'+sha(s);let signs=0,saves=0,broadcasts=0,nonce=0,persisted=false,timeout=false;const known=new Map(),receipts=new Map();
 const state={transactions:{}},actor={address:addr(1),signTransaction:async tx=>{signs++;return encode({...tx,from:addr(1)});}},e={keccak256:hash,Transaction:{from:raw=>({...decode(raw),chainId:BigInt(decode(raw).chainId),hash:hash(raw)})}};
 const provider={getTransactionCount:async()=>nonce,getFeeData:async()=>({maxFeePerGas:2n,maxPriorityFeePerGas:1n}),estimateGas:async()=>100n,getBalance:async()=>10000n,getTransactionReceipt:async h=>receipts.get(h),getTransaction:async h=>known.get(h),broadcastTransaction:async raw=>{assert(persisted,'Broadcast before persisted bytes');broadcasts++;const h=hash(raw);known.set(h,{});},waitForTransaction:async h=>{if(timeout)throw Error('timeout');const r={status:1,from:actor.address};receipts.set(h,r);nonce++;return r;}};
 const caps={gasFeePerTransaction:300n,paymentValue:100n,totalCommitted:1000n,actorReserve:10n},save=async()=>{saves++;persisted=true;};
 return {state,actor,e,provider,caps,save,stats:()=>({signs,saves,broadcasts}),timeout:v=>{timeout=v;}};
}
test('actor journal persists before sending and resume does not sign/pay twice',async()=>{const f=actorFixture(),send=actorJournal(f),tx={to:addr(2),data:'0x1234',value:50n};const h=await send('checkout',tx);assert.equal(await send('checkout',tx),h);assert.equal(f.stats().signs,1);assert.equal(f.stats().broadcasts,1);});
test('actor broadcast timeout resumes exact signed bytes',async()=>{const f=actorFixture(),send=actorJournal(f),tx={to:addr(2),data:'0x1234',value:50n};f.timeout(true);await assert.rejects(send('checkout',tx),/timeout/);f.timeout(false);await send('checkout',tx);assert.equal(f.stats().signs,1);assert.equal(f.stats().broadcasts,1);});
test('actor recipient mismatch or lowered budget never reuses payment under different intent',async()=>{const f=actorFixture(),send=actorJournal(f),tx={to:addr(2),data:'0x1234',value:50n};await send('checkout',tx);await assert.rejects(send('checkout',{...tx,to:addr(3)}));f.caps.totalCommitted=200n;await assert.rejects(send('checkout',tx),/TOTAL_CAP/);assert.equal(f.stats().signs,1);});
