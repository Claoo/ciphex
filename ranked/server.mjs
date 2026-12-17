// Shared Sepolia treasury with independently recoverable Ranked matches.
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {ethers as e} from 'ethers';
import {payer,mock,wrap,verifyPayment,bankPath} from '../arena/treasury.mjs';
import {readRecord,writeRecord,newProvider,keeperWallet} from '../arena/chain.mjs';
import {checkFundingTurn} from '../arena/funding.mjs';
import {cap,maxPublishReverts,outstanding,projection,serialQueue,unresolvedRevert} from '../arena/capacity.mjs';
import {makeClient} from '../dist/client.js';
import {decide,label} from './public/rules.mjs';
import {linkedFactory} from '../arena/deployment.mjs';
import {arenaModel,creationCall,creationCallV8,unifiedReuse,deploymentSteps,reusedLibraries,retreatReuse,fundedReuse,provision,deploymentArgs} from './provision.mjs';
import {finishStatus} from './finish.mjs';
import {isOpening,economyFor,fundingFor,playerFunded,boardFor,roundAt,seedPlan} from './public/openings.mjs';
import {observe,tactical} from './tactics.mjs';
import {publicationHandle} from './publication.mjs';
import {confirmedKmsRetry} from './kms-retry.mjs';
import {verifyActRetry} from './act-recovery.mjs';
import {englishReason} from './archived-reason.mjs';
import {sessionData,orderHash,cancellation,guestProof} from './public/auth.mjs';
import {bindGuest,readGuestSlot,newGuestSeatLink,bindGuestSeat} from './guest.mjs';
import {matchBudget} from './admission.mjs';
import {confirmedPayment,confirmedArenaPayment,confirmedCheckoutPayment,gasPaymentTag} from './link-funding.mjs';

import {check,random,update,present,createRoom,lookup,startMessage,guestSeatsOf} from './rooms.mjs';
const organizers=new Set((process.env.CIPHEX_ORGANIZERS??'').split(',').map(s=>s.trim()).filter(Boolean).map(e.getAddress));
const credits=mock&&wrap?{backing:mock,wrapper:wrap,
 faucet:mock==='0x9216F67a276B4bf1D883C4Ec24095C2bc53C2ef4'&&wrap==='0xf2D628d2598aF4eAF94CB76a437Ff86CA78FfbFB'}:null;
const bots=['Ares','Atlas','Vega','Mira','Helios','Nova','Iris','Rigel'];
const rollout=serialQueue(),manifests={
 3:'/secrets/ranked-v3-deployment.json',4:'/secrets/ranked-v4-deployment.json',5:'/secrets/ranked-v5-deployment.json',
 6:'/secrets/ranked-v6-deployment.json',7:'/secrets/ranked-v7-deployment.json',
};
const directory='/secrets/ranked-lobby.json';
let rooms=await readRecord(directory,[]);
function registration(room){
 const prepaidGas=room.config.funding==='maker';
 assert(!prepaidGas||room.checkout?.confirmed);
 return {id:room.id,maker:room.maker,users:room.seats.map(s=>s.address),config:room.config,gasWei:room.gasWei,
  prepaidGas,rankedStake:prepaidGas?0:fundingFor(room.config).sponsored,
  ...(room.checkout?.v8&&{v8Checkout:true,checkoutV8:room.checkout.to,checkoutOrderKey:room.checkout.orderKey,
   checkoutHash:room.checkout.confirmed?.hash??room.checkout.hash})};
}
export const entries=rooms.filter(r=>r.state==='started').map(registration);
const retired=new Set(await readRecord('/matches/retired.json',[]));
for(const entry of entries)if(retired.has(entry.id))entry.retired=true;
const tables=new Map();
export async function execute(job){return tables.get(job.entry.id).execute(job)}
const provider=newProvider(),rpc=provider._getConnection().url;
// A configured receiver is optional. Validate its token and factories before
// offering encrypted funding. An unavailable RPC must not prevent recovery.
const receiverPath='/secrets/ranked-link-credits.json';
let receivers={};
const creditReceiver=version=>receivers[version]??null;
async function activateCredits(address){
 const target=e.getAddress(address);
 const helper=new e.Contract(target,['function token() view returns(address)',
  'function factory() view returns(address)','function legacy() view returns(address)'],provider);
 const [asset,factory,legacy]=await Promise.all([helper.token(),helper.factory(),helper.legacy()]);
 const current=(await readRecord(manifests[7]))?.addresses?.GameFactory;
 assert.equal(asset,wrap);assert.equal(factory,current);
 const prior=(await readRecord(manifests[4]))?.addresses?.GameFactory;
 receivers={7:target,...(legacy!==e.ZeroAddress&&legacy===prior?{4:target}:{})};
}
const configuredReceiver=process.env.CIPHEX_LINK_CREDITS||(await readRecord(receiverPath))?.address;
if(configuredReceiver){
 const loadReceiver=()=>activateCredits(configuredReceiver).catch(()=>{
  console.warn('Waiting to verify Play by Link credit receiver');
  setTimeout(loadReceiver,30000).unref();
 });
 void loadReceiver();
}

const artifacts={};
for(const name of ['RankBoard','RankSecrets','RankCombat','Settlement','RankAwards','RankEntry','RankArena','RankArenaOpen','RankArenaV3','RankArenaV4','RankArenaV5','RankArenaV6','RankArenaV7','GameFactory','GameAccount','NpcController','GameFactoryV8','MatchCheckoutV8']){
 const src=name.startsWith('RankArena')?'RankArena':['GameAccount','NpcController'].includes(name)?'GameFactory':name;
 artifacts[name]=JSON.parse(await readFile(new URL('./compiled/'+src+'.sol/'+name+'.json',import.meta.url)));
}
const abi=name=>artifacts[name].abi;
const at=(name,target)=>new e.Contract(target,abi(name),provider);

const v8ManifestPath='/secrets/ranked-v8-deployment.json';
let v8Contracts=null;
let checkoutMaster=null;
async function decryptPublic(handle){
 try{
  checkoutMaster??=await makeClient(rpc);
  const result=await checkoutMaster.sdk.decryption.decryptPublicValues([handle]);
  return result.clearValues[handle];
 }catch(err){
  if(err?.code==='RELAYER_REQUEST_FAILED'||/RELAYER_REQUEST_FAILED|!this\._state\.terminated/i.test(String(err?.message))){
   checkoutMaster=null;
  }
  throw err;
 }
}
async function activateV8(){
 const saved=await readRecord(v8ManifestPath);
 const factoryAddr=process.env.CIPHEX_FACTORY_V8||saved?.factoryV8;
 const checkoutAddr=process.env.CIPHEX_CHECKOUT_V8||saved?.checkoutV8;
 if(!factoryAddr||!checkoutAddr)return;
 const fTarget=e.getAddress(factoryAddr),cTarget=e.getAddress(checkoutAddr);
 const model=(await readRecord(manifests[7]))?.addresses?.RankArenaV7;
 assert(model,'Missing RankArenaV7 deployment');
 const f=at('GameFactoryV8',fTarget),c=at('MatchCheckoutV8',cTarget);
 const [fModel,fKeeper,cKeeper,cBacking,cWrapper]=await Promise.all([
  f.model(),f.keeper(),c.keeper(),c.backing(),c.wrapper()
 ]);
 assert.equal(fModel,model);assert.equal(fKeeper,payer);
 assert.equal(cKeeper,payer);assert.equal(cBacking,mock);assert.equal(cWrapper,wrap);
 v8Contracts={factoryV8:fTarget,checkoutV8:cTarget};
}
const configuredV8=Boolean(process.env.CIPHEX_FACTORY_V8||process.env.CIPHEX_CHECKOUT_V8||(await readRecord(v8ManifestPath))?.factoryV8);
let v8Boot=Promise.resolve();
if(configuredV8){
 const loadV8=()=>activateV8().catch(()=>{
  console.warn('Waiting to verify Ranked v8 contracts');
  setTimeout(loadV8,30000).unref();
 });
 v8Boot=loadV8();
}

