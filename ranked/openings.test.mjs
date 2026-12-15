import test from 'node:test';
import assert from 'node:assert/strict';
import {generate,match,random} from './simulate.mjs';
import {layout,defence,cost} from './public/rules.mjs';
import {openingLayout,openingReserve,openingCost,splitOpening} from './openings.mjs';
import {boardFor,economyFor,neutralLimit} from './openings.mjs';

test('v3 gives both opening choices to each player, including the unpaired neutral',()=>{
 for(let n=2;n<=8;n++){
  const config={version:3,humans:1,npcs:n-1,seed:4145273384,rounds:15};
  const m=boardFor(config),observed=m.cells.map(()=>new Set());
  const fee=economyFor(config);
  assert.equal(fee.stake,fee.entry*n+2*fee.rate*(m.cells.length-n));
  for(let seed=0;seed<64;seed++){
   const b=generate(m,seed);
   b.troops.forEach((v,i)=>observed[i].add(v));
   for(const home of m.homes){
    const neighbors=m.links[home].filter(j=>j>=0&&m.initial[j]===n);
    assert(neighbors.length>=2);
    for(const j of neighbors)assert(b.troops[j]+defence(m,m.initial,j)<7);
   }
   if(seed<4)match(m,b,10,15,false,10,'tactical',seed%n);
  }
  observed.forEach((values,j)=>assert.deepEqual([...values].sort(),m.homes.includes(j)?[10]:[0,1,2]));
 }
});
test('B5 public attack bound follows donations, never assumes a cap after elimination',()=>{
 const m=boardFor({version:3,seed:4145273384,humans:1,npcs:1});
 const i=m.labels.indexOf('B5'),owners=m.initial.slice();owners[m.labels.indexOf('A4')]=0;
 assert.equal(defence(m,owners,i),3);
 const move={target:i,kind:1,result:1};
 const frames=[{owners},{owners,move},{owners,move:{...move,result:0}},{owners:owners.map((o,k)=>k===i?1:o)},{owners}];
 assert.deepEqual(frames.map((_,k)=>neutralLimit(m,frames,k,i)),[2,3,3,null,null]);
 assert.equal(neutralLimit(layout(2),frames,0,i),null);
});

test('all eight encrypted draws yield one legal first target with 10 troops conserved',()=>{
 const values=Array.from({length:8},(_,k)=>splitOpening(k+1));
 assert.deepEqual(values,[1,2,3,4,6,7,8,9]);
 for(const x of values)assert.notEqual(x+4<9,10-x+4<9);
});
test('all public layouts cover every capital exactly once and keep neutral funding',()=>{
 for(let n=2;n<=8;n++){
  const prior=layout(n);
  for(const shuffle of [null,random(999*n)]){
   const m=openingLayout(n,shuffle),{tiles,pairs}=m.opening;
   const neutral=prior.initial.flatMap((owner,i)=>owner===n?[i]:[]);
   assert.equal(pairs.size,n);
   assert.deepEqual(tiles.slice().sort((a,b)=>a-b),neutral);
   for(const [seat,home] of m.homes.entries()){
    const k=[...pairs][seat],both=tiles.slice(2*k,2*k+2);
    assert.equal(both.length,2);
    for(const j of both){
     assert(m.links[home].includes(j));
     assert.equal(defence(m,m.initial,j),4);
     assert.deepEqual(m.links[j].filter(i=>i>=0&&m.initial[i]!==n),[home]);
    }
   }
   for(let i=0;i<20;i++){
    const seed=n*100000+i,b=generate(m,seed);
    assert.deepEqual(b.pieces,generate(prior,seed).pieces);
    assert.equal(b.troops.reduce((s,x)=>s+x,0),n*10+5*neutral.length);
    for(const k of pairs){
     const x=b.troops[tiles[2*k]],y=b.troops[tiles[2*k+1]];
     assert.equal(x+y,10);assert(Math.min(x,y)<=4);
    }
    const a=match(m,b,10,15,false,10,'tactical',i%n);
    assert.equal(a.blockedStart,0);assert(a.reachable.every(Boolean));
   }
  }
 }
});
test('opening stake and withdrawal unit prices are consistent, legacy prices stay pinned',()=>{
 assert.equal(cost(6,15).stake,527.5);
 for(let n=2;n<=8;n++)for(const rounds of [5,15,30,50]){
  const m=layout(n),r=openingReserve(rounds),c=openingCost(n,rounds);
  assert.equal(r,rounds<=15?10:20);
  assert.equal(c.entry,c.rate*(15+r+rounds));
  assert.equal(c.stake,c.entry*n+5*c.rate*(m.cells.length-n));
 }
});
