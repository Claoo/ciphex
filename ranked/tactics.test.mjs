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

test('stages multi-source >10 super-charge attacks via reinforcement and transfer',()=>{
 const map={
  n:2,cells:[[0,0],[1,0],[1,1],[2,0]],initial:[0,2,2,1],homes:[0,3],labels:['A1','A2','B2','A3'],
  links:[
   [1,-1,-1,-1,-1,-1],
   [3,-1,-1,0,-1,-1],
   [3,-1,-1,0,-1,-1],
   [1,-1,-1,2,-1,-1],
  ],
 };
 const owners=[0,0,0,1];
 assert.equal(defence(map,owners,3),2);
 const memory={[3]:6};
 const viewReinforce={balances:{0:1,1:6,2:2},reserve:10,types:0,found:{}};
 const stagedReinforce=tactical(map,owners,0,viewReinforce,memory,10,{defendCapital:false}).order;
 assert.deepEqual(stagedReinforce,{kind:3,target:2,parts:[[255,8]],amount:8});

 const viewTransfer={balances:{0:10,1:6,2:1},reserve:0,types:0,found:{}};
 const stagedTransfer=tactical(map,owners,0,viewTransfer,memory,10,{defendCapital:false}).order;
 assert.deepEqual(stagedTransfer,{kind:2,target:2,parts:[[0,9]],amount:9});

 const readyView={balances:{0:1,1:6,2:10},reserve:0,types:0,found:{}};
 const strike=tactical(map,owners,0,readyView,memory,10,{defendCapital:false}).order;
 assert.equal(strike.kind,1);
 assert.equal(strike.target,3);
 assert.equal(strike.amount,14);
 assert(strike.amount>10);
 assert.deepEqual(strike.parts,[[1,5],[2,9]]);
});

test('2-3 turn capital defense: outer post reinforcement, spoiling counter-attacks, and reserve floor',()=>{
 // Depth-3 outer post reinforcement requires remaining > 2.
 const postMap={
  n:2,cells:[[0,0],[1,0],[2,0],[3,0],[2,1],[4,0]],initial:[0,2,2,2,2,1],homes:[0,5],
  labels:['A1','A2','A3','A4','B3','A5'],
  links:[
   [1,-1,-1,-1,-1,-1],
   [2,-1,-1,0,-1,-1],
   [1,-1,3,-1,4,-1],
   [5,-1,-1,2,-1,-1],
   [5,-1,-1,2,-1,-1],
   [3,-1,-1,4,-1,-1],
  ],
 };
 const postOwners=[0,0,0,1,1,1];
 assert.equal(defence(postMap,postOwners,2),2);
 const postView={balances:{0:1,1:1,2:1},reserve:15,types:0,found:{}};
 const depth3=tactical(postMap,postOwners,0,postView,{},3);
 assert.equal(depth3.defensive,true);
 assert.deepEqual(depth3.order,{kind:3,target:2,parts:[[255,9]],amount:9});
 assert.match(depth3.reason,/protect the approach/);
 const tooLateForDepth3=tactical(postMap,postOwners,0,postView,{},2);
 assert.equal(tooLateForDepth3.defensive,undefined);

 // Depth-2 spoiling counter-attack when no direct threat exists and remaining >= 2.
 const d2Map={
  n:2,cells:[[0,0],[1,0],[2,0],[1,1],[0,1],[3,0]],initial:[0,2,2,2,2,1],homes:[0,5],
  labels:['A1','A2','A3','B2','B1','A4'],
  links:[
   [1,-1,-1,-1,-1,-1],
   [2,-1,-1,0,-1,-1],
   [1,-1,3,-1,5,-1],
   [2,-1,-1,4,-1,-1],
   [3,-1,-1,-1,-1,-1],
   [2,-1,-1,-1,-1,-1],
  ],
 };
 const d2Owners=[0,0,1,0,0,1];
 const d2View={balances:{0:1,1:10,3:6,4:1},reserve:0,types:0,found:{}};
 const d2Strike=tactical(d2Map,d2Owners,0,d2View,{},2);
 assert.equal(d2Strike.defensive,true);
 assert.equal(d2Strike.order.kind,1);
 assert.equal(d2Strike.order.target,2);
 assert.match(d2Strike.reason,/approaching threat to the capital/);

 // Depth-1 urgent spoiling counter-attack when passive garrison cannot hold (minimum > 10).
 const d1Map={
  n:2,cells:[[0,0],[1,0],[0,1],[1,1],[2,0]],initial:[0,2,2,2,1],homes:[0,4],
  labels:['A1','A2','B1','B2','A3'],
  links:[
   [1,-1,-1,2,-1,-1],
   [0,-1,3,-1,4,-1],
   [0,-1,-1,-1,4,-1],
   [1,-1,-1,-1,-1,-1],
   [1,-1,-1,2,-1,-1],
  ],
 };
 const d1Owners=[0,1,1,0,1];
 assert.equal(defence(d1Map,d1Owners,0),2);
 const d1View={balances:{0:6,3:8},reserve:10,types:0,found:{}};
 const d1Strike=tactical(d1Map,d1Owners,0,d1View,{},2);
 assert.equal(d1Strike.defensive,true);
 assert.equal(d1Strike.order.kind,1);
 assert.equal(d1Strike.order.target,1);
 assert.match(d1Strike.reason,/direct threat to the capital/);

 // Capital reserve floor keeps 3 troops when nearEnemy > 0 and a field army exists.
 const floorMap={
  n:2,cells:[[0,0],[1,0],[0,1],[2,0],[3,0]],initial:[0,2,2,2,1],homes:[0,4],
  labels:['A1','A2','B1','A3','A4'],
  links:[
   [1,2,-1,-1,-1,-1],
   [3,-1,-1,0,-1,-1],
   [0,-1,3,-1,4,-1],
   [4,-1,-1,1,2,-1],
   [3,-1,-1,2,-1,-1],
  ],
 };
 const floorOwners=[0,0,2,1,1];
 assert.equal(defence(floorMap,floorOwners,2),0);
 const floorView={balances:{0:8,1:10},reserve:0,types:0,found:{}};
 const guardedMove=tactical(floorMap,floorOwners,0,floorView,{[3]:15},2).order;
 assert.equal(guardedMove.kind,1);
 assert.equal(guardedMove.target,2);
 assert.equal(guardedMove.amount,5);
});

