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

test('a repelled attack debits only the first source and keeps all other known floors',()=>{
 const [first,second,target,untouched]=[0,1,2,3],memory={[first]:11,[second]:7,[target]:4,[untouched]:6};
 const repelled={kind:1,target,sources:[first,second],seat:1,result:1};
 observe(memory,m,m.initial,0,{...repelled,result:0});
 assert.deepEqual(memory,{[first]:11,[second]:7,[target]:4,[untouched]:6});
 observe(memory,m,m.initial,0,repelled);
 assert.deepEqual(memory,{[first]:10,[second]:7,[target]:5,[untouched]:6});
 const alone={[first]:1};
 observe(alone,m,m.initial,0,repelled);
 assert.deepEqual(alone,{[first]:1});
});

test('a failed counterattack does not enable a retry until enough troops can be sent',()=>{
 const map={n:2,cells:[0,1],initial:[0,1],homes:[0,1],labels:['J7','J6'],
  links:[[-1,1,-1,-1,-1,-1],[-1,-1,-1,-1,0,-1]]};
 const memory={},[own,target]=[0,1];
 const publicDefence=defence(map,map.initial,target);
 observe(memory,map,map.initial,own,{kind:1,seat:own,result:1,target,sources:[own]},10+publicDefence);
 assert.equal(memory[target],11);
 observe(memory,map,map.initial,own,{kind:1,seat:target,result:1,target:own,sources:[target]});
 assert.equal(memory[target],10);
 const attack=troops=>tactical(map,map.initial,own,{balances:{[own]:troops},reserve:0,types:0,found:{}},
  memory,1,{defendCapital:false}).order;
 assert.equal(attack(11+publicDefence).kind,0);
 assert.deepEqual(attack(12+publicDefence),{kind:1,target,parts:[[own,11+publicDefence]],amount:11+publicDefence});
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

test('spends reserve to hold a threatened capital and keeps part of the reserve',()=>{
 const home=m.homes[0],attacker=m.links[home].find(i=>i>=0);
 const owners=m.initial.slice();
 const balances={[home]:1};
 for(const i of m.links[home]){
  if(i<0)continue;
  owners[i]=i===attacker?1:0;
  if(i!==attacker)balances[i]=1;
 }
 assert.equal(defence(m,owners,home),4);
 const view={balances,types:0,reserve:20,found:{}};
 const decision=tactical(m,owners,0,view,{},1);
 assert.deepEqual(decision.order,{kind:3,target:home,parts:[[255,5]],amount:5});
 assert.equal(decision.defensive,true);
 const partial=tactical(m,owners,0,{...view,reserve:2},{},1);
 assert.deepEqual(partial.order.parts,[[255,2]]);
 assert.equal(partial.order.target,home);
 assert.equal(tactical(m,owners,0,view,{},1,{defendCapital:false}).defensive,undefined);
 const spare=m.links[home].find(i=>owners[i]===0);
 const transfer=tactical(m,owners,0,{...view,reserve:0,balances:{...balances,[spare]:9}},{},1);
 assert.deepEqual(transfer.order,{kind:2,target:home,parts:[[spare,5]],amount:5});
});

test('reinforces an approach before enemies reach the capital',()=>{
 const map=layout(4),home=map.homes[0];
 const approaches=g=>map.links[g].filter(i=>i>=0&&i!==home&&!map.links[home].includes(i)&&!map.homes.includes(i));
 const gateway=map.links[home].find(g=>g>=0&&!map.homes.includes(g)&&approaches(g).length>=2);
 const enemies=approaches(gateway).slice(0,2);
 const owners=map.initial.slice();
 owners[gateway]=0;
 const balances={[home]:1,[gateway]:1};
 for(const i of map.links[gateway]){
  if(i<0||map.homes.includes(i))continue;
  owners[i]=enemies.includes(i)?1:0;
  if(owners[i]===0)balances[i]=1;
 }
 const decision=tactical(map,owners,0,{balances,types:0,reserve:20,found:{}},{},2);
 assert.equal(decision.order.kind,3);
 assert.equal(decision.order.target,gateway);
 assert(decision.order.amount+1+defence(map,owners,gateway)>=12);
 assert.match(decision.reason,/protect the approach/);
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
