import test from 'node:test';
import assert from 'node:assert/strict';
import {boardFor} from '../../ranked/public/openings.mjs';
import {graphicModel} from './board.mjs';
import {operationPlan,idleFleetMarkup} from './world-effects.mjs';
import {curvePoint} from '../board-probe/combat-lab/hangar-motion.mjs';
import {sceneMarkup} from '../board-probe/combat-lab/battle-view.mjs';
import {replayFragmentEvents} from './replay-effects.mjs';
test('Real-map capital defence sorties remain outside the complete board, for every map',()=>{
 for(let n=2;n<=8;n++){
  const map=boardFor({version:9,humans:1,npcs:n-1,rounds:30,seed:42});
  for(let seat=0;seat<n;seat++){
   const target=map.homes[seat],sources=map.links[target].filter(id=>id>=0),owners=map.initial.slice();for(const id of sources)owners[id]=(seat+1)%n;
   const model=graphicModel(map,owners),plan=operationPlan(model,{seat:(seat+1)%n,kind:1,target,sources,result:1});
   assert.equal(plan.routes.length,sources.length*2);
   for(const r of plan.routes)for(let k=0;k<=20;k++){const point=curvePoint(r.points,k/20),{p,out,edge}=r.plane;assert.ok((point.x-p.x)*out.x+(point.y-p.y)*out.y>edge+35);}
  }
 }
});
test('Detailed combat layer supports neutrals; private totals never affect lanes, hits or ship count',()=>{
 const map=boardFor({version:9,humans:1,npcs:1,rounds:20,seed:42}),model=graphicModel(map,map.initial),source=map.homes[0],target=map.links[source].find(id=>id>=0),move={seat:0,kind:1,target,sources:[source],result:1};
 const a=operationPlan(model,{...move,amount:1}),b=operationPlan(model,{...move,amount:99});assert.deepEqual(a.combat,b.combat);assert.deepEqual(a.routes,b.routes);
 const svg=sceneMarkup(a.view,{uid:'test',types:[0,1,2,3,4,5,6,7,6],effectsOnly:true});
 assert.equal((svg.match(/data-attacker=/g)??[]).length,3);assert.equal((svg.match(/data-defender=/g)??[]).length,2);assert.ok(!/NaN|undefined/.test(svg));assert.ok(!svg.includes('data-fleet-value'));
 assert.equal((idleFleetMarkup(model).match(/data-ship-hull/g)??[]).length,map.n*2);
});
test('Observer fragment windows use authorized actor masks; public/unknown/seek remain silent',()=>{
 const map=boardFor({version:9,humans:1,npcs:1,rounds:20,seed:42});
 const f=(types,move)=>({owners:map.initial,alive:3,views:[{types,balances:{},found:{},reserve:1},null],move});
 const game={id:'fx',complete:true,frames:[f(0,null),f(1025,{seat:0,kind:1,target:0,result:3})]};
 assert.deepEqual(replayFragmentEvents(game,map,0,1,map.n,{fragments:true}).map(e=>[e.family,e.gained,e.seat]),[['U',1,0],['K',1,0]]);
 assert.deepEqual(replayFragmentEvents(game,map,0,1,-1,{fragments:true}),[]);
 assert.deepEqual(replayFragmentEvents(game,map,1,0,map.n,{fragments:true}),[]);
 assert.deepEqual(replayFragmentEvents({...game,complete:false},map,0,1,map.n,{fragments:true}),[]);
});
