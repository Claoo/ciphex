import assert from 'node:assert/strict';
import test from 'node:test';
import {confirmedPayment,gasPaymentTag,wrapPaymentData} from './link-funding.mjs';
import {createRoom,present} from './rooms.mjs';
import {cap,gasBudget} from '../arena/capacity.mjs';

const maker='0x0000000000000000000000000000000000000001';
const sponsor='0x0000000000000000000000000000000000000002';
const room=createRoom(maker,{humans:1,npcs:5,rounds:15,visibility:'private',funding:'maker',guest:true},sponsor);
const expected={from:maker,to:sponsor,value:1234n,data:gasPaymentTag(room.id)};
const hash='0x'+'f'.repeat(64),blockHash='0x'+'b'.repeat(64);
function provider({tx=expected,confirms=2,status=1}={}){
 return {
  getTransactionReceipt:async()=>({hash,blockHash,blockNumber:20,status,confirmations:async()=>confirms}),
  getTransaction:async()=>({chainId:11155111n,blockHash,...tx}),
 };
}
test('a maker-funded match has exactly one guest seat and hides the pending checkout from visitors',()=>{
 assert.equal(room.seats[0].address,sponsor);
 assert.equal(room.config.funding,'maker');
 const paying={...room,state:'paying',checkout:{hash}};
 assert.equal(present(paying,sponsor),null);
 assert.equal(present(paying,maker).checkout.hash,hash);
 assert.throws(()=>createRoom(maker,{...room.config,guest:false},sponsor),/funding mode/);
});
test('gas funding accepts only successful, confirmed Sepolia payments for the exact maker and room',async()=>{
 assert.equal(await confirmedPayment(provider({confirms:1}),hash,expected),null);
 assert.deepEqual(await confirmedPayment(provider(),hash,expected),{hash,block:20});
 for(const change of [{from:sponsor},{to:maker},{value:1233n},{data:gasPaymentTag('other')},{chainId:1n}]){
  await assert.rejects(confirmedPayment(provider({tx:{...expected,...change}}),hash,expected),/does not match/);
 }
 await assert.rejects(confirmedPayment(provider({status:0}),hash,expected),/reverted/);
});
test('the backing payment is bound to the exact arena and backing amount',async()=>{
 const funded={from:maker,to:sponsor,value:0n,data:wrapPaymentData(maker,1234n)};
 assert(await confirmedPayment(provider({tx:funded}),hash,funded));
 for(const data of [wrapPaymentData(sponsor,1234n),wrapPaymentData(maker,1235n)]){
  await assert.rejects(confirmedPayment(provider({tx:{...funded,data}}),hash,funded),/does not match/);
 }
});

test('only an active paid link adds its reserved gas and completed links release no unused gas to other matches',()=>{
 const prepaid={id:room.id,prepaidGas:true,gasWei:'1234'};
 assert.equal(gasBudget([prepaid],[]),cap+1234n);
 assert.equal(gasBudget([{...prepaid,completed:true}],[{label:room.id+':create',costWei:'100'}]),cap+100n);
 assert.equal(gasBudget([{...prepaid,prepaidGas:false}],[]),cap);
});
