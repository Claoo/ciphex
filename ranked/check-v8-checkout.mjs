// Isolated server integration check for Ranked v8 atomic checkout, mixed wallet+multi-guest seats,
// startup v8Boot ordering, 10-minute refund guard, payWithCredits decline/retry, wallet-only maker funding,
// all-guest multiplayer capital selection, and checkout recovery submission. No RPC.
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
const player2=Wallet.createRandom();
const modelAddr=Wallet.createRandom().address;
const factoryV7Addr=Wallet.createRandom().address;
const factoryV8Addr=Wallet.createRandom().address;
const checkoutV8Addr=Wallet.createRandom().address;
const mockAddr=Wallet.createRandom().address;
const wrapAddr=Wallet.createRandom().address;
const acc0=Wallet.createRandom().address;
const acc1=Wallet.createRandom().address;
const acc2=Wallet.createRandom().address;
const npc3=Wallet.createRandom().address;
const seatAddrs=[acc0,acc1,acc2,npc3];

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
const decryptedHandles=new Map();
let currentArena=Wallet.createRandom().address;
const arenas=new Set([currentArena]);
let currentHumans=3;
let seatOwners=[maker.address,sponsor.address,sponsor.address];
const arenaStake=175000000n;

function nextArena(){
 currentArena=Wallet.createRandom().address;
 arenas.add(currentArena);
 return currentArena;
}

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
   if(sel===factoryV8Abi.getFunction('matches').selector)return factoryV8Abi.encodeFunctionResult('matches',[currentArena]);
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
  if(arenas.has(to)){
   if(sel===arenaAbi.getFunction('fundingMode').selector)return arenaAbi.encodeFunctionResult('fundingMode',[3]);
   if(sel===arenaAbi.getFunction('stake').selector)return arenaAbi.encodeFunctionResult('stake',[arenaStake]);
   if(sel===arenaAbi.getFunction('accounts').selector){
    const [idx]=arenaAbi.decodeFunctionData('accounts',data);
    return arenaAbi.encodeFunctionResult('accounts',[seatAddrs[Number(idx)]]);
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
  const seatIdx=seatAddrs.indexOf(to);
  if(seatIdx>=0){
   if(seatIdx<currentHumans){
    if(sel===accountAbi.getFunction('owner').selector)return accountAbi.encodeFunctionResult('owner',[seatOwners[seatIdx]]);
    if(sel===accountAbi.getFunction('epoch').selector)return accountAbi.encodeFunctionResult('epoch',[0n]);
   }else if(sel===npcAbi.getFunction('game').selector){
    return npcAbi.encodeFunctionResult('game',[currentArena]);
   }
  }
  throw Error('Unexpected call '+to+' '+sel);
 },
};

