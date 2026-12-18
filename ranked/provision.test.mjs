import test from 'node:test';
import assert from 'node:assert/strict';
import {provision,steps,prizeSteps,reusedLibraries,retreatReuse,deploymentArgs} from './provision.mjs';
import {boardFor,economyFor,fundingFor,roundAt,seedPlan} from './public/openings.mjs';
import {createRoom,lookup,startMessage} from './rooms.mjs';
test('only the first signed game deploys the implementation, with recovery',async()=>{
 let record,fail=true;
 const sent=[];
 const read=async()=>structuredClone(record);
 const write=async state=>{record=structuredClone(state)};
 const deploy=async(name,addresses)=>{
  if(name==='Settlement'&&fail){fail=false;throw Error('Network')}
  if(name==='GameFactory')assert.deepEqual(deploymentArgs(name,addresses),[addresses.RankArenaV3]);
  sent.push(name);return '0x'+sent.length.toString(16).padStart(40,'0');
 };
 await assert.rejects(provision('first',read,write,deploy),/Network/);
 await assert.rejects(provision('second',read,write,deploy),/Waiting/);
 const first=await provision('first',read,write,deploy);
 assert.deepEqual(await provision('second',read,write,deploy),first);
 assert.deepEqual(sent,steps);
 assert.throws(()=>deploymentArgs('another',{}));
});
test('new rooms sign the public layout, the exact stake and a gas estimate rather than a spending cap',()=>{
 for(let n=2;n<=8;n++)for(const rounds of [5,15,30,50]){
  const room=createRoom('owner',{humans:1,npcs:n-1,visibility:'private',version:1,seed:-1,rounds});
  assert.equal(room.config.version,7);
  const a=boardFor(room.config),b=boardFor(JSON.parse(JSON.stringify(room.config)));
  assert.deepEqual(a,b);
  const plan=seedPlan(a);
  assert.equal(plan[0].size,1);assert.equal(plan.reduce((s,x)=>s+x.size,0),Math.floor((a.cells.length-n)/2));
  const terms=startMessage(room,'990000000000000','challenge');
  assert(terms.includes('Ranked v7 / sponsored payouts'));
  assert(terms.includes('decoding X and completing the Safe Retreat Code'));
  assert(terms.includes('Human winner receives the full pool.'));
  assert(terms.includes('Map seed '+room.config.seed+' /'));
  assert(terms.includes('Sponsor: '+lookup(room.config).stake+' cZAMAMock'));
  assert(terms.includes('990000000000000 wei'));
  assert(terms.includes('actual gas is paid from the available sponsor balance'));
  assert(!terms.includes('maximum 990000000000000'));
  for(let first=0;first<n;first++)for(let turn=0;turn<n*rounds;turn++){
   assert.equal(roundAt(first+turn,first,n,rounds),1+Math.floor(turn/n));
  }
 }
 assert.equal(economyFor({humans:1,npcs:3,rounds:30,version:2}).stake,242.5);
 assert.equal(economyFor({humans:2,npcs:4,rounds:15}).stake,527.5);
});
test('v4 uses the pinned libraries and provisions only the prize library, implementation and factory',async()=>{
 let state;
 const base=Object.fromEntries(reusedLibraries.map(name=>[name,'0x'+'1'.repeat(40)]));
 const deployed=[];
 const addresses=await provision('signed',async()=>state,async s=>{state=s},async(name,known)=>{
  deployed.push(name);
  if(name==='GameFactory')assert.deepEqual(deploymentArgs(name,known,null,null,4),[known.RankArenaV4]);
  return '0x'+'2'.repeat(40);
 },{version:4,base});
 assert.deepEqual(deployed,prizeSteps);
 for(const name of reusedLibraries)assert.equal(addresses[name],base[name]);
 assert.equal(economyFor({humans:1,npcs:2,rounds:30,version:4}).stake,130.5);
});
test('v5 reuses compatible libraries and links new discovery and combat alongside the v5 arena',async()=>{
 let state;
 const base=Object.fromEntries(retreatReuse.map(name=>[name,'0x'+'1'.repeat(40)]));
 const deployed=[];
 const addresses=await provision('signed',async()=>state,async s=>{state=s},async(name,known)=>{
  deployed.push(name);
  if(name==='GameFactory')assert.deepEqual(deploymentArgs(name,known,null,null,5),[known.RankArenaV5]);
  return '0x'+'2'.repeat(40);
 },{version:5,base});
 assert.deepEqual(deployed,['RankSecrets','RankCombat','RankArenaV5','GameFactory']);
 for(const name of retreatReuse)assert.equal(addresses[name],base[name]);
 assert.equal(economyFor({humans:1,npcs:2,rounds:30,version:5}).stake,130.5);
});
test('player-funded terms reserve only the sponsor share and pin the full wallet entry',()=>{
 const room=createRoom('owner',{humans:2,npcs:2,rounds:30,visibility:'private',funding:'players'});
 assert.equal(room.config.version,7);
 assert.deepEqual(fundingFor(room.config),{perPlayer:32.5,sponsored:110});
 const terms=startMessage(room,'990000000000000','challenge');
 assert(terms.includes('Ranked v7 / player-funded entry'));
 assert.match(terms,/Each human funds 32.5 cZAMAMock/);
 assert.match(terms,/Sponsor: 110 cZAMAMock/);
 assert.throws(()=>createRoom('owner',{humans:0,npcs:4,rounds:30,visibility:'private',funding:'players'}));
});
