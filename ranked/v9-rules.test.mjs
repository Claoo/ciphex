import {publicFile} from './public-files.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {layout,defence,linkedSystems,borderSides,validate,decide} from './public/rules.mjs';
import {isOpening,boardFor,openingReserve,economyFor,prizeCost} from './public/openings.mjs';
import {seatFinances,finalStandings} from './public/finance.mjs';
import {observe,tactical} from './tactics.mjs';
import {createRoom,startMessage} from './rooms.mjs';
import {arenaModel,creationCallV8,deploymentArgs,deploymentSteps} from './provision.mjs';
import {generate} from './simulate.mjs';

function v9LineMap(){
 return {
  n:2,homes:[0,5],cells:[[0,0],[1,0],[2,0],[3,0],[4,0],[5,0]],
  initial:[0,2,2,2,2,1],labels:['A1','A2','A3','A4','A5','A6'],
  links:[
   [-1,1,-1,-1,-1,-1],
   [-1,2,-1,-1,0,-1],
   [-1,3,-1,-1,1,-1],
   [-1,4,-1,-1,2,-1],
   [-1,5,-1,-1,3,-1],
   [-1,-1,-1,-1,4,-1],
  ],
  retreatRequired:true,strictRetreat:true,linkedSupply:true,hangarDefense:true,hangarAbsorb:true,
  winnerTakesFull:true,noDrawRefund:true,independent:true,
 };
}

test('linkedSystems computes BFS from capital and returns empty Set if capital lost',()=>{
 const m=v9LineMap();
 const owners=[0,0,1,0,0,1];
 assert.deepEqual([...linkedSystems(m,owners,0)],[0,1]);
 assert.deepEqual([...linkedSystems(m,owners,1)],[5]);
 const lostCapital=[1,0,0,0,0,1];
 assert.equal(linkedSystems(m,lostCapital,0).size,0);
 assert.equal(linkedSystems(m,owners,-1).size,0);
});

test('borderSides identifies outer-rim hex edges across boards',()=>{
 const m=layout(2);
 // Gemini center cell (2,2) -> index 12 has 6 valid neighbors and 0 outer-rim edges.
 const center=m.cells.findIndex(([q,r])=>q===2&&r===2);
 assert.deepEqual(borderSides(m,center),[]);
 // Gemini corner cell (0,0) -> index 0 has outer-rim edges where links[k] < 0.
 const cornerSides=borderSides(m,0);
 assert(cornerSides.length>=3&&cornerSides.every(k=>k>=0&&k<6&&m.links[0][k]<0));
});

test('Q3:A validate rejects Reinforce on No Link cells while allowing Attack and Transfer from enclaves',()=>{
 const m=v9LineMap();
 const owners=[0,0,1,0,0,1];
 const view={balances:{0:1,1:1,3:6,4:1},reserve:10,types:0,found:{}};

 // Reinforce onto linked cell 1 succeeds.
 const linkedReinforce=validate(m,owners,0,view,{kind:3,target:1,parts:[[255,5]]});
 assert.equal(linkedReinforce.kind,3);
 assert.equal(linkedReinforce.amount,5);

 // Reinforce onto No Link enclave cell 3 throws.
 assert.throws(
  ()=>validate(m,owners,0,view,{kind:3,target:3,parts:[[255,5]]}),
  /Reinforce requires Link to Capital/,
 );

 // Attack (1) and Transfer (2) FROM No Link enclave cell 3 remain allowed!
 const enclaveAttack=validate(m,owners,0,view,{kind:1,target:2,parts:[[3,5]]});
 assert.equal(enclaveAttack.kind,1);
 assert.equal(enclaveAttack.target,2);
 const enclaveTransfer=validate(m,owners,0,view,{kind:2,target:4,parts:[[3,4]]});
 assert.equal(enclaveTransfer.kind,2);
 assert.equal(enclaveTransfer.target,4);

 // Greedy decide() respects linkedSupply and skips No Link cells when reinforcing.
 const greedy=decide(m,owners,0,{balances:{0:10,1:10,3:2,4:10},reserve:5,types:0,found:{}});
 assert(greedy.order.kind!==3||linkedSystems(m,owners,0).has(greedy.order.target));
});

