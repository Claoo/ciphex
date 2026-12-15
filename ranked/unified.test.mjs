import test from 'node:test';
import assert from 'node:assert/strict';
import {creationCall,provision,unifiedReuse,deploymentArgs} from './provision.mjs';
import {boardFor,fundingFor,playerFunded} from './public/openings.mjs';
import {createRoom,startMessage} from './rooms.mjs';

test('new rooms sign the same v7 rules across maps, guest types and funding modes',()=>{
 for(let n=2;n<=8;n++)for(const rounds of [5,15,30,50]){
  const readers=Array.from({length:n},(_,i)=>'reader'+i);
  for(const [funding,humans,guest,mode] of [['sponsor',0,false,1],['sponsor',1,true,1],
   ['sponsor',n,false,1],['players',1,false,2],['players',n,false,2],['maker',1,true,3]]){
   const room=createRoom('owner',{humans,npcs:n-humans,guest,rounds,funding,version:4,visibility:'private'},'payer');
   const c=room.config,users=room.seats.map(s=>s.address),m=boardFor(c);
   assert.equal(c.version,7);
   assert.equal(m.retreatRequired,true);assert.equal(m.independent,true);
   assert.deepEqual(m,boardFor({...c,version:6}));
   assert.equal(playerFunded(c),mode===2);
   assert.equal(fundingFor(c).perPlayer>0,mode===2);
   assert.match(startMessage(room,'10000','key'),/Ranked v7/);
   if(guest)assert.deepEqual(users,['payer']);
   const plan=creationCall(c,'id',users,readers,'observer',m);
   assert.equal(plan.method,'createV7');assert.equal(plan.mode,mode);assert.equal(plan.args[7],mode);
   assert.throws(()=>creationCall({...c,funding:'unknown'},'id',users,readers,'observer',m));
   assert.throws(()=>creationCall(c,'id',users,[],'observer',m));
  }
 }
});
test('historical room versions retain their original call and board rules',()=>{
 for(const version of [2,3,4,5,6]){
  const config={version,humans:1,npcs:1,seed:1,rounds:15};
  const m=boardFor(config),call=creationCall(config,'id',['user'],['a','b'],'observer',m);
  assert.equal(!!m.retreatRequired,version>=5);
  assert.equal(playerFunded(config),version===6);
  assert.equal(call.method,'create');assert.equal(call.args.length,7);
 }
});
test('v7 can reuse six libraries and resume between model and factory without resending',async()=>{
 const base=Object.fromEntries(unifiedReuse.map((name,i)=>[name,'0x'+String(i+1).repeat(40)]));
 let record,fail=true;
 const sent=[],read=()=>structuredClone(record),write=value=>{record=structuredClone(value)};
 const run=id=>provision(id,read,write,async(name,addresses)=>{
  if(name==='GameFactory'){
   assert.deepEqual(deploymentArgs(name,addresses,'payer','token',7),[addresses.RankArenaV7]);
   if(fail){fail=false;throw Error('offline')}
  }else assert.deepEqual(deploymentArgs(name,addresses,'payer','token',7),['payer','token']);
  sent.push(name);return '0x'+String(6+sent.length).repeat(40);
 },{version:7,base});
 await assert.rejects(run('a'),/offline/);await assert.rejects(run('b'),/Waiting/);
 assert.deepEqual(await run('a'),await run('b'));
 assert.deepEqual(sent,['RankArenaV7','GameFactory']);assert.equal(Object.keys(base).length,6);
});
