// Isolated server integration check for Ranked v8 atomic checkout, mixed wallet+multi-guest seats,
// startup v8Boot ordering, 10-minute refund guard, and quote/replacement validation. No RPC.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {request} from 'node:http';
import {Interface,Wallet,ZeroAddress,ZeroHash,id} from 'ethers';
import {serialQueue} from '../arena/capacity.mjs';
import {guestProof} from './public/auth.mjs';
import {setTimeout as delay} from 'node:timers/promises';

assert.equal(process.env.ISOLATED_LOBBY_TEST,'1');

const sponsor=Wallet.createRandom();
const maker=Wallet.createRandom();
const modelAddr=Wallet.createRandom().address;
const factoryV7Addr=Wallet.createRandom().address;
const factoryV8Addr=Wallet.createRandom().address;
const checkoutV8Addr=Wallet.createRandom().address;
const mockAddr=Wallet.createRandom().address;
const wrapAddr=Wallet.createRandom().address;
const arenaAddr=Wallet.createRandom().address;
const acc0=Wallet.createRandom().address;
const acc1=Wallet.createRandom().address;
const acc2=Wallet.createRandom().address;
const npc3=Wallet.createRandom().address;

process.env.CIPHEX_SPONSOR=sponsor.address;
process.env.CIPHEX_BACKING=mockAddr;
process.env.CIPHEX_WRAPPER=wrapAddr;
process.env.CIPHEX_ORGANIZERS=maker.address;
process.env.CIPHEX_FACTORY_V8=factoryV8Addr;
process.env.CIPHEX_CHECKOUT_V8=checkoutV8Addr;

await mkdir('/matches/treasury',{recursive:true});
await writeFile('/matches/treasury/transactions.json','{"receipts":[]}');
await mkdir('/secrets',{recursive:true});
await writeFile('/secrets/ranked-v7-deployment.json',JSON.stringify({
 owner:'seed',addresses:{RankBoard:Wallet.createRandom().address,RankSecrets:Wallet.createRandom().address,
  Settlement:Wallet.createRandom().address,RankCombat:Wallet.createRandom().address,
  RankAwards:Wallet.createRandom().address,RankEntry:Wallet.createRandom().address,
  RankArenaV7:modelAddr,GameFactory:factoryV7Addr}
}));

const factoryV8Abi=new Interface(JSON.parse(await readFile(new URL('./compiled/GameFactoryV8.sol/GameFactoryV8.json',import.meta.url))).abi);
const checkoutV8Abi=new Interface(JSON.parse(await readFile(new URL('./compiled/MatchCheckoutV8.sol/MatchCheckoutV8.json',import.meta.url))).abi);
const accountAbi=new Interface(['function owner() view returns(address)','function epoch() view returns(uint256)']);
const npcAbi=new Interface(['function game() view returns(address)']);
const arenaAbi=new Interface(JSON.parse(await readFile(new URL('./compiled/RankArena.sol/RankArenaV7.json',import.meta.url))).abi);

let activeOrder={payer:ZeroAddress,expectedCredits:0n,createdAt:0n,gasWei:0n,escrowed:ZeroHash,accepted:ZeroHash,settled:false,isBacking:true};
const checkoutTxs=new Map();

