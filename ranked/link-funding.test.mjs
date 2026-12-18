import assert from 'node:assert/strict';
import test from 'node:test';
import {Interface,id} from 'ethers';
import {confirmedPayment,confirmedCheckoutPayment,gasPaymentTag,wrapPaymentData} from './link-funding.mjs';
import {createRoom,present} from './rooms.mjs';
import {creationCallV8} from './provision.mjs';
import {boardFor} from './public/openings.mjs';
import {capacity} from '../arena/capacity.mjs';

const maker='0x0000000000000000000000000000000000000001';
const sponsor='0x0000000000000000000000000000000000000002';
const checkoutV8='0x0000000000000000000000000000000000000009';
const room=createRoom(maker,{humans:1,npcs:5,rounds:15,visibility:'private',funding:'maker',guest:true},sponsor);
const expected={from:maker,to:sponsor,value:1234n,data:gasPaymentTag(room.id)};
const hash='0x'+'f'.repeat(64),blockHash='0x'+'b'.repeat(64);
function provider({tx=expected,confirms=2,status=1,logs=[]}={}){
 return {
  getTransactionReceipt:async()=>({hash,blockHash,blockNumber:20,status,logs,confirmations:async()=>confirms}),
  getTransaction:async()=>({chainId:11155111n,blockHash,...tx}),
 };
}
test('a maker-funded match hides the pending checkout from visitors and rejects zero-human maker rooms',()=>{
 assert.equal(room.seats[0].address,sponsor);
 assert.equal(room.config.funding,'maker');
 const paying={...room,state:'paying',checkout:{hash}};
 assert.equal(present(paying,sponsor),null);
 assert.equal(present(paying,maker).checkout.hash,hash);
 assert.throws(()=>createRoom(maker,{...room.config,humans:0,guest:false},sponsor),/funding mode/);
 const walletMaker=createRoom(maker,{humans:2,npcs:1,rounds:15,visibility:'public',funding:'maker'},sponsor);
 assert.equal(walletMaker.seats[0].address,maker);
 assert.equal(walletMaker.seats[1].address,null);
});
test('confirmedCheckoutPayment verifies atomic v8 backing and shielded credit checkouts',async()=>{
 const iface=new Interface([
  'event CheckoutSubmitted(bytes32 indexed roomId,address indexed payer,uint256 gasWei,uint64 credits,bool isBacking,bytes32 acceptedHandle)',
 ]);
 const handle='0x'+'1'.repeat(64);
 const logFor=(roomKey,isBacking,credits=175000000n)=>{
  const encoded=iface.encodeEventLog('CheckoutSubmitted',[roomKey,maker,1234n,credits,isBacking,handle]);
  return {address:checkoutV8,topics:encoded.topics,data:encoded.data};
 };
 const baseExp={from:maker,checkoutV8,room:room.id,gasWei:1234n,credits:175000000n,resultOf:async()=>1n};
 const tx={from:maker,to:checkoutV8,value:1234n,data:'0x1234'};
 assert.deepEqual(await confirmedCheckoutPayment(provider({tx,logs:[logFor(id(room.id),true)]}),hash,baseExp),
  {hash,block:20,source:'backing',v8:true});
 assert.deepEqual(await confirmedCheckoutPayment(provider({tx,logs:[logFor(id(room.id),false)]}),hash,baseExp),
  {hash,block:20,source:'credits',v8:true});
 await assert.rejects(
  confirmedCheckoutPayment(provider({tx,logs:[logFor(id(room.id),false)]}),hash,{...baseExp,resultOf:async()=>0n}),
  /Encrypted payment declined/
 );
 const retryKey=id(room.id+':1');
 assert.deepEqual(await confirmedCheckoutPayment(provider({tx,logs:[logFor(retryKey,true)]}),hash,{...baseExp,orderKey:retryKey}),
  {hash,block:20,source:'backing',v8:true});
 await assert.rejects(
  confirmedCheckoutPayment(provider({tx,logs:[logFor(id('wrong'),true)]}),hash,baseExp),
  /does not match/
 );
 const mixedCfg={humans:2,npcs:2,rounds:30,version:7,seed:77,funding:'maker',guest:true,guests:1,guestMask:2};
 const m=boardFor(mixedCfg);
 const call=creationCallV8(mixedCfg,id('mixed'),[maker,sponsor],2,[maker,sponsor,maker,sponsor],maker,m);
 assert.equal(call.method,'createV8');
 assert.equal(call.mode,3);
 assert.equal(call.args[2],2);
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

test('prepayment is counted only in the actual wallet balance, never added twice from the quote',()=>{
 const prepaid={id:room.id,prepaidGas:true,gasWei:'1234',rankedStake:0};
 assert.equal(capacity([prepaid],[],1234n).available,1234n);
 assert.equal(capacity([{...prepaid,completed:true}],[{label:room.id+':create',costWei:'100'}],1134n).available,1134n);
 assert.equal(capacity([{...prepaid,prepaidGas:false}],[],1234n).available,1234n);
 assert.equal(capacity([prepaid],[],0n).available,0n);
});
