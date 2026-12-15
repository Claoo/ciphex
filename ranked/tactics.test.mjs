import test from 'node:test';
import assert from 'node:assert/strict';
import {layout,defence} from './public/rules.mjs';
import {tactical,observe} from './tactics.mjs';
import {generate,match} from './simulate.mjs';

const m=layout(2),src=m.homes[0],opening={balances:{[src]:10},reserve:20,types:0,found:{}};
test('failed pressure is private and expires after a troop movement',()=>{
 const memory={},other={},before=m.initial;
 const {order}=tactical(m,before,0,opening);
 const move={kind:1,target:order.target,sources:[src],seat:0,result:1};
 observe(memory,m,before,0,move,9);
 observe(other,m,before,1,move);
 assert.deepEqual(other,{});
 assert.equal(memory[order.target],10-defence(m,before,order.target));
 const after=JSON.parse(JSON.stringify(memory));
 const second=tactical(m,before,0,{...opening,balances:{[src]:9}},after);
 assert.notEqual(second.order.target,order.target);
 observe(after,m,before,0,{kind:2,seat:1,result:1,sources:[order.target],target:8});
 assert.deepEqual(after,{});
 observe(memory,m,before,0,{...move,result:3,seat:1});
 assert.deepEqual(memory,{});
});

test('withdrawing a human clears lower bounds on their abandoned systems',()=>{
 const memory={[src]:9};
 observe(memory,m,m.initial,1,{kind:4,seat:0,result:0});
 assert.equal(memory[src],0);
});

test('public occupancy and private view are sufficient for identical decisions',()=>{
 for(let n=2;n<=8;n++){
  const map=layout(n);
  for(const [seat,home] of map.homes.entries()){
   const view={...opening,balances:{[home]:10}};
   const decision=tactical(map,map.initial,seat,view);
   assert.equal(decision.order.kind,1);
   assert.equal(decision.order.amount,9);
   assert.deepEqual(tactical(map,map.initial,seat,{...view,get hidden(){throw Error('Hidden value accessed')}}),decision);
  }
 }
});

test('transfer and reinforcement prepare a reachable frontier, with no transfer in the last round',()=>{
 const line={cells:[0,1,2,3,4],initial:[0,2,2,2,1],n:2,homes:[0,4],labels:['A1','A2','A3','A4','A5'],
  links:[0,1,2,3,4].map(i=>[-1,i<4?i+1:-1,-1,-1,i-1,-1])};
 const owners=[0,0,2,2,1],view={balances:{0:10,1:1},types:0,reserve:20,found:{}};
 const act=(v,turns)=>tactical(line,owners,0,v,{},turns).order;
 const transfer=act(view,2);
 assert.equal(transfer.kind,2);assert.deepEqual(transfer.parts,[[0,9]]);
 const reinforcement=act({...view,balances:{0:1,1:1}},2);
 assert.equal(reinforcement.kind,3);assert.deepEqual(reinforcement.parts,[[255,9]]);
 assert.equal(act(view,1).kind,0);
 assert.equal(act({...view,balances:{0:1,1:10}},1).kind,1);
});

test('policy comparison is deterministic and leaves the board unchanged',()=>{
 for(let n=2;n<=8;n++){
  const map=layout(n),initial=generate(map,100000*n);
  const a=match(map,initial,20,15,false,10,'tactical');
  match(map,initial,20,15,false,10,'baseline');
  assert.deepEqual(a,match(map,initial,20,15,false,10,'tactical'));
  assert.equal(a.missedPass,0);assert.equal(a.repeatLosses,0);
  assert.deepEqual(initial,generate(map,100000*n));
 }
});
