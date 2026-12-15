import test from 'node:test';
import assert from 'node:assert/strict';
import * as e from 'ethers';
import {confirmedArenaPayment,wrapPaymentData} from './link-funding.mjs';
import {encryptedPaymentData} from './public/credits.mjs';
const [from,to,receiver,arena,other]=Array.from({length:5},(_,nonce)=>e.getCreateAddress({from:e.ZeroAddress,nonce}));
const hash=e.id('receipt'),blockHash=e.id('block'),room='ranked-credits',handle=e.id('check');
const input={encryptedValues:[e.id('encrypted')],inputProof:'0x1234'};
const data=encryptedPaymentData(e,receiver,room,arena,input);
const events=new e.Interface(['event FundingChecked(address indexed arena,address indexed maker,bytes32 indexed room,bytes32 result)',
 'event ConfidentialTransfer(address indexed from,address indexed to,bytes32 indexed amount)']);
const checked=(target=arena,owner=from,id=room)=>({address:receiver,...events.encodeEventLog('FundingChecked',[target,owner,e.id(id),handle])});
const transfer=(src,dst)=>({address:to,...events.encodeEventLog('ConfidentialTransfer',[src,dst,e.id('transferred')])});
const logs=[transfer(from,receiver),transfer(receiver,arena),checked(),transfer(receiver,from)];
const payment={from,to,arena,room,receiver,amount:e.parseEther('175'),value:0n,
 resultOf:async value=>{assert.equal(value,handle);return true},
 verifyBacking:()=>assert.fail('Private payment routed through public funding')};
function mock(tx={},rows=logs,depth=2){
 return {getTransactionReceipt:async()=>({hash,blockHash,logs:rows,blockNumber:10,status:1,confirmations:async()=>depth}),
  getTransaction:async()=>({from,to,value:0n,chainId:11155111n,blockHash,data,...tx})};
}
test('credit funding binds browser ciphertext, room, maker, receiver and arena before checking the result',async()=>{
 const check=(...args)=>confirmedArenaPayment(mock(...args),hash,payment);
 assert.deepEqual(await check(),{hash,block:10,source:'credits'});
 assert.equal(await check({},logs,1),null);
 for(const change of [{from:other},{to:other},{value:1n},{chainId:1n},{data:data+'00'},
  {data:encryptedPaymentData(e,receiver,room,other,input)},{data:encryptedPaymentData(e,other,room,arena,input)}]){
  await assert.rejects(check(change),/does not match/);
 }
 for(const changed of [logs.slice(0,2),logs.slice(1),[logs[0],logs[2]],logs.concat(checked()),
  ...[checked(other),checked(arena,other),checked(arena,from,room+'a'),{...checked(),address:other}].map(x=>[...logs.slice(0,2),x])]){
  await assert.rejects(check({},changed),/does not match/);
 }
});
test('a successful receipt with an encrypted rejection never starts the arena',async()=>{
 await assert.rejects(confirmedArenaPayment(mock(),hash,{...payment,resultOf:async()=>false}),/declined/);
 await assert.rejects(confirmedArenaPayment(mock(),hash,{...payment,resultOf:async()=>undefined}),/Waiting/);
 await assert.rejects(confirmedArenaPayment(mock(),hash,{...payment,receiver:null}),/does not match/);
});
test('direct conversion still requires the exact public transfer receipt',async()=>{
 let verified=0;
 const expected={...payment,receiver:null,verifyBacking:(tx,a,b,amount)=>{
  assert.equal(tx.hash,hash);assert.equal(a,from);assert.equal(b,to);assert.equal(amount,payment.amount);verified++;
 }};
 const proof=await confirmedArenaPayment(mock({data:wrapPaymentData(arena,payment.amount)}),hash,expected);
 assert.equal(verified,1);assert.deepEqual(proof,{hash,block:10});
 await assert.rejects(confirmedArenaPayment(mock({data:wrapPaymentData(other,payment.amount)}),hash,expected),/does not match/);
});
