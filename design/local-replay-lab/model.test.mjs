import test from 'node:test';
import assert from 'node:assert/strict';
import {simulate,createState,applyOrder,choices,types} from './model.mjs';
import {linkedSystems} from '../../ranked/public/rules.mjs';
import {ReplayClock} from './replay-clock.mjs';
import {makeServer} from './server.mjs';

test('all 21 adaptive configurations preserve units, labels and historical fragment masks',()=>{
 for(let seats=2;seats<=8;seats++)for(const rounds of choices(seats)){
  const game=simulate({seats,rounds,seed:42});
  assert(game.summary.moves<=seats*rounds);
  assert.equal(new Set(game.map.labels).size,game.map.cells.length);
  assert(game.map.labels.every(x=>/^[A-Z]+[0-9]+$/.test(x)));
  assert.equal(game.frames[0].move,null);assert(game.frames.at(-1).ended);
  for(const frame of game.frames){
   assert.equal(frame.troops.reduce((a,b)=>a+b,0)+frame.reserves.reduce((a,b)=>a+b,0)+frame.forfeited+frame.withdrawn,game.summary.initialUnits);
   for(let p=0;p<seats;p++){
    const m={...game.map};
    const mask=(frame.alive&(1<<p))?[...linkedSystems(m,frame.owners,p)].reduce((v,i)=>v|frame.fragments[i],0):0;
    assert.equal(frame.known[p],mask);
   }
  }
 }
});
test('same seed and profile produce identical replay, while large map reserve stays explicit',()=>{
 const opts={seats:8,rounds:60,seed:17};assert.deepEqual(simulate(opts),simulate(opts));
 const s=createState(opts);applyOrder(s,0,{kind:0});
 assert.equal(s.memories[0]._initReserve,30);assert.equal(s.memories[0].oppReserves[1],30);
 assert.throws(()=>applyOrder(s,0,{kind:0}),/Wrong turn/);
});
test('capital capture inherits K/X, never synthesizes U; historical frame remains unchanged',()=>{
 const s=createState({seats:2,rounds:30,seed:42});
 const dst=s.m.homes[1],src=s.m.links[dst].find(i=>i>=0);
 s.owners[src]=0;s.troops[src]=100;s.troops[dst]=1;s.reserves[1]=5;
 s.known[1]=8191n<<48n;s.packed[dst]=0n;
 s.initialUnits=s.troops.reduce((a,b)=>a+b,0)+s.reserves.reduce((a,b)=>a+b,0);
 const initial=structuredClone(s.frames[0]);
 const move=applyOrder(s,0,{kind:1,target:dst,parts:[[src,90]]});
 assert.equal(move.result&3,3);assert.equal(types(s.packed[dst]),1023);
 assert.equal(s.troops[dst],96);assert.equal(s.reserves[1],0);
 assert.deepEqual(s.frames[0],initial);assert.equal(s.frames[0].fragments[dst],0);
});
test('1x and 10x clocks reach the same final frame and pause/speed changes preserve position',()=>{
 for(const speed of [1,10]){
  const c=new ReplayClock(50);assert.equal(c.index,0);assert(!c.playing);c.setSpeed(speed);c.play();
  for(let i=0;i<1000&&c.playing;i++)c.advance(.1);
  assert.equal(c.index,50);assert(!c.playing);c.play();assert.equal(c.index,0);
  c.advance(.3);const position=c.position;c.setSpeed(4);assert.equal(c.position,position);
  c.pause();c.advance(10);assert.equal(c.position,position);c.seek(12);assert.equal(c.index,12);
  assert.throws(()=>c.setSpeed(11));
 }
});
test('JSON-only server serves synthetic fixtures and rejects file access and invalid input',async()=>{
 const server=makeServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const base='http://127.0.0.1:'+server.address().port;
  assert.equal((await(await fetch(base+'/health')).json()).scope,'local synthetic backend only');
  assert.equal((await(await fetch(base+'/api/profiles')).json()).profiles.length,7);
  assert.equal((await(await fetch(base+'/api/simulate?seats=2&rounds=20&seed=42')).json()).source,'local-clear-synthetic-v9');
  assert.equal((await fetch(base+'/api/simulate?seats=99')).status,400);
  assert.equal((await fetch(base+'/ranked/public/presentation/assets.mjs')).status,404);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
