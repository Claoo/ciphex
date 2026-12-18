import test from 'node:test';
import assert from 'node:assert/strict';
import {defence,layout,validate} from '../../ranked/public/rules.mjs';
import {topology,deriveScene,fragmentChange} from '../../ranked/public/presentation/geometry.mjs';
import {Timeline} from '../../ranked/public/presentation/timeline.mjs';
import {manifest} from '../../ranked/public/presentation/manifest.mjs';
import {sector,initialSnapshot,resolveFixture} from './fixtures.mjs';

test('Seven-cell sector: unique geometry and all 128 ownership configurations match the game',()=>{
 assert.equal(sector.vertices.length,24);assert.equal(sector.edges.filter(e=>e.cells.length===1).length,18);
 for(let bits=0;bits<128;bits++){
  const owners=sector.cells.map((_,i)=>(bits>>i)&1),scene=deriveScene(sector,{owners});
  assert.equal(new Set(scene.turrets.map(t=>t.id)).size,scene.turrets.length);
  for(const cell of scene.cells)assert.equal(cell.nodes.length,defence(sector,owners,cell.id));
 }
});
test('Shared vertex has one turret and contributes to three systems',()=>{
 const scene=deriveScene(sector,{owners:Array(7).fill(0)}),turret=scene.turrets.find(v=>v.key==='1,-1');
 assert.equal(turret.cells.length,3);
 assert.equal(scene.turrets.filter(t=>t.key===turret.key).length,1);
 assert.ok(turret.cells.every(id=>scene.cells[id].nodes.includes(turret.id)));
});
test('All seven production maps preserve Defence for initial, uniform and 16 seeded ownership states',()=>{
 let comparisons=0,seed=312;
 for(let players=2;players<=8;players++){
  const live=layout(players),map=topology(live.cells);
  const variants=[live.initial,live.cells.map(()=>0)];
  for(let n=0;n<16;n++)variants.push(live.cells.map(()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%(players+1);}));
  for(const owners of variants){const scene=deriveScene(map,{owners});for(const c of scene.cells){assert.equal(c.nodes.length,defence(live,owners,c.id));comparisons++;}}
 }
 assert.equal(comparisons,7668);
});
test('Fixture uses legal sources and Defence 2; result is applied only on explicit resolution',()=>{
 const snapshot=initialSnapshot();assert.equal(defence(sector,snapshot.owners,0),2);
 assert.doesNotThrow(()=>validate({...sector,n:2},snapshot.owners,0,{balances:Array(7).fill(10)},
  {kind:1,target:0,parts:snapshot.order.sources.map(id=>[id,1])}));
 assert.equal(resolveFixture(snapshot,'success'),snapshot);
 const active={...snapshot,order:{...snapshot.order,phase:'active'}};
 assert.equal(resolveFixture(active,'success').owners[0],0);
 assert.equal(resolveFixture(active,'failure').owners[0],1);
 assert.equal(active.owners[0],1);
});
test('Bit identities are preserved on equal-count fragment changes and loss',()=>{
 assert.deepEqual(fragmentChange(3,7),{gained:4,lost:0});
 assert.deepEqual(fragmentChange(3,6),{gained:4,lost:1});
 assert.deepEqual(fragmentChange(7,3),{gained:0,lost:4});
 assert.deepEqual(fragmentChange(6,6),{gained:0,lost:0});
});
test('Timeline pauses visual time without consuming time during pause',()=>{
 let now=0;const timeline=new Timeline(()=>now);now=1000;assert.equal(timeline.time,1);
 timeline.pause();now=5000;assert.equal(timeline.time,1);timeline.resume();now=5500;assert.equal(timeline.time,1.5);
});
test('Every shipped asset and part resolves to a validated CDTD anchor',()=>{
 assert.equal(manifest.schema,2);assert.equal(manifest.validation.records,60);assert.equal(manifest.validation.relations,99);
 assert.equal(manifest.anchors['map:gemini'],'100');assert.equal(manifest.anchors['ruleset:ranked-v9-adaptive-1'],'108');
 assert.deepEqual(manifest.assets['asset:fragment/K'].bits,[0,1,2,3,4,5]);assert.deepEqual(manifest.assets['asset:fragment/X'].bits,[6,7,8,9]);
 for(const [id,asset] of Object.entries(manifest.assets)){
  assert.ok(manifest.anchors[id]);for(const part of asset.parts??[])assert.ok(manifest.anchors[part]);
 }
 assert.equal(new Set(Object.values(manifest.anchors)).size,Object.keys(manifest.anchors).length);
});