async function makeTable(entry,submit){
const {id,users,config}=entry,folder='/secrets/'+id,file=folder+'/state.json';
const prizes=config.version>=4;
const ownFunds=playerFunded(config),funding=fundingFor(config);
const makerFunds=config.funding==='maker';
const model=arenaModel(config.version);
const h=config.humans,n=h+config.npcs;
const m=boardFor(config),economy=economyFor(config),amount=e.parseEther(String(funding.sponsored));
const guestSeats=guestSeatsOf(config);
const isGuestSeat=seat=>guestSeats.includes(seat);
const hasGuests=guestSeats.length>0;
const guestMask=typeof config.guestMask==='number'?config.guestMask:(config.guest?1:0);
assert.equal(users.length,h);
assert(!hasGuests||(!ownFunds&&guestSeats.every(i=>users[i]===payer)));
const names=[...users.map((address,i)=>isGuestSeat(i)?(guestSeats.length>1?'Guest '+(guestSeats.indexOf(i)+1):'Guest'):address.slice(0,5)+'…'+address.slice(-3)),...bots.slice(0,config.npcs)];
const now=()=>Date.now(),hash=e.id(id);
await mkdir(folder,{recursive:true,mode:0o700});
let s=await readRecord(file);
if(!s){
 // Older checkpoints retain their original policy. Keep tactical memory outside public frames.
 s={since:now(),npcMemory:Array.from({length:config.npcs},()=>({})),keys:Array.from({length:n+1},()=>e.Wallet.createRandom().privateKey),frames:[],stage:'start',changed:now(),addresses:{},accounts:[],history:[]};
 await writeRecord(file,s);
}
const readers=s.keys.map(k=>new e.Wallet(k).address);
assert(s.keys.length===n+1);
const save=()=>writeRecord(file,s);
let journal=[],game,clients=[],master,pause='',busy=false;
let publishRetries=0;
let actRetries=0;
const kmsRetry=confirmedKmsRetry();
function stage(text){
 if(s.stage!==text){
  s.history.push({name:s.stage,ms:now()-s.changed,step:s.frames.length});
  s.stage=text;s.changed=now();
 }
}
async function execute({entry:job,req,provider,ledger,asset,wrapper}){
 assert.equal(job,entry);
 if(req.op==='deploy'){
  assert(config.version>=3&&deploymentSteps(config.version).includes(req.name));
  const label=id+':deploy '+req.name;
  if(!ledger.recorded(label)){
   const factory=linkedFactory(artifacts[req.name],req.addresses);
   const tx=await factory.getDeployTransaction(...deploymentArgs(req.name,req.addresses,payer,wrap,config.version));
   assert(!tx.to&&!tx.value);
   try{
    await ledger.send(label,{data:tx.data});
   }catch(err){
    // Separate the deployment size ceiling from price/balance failures of the shared signer.
    if(err.message==='Keeper gas funding or budget limit'){
     const estimate=await provider.estimateGas({from:payer,data:tx.data,value:0n});
     const limit=(estimate*(estimate>13400000n?115n:125n)+99n)/100n;
     const ceiling=req.name==='RankArenaV7'?30000000n:16777216n;
     if(limit>ceiling)throw Error('Deployment gas limit '+limit+' exceeds '+ceiling);
    }
    throw err;
   }
  }
  return;
 }
 if(req.op==='fund'){
  assert.equal(req.target,s.match);
  if(!ledger.recorded(id+':shield')){
   checkFundingTurn(outstanding(ledger.receipts()),id);
   if(!ledger.recorded(id+':approve')){
    check(await asset.balanceOf(payer)>=amount,'The sponsor has insufficient test backing.');
    assert.equal(await asset.allowance(payer,wrap),0n);
    await ledger.invoke(id+':approve',asset,'approve',[wrap,amount]);
   }
   const tx=await ledger.invoke(id+':shield',wrapper,'wrap',[s.match,amount]);
   verifyPayment(await provider.getTransactionReceipt(tx.hash),payer,wrap,amount);
  }
  return;
 }
 assert.equal(req.op,'ranked');
 const {name,tx}=req;
 assert(!tx.value&&tx.to);
 const allowedTargets=[s.match,...Object.values(s.addresses),...s.accounts,
  ...(v8Contracts?[v8Contracts.factoryV8,v8Contracts.checkoutV8]:[]),
  ...(entry.checkoutV8?[entry.checkoutV8]:[])];
 assert(allowedTargets.includes(tx.to));
 await ledger.send(id+':'+name,tx);
}
const recorded=name=>journal.find(r=>r.label===name&&r.status===1);
const voters=h?users:[entry.maker],voteFile=folder+'/cancel.json';
let ballot=await readRecord(voteFile);
const currentBallot=()=>ballot?.deadline>Math.floor(now()/1000)+45?ballot:null;
const agreed=()=>voters.every(address=>currentBallot()?.votes[address]);
const eligible=()=>config.version>=3&&s.match&&(ownFunds||recorded('shield'))&&!recorded('cancel')&&!s.frames.at(-1)?.ended&&!entry.completed;
const gameAt=address=>at(model,address);
function cancellationStatus(){
 if(!eligible())return null;
 const votes=currentBallot()?.votes??{};
 return {required:voters.length,signed:voters.map((a,i)=>votes[a]?i:-1).filter(i=>i>=0),
   deadline:currentBallot()?.deadline,refundTo:payer,playerFunded:ownFunds};
}
async function vote(body){
 check(eligible()&&!lock,'Cancellation is currently unavailable.');
 const time=Math.floor(now()/1000);
 if(body.op==='cancelQuote')return {deadline:currentBallot()?.deadline??time+3600,refundTo:payer};
 const {deadline,signature}=body;
 check(Number.isSafeInteger(deadline)&&deadline>time+45&&deadline<=time+3600&&
       (!currentBallot()||currentBallot().deadline===deadline),'The cancellation request expired or was replaced. Try again.');
 const data=cancellation(s.match,payer,deadline);
 const signer=e.verifyTypedData(data.domain,data.types,data.value,signature);
 check(voters.includes(signer),'Sign as a player, or as the organizer of an NPC-only match.');
 const next={deadline,votes:{...currentBallot()?.votes,[signer]:e.Signature.from(signature).serialized}};
 await writeRecord(voteFile,next);ballot=next;
 if(agreed())void run();
 return {ok:true};
}
async function tryCancel(){
 const expired=ownFunds&&s.deposits?.deadline*1000<now()&&!recorded('open');
 if(config.version<3||!s.match||s.frames.at(-1)?.ended||(!agreed()&&!recorded('cancel')&&!expired))return false;
 journal=await submit(entry,{op:'sync'});
 if(!ownFunds&&!recorded('shield'))return false;
 const step=s.frames.at(-1)?.step??0;
 // Finish a submitted action and its decryption before cancelling. An order
 // that failed preflight has not reached the chain and can be dropped.
 if(recorded('act '+step))return false;
 game??=gameAt(s.match);
 if(!recorded('cancel')){
  if(!agreed()&&!(expired&&!recorded('open')))return false;
  const signatures=agreed()?e.concat(users.map(a=>ballot.votes[a])):'0x';
  await invoke('cancel',game,'cancel',[step,agreed()?ballot.deadline:0,signatures]);
 }
 const receipt=recorded('cancel'),block={blockTag:receipt.block};
 assert(await game.cancelled(block)&&await game.ended(block));
 const tx=await provider.getTransactionReceipt(receipt.hash);
 assert(tx?.status===1&&tx.to===s.match&&tx.from===payer);
 if(ownFunds)await cancelRefunds(block);
 else{
  assert(await game.released(block));
  const transfers=tx.logs.filter(l=>l.address===wrap&&l.topics[0]===e.id('ConfidentialTransfer(address,address,bytes32)'));
  assert(transfers.some(l=>BigInt(l.topics[1])===BigInt(s.match)&&BigInt(l.topics[2])===BigInt(payer)));
 }
 s.pending=null;stage('cancelled');await save();entry.completed=true;
 return true;
}
async function send(name,tx){
 if(!recorded(name)){
  stage(name);await save();
  journal=await submit(entry,{op:'ranked',name,tx});
 }
 const r=recorded(name);assert(r);return r;
}
const invoke=(name,c,method,args=[])=>send(name,{to:c.target,data:c.interface.encodeFunctionData(method,args)});
async function cancelRefunds(block){
 if(await game.ready(block)&&!recorded('confirm refunds')){
  stage('refund proof');await save();
  const balance=await game.cancellationBalance(block);
  const paid=await Promise.all(users.map((_,seat)=>game.payouts(seat,block)));
  master??=await makeClient(rpc);
  const clear=await master.sdk.decryption.decryptPublicValues([balance,...paid.filter(x=>x!==e.ZeroHash)]);
  await invoke('confirm refunds',game,'confirmRefunds',[clear.clearValues[balance],
   paid.map(x=>x===e.ZeroHash?0:clear.clearValues[x]),clear.decryptionProof]);
 }
 for(let seat=0;seat<h;seat++)await invoke('refund '+seat,game,'settleCancelled');
 const final=await invoke('release cancelled',game,'settleCancelled');
 assert(await game.released({blockTag:final.block}));
 const refunds=await Promise.all(users.map((_,seat)=>settlementEvent(recorded('refund '+seat),'EntryRefund')));
 const clear=await decrypt(n,refunds.map(x=>x.args.amount));
 s.refunds=refunds.map(({args,recipient,hash},seat)=>{
  assert.equal(Number(args.seat),seat);assert.equal(recipient,users[seat]);
  return {recipient,paid:clear[args.amount]/1e6,hash};
 });
}
async function depositsReady(){
 if(recorded('confirm deposits'))return true;
 stage('deposits');
 const deadline=Number(await game.fundingDeadline());
 const handles=await Promise.all(users.map((_,seat)=>game.depositStatus(seat)));
 const existing=handles.filter(x=>x!==e.ZeroHash);
 let proof;
 if(existing.length&&(handles.join()!==s.deposits?.checked||s.deposits?.paid.every(Boolean))){
  master??=await makeClient(rpc);
  const clear=await master.sdk.decryption.decryptPublicValues(existing);
  s.deposits={deadline,checked:handles.join(),paid:handles.map(x=>Number(clear.clearValues[x])===1)};
  if(s.deposits.paid.every(Boolean))proof=clear.decryptionProof;
 }else s.deposits??={deadline,paid:users.map(()=>false)};
 await save();
 if(proof)await invoke('confirm deposits',game,'confirmDeposits',[proof]);
 return Boolean(proof);
}
async function setup(){
 journal=await submit(entry,{op:'sync'});
 assert(!unresolvedRevert(journal));
 if(recorded('cancel'))return;
 if(ownFunds&&s.stage==='deposits'&&s.match&&s.accounts.length===n){
  game??=gameAt(s.match);
  if(!await depositsReady())return;
 }
 const address=s.addresses;
 if(config.version===2){
  const existing=await readRecord('/secrets/ranked-v2-deployment.json');
  assert(existing?.addresses?.GameFactory&&existing.addresses.RankArenaOpen,'Missing v2 deployment');
  Object.assign(address,existing.addresses);
 }else if(config.version>=3){
  const base={};
  if(config.version===7){
   // Never reuse another version's factory, arena or manifest owner.
   const prior=(await readRecord(manifests[6]))?.addresses;
   if(prior)for(const name of unifiedReuse){
    if(prior[name]){assert(e.isAddress(prior[name]));base[name]=prior[name]}
   }
  }else if(prizes){
   const v3=await readRecord(manifests[3]);
   const v4=config.version>=5?await readRecord(manifests[4]):null;
   const v5=ownFunds?await readRecord(manifests[5]):null;
   for(const name of ownFunds?fundedReuse:config.version===5?retreatReuse:reusedLibraries){
    const deployed=ownFunds?v5?.addresses?.[name]:v4?.addresses?.[name]??v3?.addresses?.[name];
    if(deployed){
     assert(e.isAddress(deployed),'Invalid reused library address '+name);
     base[name]=deployed;
    }
   }
  }
  const manifestPath=manifests[config.version];
  if(!s.stage.startsWith('deploy ')&&s.stage!=='deposits'){stage('provision');await save()}
  const addresses=await rollout(()=>provision(id,()=>readRecord(manifestPath),data=>writeRecord(manifestPath,data),
   async(name,addresses)=>{
    const label='deploy '+name;
    if(!recorded(label)){
     stage(label);await save();
     journal=await submit(entry,{op:'deploy',name,addresses});
    }
    const tx=recorded(label);
    if(!tx?.contractAddress)throw Error('Waiting for deployment receipt');
    return e.getAddress(tx.contractAddress);
   },{version:config.version,base}));
  Object.assign(address,addresses);
  await save();
 }else throw Error('Unsupported Ranked version');
 const needsV8Factory=Boolean(config.version===7&&(entry.v8Checkout||guestSeats.length>1||(hasGuests&&h>1)||(makerFunds&&!hasGuests)));
 const useV8Factory=needsV8Factory||Boolean(config.version===7&&s.addresses.GameFactoryV8);
 let factory,creation;
 if(useV8Factory){
  const factoryV8Addr=s.addresses.GameFactoryV8??v8Contracts?.factoryV8;
  if(!factoryV8Addr)throw Error('Waiting for Ranked v8 factory verification');
  if((await provider.getCode(factoryV8Addr))==='0x')throw Error('Waiting for v8 factory code');
  s.addresses.GameFactoryV8=factoryV8Addr;
  factory=at('GameFactoryV8',factoryV8Addr);
  assert.equal(await factory.model(),address[model]);
  assert.equal(await factory.keeper(),payer);
  creation=creationCallV8(config,hash,users,guestMask,readers.slice(0,n),readers[n],m);
 }else{
  if((await provider.getCode(address.GameFactory))==='0x')throw Error('Waiting for factory code');
  factory=at('GameFactory',address.GameFactory);
  if(isOpening(config)){
   assert.equal(await factory.model(),address[model]);
   assert.equal(await factory.keeper(),payer);
  }
  creation=creationCall(config,hash,users,readers.slice(0,n),readers[n],m);
 }
 const create=await invoke('create',factory,creation.method,creation.args);
 const snap={blockTag:create.block};
 s.match=await factory.matches(hash,snap);assert.notEqual(s.match,e.ZeroAddress);
 game=gameAt(s.match);
 if(config.version===7)assert.equal(Number(await game.fundingMode(snap)),creation.mode,'Unexpected funding mode');
 assert.equal(await game.stake(snap),BigInt(economy.stake*1e6));
 s.accounts=await Promise.all(names.map((_,i)=>game.accounts(i,snap)));
 assert.equal(new Set(s.accounts).size,n);
 for(let i=0;i<h;i++)assert.equal(await at('GameAccount',s.accounts[i]).owner(snap),users[i]);
 for(let i=h;i<n;i++)assert.equal(await at('NpcController',s.accounts[i]).game(snap),s.match);
 if(ownFunds&&!recorded('confirm deposits')&&!await depositsReady())return;
 if(makerFunds&&entry.v8Checkout&&!s.makerBacking){
  const checkoutTarget=entry.checkoutV8??v8Contracts?.checkoutV8;
  assert(checkoutTarget,'Missing MatchCheckoutV8 address');
  const orderKey=entry.checkoutOrderKey??hash;
  const forwardReceipt=await invoke('forward checkout',at('MatchCheckoutV8',checkoutTarget),'forwardToArena',[orderKey,s.match]);
  s.makerBacking={v8:true,hash:entry.checkoutHash??forwardReceipt.hash,forwardHash:forwardReceipt.hash};
  await save();
 }
 if(makerFunds&&!s.makerBacking){stage('maker backing');await save();return}
 if(!makerFunds&&!recorded('shield')){
  stage('shield');await save();journal=await submit(entry,{op:'fund',target:s.match});
 }
 for(const {offset,size} of seedPlan(m)){
  if(agreed())return;
  await invoke('seed '+offset,game,'seed',[size]);
 }
 master??=await makeClient(rpc);
 if(!recorded('open')){
  stage('proof');await save();
  const h=await game.backing({blockTag:journal.at(-1).block});
  const data=await master.sdk.decryption.decryptPublicValues([h]);
  assert.equal(BigInt(data.clearValues[h]),1n);
  await invoke('open',game,'open',[data.decryptionProof]);
 }
 if(!s.frames.length)await snapshot(recorded('open'),null);
}
async function decrypt(i,handles){
 const list=[...new Set(handles.filter(x=>x&&x!==e.ZeroHash))],out={[e.ZeroHash]:0};
 if(!list.length)return out;
 clients[i]??=await makeClient(rpc,s.keys[i]);
 for(let k=0;k<list.length;k+=8){
  const a=await clients[i].sdk.decryption.decryptValues(list.slice(k,k+8).map(encryptedValue=>({encryptedValue,contractAddress:s.match})));
  for(const h of list.slice(k,k+8)){assert(a[h]!==undefined);out[h]=Number(a[h]);}
 }
 return out;
}

async function snapshot(receipt,order){
 stage('private');await save();
 let blockNum=receipt.block;
 if(receipt.hash&&typeof provider.getTransactionReceipt==='function'){
  const live=await provider.getTransactionReceipt(receipt.hash);
  if(live?.status===1&&Number.isInteger(live.blockNumber))blockNum=live.blockNumber;
 }
 const block={blockTag:blockNum};
 const [o,alive,slot,ended,winner,step,[balances,masks]]=await Promise.all(['board','alive','slot','ended','winner','step','cells'].map(fn=>game[fn](block)));
 const owners=o.map(Number);
 if(Number(step)<s.frames.length)throw Error('RPC state is behind confirmed receipt');
 assert.equal(Number(step),s.frames.length);
 const withdrew=order?.kind===4;
 if(withdrew)assert(!(Number(alive)&(1<<order.seat))&&!owners.includes(order.seat),'Withdrawn seat still active');
 const old=s.frames.at(-1),views=[];
 const move=order?{kind:order.kind,seat:order.seat,target:order.target,sources:order.sources,result:order.result,hash:receipt.hash,started:order.started,reason:order.reason}:null;
 for(let i=0;i<n;i++){
  const prior=old?.views[i]??{balances:{},found:{},types:0,reserve:0};
  const v={...prior,balances:{},found:{...prior.found}};
  const own=owners.flatMap((owner,j)=>owner===i?[j]:[]);
  const dirty=own.filter(j=>!old||old.owners[j]!==i||order&&[...order.sources,order.target].includes(j));
  const actor=order?.seat===i;
  // Settlement clears the reserve with a contract-only encrypted zero.
  // A confirmed withdrawal leaves the seat's discoveries intact.
  if(actor&&withdrew)v.reserve=0;
  const [rh,th]=!old||(actor&&!withdrew)?await game.stateOf(i,block):[];
  const mask=actor&&(order.result&2)?masks[order.target]:null;
  const paid=actor&&withdrew?await game.payouts(i,block):null;
  const answer=Number(winner)===i?await game.answer(block):null;
  const clear=await decrypt(i,[...dirty.map(j=>balances[j]),rh,th,mask,paid,answer]);
  for(const j of own)v.balances[j]=dirty.includes(j)?clear[balances[j]]:prior.balances[j];
  if(rh)v.reserve=clear[rh];if(th)v.types=clear[th];if(mask)v.found[order.target]=clear[mask];
  if(paid)v.paid=clear[paid]/1e6;
  if(answer)v.answer=clear[answer];
  views.push(v);
 }
 if(order){
  move.ms=now()-order.started;
  if(s.npcMemory)for(let i=h;i<n;i++){
   observe(s.npcMemory[i-h],m,old.owners,i,move,i===order.seat?order.npcAmount:undefined);
  }
 }
 s.frames.push({step:Number(step),alive:Number(alive),slot:Number(slot),ended,winner:Number(winner),owners,move,views,at:now()});
 publishRetries=0;
 kmsRetry.reset();
 actRetries=0;
 s.pending=null;stage(ended?'settling':'input');await save();
}
function pack(step,seat,kind,target,sources,handles,proof){
 return game.interface.encodeFunctionData('act',[step,[seat,kind,target,e.hexlify(Uint8Array.from(sources))],handles,proof]);
}
async function play(){
 const frame=s.frames.at(-1),seat=frame.slot%n,step=frame.step;
 if(s.pending)journal=await submit(entry,{op:'sync'});
 if(!s.pending){
  if(seat<h){stage('input');return;}
  stage('npc');await save();
  const started=now();
  const {order,reason}=s.npcMemory
   ?tactical(m,frame.owners,seat,frame.views[seat],s.npcMemory[seat-h],config.rounds-Math.floor((frame.slot-s.frames[0].slot)/n),{economy})
   :decide(m,frame.owners,seat,frame.views[seat]);
  master??=await makeClient(rpc);
  const {kind,target,parts}=order,sources=parts.map(([src])=>src);
  const x=kind?await master.sdk.encrypt({values:parts.map(([,v])=>({type:'euint16',value:BigInt(v)})),contractAddress:s.match,userAddress:s.accounts[seat]}):{encryptedValues:[],inputProof:'0x'};
  s.pending={seat,kind,target,sources,started,reason,...(s.npcMemory?{npcAmount:order.amount}:{}),data:pack(step,seat,kind,target,sources,x.encryptedValues,x.inputProof)};
  await save();
 }
 const a=s.pending;assert.equal(a.seat,seat);
 let receipt=kmsRetry.actReceipt(step,recorded('act '+step));
 if(!receipt){
  if(s.stage==='kms')throw Error('Order retry state mismatch');
  if(actRetries)await verifyActRetry(provider,game,frame);
  receipt=seat<h?await invoke('act '+step,at('GameAccount',s.accounts[seat]),'execute',[s.match,seat,a.auth.session,a.auth.expiry,a.auth.signature,a.data,a.signature]):
   await invoke('act '+step,at('NpcController',s.accounts[seat]),'execute',[a.data]);
 }
 a.result=0;
 if(a.kind>=1&&a.kind<=3){
  if(!recorded('publish '+step)){
   stage('kms');await save();
   const h=await publicationHandle(provider,game,receipt,step);
   const d=await master.sdk.decryption.decryptPublicValues([h]);
   a.result=Number(d.clearValues[h]);a.confirmed=a.result;await save();
   receipt=await invoke('publish '+step,game,'publish',[step,a.result,d.decryptionProof]);
  }else{receipt=recorded('publish '+step);a.result=a.confirmed;}
 }
 await snapshot(receipt,a);
}
async function settlementEvent(receipt,event){
 const tx=await provider.getTransactionReceipt(receipt.hash);
 assert(tx?.status===1&&tx.to===s.match&&tx.from===payer);
 const results=tx.logs.filter(log=>log.address===s.match&&log.topics[0]===game.interface.getEvent(event).topicHash);
 assert.equal(results.length,1,'Missing settlement event');
 const {args}=game.interface.parseLog(results[0]);
 const recipient=args.recipient??payer;
 assert(tx.logs.some(log=>log.address===wrap&&log.topics[0]===e.id('ConfidentialTransfer(address,address,bytes32)')&&
   log.topics.length===4&&BigInt(log.topics[1])===BigInt(s.match)&&BigInt(log.topics[2])===BigInt(recipient)&&
   log.topics[3]===args.amount),'Missing matching confidential transfer');
 return {args,recipient,hash:receipt.hash};
}
async function confirmedAwards(settled){
 const f=s.frames.at(-1),pool=Math.round(economy.prizePool*1e6);
 const awards=await Promise.all(users.map((_,seat)=>settlementEvent(recorded('award '+seat),'SeatAward')));
 const sponsor=await settlementEvent(settled,'SponsorSettlement');
 const clear=await decrypt(n,[...awards.map(x=>x.args.amount),sponsor.args.amount]);
 const payouts=awards.map(({args,recipient,hash},seat)=>{
  assert.equal(Number(args.seat),seat);
  assert.equal(recipient,users[seat]);
  const prize=Number(args.prize);
  assert.equal(prize,seat===f.winner?pool:0);
  const v=f.views[seat],position=v.reserve+Object.values(v.balances).reduce((a,b)=>a+b,0);
  const protectedUnits=(v.types&7168)===7168?position:0;
  const protectedValue=protectedUnits*500000,total=clear[args.amount];
  const stakeRefund=ownFunds&&f.winner>=h?Math.round(economy.prize*1e6):0;
  assert.equal(total,protectedValue+prize+stakeRefund,'Unexpected actual prize transfer');
  return {recipient,hash,protected:protectedValue/1e6,prize:prize/1e6,stakeRefund:stakeRefund/1e6,paid:total/1e6};
 });
 const refund=Number(sponsor.args.prizeRefund),total=clear[sponsor.args.amount];
 assert.equal(refund,f.winner>=h?pool-(ownFunds?h*Math.round(economy.prize*1e6):0):0);
 assert(total>=refund+Math.round(economy.fee*n*1e6),'Missing sponsor settlement backing');
 return {payouts,sponsor:{recipient:sponsor.recipient,hash:sponsor.hash,refund:refund/1e6,paid:total/1e6}};
}
async function settle(){
 if(prizes){
  for(let i=0;i<n;i++)await invoke('award '+i,game,'settle');
 }
 const settlement=await invoke('settle',game,'settle');
 if(prizes&&!s.settlement){
  stage('payout');await save();
  s.settlement=await confirmedAwards(settlement);
  await save();
 }
 for(let i=0;i<m.cells.length;i+=12)await invoke('grant '+i,game,'grant',[Math.min(12,m.cells.length-i)]);
 stage('archive');await save();
 const [values,masks]=await game.cells({blockTag:journal.at(-1).block});
 const publicAfter=await decrypt(n,[...values,...masks]);
 const fragments=masks.map(h=>publicAfter[h]),balances=values.map(h=>publicAfter[h]);
 for(let k=s.frames.length-1;k>=0;k--){
  const f=s.frames[k],p=f.move;
  f.observer={fragments,balances:[...balances]};
  if(!p)break;
  const prev=s.frames[k-1],prevView=prev.views[p.seat];
  if(p.kind===4){for(const [i,t] of Object.entries(prevView.balances))balances[i]=t;continue}
  if(!p.kind||!p.result)continue;
  const spent=p.kind===3?prevView.reserve-f.views[p.seat].reserve:p.sources.reduce((a,j)=>a+prevView.balances[j]-f.views[p.seat].balances[j],0);
  for(const i of p.sources)if(i!==255)balances[i]=prevView.balances[i];
  balances[p.target]-=spent;
 }
 stage('complete');await save();entry.completed=true;
}
async function run(){
 if(busy||entry.completed||s.stage==='complete'||s.stage==='cancelled')return;
 busy=true;pause='';
 try{
  if(await tryCancel())return;
  if(!game||!s.frames.length)await setup();
  else if(!master)master=await makeClient(rpc);
  if(!s.frames.length){
   if(await tryCancel())return;
   if(s.stage==='maker backing')return;
   if(s.stage==='deposits'){setTimeout(run,5000);return}
   throw Error('Waiting for setup');
  }
  while(!s.frames.at(-1).ended){
   if(await tryCancel())return;
   if(s.frames.at(-1).slot%n<h&&!s.pending){stage('input');await save();return}
   await play();
  }
  await settle();
 }catch(err){
  const msg=String(err.shortMessage??err.message).replace(/0x[0-9a-f]{24,}/ig,'…').slice(0,125);
  console.warn('Ranked',s.stage,err.code??'',msg);
  pause='Retrying automatically';
  const pendingStep=s.frames.at(-1)?.step;
  const retry=kmsRetry.classify({error:err,stage:s.stage,step:pendingStep,order:s.pending,
   receipt:recorded('act '+pendingStep),published:recorded('publish '+pendingStep)});
  if(retry){
   if(retry.delay){
    pause='Order confirmed. Retrying public result in '+retry.delay/1000+' s.';
    setTimeout(run,retry.delay);
   }else pause='Order confirmed. Result publication is paused for review. '+retry.reason+'.';
  }else if(msg.startsWith('Deployment gas limit ')){
   pause=msg+'. Match setup is paused.';
  }else if(msg==='Pending nonce not synchronized'){
   pause='Waiting for the gas wallet nonce to sync. Please wait.';setTimeout(run,12000)
  }else if(msg==='Publication step advanced outside the local journal'){
   pause='Order confirmed. The contract is ahead of the transaction log. Publication is paused for review.';
  }else if(/^publish \d+$/.test(s.stage)&&(err.code==='CALL_EXCEPTION'||msg.startsWith('Sepolia receipt reverted:'))&&s.pending&&!recorded(s.stage)&&publishRetries<maxPublishReverts){
   publishRetries++;
   pause=msg.startsWith('Sepolia receipt reverted:')
    ?'Sepolia reverted the publication proof. Retrying with a fresh Zama proof.'
    :'Sepolia rejected the publication estimate. Retrying with a fresh Zama proof.';
   setTimeout(run,12000);
  }else if(/^act \d+$/.test(s.stage)&&err.code==='CALL_EXCEPTION'&&s.pending&&!recorded(s.stage)&&actRetries<3){
   const wait=5000*2**actRetries++;
   pause='Sepolia rejected the order estimate. Checking the match state and retrying in '+wait/1000+' s.';
   setTimeout(run,wait);
  }else if(err.code==='RELAYER_REQUEST_FAILED'||/RELAYER_REQUEST_FAILED|!this\._state\.terminated/i.test(String(err.message))){
   master=null;clients=[];
   pause='Zama relayer interrupted. Retrying automatically in 12 s.';
   setTimeout(run,12000);
  }else if(msg==='The sponsor has insufficient test backing.'){pause='Sponsor test credits needed';setTimeout(run,30000)}
  else if(/budget/i.test(msg)){pause='Checking the budget and gas estimate again in 30 s.';setTimeout(run,30000)}
  else if(/[Rr]evert|mismatch|nonce|assert/i.test(msg)||err.code==='ERR_ASSERTION'){
   if(s.stage.startsWith('publish '))pause='Order confirmed. Result publication is paused for review.';
   else if(msg==='Order retry state mismatch')pause='The order is paused. The Sepolia state differs from the transaction log.';
   else if(s.stage.startsWith('act ')&&err.code==='CALL_EXCEPTION')
    pause='Sepolia repeatedly rejected the order estimate without a reason. The order is paused.';
   else pause='Waiting for setup review';
  }
  else setTimeout(run,12000);
 }finally{busy=false}
}

const tickets=new Map();
const guestFile=folder+'/guest.json',guestQueue=serialQueue();
let guest=hasGuests?await readRecord(guestFile):null;
const makerPaymentFile=folder+'/maker-payment.json';
let makerPayment=makerFunds?await readRecord(makerPaymentFile):null;
const guestReady=()=>hasGuests&&s.frames.length>0&&recorded('open')&&(makerFunds?s.makerBacking:recorded('shield'))&&
 !s.frames.at(-1).ended&&!recorded('cancel')&&!agreed();
const openGuestSeats=()=>guestReady()&&config.visibility==='public'?guestSeats.filter(i=>!readGuestSlot(guest,i)?.session):[];
const guestSlots=()=>guestSeats.map(seat=>({seat,name:names[seat],claimed:Boolean(readGuestSlot(guest,seat)?.session)}));
function fundGuest(actor,hash){
 return guestQueue(async()=>{
  check(makerFunds&&actor===entry.maker,'This room is not waiting for your game funding.');
  if(s.makerBacking)return {ok:true};
  check(s.stage==='maker backing'&&!busy,'This room is not waiting for your game funding.');
  check(typeof hash==='string'&&/^0x[0-9a-f]{64}$/i.test(hash),'Enter a valid Sepolia transaction hash.');
  const expected={from:actor,to:wrap,value:0n,amount,room:id,arena:s.match,receiver:creditReceiver(config.version),
   verifyBacking:verifyPayment,
   resultOf:async handle=>{
    master??=await makeClient(rpc);
    const result=await master.sdk.decryption.decryptPublicValues([handle]);
    return result.clearValues[handle];
   }};
  const replacement=makerPayment?.hash&&makerPayment.hash!==hash;
  let payment=replacement?await confirmedArenaPayment(provider,hash,expected):null;
  check(!replacement||payment,'Enter a confirmed replacement transaction for this game.');
  if(makerPayment?.hash!==hash){makerPayment={hash};await writeRecord(makerPaymentFile,makerPayment)}
  try{
   payment??=await confirmedArenaPayment(provider,hash,expected);
   if(!payment)return {pending:true};
  }catch(err){
   if(!/^(The payment reverted|This transaction does not match|Encrypted payment declined)/.test(err.message))throw err;
   makerPayment={error:err.message,rejected:hash};await writeRecord(makerPaymentFile,makerPayment);
   throw err;
  }
  s.makerBacking=payment;
  await save();void run();
  return {ok:true};
 });
}
function issueGuest(actor,requestedSeat){
 return guestQueue(async()=>{
  check(actor===entry.maker&&guestReady(),'The guest link is available to the organizer once the match opens.');
  const targetSeat=requestedSeat===undefined||requestedSeat===null
   ?(guestSeats.find(i=>!readGuestSlot(guest,i)?.session)??guestSeats[0])
   :Number(requestedSeat);
  check(guestSeats.includes(targetSeat),'Select a valid guest seat.');
  const {link,record}=newGuestSeatLink(guest,targetSeat);
  await writeRecord(guestFile,record);guest=record;
  return {link,seat:targetSeat};
 });
}
function claimGuest({seat:requestedSeat,link,challenge,proof}){
 return guestQueue(async()=>{
  check(guestReady(),'This guest match is not open.');
  check(typeof challenge==='string'&&/^\d{13}$/.test(challenge)&&Math.abs(now()-Number(challenge))<60000,'The guest request expired.');
  const session=e.verifyMessage(guestProof(id,challenge),proof);
  check(session!==payer,'Use a browser session key for the guest seat.');
  let targetSeat=guestSeats.find(i=>readGuestSlot(guest,i)?.session===session);
  if(targetSeat===undefined){
   if(requestedSeat!==undefined&&requestedSeat!==null&&requestedSeat!==''){
    const idx=Number(requestedSeat);
    check(guestSeats.includes(idx),'Select a valid guest seat.');
    targetSeat=idx;
   }else if(link){
    targetSeat=guestSeats.find(i=>{
     const slot=readGuestSlot(guest,i);
     if(!slot||slot.session||!slot.digest)return false;
     try{bindGuest(slot,link,session,false);return true}catch{return false}
    })??guestSeats[0];
   }else{
    targetSeat=openGuestSeats()[0]??guestSeats[0];
   }
  }
  const bound=bindGuestSeat(guest,targetSeat,link,session,config.visibility==='public');
  const epoch=await sessionEpoch(targetSeat);
  for(const [ticket,{seat:sIdx,auth}] of tickets){
   if(sIdx===targetSeat&&auth.session===session&&auth.epoch===epoch&&auth.expiry*1000>now()+60000)return {ticket,epoch,seat:targetSeat};
  }
  const expiry=Math.floor(now()/1000)+7*86400-300;
  const owner=await keeperWallet();
  assert.equal(owner.address,payer);
  const a=sessionData(s.accounts[targetSeat],s.match,targetSeat,session,expiry,epoch);
  const signature=await owner.signTypedData(a.domain,a.types,a.value);
  if(bound!==guest){await writeRecord(guestFile,bound);guest=bound;}
  return {ticket:openTicket(targetSeat,{session,epoch,expiry,signature}),epoch,seat:targetSeat};
 });
}
function openTicket(seat,auth){
 const ticket=e.hexlify(e.randomBytes(32));
 for(const [key,value] of tickets)if(value.auth.expiry*1000<=now()||(isGuestSeat(seat)&&value.seat===seat&&value.auth.session===auth.session))tickets.delete(key);
 tickets.set(ticket,{seat,auth});return ticket;
}
async function sessionEpoch(seat){
 assert(Number.isInteger(seat)&&seat>=0&&seat<h&&s.accounts.length===n);
 return String(await at('GameAccount',s.accounts[seat]).epoch());
}
async function authSeat(auth,seat){
 assert(Number.isInteger(seat)&&seat>=0&&seat<h);assert(s.accounts.length===n);
 assert(Number.isSafeInteger(auth.expiry)&&auth.expiry*1000>now()&&auth.expiry*1000<=now()+7*86400000);
 const epoch=String(auth.epoch??0);
 const a=sessionData(s.accounts[seat],s.match,seat,auth.session,auth.expiry,epoch);
 assert.equal(e.verifyTypedData(a.domain,a.types,a.value,auth.signature),users[seat]);
 check(epoch===await sessionEpoch(seat),'Your session was revoked. Authorize a new session.');
}
function finishing(){
 return finishStatus({frame:s.frames.at(-1),order:s.pending,recorded,players:n,systems:m.cells.length,
  prizes,payoutConfirmed:Boolean(s.settlement),complete:s.stage==='complete'});
}
function canRetrySetup(seat){
 return seat>=0&&Boolean(pause)&&!busy&&!lock&&!agreed()&&!s.pending&&s.frames.length===0&&
  /^(create|forward checkout|shield|proof|private|seed \d+)$/.test(s.stage)&&!journal.some(row=>row.status===0);
}
function view(seat){
 if(s.stage==='cancelled')return {id,cancelled:true,refundTo:payer,hash:recorded('cancel').hash,refunds:s.refunds,names};
 const complete=s.stage==='complete';
 const frames=s.frames.map(({views,observer,move,...f})=>({
  ...f,move:move?.reason?{...move,reason:englishReason(move.reason)}:move,
  ...(complete?{views,observer}:seat>=0?{private:views[seat]}:{})
 }));
 const order=s.pending,step=frames.at(-1)?.step;
 const submitted=recorded('act '+step),published=recorded('publish '+step);
 const route=order?{step,seat:order.seat,kind:order.kind,target:order.target,sources:order.sources}:null;
 const pendingOrder=route&&seat===order.seat?{
   ...route,started:order.started,submitted:submitted?.hash,published:published?.hash,
 }:null;
 // The confirmed act calldata already exposes the route. Keep encrypted inputs,
 // troop amounts, NPC reasoning and provisional result outside this projection.
 const publicOrder=route&&submitted&&order.kind>=1&&order.kind<=3?{
   ...route,started:submitted.observedAt??s.changed,submitted:submitted.hash,published:published?.hash,
 }:null;
 return {id,users,names,accounts:s.accounts,addresses:s.addresses,config,economy,match:s.match,since:s.since,stage:s.stage,changed:s.changed,pause,history:s.history,frames,complete,
  receipts:journal.map(({label,gasUsed,costWei,hash,observedAt,block})=>({label,gasUsed,costWei,hash,observedAt,block})),seat,
  cancellation:hasGuests?undefined:cancellationStatus(),finish:finishing(),settlement:complete?s.settlement:undefined,
  funding:ownFunds&&s.deposits?{token:wrap,perPlayer:funding.perPlayer,deadline:s.deposits.deadline,paid:s.deposits.paid,
   confirmed:Boolean(recorded('confirm deposits')),refundsPending:Boolean(recorded('cancel'))}:undefined,
  pendingOrder,publicOrder,
  guestSeats,
  openGuestSeats:openGuestSeats(),
  openGuest:openGuestSeats().length>0,
  canRetrySetup:canRetrySetup(seat),
  canAct:!agreed()&&!pause&&s.stage==='input'&&!busy&&!s.pending&&frames.at(-1)?.slot%n===seat};
}
let lock=false;
async function api(body){
 if(body.op==='guestClaim')return claimGuest(body);
 if(body.op==='sessionEpoch')return {epoch:await sessionEpoch(body.seat)};
 if(body.op==='cancelQuote'||body.op==='cancelVote')return vote(body);
 if(body.op==='login'){
  check(!isGuestSeat(body.seat),'Open the guest link to join a guest seat.');
  const {seat,auth,challenge,proof}=body;
  await authSeat(auth,seat);
  assert.equal(e.verifyMessage('Ranked login '+challenge,proof),auth.session);
  assert(Math.abs(now()-Number(challenge))<60000);
  return {ticket:openTicket(seat,auth)};
 }
 const who=tickets.get(body.ticket),seat=who&&who.auth.expiry*1000>now()?who.seat:-1;
 if(body.op==='view')return view(seat);
 if(body.op==='retrySetup'){
  check(canRetrySetup(seat),'Setup is already running or needs operator review.');
  void run();return {ok:true};
 }
 assert(seat>=0&&body.op==='act'&&view(seat).canAct&&!lock);
 lock=true;
 try{
  const {data,signature,step}=body,auth=body.exit??who.auth;
  const f=s.frames.at(-1);assert.equal(step,f.step);
  const [index,p,handles,proof]=game.interface.decodeFunctionData('act',data);
  const kind=Number(p.kind),target=Number(p.dst),sources=Array.from(e.getBytes(p.sources));
  assert.equal(Number(index),step);assert.equal(Number(p.seat),seat);
  assert.equal(data,pack(step,seat,kind,target,sources,handles,proof));assert(kind<=4);
  if(kind===4){check(!isGuestSeat(seat),'The guest seat cannot withdraw funds.');await authSeat(auth,seat);assert.equal(auth.session,users[seat]);}
  else assert(!body.exit);
  const digest=orderHash(e,s.accounts[seat],s.match,seat,data,auth.epoch??0);
  assert.equal(e.verifyMessage(e.getBytes(digest),signature),auth.session);
  const c=at('GameAccount',s.accounts[seat]);
  await c.execute.staticCall(s.match,seat,auth.session,auth.expiry,auth.signature,data,signature,{from:payer});
  assert.equal(f.step,s.frames.at(-1).step);assert(!s.pending&&!agreed());
  s.pending={seat,kind,target,sources,started:now(),data,signature,auth};stage('order');await save();
  void run();return {ok:true};
 }finally{lock=false}
}

function summary(actor){
 const f=s.frames.at(-1);
 const finish=finishing();
 const openSeats=openGuestSeats();
 return {id,names,users,config,match:s.match,stage:s.stage,since:s.since,pause,
   step:finish?.moves??f?.step??0,turn:f&&!finish?f.slot%n:null,round:f?roundAt(f.slot,s.frames[0].slot,n,config.rounds):0,
   ...(finish&&{winner:finish.winner}),
   ...(openSeats.length>0&&{openGuest:true,openGuestSeats:openSeats}),
   ...(makerFunds&&!hasGuests&&actor===entry.maker&&{hostedMaker:true}),
   ...(hasGuests&&actor===entry.maker&&{hostedGuest:true,guestReady:Boolean(guestReady()),
    guestClaimed:guestSeats.every(i=>Boolean(readGuestSlot(guest,i)?.session)),
    guestSlots:guestSlots(),
    ...(makerFunds&&!entry.v8Checkout&&s.stage==='maker backing'&&!s.makerBacking&&{makerPayment:{token:mock,wrapper:wrap,receiver:creditReceiver(config.version),amount:String(amount),...makerPayment}})})};
}
async function resume(){
 if(s.stage==='cancelled'){
  journal=projection((await readRecord(bankPath+'/transactions.json')).receipts,id);
  assert(recorded('cancel'));entry.completed=true;return;
 }
 if(s.match){
  game=gameAt(s.match);
  journal=projection((await readRecord(bankPath+'/transactions.json',{receipts:[]})).receipts,id);
  if(s.stage==='complete'){entry.completed=true;return}
  // The maker's payment listener resumes independently. Do not replay setup while waiting.
  if(makerFunds&&s.stage==='maker backing'&&!s.makerBacking&&recorded('create')&&!agreed())return;
  if(!agreed()&&s.stage==='input'&&!s.pending&&s.frames.at(-1)?.slot%n<h)return;
 }
 void run();
}
const paymentPending=()=>s.stage==='maker backing'&&!busy&&makerPayment?.hash;
return {api,execute,summary,resume,issueGuest,fundGuest,paymentPending,reconcileFunding:()=>fundGuest(entry.maker,makerPayment.hash)};
}

