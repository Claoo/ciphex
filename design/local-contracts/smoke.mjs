import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';

export async function smoke(service,{root}) {
  const api=service.api,checks=[];
  const info=await api({op:'catalog'});assert.equal(info.chainId,31337);assert.equal(info.profiles.length,7);
  let l=await api({op:'create',config:{seats:2,mode:'blitz',seed:42}});
  assert.equal(l.stage,'lobby');assert.equal(l.config.rounds,20);
  await assert.rejects(api({op:'start',id:l.id}),/Payment must/);
  const initialWallet=info.wallet.backing;
  l=await api({op:'pay',id:l.id});assert.equal(l.stage,'paid');assert.equal(initialWallet-l.wallet.backing,l.economy.stake);
  const paidCount=l.transactions.length;l=await api({op:'pay',id:l.id});assert.equal(l.transactions.length,paidCount);checks.push('exact backing debit and idempotent on-chain checkout');
  l=await api({op:'start',id:l.id});assert.equal(l.stage,'playing');assert.equal(l.canAct,true);
  assert(l.game.frames.every(f=>f.views.slice(1).every(v=>v===null)&&!f.observer));
  assert(l.game.frames.every(f=>!f.move||!Object.hasOwn(f.move,'amount')));
  assert(l.projection.units.some(v=>v===null));checks.push('live human-only projection; no neutral or NPC private leak');
  const before=l.revision;
  await assert.rejects(api({op:'act',id:l.id,revision:before,order:{kind:1,target:-1,parts:[]}}));
  assert.equal((await api({op:'view',id:l.id})).revision,before);
  l=await api({op:'act',id:l.id,revision:before,order:{kind:0,target:0,parts:[]}});
  await assert.rejects(api({op:'act',id:l.id,revision:before,order:{kind:0,target:0,parts:[]}}),/Stale|not playing/);
  checks.push('invalid command rejected; stale revision cannot duplicate a transaction');
  for(let turn=0;turn<65&&l.stage!=='complete';turn++){
    if(l.busy){await new Promise(r=>setTimeout(r,25));l=await api({op:'view',id:l.id});turn--;continue;}
    l=await api({op:'autoplay',id:l.id,revision:l.revision});
    assert(l.game.frames.every(f=>!f.move||!Object.hasOwn(f.move,'amount')),'Encrypted move amounts must not appear in the public history');
    console.log(JSON.stringify({smokeTurn:turn,stage:l.stage,moves:l.game.frames.length-1}));
  }
  assert.equal(l.stage,'complete');assert.equal(l.results.conserved,true);assert.equal(l.results.totalPaid,l.economy.stake);
  assert(l.transactions.some(t=>t.kind==='payWithBacking'));assert(l.transactions.some(t=>t.kind==='human act'));assert(l.transactions.some(t=>t.kind==='NPC act'));assert(l.transactions.some(t=>t.kind.startsWith('settle')));
  const first=await api({op:'replay',id:l.id,index:0,perspective:l.map.n,filters:{units:true,neutralUnits:true,fragments:true}});
  assert.equal(first.projection.event,null);assert(first.projection.units.every(Number.isInteger));assert(first.projection.fragments.every(Number.isInteger));
  const publicView=await api({op:'replay',id:l.id,index:0,perspective:-1,filters:{units:true,neutralUnits:true,fragments:true}});
  assert(publicView.projection.units.every(v=>v===null));assert(publicView.projection.fragments.every(v=>v===null));
  checks.push('complete match executes contracts, settles exact stake and grants authorized full replay');
  let octans=await api({op:'create',config:{seats:8,mode:'campaign',seed:42}});
  octans=await api({op:'pay',id:octans.id});octans=await api({op:'start',id:octans.id});
  assert.equal(octans.map.cells.length,97);assert.equal(octans.config.rounds,60);
  octans=await api({op:'act',id:octans.id,revision:octans.revision,order:{kind:4,target:0,parts:[]}});
  const deadline=Date.now()+180000;
  while(octans.stage!=='complete'&&Date.now()<deadline){assert.notEqual(octans.stage,'error',octans.error);await new Promise(r=>setTimeout(r,50));octans=await api({op:'view',id:octans.id});}
  assert.equal(octans.stage,'complete');assert.equal(octans.results.conserved,true);assert.equal(octans.results.withdrawals[0],0);
  const octansFirst=await api({op:'replay',id:octans.id,index:0,perspective:8,filters:{units:true,neutralUnits:true,fragments:true}});
  assert.equal(octansFirst.projection.units.length,97);assert(octansFirst.projection.units.every(Number.isInteger));
  checks.push('Octans 60 rounds: human withdrawal, continued NPC contract turns, settlement, 97-cell observer replay');
  const result={source:'local-contracts',checks,matchId:l.id,moves:l.game.frames.length-1,transactions:l.transactions.length,results:l.results,sessionId:info.sessionId,octans:{id:octans.id,moves:octans.game.frames.length-1,transactions:octans.transactions.length,results:octans.results}};
  await mkdir(path.join(root,'artifacts/local-contracts'),{recursive:true});
  await writeFile(path.join(root,'artifacts/local-contracts/smoke.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify(result));
}