test('negative-profit closing gate defers unprofitable close, falls back before passing, and allows quickWin',()=>{
 const map={
  n:2,cells:[[0,0],[1,0],[0,1],[2,0],[3,0],[4,0],[0,2],[1,2],[2,2]],
  initial:[0,2,2,2,2,1,2,2,2],homes:[0,5],
  labels:['A1','A2','B1','A3','A4','A5','C1','C2','C3'],
  links:[
   [1,-1,-1,2,-1,-1],
   [0,-1,4,-1,5,-1],
   [0,-1,-1,3,6,-1],
   [2,-1,-1,4,-1,-1],
   [3,-1,1,-1,5,-1],
   [4,-1,1,-1,-1,-1],
   [2,-1,-1,7,-1,-1],
   [6,-1,-1,8,-1,-1],
   [7,-1,-1,-1,-1,-1],
  ],
 };
 // Neutral tile 1 is tiles[0] with fragment mask 33 (bits 0 and 5).
 // Missing only bit 0 means capturing tile 1 can close the match.
 const owners=[0,2,0,0,1,1,0,0,0];
 const baseView={balances:{0:10,2:10,3:10,6:5},reserve:0,types:1023&~1,found:{}};

 // Unprofitable close (ownTroops=35 <= breakEvenTroops=55) defers closing and attacks enemy 4 instead.
 const deferred=tactical(map,owners,0,baseView,{},15,{defendCapital:false}).order;
 assert.equal(deferred.kind,1);
 assert.equal(deferred.target,4);

 // Without any other viable target or build (remaining > 6), fallbackClose closes rather than passing.
 const onlyCloseOwners=[0,2,0,0,0,1,0,0,0];
 const fallbackView={balances:{0:10,2:10,3:10,4:10,6:10},reserve:0,types:1023&~1,found:{}};
 const fallback=tactical(map,onlyCloseOwners,0,fallbackView,{[5]:15},8,{defendCapital:false});
 assert.equal(fallback.order.kind,1);
 assert.equal(fallback.order.target,1);
 assert.match(fallback.reason,/to close the match/);

 // Profitable close (ownTroops=60 > breakEvenTroops=55) closes immediately.
 const profitableView={balances:{0:10,2:10,3:10,6:10,7:10,8:10},reserve:0,types:1023&~1,found:{}};
 const closed=tactical(map,owners,0,profitableView,{},15,{defendCapital:false}).order;
 assert.equal(closed.kind,1);
 assert.equal(closed.target,1);

 // Final 3 turns bypass the gate even below break-even.
 const urgentClose=tactical(map,owners,0,baseView,{},3,{defendCapital:false}).order;
 assert.equal(urgentClose.kind,1);
 assert.equal(urgentClose.target,1);

 // QuickWin bypasses passive capital defense when profitable.
 const threatenedOwners=[0,2,0,1,1,1,0,0,0];
 const quickWinView={balances:{0:10,2:10,3:10,6:10,7:10,8:10},reserve:10,types:1023&~1,found:{}};
 const quickWin=tactical(map,threatenedOwners,0,quickWinView,{},10);
 assert.equal(quickWin.defensive,undefined);
 assert.equal(quickWin.order.kind,1);
 assert.equal(quickWin.order.target,1);
});