test('openings v9 exposes all v9 rule flags while preserving v1-v8 boards',()=>{
 assert.equal(isOpening({version:8}),true);
 assert.equal(isOpening({version:9}),true);
 const v7=boardFor({version:7,humans:1,npcs:3,rounds:30,seed:12345});
 assert.equal(v7.retreatRequired,true);
 assert.equal(v7.linkedSupply,undefined);
 assert.equal(v7.strictRetreat,undefined);

 const v9=boardFor({version:9,humans:1,npcs:3,rounds:30,seed:12345});
 assert.equal(v9.independent,true);
 assert.equal(v9.retreatRequired,true);
 assert.equal(v9.strictRetreat,true);
 assert.equal(v9.linkedSupply,true);
 assert.equal(v9.hangarDefense,true);
 assert.equal(v9.hangarAbsorb,true);
 assert.equal(v9.winnerTakesFull,true);
 assert.equal(v9.noDrawRefund,true);
 assert.deepEqual(economyFor({version:9,humans:1,npcs:3,rounds:30}),prizeCost(4,30));
});

test('observe v9 clears eliminated seat memory (never assumes 0-2) and tracks opponent reserve',()=>{
 const m=v9LineMap();
 const memory={};
 const before=[0,0,1,1,1,1];

 // Opponent 1 reinforces twice on 30-round board (initial reserve 20).
 observe(memory,m,before,0,{kind:3,seat:1,target:4,sources:[255],result:1},undefined,{rounds:30});
 assert(memory.oppReserves[1]<20);
 const afterFirst=memory.oppReserves[1];
 observe(memory,m,before,0,{kind:3,seat:1,target:3,sources:[255],result:1},undefined,{rounds:30});
 assert(memory.oppReserves[1]<afterFirst);

 // Seat 0 captures seat 1's capital (5) -> seat 1 eliminated, cells 2,3,4 revert to neutral.
 // Memory for 2,3,4 must have d_i = -1 so targetStats never assumes fresh 0-2 neutrals!
 memory[3]=1;
 observe(memory,m,before,0,{kind:1,seat:0,target:5,sources:[4],result:3},undefined,{
  rounds:30,beforeAlive:0b11,alive:0b01,owners:[0,0,2,2,2,0],
 });
 assert.equal(memory.oppReserves[1],0);
 assert.equal(memory.oppDead[1],true);
 for(const reverted of [2,3,4]){
  assert.equal(memory['d'+reverted],-1);
  assert.equal(memory[reverted],undefined);
 }
});

