import test from 'node:test';
import assert from 'node:assert/strict';
import {simulate} from '../design/local-replay-lab/model.mjs';
import {reconstructObserver} from './replay-archive.mjs';
import {Replay,projectReplay} from './public/replay.mjs';
test('observer reconstruction matches every historical unit and fragment in seven full games',()=>{
 for(let n=2;n<=8;n++){
  const r=simulate({seats:n,rounds:40,seed:42}),last=r.frames.at(-1);
  const views=reconstructObserver(r.map,r.frames,{balances:last.troops,fragments:last.fragments});
  views.forEach((v,i)=>{assert.deepEqual(v.balances,r.frames[i].troops,`units n=${n} frame=${i}`);assert.deepEqual(v.fragments,r.frames[i].fragments,`fragments n=${n} frame=${i}`)});
 }
});
test('filters and perspective change while playing; speed and pause retain clock',()=>{
 const r=new Replay(80);r.play();r.advance(1.2);assert.equal(r.index,1);
 r.setSpeed(10);r.setFilter('fragments',true);r.setPerspective(2,2);assert.equal(r.index,1);assert(r.playing);
 r.advance(1.2);assert.equal(r.index,11);r.pause();r.advance(30);assert.equal(r.index,11);
 r.play();r.advance(100);assert.equal(r.index,80);assert(!r.playing);r.play();assert.equal(r.index,0);
});
test('collection hydration is not discovery and bit identities survive equal-count changes',()=>{
 const map={n:2,cells:[[],[],[]],homes:[0,1],links:[[2],[],[0]]};
 const game={id:'a',complete:true,config:{},frames:[
  {owners:[0,1,0],alive:3,views:[{types:3}]},
  {owners:[0,1,0],alive:3,views:[{types:6}],move:{kind:1,seat:0,target:2,result:3,sources:[0]}}
 ]};
 let p=projectReplay(game,map,1,{perspective:0});
 assert.deepEqual(p.collectionMasks,{U:0,K:6,X:0});
 assert.equal(p.event.collectionChange.gained.K,4);assert.equal(p.event.collectionChange.lost.K,1);
 delete game.frames[0].views[0].types;
 assert.equal(projectReplay(game,map,1,{perspective:0}).event.collectionChange,null);
});
test('live projection cannot read complete views and hidden is never rendered as zero',()=>{
 const map={n:2,cells:[[],[],[]]};
 const game={id:'a',complete:false,seat:0,config:{},frames:[{owners:[0,1,2],private:{balances:{0:7}},observer:{balances:[7,8,2],fragments:[0,0,123]},views:[{},{}]}]};
 const opts={perspective:2,filters:{neutralUnits:true,fragments:true}};
 assert.deepEqual(projectReplay(game,map,0,opts).units,[null,null,null]);
 assert.deepEqual(projectReplay(game,map,0,{perspective:0}).units,[7,null,null]);
 game.complete=true;
 const projected=projectReplay(game,map,0,opts);
 assert.deepEqual(projected.units,[7,8,2]);assert.deepEqual(projected.fragments,[0,0,123]);
 assert.deepEqual(projectReplay(game,map,0,{perspective:2}).units,[7,8,null]);
});
