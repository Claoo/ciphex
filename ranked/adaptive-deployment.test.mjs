import test from 'node:test';
import assert from 'node:assert/strict';
import {ADAPTIVE,selectMode,publicModes} from './public/profiles.mjs';
import {topologyCatalog} from './public/topology-catalog.mjs';
import {verifyDeployment,pinDeployment,resolveDeployment,validateDeployment,adaptiveLibraries,deploymentSelection,selectDeployment,createDeploymentRoom,publicDeployment} from './adaptive-deployment.mjs';
import {boardFor,economyFor} from './public/openings.mjs';
import {creationCallV8} from './provision.mjs';
const a=n=>'0x'+String(n).padStart(40,'0'),h='0x'+'12'.repeat(32);
const manifest={schema:1,rulesetId:ADAPTIVE,deploymentId:'local-a',chainId:31337,topologyHash:topologyCatalog.hash,factory:a(1),model:a(2),keeper:a(3),token:a(4),backing:a(5),checkout:a(6),codeHashes:{factory:h,model:h,checkout:h}};
const io={chainId:async()=>31337,factory:async()=>({model:a(2),keeper:a(3)}),model:async()=>({rulesetId:ADAPTIVE,keeper:a(3),token:a(4)}),checkout:async()=>({keeper:a(3),backing:a(5),wrapper:a(4)}),codeHash:async()=>h};
test('adaptive routing pins immutable historical deployment, never newest global v9',async()=>{
 const first=await verifyDeployment(manifest,io),second={...first,deploymentId:'local-b'};
 const config=pinDeployment({version:9,humans:1,npcs:7,...selectMode(8)},first);
 assert.equal(resolveDeployment(config,[first,second]).deploymentId,'local-a');
 assert.equal(resolveDeployment({version:9,humans:1,npcs:7,rounds:30},[first]),null);
 assert.throws(()=>resolveDeployment({...config,topologyHash:'wrong'},[first]));
 assert.throws(()=>resolveDeployment(config,[second]));
});
test('wrong chain, runtime code or factory/model identity blocks adaptive admission',async()=>{
 assert.throws(()=>validateDeployment(manifest,11155111),/chain differs/);
 assert.throws(()=>validateDeployment({...manifest,chainId:1},1),/unsupported/);
 await assert.rejects(verifyDeployment(manifest,{...io,codeHash:async()=> '0x'+'00'.repeat(32)}),/code differs/);
 await assert.rejects(verifyDeployment(manifest,{...io,factory:async()=>({model:a(7),keeper:a(3)})}),/identity differs/);
});
const online={...manifest,deploymentId:'sepolia-a',chainId:11155111,bundleHash:'12'.repeat(32),
 libraries:Object.fromEntries(adaptiveLibraries.map((name,i)=>[name,a(i+10)])),
 codeHashes:{...manifest.codeHashes,...Object.fromEntries(adaptiveLibraries.map(name=>[name,h]))}};
const onlineIo={...io,chainId:async()=>11155111,verifyArtifacts:async()=>{},
 initialReserveFor:async(_address,n,rounds)=>(rounds<=25?15:rounds<=40?20:25)+(n>=6?5:0)};