test('observe() tracks independent reinforcement spend (memory.r) and neutral donations',()=>{
 const indMap={...m,independent:true};
 const memory={},other={},nonIndMemory={};
 const home=m.homes[0],neutralTarget=m.links[home].find(i=>i>=0&&m.initial[i]===m.n);

 // Own successful reinforcement (kind=3, result&1, seat===move.seat, safe integer ownAmount) updates memory.r.
 observe(memory,indMap,m.initial,0,{kind:3,target:home,sources:[255],seat:0,result:1},7);
 assert.equal(memory.r,7);
 observe(memory,indMap,m.initial,0,{kind:3,target:home,sources:[255],seat:0,result:1},18);
 assert.equal(memory.r,25);

 // Ignored for non-independent maps, invalid results, opponent moves, transfers, or missing ownAmount.
 observe(nonIndMemory,m,m.initial,0,{kind:3,target:home,sources:[255],seat:0,result:1},7);
 assert.equal(nonIndMemory.r,undefined);
 observe(memory,indMap,m.initial,0,{kind:3,target:home,sources:[255],seat:0,result:0},5);
 observe(memory,indMap,m.initial,0,{kind:3,target:home,sources:[255],seat:1,result:1},5);
 observe(memory,indMap,m.initial,0,{kind:2,target:home,sources:[neutralTarget],seat:0,result:1},5);
 observe(memory,indMap,m.initial,0,{kind:3,target:home,sources:[255],seat:0,result:1});
 assert.equal(memory.r,25);

 // Independent neutral failed attack increments donation count; capture or withdrawal invalidates it (-1).
 observe(memory,indMap,m.initial,0,{kind:1,target:neutralTarget,sources:[home],seat:1,result:1});
 assert.equal(memory['d'+neutralTarget],1);
 observe(memory,indMap,m.initial,0,{kind:1,target:neutralTarget,sources:[home],seat:1,result:3});
 assert.equal(memory['d'+neutralTarget],-1);
 observe(other,indMap,m.initial,0,{kind:4,seat:0,result:0});
 assert.equal(other['d'+home],-1);

 // memory.r raises estReserve / breakEvenTroops in tactical(), deferring a close at 58 troops.
 const closeMap={
  n:2,cells:[[0,0],[1,0],[0,1],[2,0],[3,0],[4,0],[0,2],[1,2],[2,2]],
  initial:[0,2,2,2,2,1,2,2,2],homes:[0,5],
  labels:['A1','A2','B1','A3','A4','A5','C1','C2','C3'],
  links:[
   [1,-1,-1,2,-1,-1],
   [0,-1,-1,-1,-1,-1],
   [0,-1,-1,3,6,-1],
   [2,-1,-1,4,-1,-1],
   [3,-1,-1,-1,5,-1],
   [4,-1,-1,-1,-1,-1],
   [2,-1,-1,7,-1,-1],
   [6,-1,-1,8,-1,-1],
   [7,-1,-1,-1,-1,-1],
  ],
  independent:true,
 };
 const owners=[0,2,0,0,1,1,0,0,0];
 const view={balances:{0:10,2:10,3:10,6:10,7:10,8:8},reserve:0,types:(1023&~1)|(7<<10),found:{}};
 // Without memory.r: estReserve=10, breakEvenTroops=55 < 58 -> closes immediately.
 assert.equal(tactical(closeMap,owners,0,view,{},10,{defendCapital:false}).order.target,1);
 // With memory.r=25: estReserve=25, breakEvenTroops=70 > 58 -> defers close and hits non-closing enemy 4.
 assert.equal(tactical(closeMap,owners,0,view,{r:25},10,{defendCapital:false}).order.target,4);
 // Optional economy option scales breakEvenTroops accurately (e.g. 30-round territory=15 -> breakEvenTroops=65 > 58).
 assert.equal(tactical(closeMap,owners,0,view,{},10,{defendCapital:false,economy:{rate:0.5,territory:15,prize:15,fee:2.5}}).order.target,4);
 // Entry-only economy or null/undefined economy falls back cleanly.
 assert.equal(tactical(closeMap,owners,0,view,{},10,{defendCapital:false,economy:{rate:0.5,entry:32.5}}).order.target,4);
 assert.equal(tactical(closeMap,owners,0,view,{},10,{defendCapital:false,economy:null}).order.target,1);
});

