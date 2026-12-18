import test from 'node:test';
import assert from 'node:assert/strict';
import {hangarFixture,hangarView,lockHangar,adjacent} from './hangar-model.mjs';
import {hangarPlan,hangarFrame} from './hangar-motion.mjs';
import {hangarOverlay} from './hangar-view.mjs';
import {hangarExit} from './capital-assets.mjs';
import {capitalMap,target,placements} from './capital-layout.mjs';
import {linkedSystems} from '../../../ranked/public/rules.mjs';
import {project} from './battle-view.mjs';
test('Reinforcement uses the real reserve, connected own target and shared capacity',()=>{
 const f=hangarFixture();assert.equal(f.error,'');assert.equal(f.order.kind,3);assert.deepEqual(f.order.parts,[[255,4]]);assert.equal(f.owners[f.order.target],0);
 assert.ok(linkedSystems({...capitalMap,n:3},f.owners,0).has(f.order.target));
 assert.equal(hangarFixture('reinforce',{amount:6}).error,'');assert.ok(hangarFixture('reinforce',{amount:7}).error);assert.ok(hangarFixture('reinforce',{amount:4,reserve:3}).error);
 const locked=lockHangar(f);f.order.parts[0][1]=99;assert.equal(locked.order.parts[0][1],4);
});
test('A corner has two attack neighbors and its reserve changes the real V9 comparison',()=>{
 assert.equal(adjacent.length,2);const f=hangarFixture('defend');assert.equal(f.order.target,target);assert.equal(f.order.amount,13);assert.equal(f.defence,3);assert.equal(f.garrison+f.reserve+f.defence,27);assert.equal(f.result,'loss');
 assert.equal(hangarFixture('defend',{reserve:0}).result,'win');
 assert.throws(()=>hangarView(hangarFixture('defend',{reserve:0}),'owner','resolved'),/outside/);
});
test('Private quantities never enter common choreography, including a zero reserve',()=>{
 const a=hangarFixture('defend'),b=hangarFixture('defend',{reserve:0,garrison:2});
 const views=['owner','attacker','observer'].map(role=>hangarView(a,role,'pending'));
 const plans=views.map(hangarPlan);assert.deepEqual(plans[0],plans[1]);assert.deepEqual(plans[0],plans[2]);assert.deepEqual(plans[0],hangarPlan(hangarView(b,'observer','pending')));
 assert.equal(views[2].numbers,null);assert.ok(!('reserve' in views[1].numbers));assert.ok(!('parts' in views[0].numbers));
 assert.deepEqual(hangarFrame(plans[0],4.8,20,'pending',null),hangarFrame(plans[2],4.8,20,'pending',null));
 const publicA=hangarOverlay(views[2]),publicB=hangarOverlay(hangarView(b,'observer','pending'));assert.equal(publicA,publicB);assert.equal((publicA.match(/data-hangar-ship=/g)||[]).length,4);
});
test('Reinforcement draft is private; all ships launch at the external hangar bays',()=>{
 const f=hangarFixture(),exit=hangarExit(),h=placements[0].hangar;
 assert.ok(exit.x>h.x&&exit.x<h.x+h.width&&exit.y>h.y&&exit.y<h.y+h.height);
 assert.equal(hangarView(f,'observer','draft').command,null);assert.equal(hangarPlan(hangarView(f,'observer','draft')).routes.length,0);
 const owner=hangarView(f,'owner','pending'),observer=hangarView(f,'observer','pending');assert.deepEqual(hangarPlan(owner),hangarPlan(observer));
 for(const route of hangarPlan(owner).routes){assert.ok(Math.abs(route.points[0].x-exit.x)<=8);assert.ok(Math.abs(route.points[0].y-exit.y)<=2);}
 assert.ok(!hangarOverlay(observer).includes('data-hangar-fire='));assert.ok(!hangarOverlay(observer).includes('R · 18'));
});
test('Pending never integrates automatically; reinforcement applies amounts only after result',()=>{
 const f=hangarFixture(),pending=hangarView(f,'owner','pending'),resolved=hangarView(f,'owner','resolved');
 assert.equal(pending.result,null);assert.equal(pending.numbers.reserve,18);assert.equal(resolved.numbers.reserveAfter,14);assert.equal(resolved.numbers.after,8);
 assert.ok(hangarFrame(hangarPlan(pending),100,100,'pending',null).every(s=>s.progress===.87));
 assert.ok(hangarFrame(hangarPlan(resolved),10,10,'resolved','success').every(s=>s.opacity===0));
});
test('Defence participation does not spend reserve; valid rejected attack adds one to the capital',()=>{
 const f=hangarFixture('defend'),before=hangarView(f,'owner','pending'),after=hangarView(f,'owner','resolved');
 assert.equal(before.numbers.reserve,after.numbers.reserve);assert.equal(after.numbers.defenderAttack,7);assert.equal(after.numbers.initialGarrison,6);assert.equal(after.numbers.totalDefence,27);assert.deepEqual(before.scene.snapshot.owners,after.scene.snapshot.owners);
});

test('Hangar defenders stay fully outside the board on launch, interception and return',()=>{
 const plan=hangarPlan(hangarView(hangarFixture('defend'),'owner','pending')),{p,out}=placements[0];
 const dot=v=>(v.x-p.x)*out.x+(v.y-p.y)*out.y;
 const boundary=Math.max(...capitalMap.vertices.map(project).map(dot));
 for(const stage of ['pending','resolved'])for(let t=stage==='resolved'?7:0;t<=10;t+=.05){
  for(const ship of hangarFrame(plan,t,t,stage,stage==='resolved'?'loss':null))assert.ok(dot(ship.p)>boundary+25,'Sprite and weave remain outside all board hexes');
 }
});