test('tactics v9 does not assume K->U conversion, seeks physical U1-U3, and avoids suicidal full-hangar capital attacks',()=>{
 const base=boardFor({version:9,humans:1,npcs:1,rounds:30,seed:77});
 const home0=base.homes[0],home1=base.homes[1];
 const neutralTile=base.initial.findIndex((o,i)=>o===2&&i!==home0&&i!==home1);
 const adjTo0=base.links[home0].find(i=>i>=0&&i!==home1);

 // Build a small custom v9 map where tile 1 has duplicate K1 (bit 0) and U1 (bit 10) while missing U3 (bit 12).
 const m={
  n:2,homes:[0,3],cells:[[0,0],[1,0],[0,1],[2,0]],initial:[0,2,2,1],labels:['A1','A2','B1','A3'],
  links:[
   [-1,1,-1,2,-1,-1],
   [-1,3,-1,-1,0,-1],
   [0,-1,-1,-1,-1,-1],
   [-1,-1,-1,-1,1,-1],
  ],
  retreatRequired:true,strictRetreat:true,linkedSupply:true,hangarDefense:true,hangarAbsorb:true,
  winnerTakesFull:true,noDrawRefund:true,independent:true,
 };
 // In catalogue(m): neutral tiles [1, 2], pair 0 (i=0,1): tile 1 & 2 get P0/P5 and U1/U2 (bits 10,11).
 // Neither tile 1 nor 2 can hold U3 (bit 12), even though both can duplicate K1!
 // Missing U3 (1<<12) with 10/10 puzzle pieces (1023) + U1,U2 (3072):
 const owners=[0,2,0,1];
 const viewMissingU3={balances:{0:10,2:10},reserve:0,types:1023|3072,found:{2:32|(1<<11)}};
 // With breakEven=0 (prizePool factored in), if K->U existed, capturing tile 1 would close immediately;
 // under strictRetreat, it cannot close U3 and should not treat duplicate K as U3.
 // Meanwhile, if enemy capital (3) has full reserve=20 and we only have 9 troops at tile 0/2,
 // tactical MUST NOT attack enemy capital 3 (suicidal against 10+20 hangar)!
 const ownersThreat=[0,0,0,1];
 const fullHangarMem={oppReserves:[20,20],oppReinforces:[0,0],oppDead:[false,false],_initReserve:20};
 const vsFullHangar=tactical(m,ownersThreat,0,{balances:{0:5,1:10,2:5},reserve:0,types:0,found:{}},fullHangarMem,20,{defendCapital:false});
 assert.notEqual(vsFullHangar.order.target,3,'Must avoid suicidal attack on full-hangar capital');

 // When opponent spent all reserve (oppReserves[1]=0), 14 troops across [1, 2]? Connect 2->3 or multi-source at 1.
 // Give seat 0 two neighbors of capital 3 (say cell 1 and 2 both link to 3) with low hangar reserve=0:
 const finishMap={
  ...m,
  links:[
   [-1,1,-1,2,-1,-1],
   [-1,3,-1,-1,0,-1],
   [-1,3,-1,-1,0,-1],
   [1,-1,-1,2,-1,-1],
  ],
 };
 const lowHangarMem={oppReserves:[20,0],oppReinforces:[0,2],oppDead:[false,false],_initReserve:20};
 const finishStrike=tactical(finishMap,[0,0,0,1],0,{balances:{0:1,1:10,2:10},reserve:0,types:0,found:{}},lowHangarMem,20,{defendCapital:false});
 assert.equal(finishStrike.order.kind,1);
 assert.equal(finishStrike.order.target,3);

 // Check physical U1-U3 priority over duplicate K:
 // Under strictRetreat, missing only U3 (1023 | 3072) means tile 1 (which can hold U1|U2 + duplicate K0)
 // cannot close, whereas a tile in pair 1 (index 2 in neutral list, which can hold U2|U3) CAN close!
 const closeOrder=tactical(m,owners,0,viewMissingU3,{},10,{defendCapital:false}).order;
 assert.notEqual(closeOrder.kind,0);
 // Specifically test 4-neutral map where pair 0 (tiles 1,2) has U1|U2 + K0/K5, and pair 1 (tiles 3,4) has U2|U3:
 const uMap={
  n:2,homes:[0,5],cells:[[0,0],[1,0],[0,1],[1,1],[0,2],[2,0]],initial:[0,2,2,2,2,1],labels:['A1','A2','B1','B2','C1','A3'],
  links:[
   [-1,1,-1,2,-1,-1],
   [-1,5,-1,3,0,-1],
   [0,-1,-1,4,-1,-1],
   [1,-1,-1,-1,2,-1],
   [2,-1,-1,-1,-1,-1],
   [-1,-1,-1,-1,1,-1],
  ],
  retreatRequired:true,strictRetreat:true,linkedSupply:true,hangarDefense:true,hangarAbsorb:true,
  winnerTakesFull:true,noDrawRefund:true,independent:true,
 };
 // Neutral tiles are [1, 2, 3, 4]. Pair 0 = [1, 2] (U1|U2, P0|P5), Pair 1 = [3, 4] (U2|U3, P1|P6).
 // Seat 0 owns [0, 2] and captured 2 already (found[2] has P5|U2). Seat 0 has all P (1023) + U1,U2 (3072), missing U3!
 // Tile 1 (pair 0) has duplicate K0 and U1 (NO U3). Tile 3 (pair 1) has physical U3 (bit 12)!
 // v9 must prefer tile 3 (physical U3) over tile 1 (duplicate K)!
 const uOwners=[0,2,0,2,2,1];
 const uView={balances:{0:10,2:10},reserve:0,types:1023|3072,found:{2:32|(1<<11)}};
 const uDecision=tactical(uMap,uOwners,0,uView,{},10,{defendCapital:false});
 assert.equal(uDecision.order.kind,1);
 assert([3,4].includes(uDecision.order.target),'Must prioritize physical U3 tile (pair 1) over duplicate K tile (1)');
});

