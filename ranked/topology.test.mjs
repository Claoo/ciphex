import test from 'node:test';
import assert from 'node:assert/strict';
import {ADAPTIVE} from './public/profiles.mjs';
import {boardFor} from './public/openings.mjs';
import {topologyCatalog} from './public/topology-catalog.mjs';
test('compiled topology preserves all cell identities, directions, labels and capital permutations',()=>{
 for(let n=2;n<=8;n++)for(const seed of [0,42,0xffffffff]){
  const config={version:9,humans:1,npcs:n-1,rounds:30,seed,capitals:Array.from({length:n},(_,i)=>n-1-i)};
  const old=boardFor(config),compiled=boardFor({...config,rulesetId:ADAPTIVE});
  for(const key of ['cells','homes','links','labels','initial'])assert.deepEqual(compiled[key],old[key]);
  assert.equal(compiled.hash,topologyCatalog.topologies[n-2].hash);
 }
});