// Lobby operations share the admission lock with the original Play service.
const logins=new Map(),challenges=new Map();
function challenge(text,address,op){
 const key=random(),message=text(key);
 challenges.set(key,{message,address,op,expires:Date.now()+120000});
 return {key,message};
}
function verify(body,address,op,expected){
 const c=challenges.get(body.key);challenges.delete(body.key);
 check(c&&c.op===op&&c.address===address&&c.expires>Date.now()&&(!expected||expected===c.message),'The signature expired. Try again.');
 check(e.verifyMessage(c.message,body.signature)===address);
}
let pricing;
function sponsorPricing(fresh){
 const time=Date.now();
 if(fresh||!pricing||pricing.expires<=time){
  const pending=Promise.all([provider.getFeeData(),provider.getBalance(payer)]);
  pricing={expires:time+15000,pending};
  void pending.catch(()=>{if(pricing?.pending===pending)pricing=null});
 }
 return pricing.pending;
}
async function roomBudget(room,status,estimateCreate=false){
 try{
  const [fees,balance]=await sponsorPricing(estimateCreate);
  const addresses=(await readRecord(manifests[room.config.version]))?.addresses??{};
  const version=room.config.version;
  const prior=version===7&&!addresses.GameFactory?(await readRecord(manifests[6]))?.addresses:null;
  const missing=deploymentSteps(version).filter(name=>!addresses[name]&&!(prior&&unifiedReuse.includes(name)&&prior[name]));
  const deploymentGas=version===7?missing.reduce((total,name)=>total+
   (name==='RankArenaV7'?30_000_000n:name==='GameFactory'?13_000_000n:20_000_000n),0n):BigInt(missing.length)*5_000_000n;
  const args={config:room.config,...status,fees,balance,sponsored:fundingFor(room.config).sponsored,
   deploymentGas};
  const guestSeats=guestSeatsOf(room.config);
  const guestMask=typeof room.config.guestMask==='number'?room.config.guestMask:(room.config.guest?1:0);
  const needsV8=guestSeats.length>1||(guestSeats.length>0&&room.config.humans>1)||(room.config.funding==='maker'&&guestSeats.length===0);
  if(needsV8&&!v8Contracts?.factoryV8)return {reason:'Mixed multiplayer is waiting for the v8 Sepolia factory.'};
  if(room.config.funding==='maker'){
   args.share=cap;args.balance=cap;
   args.held=0;args.treasury=0;args.sponsored=0;
   if(!addresses.GameFactory)return {reason:'Play by Link is waiting for the shared Sepolia contracts.'};
  }
  const budget=matchBudget(args);
  if(budget.reason||!estimateCreate||!addresses.GameFactory)return budget;
  const {config,id,seats}=room,m=boardFor(config);
  const readers=Array.from({length:m.n+1},(_,nonce)=>e.getCreateAddress({from:e.ZeroAddress,nonce}));
  const useV8=Boolean(v8Contracts?.factoryV8&&(needsV8||config.funding==='maker'));
  let createGas;
  if(useV8){
   const creation=creationCallV8(config,e.id(id),seats.map(s=>s.address),guestMask,readers.slice(0,m.n),readers[m.n],m);
   createGas=await at('GameFactoryV8',v8Contracts.factoryV8)[creation.method].estimateGas(...creation.args,{from:payer});
   if(config.funding==='maker'&&v8Contracts?.checkoutV8)createGas+=250_000n;
  }else{
   const creation=creationCall(config,e.id(id),seats.map(s=>s.address),readers.slice(0,m.n),readers[m.n],m);
   createGas=await at('GameFactory',addresses.GameFactory)[creation.method].estimateGas(...creation.args,{from:payer});
  }
  check(createGas>=100000n,'Sepolia could not estimate the arena creation. Try again shortly.');
  return matchBudget({...args,createGas});
 }catch{
  return {reason:'Sepolia could not verify the gas budget. Try again shortly.'};
 }
}
async function admitPaidRooms(queue,status){
 for(const room of rooms){
  if(room.state!=='paying'||!room.checkout.hash)continue;
  let receipt;
  try{
   if(room.checkout.confirmed)receipt=room.checkout.confirmed;
   else if(room.checkout.v8){
    receipt=await confirmedCheckoutPayment(provider,room.checkout.hash,{
     from:room.maker,checkoutV8:room.checkout.to,room:room.id,orderKey:room.checkout.orderKey,
     gasWei:BigInt(room.gasWei),credits:BigInt(room.checkout.credits),resultOf:decryptPublic
    });
   }else{
    const custody={from:room.maker,to:payer,value:BigInt(room.gasWei),data:gasPaymentTag(room.id)};
    receipt=await confirmedPayment(provider,room.checkout.hash,custody);
   }
  }
  catch(err){
   if(!/^(The payment reverted|This transaction does not match|Encrypted payment declined)/.test(err.message)){
    console.warn('Admit room deferred:',room.id,err.code??'',String(err.message).slice(0,90));
    continue;
   }
   const draft=structuredClone(rooms),targetRoom=draft.find(r=>r.id===room.id);
   const checkout=targetRoom.checkout;
   delete checkout.hash;checkout.error=err.message;
   if(checkout.v8){
    checkout.attempt=(checkout.attempt??0)+1;
    checkout.orderKey=e.id(room.id+':'+checkout.attempt);
    targetRoom.state='waiting';
   }
   await writeRecord(directory,draft);rooms=draft;return;
  }
  if(!receipt)continue;
  const draft=structuredClone(rooms),r=draft.find(record=>record.id===room.id);
  r.checkout.confirmed=receipt;
  if((await status()).free<=0){
   if(!room.checkout.confirmed){await writeRecord(directory,draft);rooms=draft}
   continue;
  }
  if(r.checkout.v8){
   try{
    const order=await at('MatchCheckoutV8',r.checkout.to).orders(r.checkout.orderKey);
    if(!order||order.payer===e.ZeroAddress||order.settled){
     delete r.checkout.hash;delete r.checkout.confirmed;
     r.checkout.error='Checkout order was refunded or settled on-chain. Submit a new checkout.';
     r.checkout.attempt=(r.checkout.attempt??0)+1;
     r.checkout.orderKey=e.id(r.id+':'+r.checkout.attempt);
     r.state='waiting';
     await writeRecord(directory,draft);rooms=draft;continue;
    }
   }catch(err){
    console.warn('Admit v8 order check deferred:',room.id,err.code??'',String(err.message).slice(0,90));
    continue;
   }
  }
  r.state='started';
  const entry=registration(r),worker=await makeTable(entry,queue);
  await writeRecord(directory,draft);rooms=draft;
  entries.push(entry);tables.set(entry.id,worker);await worker.resume();
  return;
 }
}
async function directoryApi(body,queue,status,preview,triggerActivate){
 const {op}=body,now=Date.now();
 for(const map of [logins,challenges])for(const [k,v] of map)if(v.expires<=now)map.delete(k);
 if(op==='challenge'){
  const address=e.getAddress(body.address);
  const uri=preview||'http://127.0.0.1:18869';
  const domain=new URL(uri).host;
  const issuedAt=new Date(now).toISOString();
  const expirationTime=new Date(now+43200000).toISOString();
  return challenge(nonce=>{
   const siweNonce=nonce.replace(/[^A-Za-z0-9]/g,'').slice(0,24);
   return [
    domain+' wants you to sign in with your Ethereum account:',
    address,
    '',
    'Sign in to cipheX Lobby to access matches and invitations. This signature sends no transaction.',
    '',
    'URI: '+uri,
    'Version: 1',
    'Chain ID: 11155111',
    'Nonce: '+siweNonce,
    'Issued At: '+issuedAt,
    'Expiration Time: '+expirationTime,
   ].join('\n');
  },address,op);
 }
 if(op==='identify'){
  const address=e.getAddress(body.address);
  verify(body,address,'challenge');const login=random();
  logins.set(login,{address,expires:now+43200000});return {login,address};
 }
 const actor=logins.get(body.login)?.address;
 const canHost=organizers.has(actor);
 const selfFunded=c=>c?.funding==='maker'||c?.funding==='players';
 if(op==='list'){
  const supply=await status(),{free,share,held,treasury}=supply;
  const ready=!!(await readRecord(manifests[7]))?.addresses?.GameFactory;
  const player=body.scope==='player';
  const selected=player&&actor&&rooms.find(r=>r.id===body.room&&r.maker===actor&&r.state==='waiting'&&
   (canHost||selfFunded(r.config)));
  const budget=selected?{id:selected.id,sponsor:payer,...await roomBudget(selected,supply)}:undefined;
  const allGames=Array.from(tables.values(),t=>t.summary(actor)).filter(t=>t.stage!=='cancelled').reverse();
  return {actor:actor||null,canHost,preview:Boolean(preview),free,share,held,treasury,ready,credits,creditChoice:Boolean(creditReceiver(7)),rankedVersion:v8Contracts?8:7,
    v8Ready:Boolean(v8Contracts?.factoryV8&&v8Contracts?.checkoutV8),checkoutV8:v8Contracts?.checkoutV8??null,factoryV8:v8Contracts?.factoryV8??null,
    budget,
    rooms:rooms.map(r=>present(r,actor,body.code)).filter(r=>r&&(!player||r.member||r.invitation>=0||r.openPublicSeats>0)),
    openGuests:allGames.filter(t=>t.openGuest),
    games:allGames.filter(t=>!player||t.users.includes(actor)||t.hostedGuest||t.hostedMaker)};
 }
 check(actor,'Reconnect your wallet to access the lobby.');
 if(op==='guestLink'||op==='fundGuest'){
  const table=tables.get(body.id);check(table,'Match not found.');
  return op==='guestLink'?table.issueGuest(actor,body.seat):table.fundGuest(actor,body.hash);
 }
 if(op==='logout'){logins.delete(body.login);return {}}
 const draft=structuredClone(rooms);
 if(op==='room'){
  check(canHost||selfFunded(body.config),'Choose Play by Link or Player-funded to fund your own game.');
  check(draft.filter(r=>r.maker===actor&&['waiting','paying'].includes(r.state)).length<8,'You already have eight open lobbies.');
  const room=createRoom(actor,body.config,payer);draft.unshift(room);
  if(room.config.funding==='maker'&&(creditReceiver(room.config.version)||v8Contracts?.checkoutV8))room.config.creditChoice=true;
  await writeRecord(directory,draft);rooms=draft;return {id:room.id};
 }
 const r=draft.find(x=>x.id===body.id);check(r,'Lobby not found.');
 if(op==='checkoutQuote'){
  check(v8Contracts?.checkoutV8&&v8Contracts?.factoryV8,'One-click checkout is not enabled on this server yet.');
  check(r.maker===actor&&r.state==='waiting'&&r.seats.every(s=>s.address)&&r.config.funding==='maker','This room is not ready for one-click checkout.');
  const budget=await roomBudget(r,await status(),true);
  check(!budget.reason,budget.reason);
  const economy=economyFor(r.config);
  const stakeCredits=Math.round(economy.stake*1e6);
  const stakeBackingWei=(BigInt(stakeCredits)*10n**12n).toString();
  const attempt=r.checkout?.attempt??0;
  const orderKey=attempt?e.id(r.id+':'+attempt):e.id(r.id);
  r.v8Quote={gasWei:budget.required,credits:String(stakeCredits),orderKey,revision:r.revision,expires:now+300000};
  await writeRecord(directory,draft);rooms=draft;
  return {id:r.id,revision:r.revision,checkoutV8:v8Contracts.checkoutV8,backing:mock,wrapper:wrap,
   gasWei:budget.required,stakeCredits:String(stakeCredits),stakeBackingWei,orderKey,economy,error:r.checkout?.error??null};
 }
 if(op==='checkoutSubmit'){
  check(v8Contracts?.checkoutV8&&v8Contracts?.factoryV8,'One-click checkout is not enabled on this server yet.');
  check(r.maker===actor&&['waiting','paying'].includes(r.state)&&!r.checkout?.confirmed&&r.config.funding==='maker','This room is not waiting for checkout.');
  check(typeof body.hash==='string'&&/^0x[0-9a-f]{64}$/i.test(body.hash),'Enter a valid Sepolia transaction hash.');
  if(r.state==='waiting'){
   check(r.seats.every(s=>s.address),'Wait for all players to accept their seats.');
   const economy=economyFor(r.config);
   const stakeCredits=Math.round(economy.stake*1e6);
   const q=r.v8Quote;
   check(q&&q.revision===r.revision,'Checkout quote missing or lobby changed. Request a fresh quote.');
   if(q.expires<=now){
    const confirmed=await confirmedCheckoutPayment(provider,body.hash,{
     from:actor,checkoutV8:v8Contracts.checkoutV8,room:r.id,orderKey:q.orderKey,
     gasWei:BigInt(q.gasWei),credits:BigInt(q.credits),resultOf:decryptPublic
    });
    check(confirmed,'Checkout quote expired. Request a fresh quote or enter a confirmed checkout transaction.');
   }
   r.gasWei=q.gasWei;
   r.state='paying';
   r.checkout={v8:true,to:v8Contracts.checkoutV8,amount:r.gasWei,credits:String(stakeCredits),
    orderKey:q.orderKey,attempt:r.checkout?.attempt??0,hash:body.hash};
   r.revision++;
  }else{
   check(r.checkout?.v8,'This room uses legacy checkout.');
   if(r.checkout.hash&&r.checkout.hash!==body.hash){
    const confirmed=await confirmedCheckoutPayment(provider,body.hash,{
     from:actor,checkoutV8:r.checkout.to,room:r.id,orderKey:r.checkout.orderKey,
     gasWei:BigInt(r.gasWei),credits:BigInt(r.checkout.credits),resultOf:decryptPublic
    });
    check(confirmed,'Enter a confirmed replacement checkout transaction for this game.');
   }
   r.checkout.hash=body.hash;delete r.checkout.error;
  }
  await writeRecord(directory,draft);rooms=draft;
  if(triggerActivate)void triggerActivate();
  return {ok:true,id:r.id};
 }
 if(op==='linkGas'){
  check(r.maker===actor&&r.state==='paying'&&!r.checkout.confirmed,'This room is not waiting for your gas payment.');
  check(typeof body.hash==='string'&&/^0x[0-9a-f]{64}$/i.test(body.hash),'Enter a valid Sepolia transaction hash.');
  if(r.checkout.hash&&r.checkout.hash!==body.hash){
   const expected={from:actor,to:payer,value:BigInt(r.gasWei),data:r.checkout.data};
   check(await confirmedPayment(provider,body.hash,expected),'Enter a confirmed replacement transaction for this game.');
  }
  r.checkout.hash=body.hash;delete r.checkout.error;
  await writeRecord(directory,draft);rooms=draft;
  return {ok:true};
 }
 if(op==='quote'||op==='start'){
  check(canHost||selfFunded(r.config),'Choose Play by Link or Player-funded to fund your own game.');
  check(actor===r.maker&&r.revision===body.revision&&r.state==='waiting'&&r.seats.every(s=>s.address),'The lobby is not ready.');
  const budget=await roomBudget(r,await status(),true);
  check(!budget.reason,budget.reason);
  const gas=budget.required;
  if(op==='quote')return {...challenge(key=>startMessage(r,gas,key),actor,'start'),gas};
  check(typeof body.gas==='string'&&/^\d{1,16}$/.test(body.gas)&&BigInt(body.gas)>=BigInt(gas)&&
    BigInt(body.gas)<=BigInt(budget.available),'The gas budget changed. Review a new quote.');
  verify(body,actor,'start',startMessage(r,body.gas,body.key));
  update(r,actor,body);r.gasWei=body.gas;
  if(r.config.funding==='maker'){
   r.state='paying';
   r.checkout={to:payer,amount:r.gasWei,data:gasPaymentTag(r.id)};
   await writeRecord(directory,draft);rooms=draft;
   return {id:r.id,checkout:r.checkout};
  }
  const entry=registration(r),worker=await makeTable(entry,queue);
  await writeRecord(directory,draft);rooms=draft;
  entries.push(entry);tables.set(entry.id,worker);await worker.resume();
  return {id:r.id};
 }
 check(['reserve','join','position','cancel','leave'].includes(op));
 if(op==='reserve'&&body.address){
  body.address=e.getAddress(body.address);check(body.address!==e.ZeroAddress);
 }
 update(r,actor,body);
 await writeRecord(directory,draft);rooms=draft;return {ok:true};
}
const types={mjs:'text/javascript',js:'text/javascript',css:'text/css',html:'text/html',png:'image/png',webmanifest:'application/manifest+json'};
export async function start(queue,status,commands){
 if(configuredV8)await Promise.race([v8Boot,new Promise(r=>setTimeout(r,15000).unref())]);
 for(const entry of entries){
  if(entry.retired)continue;
  const t=await makeTable(entry,queue);tables.set(entry.id,t);await t.resume();
 }
 let activation;
 const activate=()=>activation??=(commands(async()=>{
  await admitPaidRooms(queue,status);
  for(const table of tables.values())if(table.paymentPending())await table.reconcileFunding();
 }).catch(err=>console.warn('Play by Link activation:',err.code??err.name)).finally(()=>{activation=null}));
 setInterval(()=>{
  if(rooms.some(r=>r.state==='paying'&&r.checkout.hash)||Array.from(tables.values()).some(t=>t.paymentPending()))void activate();
 },6000).unref();
 async function api(body,preview){
  if(['login','guestClaim','act','view','retrySetup','sessionEpoch','cancelQuote','cancelVote'].includes(body.op)){
   const key=body.id;
   if(retired.has(key))return {error:'The match was stopped.',retired:true};
   const t=tables.get(key);
   check(t,'Match not found.');return body.op==='cancelVote'?commands(()=>t.api(body)):t.api(body)
  }
  return commands(()=>directoryApi(body,queue,status,preview,activate));
 }
 createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','no-referrer');
  try{
   assert.equal(req.headers.host,'127.0.0.1:18869');
   const path=new URL(req.url,'http://127.0.0.1:18869').pathname;
   if(path==='/api'&&req.method==='POST'){
    assert.equal(req.headers.origin,'http://127.0.0.1:18869');assert.equal(req.headers['x-ranked'],'1');
    let body='';for await(const chunk of req){body+=chunk;if(body.length>32000)throw Error()}
    const data=JSON.parse(body);
   const header=req.headers['x-ranked-preview'];
   const preview=typeof header==='string'&&/^https:\/\/[a-z\d.-]+(?::\d+)?$/i.test(header)?header:null;
   const value=await api(data,preview).catch(err=>{if(err instanceof Error&&err.constructor===Error&&/^[A-Z]/.test(err.message)&&err.message.length<110)return {error:err.message};throw err});
    res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(value));
   }
   const file=['/','/player','/jury'].includes(path)?'index.html':path.slice(1);
   assert(/^(index\.html|landing\.mjs|landing\.css|directory\.mjs|openings\.mjs|game\.mjs|directory\.css|app\.mjs|auth\.mjs|finance\.mjs|credits\.mjs|rules\.mjs|maps\.mjs|style\.css|sw\.js|icon-(192|512)\.png|ethers\.mjs|encrypt\.js|(player|jury)\.webmanifest)$/.test(file));
   const payload=await readFile(new URL('./public/'+file,import.meta.url));
   res.setHeader('Content-Type',types[file.split('.').at(-1)]);res.end(payload);
  }catch{res.writeHead(403);res.end('{}')}
 }).listen(8082,'0.0.0.0');
}
