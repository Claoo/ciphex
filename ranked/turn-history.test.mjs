import assert from 'node:assert/strict';
import test from 'node:test';
import {turnHistory} from './public/rules.mjs';

const frame=(owners,move)=>({owners,move,private:{reserve:9876,types:23}});
const attack=(seat,target,result=3)=>({seat,target,kind:1,result,npcAmount:678});

test('recaps confirmed attacks since the last move and shows their former owners',()=>{
 const frames=[
  frame([0,0,1,2,3]),
  frame([0,0,1,2,1],attack(1,4)),
  frame([0,0,1,2,1],{seat:0,kind:0}),
  frame([0,1,1,2,1],attack(1,1)),
  frame([0,1,1,2,2],attack(2,4)),
  frame([0,1,1,2,2],attack(2,0,1)),
 ];
 const recap=turnHistory(frames,0);
 assert.equal(recap.firstTurn,false);
 assert.deepEqual(recap.events.map(({seat,target,defender,result})=>[seat,target,defender,result]),[
  [1,1,0,3],[2,4,1,3],[2,0,0,1],
 ]);
 assert.deepEqual(recap.events.at(-1).changes,[]);
 assert.deepEqual(recap.lost,[{system:1,from:0,to:1}]);
 assert.doesNotMatch(JSON.stringify(recap),/private|reserve|npcAmount|9876|678/);
});

test('keeps temporary captures in order and identifies independent releases to neutral',()=>{
 const frames=[
  frame([0,1,1,2,3]),
  frame([0,1,1,2,0],attack(0,4)),
  frame([0,1,1,2,1],attack(1,4)),
  frame([0,1,1,2,0],{seat:1,kind:4,target:0,result:1}),
  frame([0,2,3,2,0],attack(2,1)),
 ];
 const recap=turnHistory(frames,0);
 assert.deepEqual(recap.lost,[]);
 assert.deepEqual(recap.events[0].changes,[{system:4,from:0,to:1}]);
 assert.deepEqual(recap.events.at(-1).changes,[{system:1,from:1,to:2},{system:2,from:1,to:3}]);
});

test('shows earlier players before your first move, skips passes, and resets after your own move',()=>{
 const initial=frame([0,1,2]);
 const frames=[initial,frame([0,1,1],attack(1,2)),frame([0,1,1],{seat:1,kind:0})];
 assert.deepEqual(turnHistory([initial],0),{firstTurn:true,events:[],lost:[]});
 assert.equal(turnHistory(frames,0).firstTurn,true);
 assert.equal(turnHistory(frames,0).events.length,1);
 frames.push(frame([0,1,1],{seat:0,kind:0}));
 assert.deepEqual(turnHistory(frames,0),{firstTurn:false,events:[],lost:[]});
});
