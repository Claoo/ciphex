import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoom,present,update,settings,lookup,startMessage} from './rooms.mjs';
import {boardFor} from './public/openings.mjs';
import {layout} from './public/rules.mjs';
import {generate,match} from './simulate.mjs';
import {capacity,slots} from '../arena/capacity.mjs';

const config={humans:3,npcs:2,rounds:15,visibility:'private'};
test('private links are unique, revocable and single-seat',()=>{
 const r=createRoom('A',config);
 const cmd=(actor,op,other)=>update(r,actor,{op,seat:1,revision:r.revision,...other});
 assert.equal(present(r,'B'),null);
 const code=r.seats[1].code;
 const guest=present(r,'B',code);
 assert(guest.seats[1].eligible&&!guest.seats[2].eligible);
 assert(!guest.seats.some(s=>s.code));
 assert.throws(()=>cmd('B','reserve'));
 cmd('A','reserve',{address:'B'});
 assert.equal(present(r,'C',code),null);
 assert.equal(present(r,'C',r.seats[1].code),null);
 assert.throws(()=>cmd('A','start'));
 cmd('B','join');
 assert.throws(()=>cmd('B','join',{seat:2,code:r.seats[2].code}));
 assert.throws(()=>cmd('B','leave',{revision:1}));
 cmd('B','leave');
 assert.equal(present(r,'B',code),null);
 cmd('A','cancel');assert.equal(present(r,'A'),null);
});
test('public reservations and duplicate claims',()=>{
 const r=createRoom('A',{...config,visibility:'public'});
 update(r,'A',{op:'reserve',address:'B',seat:2,revision:0});
 assert(!present(r,'B').seats[1].eligible);
 assert(!present(r,'C').seats[2].eligible);
 update(r,'C',{op:'join',seat:1,revision:1});
 assert.throws(()=>update(r,'D',{op:'join',seat:1,revision:2}));
});
test('humans select capitals without moving wallets, NPCs fill the remaining positions',()=>{
 for(let n=2;n<=8;n++){
  const r=createRoom('A',{...config,humans:1,npcs:n-1,funding:'players'});
  const baseline=boardFor(r.config);
  assert.equal(present(r,'A').positions[0].canMove,false);
  update(r,'A',{op:'position',position:n-1,revision:0});
  const match=boardFor(r.config);
  assert.deepEqual(match.cells,baseline.cells);
  assert.deepEqual(match.homes,[baseline.homes[n-1],...baseline.homes.slice(1,n-1),baseline.homes[0]]);
  assert.equal(match.initial[match.homes[0]],0);
  assert.deepEqual(r.seats.map(s=>s.address),['A']);
  assert(startMessage(r,'100','nonce').includes('A → '+match.labels[match.homes[0]]));
  assert.throws(()=>update(r,'A',{op:'position',position:0,revision:0}),/lobby changed/);
  update(r,'A',{op:'start',revision:1});
  assert.throws(()=>update(r,'A',{op:'position',position:0,revision:2}));
 }
});
test('a guest can claim an NPC capital with an invitation and locked positions stay occupied',()=>{
 const r=createRoom('A',config);
 const cmd=(actor,op,body)=>update(r,actor,{op,revision:r.revision,...body});
 cmd('A','reserve',{seat:1,address:'B'});
 cmd('A','reserve',{seat:2,address:'C'});
 assert.throws(()=>cmd('A','position',{position:1}),/unavailable/);
 assert.throws(()=>cmd('F','position',{position:3}),/unavailable/);
 assert.equal(present(r,'B').positions[3].joinSeat,1);
 assert.equal(present(r,'B').positions[2].joinSeat,-1);
 assert.throws(()=>cmd('B','join',{seat:1,position:2}),/unavailable/);
 assert.throws(()=>cmd('B','join',{seat:-1,position:2}),/unavailable/);
 cmd('B','join',{seat:1,position:3});
 assert.equal(present(r,'A').positions[3].seat,1);
 assert.throws(()=>cmd('C','join',{seat:2,position:3}),/unavailable/);
 cmd('B','position',{position:4});
 cmd('C','join',{seat:2,position:2});
 assert.deepEqual(r.seats.map(s=>s.address),['A','B','C']);
 assert.deepEqual(r.config.capitals,[0,4,2,1,3]);
});
test('every map and duration has a valid stake and an isolated reservation',()=>{
 for(let n=2;n<=8;n++)for(let h=0;h<=n;h++)for(const rounds of [5,15,30,50]){
  const c=settings({...config,humans:h,npcs:n-h,rounds}),m=layout(n),l=lookup(c);
  assert.equal(l.systems,m.cells.length);
  const entry={id:'a',config:c,rankedStake:l.stake,gasWei:'100'};
  const pool=capacity([entry],[]);
  assert.equal(pool.free,slots-1);assert.equal(pool.held,l.stake);
  assert.equal(pool.fundedStake,0);
  const receipts=[{label:'a:shield',status:1,costWei:'1'}];
  assert.equal(capacity([entry],receipts).fundedStake,l.stake);
  entry.completed=true;assert.equal(capacity([entry],receipts).held,0);
 }
 for(const v of [{humans:-1},{npcs:6},{humans:1.5},{rounds:51},{visibility:'other'}])assert.throws(()=>settings({...config,...v}));
});
test('paired simulations preserve initial boards and troop accounting',()=>{
 for(let n=2;n<=8;n++){
  const m=layout(n),board=generate(m,n*100000);
  const a=match(m,board,90);match(m,board,20);
  assert.deepEqual(match(m,board,90),a);
  assert.deepEqual(board,generate(m,n*100000));
 }
});