const provider={
 _getConnection:()=>({url:'http://unused'}),
 getFeeData:async()=>({gasPrice:900000n,maxFeePerGas:900000n,maxPriorityFeePerGas:100000n}),
 getBalance:async()=>10n**18n,
 getCode:async()=>'0x1234',
 estimateGas:async()=>1_500_000n,
 getTransactionReceipt:async h=>checkoutTxs.get(h)?.receipt??null,
 getTransaction:async h=>checkoutTxs.get(h)?.tx??null,
 call:async({to,data})=>{
  const sel=data.slice(0,10);
  if(to===factoryV8Addr){
   if(sel===factoryV8Abi.getFunction('model').selector)return factoryV8Abi.encodeFunctionResult('model',[modelAddr]);
   if(sel===factoryV8Abi.getFunction('keeper').selector)return factoryV8Abi.encodeFunctionResult('keeper',[sponsor.address]);
   if(sel===factoryV8Abi.getFunction('matches').selector)return factoryV8Abi.encodeFunctionResult('matches',[arenaAddr]);
  }
  if(to===checkoutV8Addr){
   if(sel===checkoutV8Abi.getFunction('keeper').selector)return checkoutV8Abi.encodeFunctionResult('keeper',[sponsor.address]);
   if(sel===checkoutV8Abi.getFunction('backing').selector)return checkoutV8Abi.encodeFunctionResult('backing',[mockAddr]);
   if(sel===checkoutV8Abi.getFunction('wrapper').selector)return checkoutV8Abi.encodeFunctionResult('wrapper',[wrapAddr]);
   if(sel===checkoutV8Abi.getFunction('orders').selector){
    return checkoutV8Abi.encodeFunctionResult('orders',[
     activeOrder.payer,activeOrder.expectedCredits,activeOrder.createdAt,activeOrder.gasWei,
     activeOrder.escrowed,activeOrder.accepted,activeOrder.settled,activeOrder.isBacking
    ]);
   }
  }
  if(to===arenaAddr){
   if(sel===arenaAbi.getFunction('fundingMode').selector)return arenaAbi.encodeFunctionResult('fundingMode',[3]);
   if(sel===arenaAbi.getFunction('stake').selector)return arenaAbi.encodeFunctionResult('stake',[175000000n]);
   if(sel===arenaAbi.getFunction('accounts').selector){
    const [idx]=arenaAbi.decodeFunctionData('accounts',data);
    return arenaAbi.encodeFunctionResult('accounts',[[acc0,acc1,acc2,npc3][Number(idx)]]);
   }
   if(sel===arenaAbi.getFunction('backing').selector)return arenaAbi.encodeFunctionResult('backing',['0x'+'2'.repeat(64)]);
   if(sel===arenaAbi.getFunction('board').selector)return arenaAbi.encodeFunctionResult('board',[Array(49).fill(4)]);
   if(sel===arenaAbi.getFunction('alive').selector)return arenaAbi.encodeFunctionResult('alive',[15]);
   if(sel===arenaAbi.getFunction('slot').selector)return arenaAbi.encodeFunctionResult('slot',[0]);
   if(sel===arenaAbi.getFunction('ended').selector)return arenaAbi.encodeFunctionResult('ended',[false]);
   if(sel===arenaAbi.getFunction('winner').selector)return arenaAbi.encodeFunctionResult('winner',[4]);
   if(sel===arenaAbi.getFunction('step').selector)return arenaAbi.encodeFunctionResult('step',[0]);
   if(sel===arenaAbi.getFunction('cells').selector)return arenaAbi.encodeFunctionResult('cells',[Array(49).fill(ZeroHash),Array(49).fill(ZeroHash)]);
   if(sel===arenaAbi.getFunction('stateOf').selector)return arenaAbi.encodeFunctionResult('stateOf',[ZeroHash,ZeroHash]);
  }
  if([acc0,acc1,acc2].includes(to)){
   if(sel===accountAbi.getFunction('owner').selector)return accountAbi.encodeFunctionResult('owner',[to===acc0?maker.address:sponsor.address]);
   if(sel===accountAbi.getFunction('epoch').selector)return accountAbi.encodeFunctionResult('epoch',[0n]);
  }
  if(to===npc3&&sel===npcAbi.getFunction('game').selector)return npcAbi.encodeFunctionResult('game',[arenaAddr]);
  throw Error('Unexpected call '+to+' '+sel);
 },
};

const {mock}=await import('node:test');
const chain=await import('../arena/chain.mjs');
mock.module('../arena/chain.mjs',{namedExports:{...chain,newProvider:()=>provider,keeperWallet:async()=>sponsor}});
mock.module('../dist/client.js',{namedExports:{makeClient:async()=>({
 sdk:{decryption:{decryptPublicValues:async handles=>({clearValues:Object.fromEntries(handles.map(h=>[h,1n])),decryptionProof:'0x1234'})}}
})}});

const {start}=await import('./server.mjs');
const sentOps=[];
const journals=new Map();
await start(async(entry,req)=>{
 if(!journals.has(entry.id))journals.set(entry.id,[]);
 const list=journals.get(entry.id);
 if(req.op==='ranked'){
  sentOps.push(req.name);
  list.push({label:req.name,status:1,block:50+list.length,hash:'0x'+String(list.length+1).padStart(64,'a'),gasUsed:'100000',costWei:'1000'});
 }
 return [...list];
},async()=>({free:5,share:'1000000000000000',held:0,treasury:5000}),serialQueue());

const post=body=>new Promise((resolve,reject)=>{
 const req=request('http://127.0.0.1:8082/api',{method:'POST',headers:{host:'127.0.0.1:18869',origin:'http://127.0.0.1:18869','x-ranked':'1','content-type':'application/json'}},res=>{
  let raw='';res.on('data',c=>raw+=c);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(raw)}));
 });
 req.on('error',reject);req.end(JSON.stringify(body));
});

// 1. Verify v8Boot resolved before serving requests
const init=await post({op:'list',scope:'jury'});
assert.equal(init.status,200);
assert.equal(init.body.v8Ready,true);
assert.equal(init.body.checkoutV8,checkoutV8Addr);
assert.equal(init.body.factoryV8,factoryV8Addr);

// 2. Authenticate maker via SIWE
const ch=await post({op:'challenge',address:maker.address});
const auth=await post({op:'identify',address:maker.address,key:ch.body.key,signature:await maker.signMessage(ch.body.message)});
const login=auth.body.login;assert(login);