test('capitalGuard v9 counts reserve in capital defense, never emits Reinforce->home, and prioritizes BFS chokepoints',()=>{
 const m={
  n:2,homes:[0,5],cells:[[0,0],[1,0],[2,0],[1,1],[3,0],[4,0]],
  initial:[0,2,2,2,2,1],labels:['A1','A2','A3','B2','A4','A5'],
  links:[
   [-1,1,-1,3,-1,-1], // 0 home -> 1, 3
   [-1,2,-1,-1,0,-1], // 1 -> 0, 2
   [-1,4,-1,-1,1,-1], // 2 -> 1, 4
   [-1,-1,-1,-1,0,-1],// 3 -> 0 (Wait: make 3 link to 2 so 3 is a frontier cell)
   [-1,5,-1,-1,2,-1], // 4 -> 2, 5
   [-1,-1,-1,-1,4,-1],// 5 enemy home -> 4
  ],
  retreatRequired:true,strictRetreat:true,linkedSupply:true,hangarDefense:true,hangarAbsorb:true,
  winnerTakesFull:true,noDrawRefund:true,independent:true,
 };
 m.links[3]=[2,-1,-1,-1,0,-1];
 m.links[2]=[-1,4,-1,3,1,-1];
 // Direct enemy adjacent to home (cell 1 is enemy) with reserve=15 defending home:
 // Even with homeBal=1, dHome=4, reserve=15 -> effective defense 20 easily holds direct=7!
 // So capitalGuard must NOT trigger passive defense or Reinforce -> home!
 const directThreatOwners=[0,1,2,0,1,1];
 const safeByReserve=tactical(m,directThreatOwners,0,{balances:{0:1,3:1},reserve:15,types:0,found:{}},{},10);
 assert.equal(safeByReserve.defensive,undefined,'Reserve defends capital without passive capitalGuard');
 assert(!(safeByReserve.order.kind===3&&safeByReserve.order.target===0),'Must never emit Reinforce -> home when hangarDefense holds');

 // Even if reserve=0 and home is overwhelmed, capitalGuard must NEVER emit kind===3 -> home!
 const overwhelmed=tactical(m,directThreatOwners,0,{balances:{0:1,3:1},reserve:0,types:0,found:{}},{},10);
 assert(!(overwhelmed.order.kind===3&&overwhelmed.order.target===0),'Must never emit Reinforce -> home even with 0 reserve');

 // BFS chokepoint priority: cell 1 connects {2, 3} with 18 troops and is threatened by enemy at 4->2->1?
 // Put enemy adjacent to chokepoint 1 (at cell 2) and enemy adjacent to non-chokepoint 3 (no, make 2 a chokepoint connecting {3,4}!).
 const cpMap={
  n:2,homes:[0,6],cells:[[0,0],[1,0],[2,0],[3,0],[3,1],[2,1],[4,0]],
  initial:[0,2,2,2,2,2,1],labels:['A1','A2','A3','A4','B4','B3','A5'],
  links:[
   [-1,1,-1,5,-1,-1],  // 0 home -> 1, 5
   [-1,2,-1,-1,0,-1],  // 1 gateway/chokepoint -> 0, 2
   [-1,3,-1,4,1,-1],   // 2 chokepoint connecting {3,4} -> 1, 3, 4
   [-1,-1,-1,-1,2,6],  // 3 -> 2, 6(enemy)
   [-1,-1,-1,-1,2,-1], // 4 -> 2
   [-1,-1,-1,-1,0,6],  // 5 non-chokepoint gateway -> 0, 6(enemy)
   [-1,-1,-1,-1,3,5],  // 6 enemy home -> 3, 5
  ],
  retreatRequired:true,strictRetreat:true,linkedSupply:true,hangarDefense:true,hangarAbsorb:true,
  winnerTakesFull:true,noDrawRefund:true,independent:true,
 };
 // Owners: 0 owns {0, 1, 2, 4, 5}, enemy 1 owns {3, 6}.
 // Gateway 1 is an articulation point protecting {2, 4} (when threatened at 2, wait: enemy 3 is adjacent to 2!).
 // Gateway 5 is a leaf (non-chokepoint) also adjacent to enemy 6.
 // Both 2 (chokepoint) and 5 (leaf) are threatened by 1 enemy; 2 should get prioritized over 5!
 const cpOwners=[0,0,0,1,0,0,1];
 const cpView={balances:{0:1,1:1,2:1,4:10,5:1},reserve:8,types:0,found:{}};
 const cpDecision=tactical(cpMap,cpOwners,0,cpView,{},5);
 assert.equal(cpDecision.defensive,true);
 assert.equal(cpDecision.order.target,2,'Must prioritize guarding supply-line articulation point over leaf');
});

