import test from 'node:test';
import assert from 'node:assert/strict';
import {graphicModel} from './board.mjs';
import {fragmentSvg,splitMasks,changes,fragmentEvent,fragmentEvents,traversedFragments} from './fragments.mjs';
import {boardFor} from '../../ranked/public/openings.mjs';
import {defence} from '../../ranked/public/rules.mjs';
test('Real indexed boards retain neutral identity, defence and capital placement for every map',()=>{
 for(let n=2;n<=8;n++){const source=boardFor({version:9,humans:1,npcs:n-1,rounds:30,seed:42}),model=graphicModel(source,source.initial);
  assert.equal(model.map.cells.length,source.cells.length);assert.deepEqual(model.labels,source.labels);assert.deepEqual(model.map.homes,source.homes);assert.equal(model.placements.length,n);
  for(const c of model.scene.cells){assert.equal(c.defence,defence(source,source.initial,c.id));assert.equal(c.owner,source.initial[c.id]===n?8:source.initial[c.id]);}
  const owners=source.initial.slice();owners[source.homes[0]]=n;assert.equal(graphicModel(source,owners).placements.length,n-1);
 }
});
test('All U/K/X masks preserve exact piece identities and unknown is not zero',()=>{
 assert.equal(splitMasks(null),null);assert.deepEqual(splitMasks(8191),{U:7,K:63,X:15});
 for(const [family,width]of [['U',3],['K',6],['X',4]])for(let mask=0;mask<2**width;mask++){const svg=fragmentSvg(family,mask);assert.equal((svg.match(/class="piece present/g)??[]).length,mask.toString(2).replaceAll('0','').length);assert.equal((svg.match(/data-piece=/g)??[]).length,width);assert.ok(!/undefined|NaN/.test(svg));}
 assert.match(fragmentSvg('U',null),/unknown/);assert.doesNotMatch(fragmentSvg('U',0),/unknown/);
});
test('Fragment hydration is silent, equal counts have distinct gain/loss, and duplicates are silent',()=>{
 const a={U:3,K:0,X:0},b={U:6,K:0,X:0};assert.equal(fragmentEvent(null,b),null);assert.equal(fragmentEvent(b,b),null);assert.deepEqual(changes(a,b).U,{gained:4,lost:1});assert.deepEqual(fragmentEvent(a,b),{family:'U',mask:6,gained:4});
});
test('Fast replay retains intermediate gains and all families without revealing unknown frames',()=>{
 const masks=[null,{U:0,K:0,X:0},{U:1,K:2,X:0},{U:0,K:2,X:4},{U:0,K:2,X:4}];
 const events=traversedFragments(0,4,i=>({collectionMasks:masks[i]}));
 assert.deepEqual(events,[{family:'U',mask:1,gained:1,index:2},{family:'K',mask:2,gained:2,index:2},{family:'X',mask:4,gained:4,index:3}]);
 assert.deepEqual(traversedFragments(4,0,()=>assert.fail('Backward seek must be silent')),[]);
 assert.deepEqual(fragmentEvents(masks[2],null),[]);
});

import {sourceLimit,adjustPart} from './order-controls.mjs';
test('Fleet controls keep source units and share destination capacity across up to six sources',()=>{
 const sources=Array.from({length:6},(_,id)=>({id,max:9}));let parts={};
 for(const source of sources)parts=adjustPart(source,parts,2,3,'max');
 assert.equal(Object.values(parts).reduce((a,b)=>a+b,0),7);
 assert.equal(sourceLimit(sources[1],parts,2,3),0);
 parts=adjustPart(sources[0],parts,2,3,'zero');parts=adjustPart(sources[1],parts,2,3,'max');assert.equal(parts[1],7);
 assert.deepEqual(adjustPart({id:255,max:2},{},3,4,'max'),{255:2});
 let attack={};for(const source of sources)attack=adjustPart(source,attack,1,10,'max');assert.equal(Object.values(attack).reduce((a,b)=>a+b,0),54);
 assert.equal(adjustPart(sources[0],{0:9},1,0,'plus')[0],9);assert.equal(adjustPart(sources[0],{},1,0,'minus')[0],0);
});