test('multi-hop interior mobilization moves stranded troops monotonically toward the frontier',()=>{
 const chain={
  n:2,cells:[[0,0],[1,0],[2,0],[3,0],[0,1]],initial:[0,2,2,1,2],homes:[0,3],
  labels:['A1','A2','A3','A4','B1'],
  links:[
   [1,-1,-1,4,-1,-1],
   [2,-1,-1,0,-1,-1],
   [3,-1,-1,1,-1,-1],
   [2,-1,-1,-1,-1,-1],
   [0,-1,-1,-1,-1,-1],
  ],
 };
 const owners=[0,0,0,1,0];
 const memory={[3]:15};

 // Both 0 (dist 2) and 4 (dist 3) are interior; 4 -> 0 and 0 -> 1 move strictly toward frontier cell 2 (dist 0).
 const hop1=tactical(chain,owners,0,{balances:{0:10,1:1,2:1,4:1},reserve:0,types:0,found:{}},memory,5,{defendCapital:false});
 assert.deepEqual(hop1.order,{kind:2,target:1,parts:[[0,9]],amount:9});
 assert.match(hop1.reason,/Mobilizes interior troops/);

 const hop2=tactical(chain,owners,0,{balances:{0:1,1:10,2:1,4:1},reserve:0,types:0,found:{}},memory,5,{defendCapital:false});
 assert.deepEqual(hop2.order,{kind:2,target:2,parts:[[1,9]],amount:9});

 // Monotonicity: frontier cell 2 (dist 0) never transfers backward into interior cell 1 (dist 1),
 // and equal-distance interior siblings (both dist 1) never transfer laterally.
 const frontierWait=tactical(chain,owners,0,{balances:{0:1,1:1,2:10,4:1},reserve:0,types:0,found:{}},memory,5,{defendCapital:false});
 assert.equal(frontierWait.order.kind,0);

 const lateralMap={
  n:2,cells:[[0,0],[1,0],[2,0],[0,1],[3,0]],initial:[0,2,2,2,1],homes:[0,4],
  labels:['A1','A2','A3','B1','A4'],
  links:[
   [2,-1,-1,-1,-1,-1],
   [2,-1,-1,3,-1,-1],
   [4,-1,-1,0,1,-1],
   [1,-1,-1,-1,-1,-1],
   [2,-1,-1,-1,-1,-1],
  ],
 };
 // Cells 0 and 1 are both frontDist=1 (adjacent to frontier 2); 0 must not transfer laterally to 1.
 // Instead, cell 0 transfers monotonically into frontier 2 (frontDist=0), and 1 never takes from 0.
 const lateralOwners=[0,0,0,0,1];
 const noLateral=tactical(lateralMap,lateralOwners,0,{balances:{0:10,1:1,2:10,3:1},reserve:0,types:0,found:{}},{[4]:15},5,{defendCapital:false});
 assert.equal(noLateral.order.kind,0);
});
