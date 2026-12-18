import assert from 'node:assert/strict';
import {topologyCatalog} from '../../ranked/public/topology-catalog.mjs';
export const cases=Object.freeze({gemini:{seats:2,mode:'blitz',rounds:20,reserve:15},crux:{seats:4,mode:'standard',rounds:35,reserve:20},octans:{seats:8,mode:'campaign',rounds:60,reserve:30}});
export function pin(view,manifest,p){
 assert.equal(view.config.rulesetId,'ranked-v9-adaptive-1');assert.equal(view.config.deploymentId,manifest.deploymentId);
 assert.equal(view.config.rounds,p.rounds);assert.equal(view.config.mode,p.mode);assert.equal(view.config.humans+view.config.npcs,p.seats);
 assert.equal(manifest.topologyHash,topologyCatalog.hash);const topology=topologyCatalog.topologies.find(t=>t.n===p.seats);assert.equal(view.config.topologyHash,topology.hash);assert.equal(view.config.topologyId,topology.id);assert.equal(view.config.topologyRevision,topology.revision);
 if(view.deployment){assert.equal(view.deployment.bundleHash,manifest.bundleHash);assert.equal(view.deployment.model.toLowerCase(),manifest.model.toLowerCase());}
}
export function privacy(game,seat=null){
 assert(!game.complete);
 for(const f of game.frames){assert(!f.views&&!f.observer,'Live omniscient data');assert(f.move?.amount===undefined,'Public private amount');if(seat===null)assert(!f.private,'Public private view');}
 if(seat!==null)assert.equal(game.seat,seat);
}
// All test guests pass until the wallet exercises all three encrypted commands.
// Then controlled wallet seats withdraw. Guests cannot withdraw and may pass to
// the round cap; this verifies completion, not sustained full-round combat load.
export function nextOrder(map,frame,seat,covered,validate){
 const done=[1,2,3].every(k=>covered.includes(k));if(done)return {kind:4,target:0,parts:[],amount:0};
 if(seat!==0)return {kind:0,target:0,parts:[],amount:0};
 const {owners,private:v}=frame,home=map.homes[0];
 let order;
 if(!covered.includes(1)){
  const target=map.links[home].find(i=>i>=0&&owners[i]===map.n);assert(target!==undefined,'No neutral opening target');
  order={kind:1,target,parts:[[home,9]]};
 }else if(!covered.includes(3))order={kind:3,target:home,parts:[[255,1]]};
 else{const source=map.links[home].find(i=>i>=0&&owners[i]===0&&v.balances[i]>1);assert(source!==undefined,'Attack did not produce transfer source');order={kind:2,target:home,parts:[[source,1]]};}
 return validate(map,owners,seat,v,order);
}
export function numericHistory(game,map,orders,projectReplay){
 assert(game.complete&&game.frames[0].move===null);let comparisons=0;
 const value=v=>Number.isSafeInteger(v)&&v>=0?v:null;
 for(let i=0;i<game.frames.length;i++)for(let seat=-1;seat<=map.n;seat++){
  const f=game.frames[i],v=seat===map.n?f.observer:f.views?.[seat];
  const p=projectReplay(game,map,i,{perspective:seat,filters:{units:true,neutralUnits:true,fragments:true}});
  assert.deepEqual(p.owners,f.owners);
  assert.deepEqual(p.units,map.cells.map((_,j)=>value(v?.balances?.[j])));
  assert.deepEqual(p.fragments,map.cells.map((_,j)=>value(seat===map.n?v?.fragments?.[j]:v?.found?.[j])));
  assert.equal(p.reserve,seat===map.n?null:value(v?.reserve));assert.equal(p.collectionTypes,value(v?.types));comparisons+=map.cells.length*2+2;
 }
 const covered=new Set();
 for(const order of orders){
  const index=game.frames.findIndex(f=>f.step===order.step+1),after=game.frames[index],before=game.frames[index-1];
  assert(after&&before&&after.move.kind===order.kind&&after.move.seat===order.seat,'Order confirmation differs');
  assert(after.move.result&1,'Encrypted command rejected');
  if(order.kind===1)assert(after.move.result&2,'Representative attack must capture');
  const amount=order.parts.reduce((n,[,v])=>n+v,0),b=before.observer.balances,a=after.observer.balances;
  for(const [source,n]of order.parts)if(source!==255)assert.equal(a[source],b[source]-n,'Source balance differs');
  assert.equal(a[order.target],b[order.target]+amount,'Target balance differs');
  const previous=before.views[order.seat].reserve,next=after.views[order.seat].reserve;
  assert.equal(next,previous-(order.kind===3?amount:0),'Reserve arithmetic differs');covered.add(order.kind);
 }
 assert.deepEqual([...covered].sort(),[1,2,3],'Missing encrypted command coverage');return {comparisons,encryptedKinds:[...covered].sort()};
}