// 3. Create mixed room (1 wallet + 2 browser guests + 1 NPC = Crux 4-seat, 30 rounds, public, maker-funded)
const created=await post({op:'room',login,config:{humans:3,guests:2,guest:true,npcs:1,rounds:30,visibility:'public',funding:'maker'}});
const roomId=created.body.id;assert(roomId);

// 4. Request v8 checkout quote (no personal_sign!)
const q=await post({op:'checkoutQuote',login,id:roomId});
assert.equal(q.body.checkoutV8,checkoutV8Addr);
assert.equal(q.body.stakeCredits,'175000000');
assert.equal(q.body.orderKey,id(roomId));

// 5. Simulate refunded-order race: checkout tx confirmed on-chain, but orders(orderKey).payer == ZeroAddress
const refundHash='0x'+'1'.repeat(64);
const evLog=checkoutV8Abi.encodeEventLog('CheckoutSubmitted',[q.body.orderKey,maker.address,BigInt(q.body.gasWei),175000000n,true,'0x'+'3'.repeat(64)]);
checkoutTxs.set(refundHash,{
 tx:{chainId:11155111n,blockHash:'0x'+'b'.repeat(64),from:maker.address,to:checkoutV8Addr,value:BigInt(q.body.gasWei),data:'0x1234'},
 receipt:{hash:refundHash,blockHash:'0x'+'b'.repeat(64),blockNumber:20,status:1,logs:[{address:checkoutV8Addr,topics:evLog.topics,data:evLog.data}],confirmations:async()=>3}
});
activeOrder={...activeOrder,payer:ZeroAddress,settled:false};
const sub1=await post({op:'checkoutSubmit',login,id:roomId,hash:refundHash});
assert.equal(sub1.body.ok,true);
await delay(100);
// Must bounce back to waiting with incremented attempt (and NOT call create!)
assert.equal(sentOps.length,0);

// 6. Request fresh quote (attempt 1 -> orderKey = id(roomId + ':1')) and submit active order
const q2=await post({op:'checkoutQuote',login,id:roomId});
assert.equal(q2.body.orderKey,id(roomId+':1'));
const okHash='0x'+'2'.repeat(64);
const evLog2=checkoutV8Abi.encodeEventLog('CheckoutSubmitted',[q2.body.orderKey,maker.address,BigInt(q2.body.gasWei),175000000n,true,'0x'+'4'.repeat(64)]);
checkoutTxs.set(okHash,{
 tx:{chainId:11155111n,blockHash:'0x'+'c'.repeat(64),from:maker.address,to:checkoutV8Addr,value:BigInt(q2.body.gasWei),data:'0x1234'},
 receipt:{hash:okHash,blockHash:'0x'+'c'.repeat(64),blockNumber:22,status:1,logs:[{address:checkoutV8Addr,topics:evLog2.topics,data:evLog2.data}],confirmations:async()=>3}
});
activeOrder={payer:maker.address,expectedCredits:175000000n,createdAt:1000n,gasWei:BigInt(q2.body.gasWei),escrowed:ZeroHash,accepted:ZeroHash,settled:false,isBacking:true};
const sub2=await post({op:'checkoutSubmit',login,id:roomId,hash:okHash});
assert.equal(sub2.body.ok,true);

// Wait for setup: create (GameFactoryV8) -> forward checkout -> seed -> open -> snapshot
for(let i=0;i<60;i++){
 const v=await post({op:'view',id:roomId});
 if(v.body.frames?.length===1)break;
 await delay(50);
}
assert(sentOps.includes('create'),'Expected GameFactoryV8 create');
assert(sentOps.includes('forward checkout'),'Expected MatchCheckoutV8 forward checkout');
assert(sentOps.includes('open'),'Expected arena open');

// 7. Claim BOTH independent public guest seats (seat 1 and seat 2) without wallet
const g1=Wallet.createRandom(),g2=Wallet.createRandom();
const t1=String(Date.now());
const claim1=await post({op:'guestClaim',id:roomId,challenge:t1,proof:await g1.signMessage(guestProof(roomId,t1))});
assert.equal(claim1.body.seat,1);
assert(claim1.body.ticket);
const t2=String(Date.now());
const claim2=await post({op:'guestClaim',id:roomId,challenge:t2,proof:await g2.signMessage(guestProof(roomId,t2))});
assert.equal(claim2.body.seat,2);
assert(claim2.body.ticket);

// Verify no open guest seats remain
const finalView=await post({op:'view',id:roomId});
assert.deepEqual(finalView.body.openGuestSeats,[]);
assert.equal(finalView.body.openGuest,false);

console.log('PASS v8 checkout, 10m refund guard, GameFactoryV8 + forward checkout, and multi-seat guest claiming.');
process.exit(0);