test('tactical v9 never reinforces No Link enclaves, reconnects fragment enclaves, cuts opponent supply, and factors prizePool into breakEven',()=>{
 const m=v9LineMap();
 // Seat 0 owns home 0, enclave {3, 4}; seat 1 owns 1, 2, 5.
 // Enclave {3,4} has low troops and needs reinforcement, while linked home 0 has 1.
 // tactical MUST NOT emit kind===3 targeting No Link cell 3 or 4!
 const owners=[0,1,1,0,0,1];
 const view={balances:{0:1,3:2,4:2},reserve:10,types:0,found:{3:33|(1<<10)}};
 const dec=tactical(m,owners,0,view,{},5,{defendCapital:false});
 assert(!(dec.order.kind===3&&!linkedSystems(m,owners,0).has(dec.order.target)),'Must never reinforce a No Link cell');

 // Reconnecting enclave holding fragments: seat 0 has linked {0, 1} and enclave {3} with fragments.
 // Cell 2 bridges linked {0,1} and enclave {3}. Cell 2 should be prioritized over random non-bridge neutral!
 const bridgeMap={
  n:2,homes:[0,5],cells:[[0,0],[1,0],[2,0],[3,0],[0,1],[4,0]],
  initial:[0,2,2,2,2,1],labels:['A1','A2','A3','A4','B1','A5'],
  links:[
   [-1,1,-1,4,-1,-1],
   [-1,2,-1,-1,0,-1],
   [-1,3,-1,-1,1,-1],
   [-1,-1,-1,-1,2,-1],
   [0,-1,-1,-1,-1,5],
   [-1,-1,-1,-1,4,-1],
  ],
  retreatRequired:true,strictRetreat:true,linkedSupply:true,hangarDefense:true,hangarAbsorb:true,
  winnerTakesFull:true,noDrawRefund:true,independent:true,
 };
 const bridgeOwners=[0,0,1,0,2,1];
 const bridgeView={balances:{0:1,1:10,3:8},reserve:0,types:1023,found:{3:33|(1<<10)|(1<<11)}};
 const bridgeMove=tactical(bridgeMap,bridgeOwners,0,bridgeView,{[2]:1,[4]:1},10,{defendCapital:false});
 assert.equal(bridgeMove.order.kind,1);
 assert.equal(bridgeMove.order.target,2,'Must prioritize capturing bridge to reconnect fragment enclave');

 // Cutting opponent supply line: seat 0 (cell 0 -> cell 1, cell 0 -> cell 4) can attack enemy cell 2 (chokepoint cutting enemy 3,4) vs leaf cell 4!
 const cutMap={
  n:2,homes:[0,5],cells:[[0,0],[1,0],[2,0],[3,0],[0,1],[2,-1]],
  initial:[0,2,2,2,2,1],labels:['A1','A2','A3','A4','B1','Z3'],
  links:[
   [-1,1,-1,4,-1,-1],  // 0 home -> 1, 4
   [-1,2,-1,-1,0,-1],  // 1 -> 0, 2
   [-1,3,-1,-1,1,5],   // 2 enemy chokepoint -> 1, 3, 5(enemy home)
   [-1,-1,-1,-1,2,-1], // 3 enemy leaf -> 2
   [0,-1,-1,-1,-1,-1], // 4 enemy leaf -> 0
   [-1,-1,2,-1,-1,-1], // 5 enemy home -> 2
  ],
  retreatRequired:true,strictRetreat:true,linkedSupply:true,hangarDefense:true,hangarAbsorb:true,
  winnerTakesFull:true,noDrawRefund:true,independent:true,
 };
 // Enemy owns 2, 3, 4, 5 (wait: make 4 connected to 5 too so 4 is an enemy leaf, 2 cuts off 3!).
 cutMap.links[4]=[0,-1,-1,-1,-1,5];
 cutMap.links[5]=[-1,-1,2,-1,4,-1];
 const cutOwners=[0,0,1,1,1,1];
 const cutView={balances:{0:10,1:10},reserve:0,types:0,found:{}};
 const cutOrder=tactical(cutMap,cutOwners,0,cutView,{[2]:1,[4]:1},10,{defendCapital:false});
 assert.equal(cutOrder.order.kind,1);
 assert.equal(cutOrder.order.target,2,'Must prioritize cutting opponent supply line articulation point');

 // Factor prizePool into breakEven:
 // On 4-seat map (prizePool=60), closing with 35 troops (< v8 breakEven 55) is profitable in v9 because prizePool=60 > entry=27.5!
 const closeMap={
  n:4,homes:[0,4,5,6],cells:[[0,0],[1,0],[2,0],[0,1],[3,0],[3,1],[3,2]],
  initial:[0,2,2,2,1,2,3],labels:['A1','A2','A3','B1','A4','B4','C4'],
  links:[
   [-1,1,-1,3,-1,-1],
   [-1,2,-1,-1,0,-1],
   [-1,4,-1,-1,1,-1],
   [0,-1,-1,-1,-1,-1],
   [-1,-1,-1,-1,2,-1],
   [-1,-1,-1,-1,-1,-1],
   [-1,-1,-1,-1,-1,-1],
  ],
  retreatRequired:true,strictRetreat:true,linkedSupply:true,hangarDefense:true,hangarAbsorb:true,
  winnerTakesFull:true,noDrawRefund:true,independent:true,
 };
 // Neutral tile 1 is pair 0 -> holds P0|P5 and U1|U2; missing only P0 (1023 & ~1) + U1,U2,U3 (7168).
 const econ=prizeCost(4,15);
 const closeView={balances:{0:10,3:10},reserve:0,types:(1023&~1)|7168,found:{}};
 const closeMove=tactical(closeMap,[0,2,1,0,1,2,3],0,closeView,{},10,{defendCapital:false,economy:econ});
 assert.equal(closeMove.order.kind,1);
 assert.equal(closeMove.order.target,1,'Should close immediately when prizePool makes win profitable');
});

