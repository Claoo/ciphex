import test from 'node:test';
import assert from 'node:assert/strict';
import {ADAPTIVE,LEGACY,modeRounds,reserveFor,selectMode,validateProfile} from './public/profiles.mjs';
import {boardFor,economyFor} from './public/openings.mjs';
import {createRoom} from './rooms.mjs';
import {observe} from './tactics.mjs';
test('21 adaptive configurations share lobby, economy, board and NPC reserve',()=>{
 for(let n=2;n<=8;n++)for(const [i,t] of modeRounds(n).entries()){
  const c={version:9,humans:1,npcs:n-1,seed:42,visibility:'private',funding:'players',...selectMode(n,['blitz','standard','campaign'][i])};
  assert.equal(validateProfile(c),ADAPTIVE);assert.equal(c.rounds,t);
  const expected=(t<=25?15:t<=40?20:25)+(n>=6?5:0);
  assert.equal(reserveFor(c),expected);
  const m=boardFor(c),econ=economyFor(c),memory={};
  observe(memory,m,m.initial,0,null,0,{rounds:t});
  assert.equal(memory._initReserve,expected);assert.equal(econ.entry,(45+expected)*.5);
  const room=createRoom('alice',c,'keeper',{version:9,rulesetId:ADAPTIVE});
  assert.equal(economyFor(room.config).entry,econ.entry);
 }
});
test('legacy v9 stays pinned and unverified adaptive admission fails closed',()=>{
 const c={version:9,humans:1,npcs:7,rounds:50,seed:42,visibility:'private',funding:'players'};
 assert.equal(reserveFor(c),20);assert.equal(economyFor(c).entry,32.5);
 assert.equal(reserveFor({...c,rulesetId:LEGACY}),20);
 assert.equal(reserveFor({...c,rulesetId:ADAPTIVE}),30);
 assert.throws(()=>createRoom('alice',{...c,...selectMode(8)},'keeper',{version:9}),/not enabled/);
 assert.throws(()=>validateProfile({...c,rulesetId:ADAPTIVE}),/rounds/);
 assert.throws(()=>validateProfile({...c,rulesetId:'unknown'}),/Unknown/);
 assert.deepEqual(selectMode(2,'campaign'),{rulesetId:ADAPTIVE,mode:'campaign',rounds:45});
 assert.equal(selectMode(8,'campaign').rounds,60);
});
