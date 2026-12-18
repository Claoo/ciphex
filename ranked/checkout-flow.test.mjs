import test from 'node:test';
import assert from 'node:assert/strict';
import {CheckoutFlow} from './public/checkout-flow.mjs';
const quote=()=>({actor:'alice',chainId:31337,roomId:'room',revision:0,token:'token',checkout:'checkout',credits:'1',gasWei:'2',orderKey:'key',expires:1000});
function fixture(){const saved=new Map(),calls=[];let authorized=false;
 const flow=new CheckoutFlow({load:k=>saved.get(k),save:(k,v)=>saved.set(k,v),now:()=>1,onState:s=>calls.push(s)});
 const io={context:async()=>({actor:'alice',chainId:31337}),quote:async()=>quote(),authorized:async()=>authorized,approve:async()=>{authorized=true;calls.push('approve')},pay:async()=>{calls.push('pay');return 'hash'},submit:async()=>calls.push('submit')};
 flow.authorize(quote());return {flow,io,calls,saved};}
test('one application intent chains approval and payment; duplicate click shares operation',async()=>{
 const {flow,io,calls}=fixture();const a=flow.run(io),b=flow.run(io);assert.equal(a,b);await a;
 assert.equal(calls.filter(s=>s==='pay').length,1);assert.equal(calls.filter(s=>s==='approve').length,1);
});
test('existing authorization skips approval, timeout after broadcast recovers without repayment',async()=>{
 const {flow,io,calls}=fixture();io.authorized=async()=>true;io.submit=async()=>{throw Error('timeout')};
 await assert.rejects(flow.run(io),/timeout/);assert(!calls.includes('approve'));
 flow.authorize(quote());io.submit=async()=>{};await flow.run(io);assert.equal(calls.filter(s=>s==='pay').length,1);
});
test('wallet changes, quote changes and refusal stop without paying',async()=>{
 for(const change of [io=>io.context=async()=>({actor:'bob',chainId:31337}),io=>io.quote=async()=>({...quote(),gasWei:'3'}),io=>io.approve=async()=>{throw Object.assign(Error('no'),{code:4001})}]){
  const {flow,io,calls}=fixture();change(io);await assert.rejects(flow.run(io));assert(!calls.includes('pay'));assert.equal(flow.intent,null);
 }
});
