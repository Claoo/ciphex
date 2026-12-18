import test from 'node:test';
import assert from 'node:assert/strict';
import {validate,defence} from '../../../ranked/public/rules.mjs';
import {sector} from '../fixtures.mjs';
import {fixture,viewFor,roles,lockOrder,defaultParts} from './model.mjs';
import {sceneMarkup,combatPlan,motionFrame} from './battle-view.mjs';
const settings={uid:'test',types:[0,1,2,3,4,5,6,7]};
test('1–6 source fixtures use real validation, defence and strict victory comparison',()=>{
 const expected=[4,3,2,1,0,0];
 for(let n=1;n<=6;n++)for(const desired of ['win','loss']){
  const f=fixture(n,defaultParts,desired),d=defence(sector,f.owners,0);
  assert.equal(d,expected[n-1]);assert.equal(f.error,'');
  const order=validate({...sector,n:2},f.owners,0,{balances:f.balances},f.order);
  assert.equal(order.amount,f.order.amount);assert.equal(f.result,order.amount>f.defenderAttack+d?'win':'loss');
 }
});
test('Attack preview totals, source remainder and immutable confirmed snapshot',()=>{
 const f=fixture(3,[4,3,5]);assert.equal(f.order.amount,12);assert.deepEqual(f.order.parts,[[1,4],[2,3],[3,5]]);
 const locked=lockOrder(f);f.order.parts[0][1]=1;f.order.amount=9;assert.equal(locked.order.amount,12);assert.equal(locked.order.parts[0][1],4);
 assert.ok(fixture(1,[8]).error);assert.ok(fixture(3,[0,0,0]).error);
 assert.equal(fixture(1,[7]).error,'');assert.equal(fixture(1,[7]).balances[1]-7,1);
 for(const stage of ['draft','pending','resolved'])assert.deepEqual(viewFor(locked,'attacker',stage).numbers,{total:12,parts:[[1,4],[2,3],[3,5]]});
});
test('Draft routes are private; after submission the public command is common',()=>{
 const f=fixture();assert.equal(viewFor(f,'observer','draft').command,null);assert.equal(viewFor(f,'defender','draft').command,null);
 assert.deepEqual(viewFor(f,'attacker','draft').command.sources,[1,2,3]);
 for(const stage of ['pending','resolved']){
  const command=viewFor(f,'attacker',stage).command;for(const role of roles)assert.deepEqual(viewFor(f,role,stage).command,command);
 }
});
test('All roles see identical combat geometry and motion, with only their numeric payload',()=>{
 const f=fixture(),views=roles.map(r=>viewFor(f,r,'pending')),plans=views.map(combatPlan),frames=plans.map(p=>motionFrame(p,5,12,'pending',null));
 assert.deepEqual(plans[0],plans[1]);assert.deepEqual(plans[1],plans[2]);assert.deepEqual(frames[0],frames[1]);assert.deepEqual(frames[1],frames[2]);
 const combat=views.map(v=>sceneMarkup(v,settings).split('<g data-combat>')[1].split('<g data-labels>')[0]);assert.equal(combat[0],combat[1]);assert.equal(combat[1],combat[2]);
 for(const v of views){const svg=sceneMarkup(v,settings);
  assert.equal((svg.match(/data-attacker=/g)||[]).length,9);assert.equal((svg.match(/data-defender=/g)||[]).length,6);
  assert.equal(svg.includes('data-attack-total'),false);assert.equal(svg.includes('data-fleet-value'),v.role==='attacker');assert.equal(svg.includes('data-defender-value'),v.role==='defender');
  assert.equal((svg.match(/data-turret=/g)||[]).length,18);assert.equal((svg.match(/data-defence-value=/g)||[]).length,7);
  assert.ok(!('order' in v.scene.snapshot));
 }
 assert.equal(views[2].numbers,null);assert.ok(!('total' in views[1].numbers));assert.ok(!('defenderAttack' in views[0].numbers));
});
test('Private strengths cannot change animation and result remains hidden while pending',()=>{
 const a=fixture(3,[4,3,5],'win'),b=fixture(3,[2,6,7],'loss');
 for(const role of roles){const av=viewFor(a,role,'pending'),bv=viewFor(b,role,'pending');
  assert.equal(av.result,null);assert.equal(bv.result,null);assert.equal(av.scene.cells[0].owner,1);
  assert.deepEqual(combatPlan(av),combatPlan(bv));
  assert.deepEqual(motionFrame(combatPlan(av),6.8,100,'pending',null),motionFrame(combatPlan(bv),6.8,100,'pending',null));
 }
 assert.equal(viewFor(a,'observer','resolved').scene.cells[0].owner,0);assert.equal(viewFor(b,'observer','resolved').scene.cells[0].owner,1);
});
test('Bomb targets are existing shield panels/arcs and defence zero has no shield hit sites',()=>{
 for(let n=1;n<=6;n++){
  const v=viewFor(fixture(n),'observer','pending'),plan=combatPlan(v),d=v.scene.cells[0].defence;
  assert.equal(plan.guns.length,d);for(const lane of plan.lanes)assert.equal(lane.hit!==null,d>0);
  if(d===0)assert.ok(plan.lanes.every(l=>l.hit===null));
  if(d>1)assert.ok(plan.lanes.every(l=>l.hit.path&&l.hit.panel>=0));
  if(d===1)assert.ok(plan.lanes.every(l=>l.hit.path===null&&l.hit.panel===-1));
 }
});