test('Sepolia verifies deployment provenance, linked libraries, ruleset and every public reserve profile',async()=>{
 const calls=[];
 const verified=await verifyDeployment(online,{...onlineIo,initialReserveFor:async(...args)=>{calls.push(args);return onlineIo.initialReserveFor(...args);}});
 assert.equal(verified.verified,true);assert.equal(calls.length,21);
 await assert.rejects(verifyDeployment(online,{...onlineIo,model:async()=>({...await io.model(),rulesetId:'ranked-v9-legacy'})}),/identity differs/);
 await assert.rejects(verifyDeployment(online,{...onlineIo,verifyArtifacts:undefined}),/artifact verification/);
 await assert.rejects(verifyDeployment(online,{...onlineIo,verifyArtifacts:async()=>{throw Error('Candidate runtime differs');}}),/runtime differs/);
 await assert.rejects(verifyDeployment(online,{...onlineIo,initialReserveFor:async()=>20}),/reserve differs/);
 await assert.rejects(verifyDeployment(online,{...onlineIo,codeHash:async address=>address===online.libraries.TopologyCatalog?'0x'+'00'.repeat(32):h}),/library code differs/);
 const noLibrary=structuredClone(online);delete noLibrary.libraries.TopologyCatalog;
 assert.throws(()=>validateDeployment(noLibrary,11155111),/Missing adaptive library/);
});
test('production selection requires an explicit verified deployment and cannot use the local switch',async()=>{
 const deployment=await verifyDeployment(online,onlineIo);
 assert.throws(()=>deploymentSelection({CIPHEX_ADAPTIVE_MANIFEST:'/registry.json'}),/explicit/);
 assert.throws(()=>deploymentSelection({CIPHEX_ADAPTIVE_DEPLOYMENT:'id'}),/no registry/);
 assert.throws(()=>deploymentSelection({CIPHEX_ADAPTIVE_MANIFEST:'a',CIPHEX_LOCAL_ADAPTIVE_MANIFEST:'b'}),/one adaptive/);
 const selection=deploymentSelection({CIPHEX_ADAPTIVE_MANIFEST:'/registry.json',CIPHEX_ADAPTIVE_DEPLOYMENT:'sepolia-a'});
 assert.equal(selectDeployment([deployment,{...deployment,deploymentId:'later'}],selection),deployment);
 assert.throws(()=>selectDeployment([deployment],{id:'missing'}),/unavailable/);
 assert.throws(()=>selectDeployment([deployment],{localOnly:true}),/31337/);
 assert.throws(()=>selectDeployment([deployment,deployment],selection),/Duplicate/);
});
test('new adaptive rooms, factory call and quoted economy use the same pinned profile for all 21 modes',async()=>{
 const deployment=await verifyDeployment(online,onlineIo);
 for(let seats=2;seats<=8;seats++)for(const p of publicModes(seats)){
  const input={humans:1,npcs:seats-1,visibility:'private',funding:'maker',...selectMode(seats,p.mode)};
  const room=createDeploymentRoom(a(20),input,a(3),7,deployment);
  const chosen=resolveDeployment(room.config,[deployment]);
  assert.equal(chosen.factory,online.factory);assert.equal(chosen.checkout,online.checkout);
  assert.equal(room.config.deploymentId,'sepolia-a');assert.equal(room.config.rounds,p.rounds);
  const expectedReserve=(p.mode==='blitz'?15:p.mode==='standard'?20:25)+(seats>=6?5:0);
  const economy=economyFor(room.config);
  const model=publicDeployment(deployment).profiles.find(x=>x.seats===seats&&x.mode===p.mode);
  assert.equal(model.reserve,expectedReserve);assert.equal(economy.entry*1e6,model.entryMicros);
  const board=boardFor(room.config),readers=Array.from({length:seats},(_,i)=>a(i+40));
  const call=creationCallV8(room.config,'id',[a(20)],0,readers,a(99),board);
  assert.equal(call.method,'createV8');assert.equal(call.args.at(-2),p.rounds);assert.equal(call.mode,3);
 }
 assert.throws(()=>createDeploymentRoom(a(20),{humans:1,npcs:4,rounds:30,visibility:'public'},a(3),9,deployment),/requires the adaptive/);
 assert.throws(()=>createDeploymentRoom(a(20),{humans:1,npcs:7,visibility:'public',...selectMode(8),rounds:35},a(3),9,deployment),/Invalid rounds|differ/);
 assert.throws(()=>createDeploymentRoom(a(20),{humans:1,npcs:1,...selectMode(2),visibility:'public'},a(3),9,null),/not enabled/);
 const legacy=createDeploymentRoom(a(20),{humans:1,npcs:1,rounds:30,visibility:'public'},a(3),9,null);
 assert.equal(legacy.config.rulesetId,undefined);
});
