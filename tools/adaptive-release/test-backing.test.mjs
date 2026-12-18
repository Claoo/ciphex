import test from 'node:test';
import assert from 'node:assert/strict';
import {ensureTestBacking,TEST_BACKING,MAX_TEST_MINT} from './test-backing.mjs';
const unit=10n**18n,actor='0x'+'1'.repeat(40);
function fixture(balance=20n*unit){
 const state={transactions:{}},events=[];let calls=0;
 const args={config:{chainId:11155111,mintTestBacking:true},backing:TEST_BACKING,actor,required:30n*unit,state,save:async()=>events.push('saved'),token:{balanceOf:async()=>balance,decimals:async()=>18,mint:{populateTransaction:async(to,amount)=>({to:TEST_BACKING,data:JSON.stringify({to,amount:String(amount)})})}},transact:async(label,tx)=>{
  assert.equal(events[0],'saved');assert.equal(label,'mint');assert.equal(tx.value,0n);const data=JSON.parse(tx.data);assert.equal(data.to,actor);
  if(!state.transactions.mint){calls++;state.transactions.mint={hash:'confirmed'};balance+=BigInt(data.amount);}return state.transactions.mint.hash;
 }};
 return {args,events,calls:()=>calls,balance:()=>balance,setBalance:v=>{balance=v;}};
}
test('mint exact quoted shortfall only, persist intent first and resume without double mint',async()=>{const f=fixture(),r=await ensureTestBacking(f.args);assert.equal(r.mintedWei,String(10n*unit));assert.equal(f.balance(),30n*unit);assert.equal(f.calls(),1);await ensureTestBacking(f.args);assert.equal(f.calls(),1);assert.equal(f.args.state.testBackingMint.stakeWei,String(30n*unit));});
test('sufficient existing funds require no opt-in and no signing',async()=>{const f=fixture(30n*unit);f.args.config.mintTestBacking=false;assert.equal((await ensureTestBacking(f.args)).mintedWei,'0');assert.equal(f.calls(),0);assert.equal(f.events.length,0);});
test('reject absent authorization, another token, wrong chain, wrong decimals and over1000-token shortfall before signing',async()=>{for(const modify of [f=>{f.args.config.mintTestBacking=false;},f=>{f.args.backing=actor;},f=>{f.args.config.chainId=1;},f=>{f.args.token.decimals=async()=>6;},f=>{f.args.required=MAX_TEST_MINT+21n*unit;}]){const f=fixture();modify(f);await assert.rejects(ensureTestBacking(f.args));assert.equal(f.calls(),0);}});
test('recovery cannot change quote, recipient or amount and cannot spend after opt-in removed',async()=>{for(const mutate of [f=>{f.args.required+=unit;},f=>{f.args.state.testBackingMint.recipient=TEST_BACKING;},f=>{f.args.state.testBackingMint.amountWei=String(11n*unit);},f=>{f.args.config.mintTestBacking=false;}]){const f=fixture();await ensureTestBacking(f.args);mutate(f);await assert.rejects(ensureTestBacking(f.args));assert.equal(f.calls(),1);}});
test('unsigned persisted mint refuses an externally changed balance instead of overminting',async()=>{const f=fixture();f.args.transact=async()=>{throw Error('interrupted before signing');};await assert.rejects(ensureTestBacking(f.args));f.setBalance(21n*unit);await assert.rejects(ensureTestBacking(f.args),/BALANCE_CHANGED/);assert.equal(f.calls(),0);});
