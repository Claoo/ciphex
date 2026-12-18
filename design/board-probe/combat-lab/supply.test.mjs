import test from 'node:test';
import assert from 'node:assert/strict';
import {supplyFixture,supplyView,lockSupply} from './supply-model.mjs';
import {supplyPlan,supplyMotion,supplyMarkup} from './supply-view.mjs';
import {validate} from '../../../ranked/public/rules.mjs';
import {topology} from '../../../ranked/public/presentation/geometry.mjs';
test('Transfer accepts all six adjacent sources exactly at shared capacity; rejects total overflow',()=>{
 const legal=supplyFixture();assert.equal(legal.error,'');assert.equal(legal.order.parts.length,6);assert.equal(legal.balances[0]+legal.order.amount,10);
 const excess=supplyFixture({amounts:[2,1,1,1,1,1]});assert.match(excess.error,/Capacitate/);assert.throws(()=>lockSupply(excess));
 for(let count=1;count<=6;count++)assert.equal(supplyFixture({count}).error,'');
});
test('Transfer retains one in each source, rejects fractions and empty orders',()=>{
 assert.ok(supplyFixture({count:1,targetBalance:1,amounts:[5]}).error);
 assert.equal(supplyFixture({count:1,targetBalance:1,amounts:[4]}).error,'');
 assert.ok(supplyFixture({amounts:[.5,1,1,1,1,1]}).error);
 assert.ok(supplyFixture({amounts:[0,0,0,0,0,0]}).error);
});
test('Reinforcement uses reserve, total capacity and real V9 capital link validation',()=>{
 assert.equal(supplyFixture({kind:3,reserveAmount:6}).error,'');
 assert.ok(supplyFixture({kind:3,reserveAmount:7}).error);
 assert.ok(supplyFixture({kind:3,reserve:3,reserveAmount:4}).error);
 const map={...topology([[0,0],[1,0],[2,0]]),n:2,homes:[2],linkedSupply:true};
 assert.throws(()=>validate(map,[0,1,0],0,{balances:[2,2,2],reserve:10},{kind:3,target:0,parts:[[255,3]]}),/Link to Capital/);
});
test('Confirmation freezes values, no early balance update; public payload contains no private quantities',()=>{
 const draft=supplyFixture(),locked=lockSupply(draft);draft.order.parts[0][1]=99;
 assert.equal(locked.order.parts[0][1],1);
 const pending=supplyView(locked,'owner','pending'),resolved=supplyView(locked,'owner','resolved'),other=supplyView(locked,'other','pending');
 assert.equal(pending.numbers.balance,4);assert.equal(resolved.numbers.balance,10);assert.deepEqual(pending.numbers.parts,resolved.numbers.parts);
 assert.equal(other.numbers,null);assert.ok(!('balances' in other));assert.ok(!('reserve' in other.command));assert.equal(supplyView(locked,'other','draft').command,null);
});
test('All roles have identical public movement, independent of quantities, and no combat effects',()=>{
 for(const kind of [2,3]){
  const a=supplyFixture({kind,count:2,amounts:[1,1],reserveAmount:2}),b=supplyFixture({kind,count:2,amounts:[2,3],reserveAmount:5});
  const owner=supplyView(a,'owner','pending'),other=supplyView(a,'other','pending'),different=supplyView(b,'other','pending');
  assert.deepEqual(supplyPlan(owner),supplyPlan(other));assert.deepEqual(supplyPlan(owner),supplyPlan(different));
  assert.deepEqual(supplyMotion(supplyPlan(owner),2,'pending'),supplyMotion(supplyPlan(different),2,'pending'));
  const svg=supplyMarkup(other);assert.ok(!svg.includes('data-bomb='));assert.ok(!svg.includes('data-gun-beam='));assert.ok(!svg.includes('data-fleet-value='));assert.ok(!svg.includes('F1 · +'));
  assert.equal((svg.match(/data-supply-ship=/g)||[]).length,kind===2?4:2);
 }
});