test('full v9 AI simulations across n=2..8 produce zero illegal orders',()=>{
 for(let n=2;n<=8;n++){
  const m=boardFor({version:9,humans:1,npcs:n-1,rounds:15,seed:9000+n});
  const b=generate(m,5000+n);
  const owners=m.initial.slice(),troops=b.troops.slice(),alive=(1<<n)-1;
  const views=m.homes.map(h=>({balances:{[h]:10},reserve:10,types:0,found:{}}));
  const mems=m.homes.map(()=>({}));
  let curAlive=alive;
  for(let slot=0;slot<n*15;slot++){
   const seat=slot%n;
   if(!(curAlive&(1<<seat)))continue;
   const remaining=15-Math.floor(slot/n);
   const {order}=tactical(m,owners,seat,views[seat],mems[seat],remaining,{economy:prizeCost(n,15)});
   const before=owners.slice(),beforeAlive=curAlive;
   const checked=validate(m,owners,seat,views[seat],order);
   let result=0;
   if(checked.kind===2){
    result=1;
    for(const [src,amt] of checked.parts){troops[src]-=amt;views[seat].balances[src]=troops[src];}
    troops[checked.target]+=checked.amount;views[seat].balances[checked.target]=troops[checked.target];
   }else if(checked.kind===3){
    result=1;
    views[seat].reserve-=checked.amount;
    troops[checked.target]+=checked.amount;views[seat].balances[checked.target]=troops[checked.target];
   }else if(checked.kind===1){
    const j=checked.target,victim=owners[j];
    const oppRes=victim<n&&m.homes[victim]===j&&(curAlive&(1<<victim))?views[victim].reserve:0;
    const win=checked.amount>troops[j]+oppRes+defence(m,owners,j);
    result=win?3:1;
    if(!win){
     const s0=checked.parts[0][0];
     troops[s0]-=1;troops[j]+=1;views[seat].balances[s0]=troops[s0];
     if(victim<n)views[victim].balances[j]=troops[j];
    }else{
     for(const [src,amt] of checked.parts){troops[src]-=amt;troops[j]+=amt;views[seat].balances[src]=troops[src];}
     if(victim<n){
      delete views[victim].balances[j];
      if(m.homes[victim]===j&&(curAlive&(1<<victim))){
       curAlive&=~(1<<victim);
       troops[j]+=views[victim].reserve;
       views[victim].reserve=0;
       views[seat].types|=views[victim].types&1023;
       for(let c=0;c<owners.length;c++)if(owners[c]===victim)owners[c]=n;
       views[victim].balances={};
      }
     }
     owners[j]=seat;views[seat].balances[j]=troops[j];
     views[seat].types|=b.pieces[j];views[seat].found[j]=b.pieces[j];
     if((views[seat].types&8191)===8191)result|=4;
    }
   }
   const move={seat,kind:checked.kind,target:checked.target,sources:checked.parts.map(([s])=>s),result};
   for(let p=0;p<n;p++){
    observe(mems[p],m,before,p,move,p===seat?checked.amount:undefined,{rounds:15,alive:curAlive,beforeAlive,owners});
   }
   if(result&4)break;
  }
 }
});

