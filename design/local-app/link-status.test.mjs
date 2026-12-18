import test from 'node:test';
import assert from 'node:assert/strict';
import {disconnectedSystems,noLinkMarkers,capitalBoundaries,capitalOutlineMarkup} from './link-status.mjs';
import {collectionEvents,fragmentSvg} from './fragments.mjs';
import {replayFragmentEvents} from './replay-effects.mjs';
import {boardFor} from '../../ranked/public/openings.mjs';
import {graphicModel} from './board.mjs';
import {defence,linkedSystems} from '../../ranked/public/rules.mjs';
test('Capital outlines exclude interior edges and disconnected islands on every map',()=>{
 for(let n=2;n<=8;n++){
  const map=boardFor({version:9,humans:1,npcs:n-1,rounds:20,seed:42});
  const owners=map.initial.slice(),home=map.homes[0],bridge=map.links[home].find(id=>id>=0&&!map.homes.includes(id));
  owners[bridge]=0;
  const island=owners.findIndex((owner,id)=>owner===n&&id!==home&&!map.links[home].includes(id)&&!map.links[bridge].includes(id));
  assert.ok(island>=0);owners[island]=0;
  const model=graphicModel(map,owners),groups=capitalBoundaries(map,owners,model.map);
  for(const {seat,edges} of groups){
   const linked=linkedSystems(map,owners,seat),keys=new Set(edges.map(e=>e.key));
   for(const edge of model.map.edges)assert.equal(keys.has(edge.key),edge.cells.filter(id=>linked.has(id)).length===1);
   assert.equal(new Set(edges.map(e=>e.from)).size,edges.length);
   assert.deepEqual(new Set(edges.map(e=>e.from)),new Set(edges.map(e=>e.to)));
  }
  assert.ok(!groups[0].edges.some(e=>e.cells.includes(island)));
  assert.equal(groups[0].edges.length,10,'Two linked hexagons have ten perimeter edges');
  assert.doesNotMatch(capitalOutlineMarkup(model,owners),/NaN|Infinity/);
  owners[home]=n;
  assert.equal(capitalBoundaries(map,owners,model.map)[0].edges.length,0,'A captured capital has no connected perimeter');
 }
});
test('A severed public route marks owned systems without altering their fleet or defence rules',()=>{
 const map=boardFor({version:9,humans:1,npcs:1,rounds:20,seed:42}),home=map.homes[0];
 const bridge=map.links[home].find(id=>id>=0),tail=map.links[bridge].find(id=>id>=0&&id!==home&&!map.links[home].includes(id)&&!map.homes.includes(id));
 const before=map.initial.slice();before[bridge]=before[tail]=0;
 const after=before.slice();after[bridge]=1;
 assert.ok(!disconnectedSystems(map,before).has(tail));const noLink=disconnectedSystems(map,after);assert.ok(noLink.has(tail));assert.equal(after[tail],0);
 const model=graphicModel(map,after);assert.equal(model.scene.cells[tail].defence,defence(map,after,tail));assert.match(noLinkMarkers(model,noLink),/No link to capital/);
 assert.equal(disconnectedSystems({...map,linkedSupply:false},after).size,0);
});
test('Loss keeps exact empty slots and does not fabricate transitions from unknown data',()=>{
 assert.deepEqual(collectionEvents(null,{U:0,K:0,X:0}),[]);
 const events=collectionEvents({U:3,K:0,X:0},{U:6,K:0,X:0});assert.equal(events[0].kind,'loss');assert.equal(events[0].lost,1);assert.equal(events[1].gained,4);
 const svg=fragmentSvg('U',6,{lost:1,animate:true});assert.match(svg,/data-lost-piece="U1"/);assert.doesNotMatch(svg,/data-lost-piece="U2"/);assert.equal((svg.match(/class="piece present/g)??[]).length,2);
});
test('Authorized observers see victim losses as well as actor gains; public and missing views do not',()=>{
 const map=boardFor({version:9,humans:1,npcs:1,rounds:20,seed:42});
 const view=types=>({types,balances:{},found:{},reserve:1});
 const base={owners:map.initial,alive:3},game={complete:true,frames:[{...base,views:[view(7168),view(0)]},{...base,views:[view(3072),view(2)],move:{seat:1,kind:1,target:0,result:3}}]};
 const events=replayFragmentEvents(game,map,0,1,map.n,{fragments:true});assert.ok(events.some(e=>e.seat===0&&e.kind==='loss'&&e.lost===4));assert.ok(events.some(e=>e.seat===1&&e.gained===2));
 assert.deepEqual(replayFragmentEvents(game,map,0,1,-1,{fragments:true}),[]);
 game.frames[0].views[0]=null;assert.ok(!replayFragmentEvents(game,map,0,1,map.n,{fragments:true}).some(e=>e.seat===0));
});