const {mock}=await import('node:test');
const chain=await import('../arena/chain.mjs');
mock.module('../arena/chain.mjs',{namedExports:{...chain,newProvider:()=>provider,keeperWallet:async()=>sponsor}});
mock.module('../dist/client.js',{namedExports:{makeClient:async()=>({
 sdk:{decryption:{decryptPublicValues:async handles=>({
  clearValues:Object.fromEntries(handles.map(h=>[h,decryptedHandles.get(h)??1n])),
  decryptionProof:'0x1234'
 })}}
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

async function loginWallet(wallet){
 const ch=await post({op:'challenge',address:wallet.address});
 const auth=await post({op:'identify',address:wallet.address,key:ch.body.key,signature:await wallet.signMessage(ch.body.message)});
 assert(auth.body.login,'Expected SIWE login');
 return auth.body.login;
}

function recordCheckoutTx(hash,quote,isBacking=true,acceptedHandle='0x'+'3'.repeat(64)){
 const evLog=checkoutV8Abi.encodeEventLog('CheckoutSubmitted',[
  quote.orderKey,maker.address,BigInt(quote.gasWei),BigInt(quote.stakeCredits),isBacking,acceptedHandle
 ]);
 checkoutTxs.set(hash,{
  tx:{chainId:11155111n,blockHash:'0x'+'b'.repeat(64),from:maker.address,to:checkoutV8Addr,value:BigInt(quote.gasWei),data:'0x1234'},
  receipt:{hash,blockHash:'0x'+'b'.repeat(64),blockNumber:20,status:1,logs:[{address:checkoutV8Addr,topics:evLog.topics,data:evLog.data}],confirmations:async()=>3}
 });
}

async function waitForFrame(roomId){
 for(let i=0;i<60;i++){
  const v=await post({op:'view',id:roomId});
  if(v.body.frames?.length===1)return v.body;
  await delay(50);
 }
 throw Error('Timed out waiting for initial frame on '+roomId);
}

async function findRoom(login,roomId){
 const list=await post({op:'list',scope:'player',login,room:roomId});
 assert.equal(list.status,200);
 return list.body.rooms.find(r=>r.id===roomId)??null;
}

// 1. Verify v8Boot resolved before serving requests
const init=await post({op:'list',scope:'jury'});
assert.equal(init.status,200);
assert.equal(init.body.v8Ready,true);
assert.equal(init.body.rankedVersion,8);
assert.equal(init.body.checkoutV8,checkoutV8Addr);
assert.equal(init.body.factoryV8,factoryV8Addr);

// 2. Authenticate maker via SIWE
const login=await loginWallet(maker);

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
recordCheckoutTx(refundHash,q.body,true,'0x'+'3'.repeat(64));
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
recordCheckoutTx(okHash,q2.body,true,'0x'+'4'.repeat(64));
activeOrder={payer:maker.address,expectedCredits:175000000n,createdAt:1000n,gasWei:BigInt(q2.body.gasWei),escrowed:ZeroHash,accepted:ZeroHash,settled:false,isBacking:true};
const sub2=await post({op:'checkoutSubmit',login,id:roomId,hash:okHash});
assert.equal(sub2.body.ok,true);

// Wait for setup: create (GameFactoryV8) -> forward checkout -> seed -> open -> snapshot
await waitForFrame(roomId);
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

// 8. payWithCredits decline -> bounce back with attempt increment -> retry and succeed
nextArena();
currentHumans=2;
seatOwners=[maker.address,sponsor.address];
sentOps.length=0;
const creditsCreated=await post({op:'room',login,config:{humans:2,guests:1,guest:true,npcs:2,rounds:30,visibility:'public',funding:'maker'}});
const creditsRoomId=creditsCreated.body.id;assert(creditsRoomId);
const cq1=await post({op:'checkoutQuote',login,id:creditsRoomId});
const declinedHandle='0x'+'d'.repeat(64);
const declinedHash='0x'+'4'.repeat(64);
decryptedHandles.set(declinedHandle,0n);
recordCheckoutTx(declinedHash,cq1.body,false,declinedHandle);
activeOrder={payer:maker.address,expectedCredits:175000000n,createdAt:1000n,gasWei:BigInt(cq1.body.gasWei),escrowed:ZeroHash,accepted:declinedHandle,settled:false,isBacking:false};
const declinedSub=await post({op:'checkoutSubmit',login,id:creditsRoomId,hash:declinedHash});
assert.equal(declinedSub.body.ok,true);
let bouncedRoom=null;
for(let i=0;i<60;i++){
 const candidate=await findRoom(login,creditsRoomId);
 if(candidate?.checkoutError){bouncedRoom=candidate;break}
 await delay(50);
}
assert(bouncedRoom,'Expected declined credits room to bounce back to waiting');
assert.match(bouncedRoom.checkoutError,/Encrypted payment declined/);
assert.equal(sentOps.length,0);

const cq2=await post({op:'checkoutQuote',login,id:creditsRoomId});
assert.equal(cq2.body.orderKey,id(creditsRoomId+':1'));
assert.match(cq2.body.error,/Encrypted payment declined/);
const acceptedHandle='0x'+'e'.repeat(64);
const acceptedHash='0x'+'5'.repeat(64);
decryptedHandles.set(acceptedHandle,1n);
recordCheckoutTx(acceptedHash,cq2.body,false,acceptedHandle);
activeOrder={payer:maker.address,expectedCredits:175000000n,createdAt:1000n,gasWei:BigInt(cq2.body.gasWei),escrowed:ZeroHash,accepted:acceptedHandle,settled:false,isBacking:false};
const acceptedSub=await post({op:'checkoutSubmit',login,id:creditsRoomId,hash:acceptedHash});
assert.equal(acceptedSub.body.ok,true);
await waitForFrame(creditsRoomId);
assert(sentOps.includes('create'),'Expected GameFactoryV8 create after payWithCredits retry');
assert(sentOps.includes('forward checkout'),'Expected forward checkout after payWithCredits retry');
assert(sentOps.includes('open'),'Expected open after payWithCredits retry');

// 9. Wallet-only maker funding (2 wallet players + 2 NPCs, zero guests)
nextArena();
currentHumans=2;
seatOwners=[maker.address,player2.address];
sentOps.length=0;
const p2Login=await loginWallet(player2);
const walletCreated=await post({op:'room',login,config:{humans:2,guests:0,guest:false,npcs:2,rounds:30,visibility:'public',funding:'maker'}});
const walletRoomId=walletCreated.body.id;assert(walletRoomId);
const prematureQuote=await post({op:'checkoutQuote',login,id:walletRoomId});
assert.equal(prematureQuote.status,200);
assert.match(prematureQuote.body.error,/not ready for one-click checkout/i);
const joinRes=await post({op:'join',login:p2Login,id:walletRoomId,seat:1,revision:0});
assert.equal(joinRes.body.ok,true);
const wq=await post({op:'checkoutQuote',login,id:walletRoomId});
assert.equal(wq.body.orderKey,id(walletRoomId));
const walletHash='0x'+'6'.repeat(64);
recordCheckoutTx(walletHash,wq.body,true,'0x'+'3'.repeat(64));
activeOrder={payer:maker.address,expectedCredits:175000000n,createdAt:1000n,gasWei:BigInt(wq.body.gasWei),escrowed:ZeroHash,accepted:ZeroHash,settled:false,isBacking:true};
const walletSub=await post({op:'checkoutSubmit',login,id:walletRoomId,hash:walletHash});
assert.equal(walletSub.body.ok,true);
const walletView=await waitForFrame(walletRoomId);
assert(sentOps.includes('create'),'Expected GameFactoryV8 create for wallet-only maker room');
assert(sentOps.includes('forward checkout'),'Expected forward checkout for wallet-only maker room');
assert(sentOps.includes('open'),'Expected open for wallet-only maker room');
assert.equal(walletView.openGuest,false);
assert.deepEqual(walletView.openGuestSeats,[]);

// 10. All-guest multiplayer capital selection + recovery submission (expired quote & paying replacement)
nextArena();
currentHumans=2;
seatOwners=[sponsor.address,sponsor.address];
sentOps.length=0;
const allGuestCreated=await post({op:'room',login,config:{humans:2,guests:2,guest:true,npcs:2,rounds:30,visibility:'public',funding:'maker'}});
const allGuestRoomId=allGuestCreated.body.id;assert(allGuestRoomId);
const initialGuestRoom=await findRoom(login,allGuestRoomId);
assert.equal(initialGuestRoom.ready,true);
assert.equal(initialGuestRoom.seats[0].guest,true);
assert.equal(initialGuestRoom.seats[0].mine,true);
assert.equal(initialGuestRoom.seats[1].guest,true);
assert.equal(initialGuestRoom.seats[1].mine,false);
assert.equal(initialGuestRoom.positions[0].seat,0);
assert.equal(initialGuestRoom.positions[2].canMove,true);

const moveCapital=await post({op:'position',login,id:allGuestRoomId,revision:initialGuestRoom.revision,position:2});
assert.equal(moveCapital.body.ok,true);
const movedGuestRoom=await findRoom(login,allGuestRoomId);
assert.equal(movedGuestRoom.revision,1);
assert.equal(movedGuestRoom.positions[2].seat,0);
assert.equal(movedGuestRoom.positions[0].seat,2);

// Simulate page reload / expired quote recovery in waiting state
const realDateNow=Date.now;
let clockOffset=0;
Date.now=()=>realDateNow()+clockOffset;
try{
 const gq=await post({op:'checkoutQuote',login,id:allGuestRoomId});
 clockOffset=301_000;
 const unconfirmedHash='0x'+'7'.repeat(64);
 const expiredReject=await post({op:'checkoutSubmit',login,id:allGuestRoomId,hash:unconfirmedHash});
 assert.equal(expiredReject.status,200);
 assert.match(expiredReject.body.error,/Checkout quote expired/);

 const recoveredHash='0x'+'8'.repeat(64);
 recordCheckoutTx(recoveredHash,gq.body,true,'0x'+'3'.repeat(64));
 activeOrder={payer:maker.address,expectedCredits:175000000n,createdAt:1000n,gasWei:BigInt(gq.body.gasWei),escrowed:ZeroHash,accepted:ZeroHash,settled:false,isBacking:true};
 const recoveredSub=await post({op:'checkoutSubmit',login,id:allGuestRoomId,hash:recoveredHash});
 assert.equal(recoveredSub.body.ok,true);
}finally{
 Date.now=realDateNow;
}
await waitForFrame(allGuestRoomId);
assert(sentOps.includes('create'),'Expected create after expired-quote recovery');
assert(sentOps.includes('forward checkout'),'Expected forward checkout after expired-quote recovery');
assert(sentOps.includes('open'),'Expected open after expired-quote recovery');

// Replacement transaction recovery while room is already in paying state
nextArena();
currentHumans=1;
seatOwners=[sponsor.address];
sentOps.length=0;
const payingCreated=await post({op:'room',login,config:{humans:1,guests:1,guest:true,npcs:3,rounds:30,visibility:'public',funding:'maker'}});
const payingRoomId=payingCreated.body.id;assert(payingRoomId);
const pq=await post({op:'checkoutQuote',login,id:payingRoomId});
const stalePendingHash='0x'+'9'.repeat(64);
const firstSub=await post({op:'checkoutSubmit',login,id:payingRoomId,hash:stalePendingHash});
assert.equal(firstSub.body.ok,true);

const replacementHash='0x'+'a'.repeat(64);
recordCheckoutTx(replacementHash,pq.body,true,'0x'+'3'.repeat(64));
activeOrder={payer:maker.address,expectedCredits:175000000n,createdAt:1000n,gasWei:BigInt(pq.body.gasWei),escrowed:ZeroHash,accepted:ZeroHash,settled:false,isBacking:true};
const replacementSub=await post({op:'checkoutSubmit',login,id:payingRoomId,hash:replacementHash});
assert.equal(replacementSub.body.ok,true);
await waitForFrame(payingRoomId);
assert(sentOps.includes('create'),'Expected create after paying-state replacement recovery');
assert(sentOps.includes('forward checkout'),'Expected forward checkout after paying-state replacement recovery');
assert(sentOps.includes('open'),'Expected open after paying-state replacement recovery');

console.log('PASS v8 checkout, 10m refund guard, payWithCredits decline/retry, wallet-only maker funding, all-guest capital selection, and recovery submission.');
process.exit(0);