test('rooms v9 startMessage, provision v9 steps, and static allowlists for fx.mjs',async()=>{
 const r=createRoom('0x1111111111111111111111111111111111111111',{humans:2,npcs:2,rounds:30,visibility:'public',funding:'players'},undefined,{version:9});
 assert.equal(r.config.version,9);
 const msg=startMessage(r,'500000','nonce-9');
 assert.match(msg,/Ranked v9/);
 assert.match(msg,/U1–U3/);
 assert.match(msg,/no K→U conversion/);
 assert.match(msg,/Link to Capital/);
 assert.match(msg,/Capital \+ Fleet Reserve/);
 assert.match(msg,/Winner Takes Full Prize Pool \+ Unclaimed\/Neutral Loot/);
 assert.match(msg,/no player prize refunds/);

 assert.equal(arenaModel(9),'RankArenaV9');
 for(const stepName of ['RankBoardV9','RankSecretsV9','SettlementV9','RankCombatV9','RankAwardsV9','RankEntry','RankArenaV9','GameFactoryV9']){
  assert(deploymentSteps(9).includes(stepName),'Missing v9 deployment step '+stepName);
 }
 assert.deepEqual(deploymentArgs('GameFactoryV9',{RankArenaV9:'0x123'},null,null,9),['0x123']);
 const call=creationCallV8(r.config,'0x'+'1'.repeat(64),['0x1','0x2'],0,['0x1','0x2','0x3','0x4'],'0x5',boardFor(r.config));
 assert.equal(call.method,'createV8');

 const previewSrc=await readFile(new URL('./preview.mjs',import.meta.url),'utf8');
 const serverSrc=await readFile(new URL('./server.mjs',import.meta.url),'utf8');
 assert.match(previewSrc,/publicFile\(path.pathname\)/);
 assert.match(serverSrc,/servePublic\(req,res,path\)/);
 assert.equal(publicFile('/fx.mjs'),'fx.mjs');
});
