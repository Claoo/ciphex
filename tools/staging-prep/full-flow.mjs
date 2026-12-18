// Real Sepolia tests, PREPARATION ONLY until --apply. All keys/state are staging-only.
import assert from 'node:assert/strict';
import {readFile,writeFile,rename,access} from 'node:fs/promises';
import {localApi} from './http-client.mjs';
const STATE='/staging/full-flow-state.json';
let currentPhase='PREPARE';
const knownApiReasons=new Map([
 ['Waiting for the v9 Sepolia factory.','FACTORY_NOT_READY'],
 ['One-click checkout is not enabled on this server yet.','CHECKOUT_NOT_READY'],
 ['Checkout quote expired.','QUOTE_EXPIRED'],
 ['Checkout quote missing or lobby changed. Request a fresh quote.','QUOTE_CHANGED'],
 ['Your session was revoked. Authorize a new session.','SESSION_REVOKED'],
 ['This guest match is not open.','GUEST_NOT_OPEN'],
 ['Operator access required.','OPERATOR_REQUIRED'],
 ['Match not found.','MATCH_NOT_FOUND'],
 ['Reconnect your wallet to access the lobby.','LOBBY_SESSION_REQUIRED']
]);
async function main(){
 if(!process.argv.includes('--apply')){console.log(JSON.stringify({mode:'prepared-only',flow:'wallet-maker + guest, exact checkout, encrypted orders, settlement, replay',capsSepETH:{paymentValue:'0.12',gasFeePerTransaction:'0.003',totalCommitted:'0.13',actorReserve:'0.0001'},requires:['separate funded actor','fresh staging deployment','isolated candidate API']}));return;}
 assert.equal(process.env.CIPHEX_STAGING_EXCLUSIVE,'1');
 currentPhase='LOAD_STAGING_IDENTITY';
 const e=await import('/runner/node_modules/ethers/lib.esm/index.js');
 const {makeClient}=await import('/runner/dist/client.js');
 const {sessionData,orderHash,guestProof}=await import('/runner/ranked/public/auth.mjs');
 const {boardFor}=await import('/runner/ranked/public/openings.mjs');
 const {validate}=await import('/runner/ranked/public/rules.mjs');
 const {tactical}=await import('/runner/ranked/tactics.mjs');
 const {Replay,projectReplay}=await import('/runner/ranked/public/replay.mjs');
 const config=JSON.parse(await readFile('/staging/config.json','utf8')),deployment=JSON.parse(await readFile('/staging/deployment.json','utf8'));
 assert(config.chainId===11155111&&deployment.kind==='fresh-v9-staging-v1'&&deployment.schema===2);
 const rpc=process.env.SOLO_RPC??'https://ethereum-sepolia-rpc.publicnode.com';
 const provider=new e.JsonRpcProvider(rpc,undefined,{batchMaxCount:1});assert.equal(Number((await provider.getNetwork()).chainId),11155111);
 const actor=new e.Wallet((await readFile('/staging/actor','utf8')).trim(),provider);
 assert.notEqual(actor.address.toLowerCase(),deployment.keeper.toLowerCase());
 const api=localApi();let state;
 try{state=JSON.parse(await readFile(STATE,'utf8'));}catch(err){if(err.code!=='ENOENT')throw err;state={schema:1,actor:actor.address,keeper:deployment.keeper,transactions:{},sessionKey:e.Wallet.createRandom().privateKey,guestKey:e.Wallet.createRandom().privateKey,moves:[],createdAt:Date.now()};}
 assert.equal(state.actor,actor.address);assert.equal(state.keeper,deployment.keeper);
 const save=async()=>{await writeFile(STATE+'.tmp',JSON.stringify(state,null,2)+'\n',{mode:0o600});await rename(STATE+'.tmp',STATE);};await save();
 const deadline=Date.now()+2*60*60*1000;
 let lastProgress=0;const progress=extra=>{if(Date.now()-lastProgress>=30000){console.log(JSON.stringify({phase:currentPhase,status:'waiting',...extra}));lastProgress=Date.now();}};
 async function until(fn){const setupDeadline=Math.min(deadline,Date.now()+10*60*1000);while(Date.now()<setupDeadline){progress({id:state.id});const result=await fn();if(result)return result;await new Promise(r=>setTimeout(r,4000));}throw Error('STAGING_SETUP_DEADLINE');}
 const safeLog=(phase,extra={})=>console.log(JSON.stringify({phase,...extra}));
 currentPhase='LOBBY_LOGIN';const challenge=await api({op:'challenge',address:actor.address});
 assert(challenge.message.includes('Chain ID: 11155111')&&challenge.message.includes(actor.address));
 const identity=await api({op:'identify',address:actor.address,key:challenge.key,signature:await actor.signMessage(challenge.message)});
 const directory=(op,data={})=>api({op,login:identity.login,...data});
 const info=await directory('list',{scope:'player'});
 assert(info.v9Ready&&!info.adaptiveReady);
 assert.equal(info.factoryV9.toLowerCase(),deployment.addresses.GameFactoryV9.toLowerCase());
 assert.equal(info.checkoutV8.toLowerCase(),deployment.addresses.MatchCheckoutV8.toLowerCase());
 // Persist exact signed bytes BEFORE broadcast. Resume never signs a second payment.
 async function transact(label,tx){
  let saved=state.transactions[label];
  if(!saved){
   const fees=await provider.getFeeData(),gasLimit=(await provider.estimateGas({...tx,from:actor.address}))*125n/100n;
   const maxFeePerGas=fees.maxFeePerGas??fees.gasPrice,maxPriorityFeePerGas=fees.maxPriorityFeePerGas??0n;
   const maximum=gasLimit*maxFeePerGas+BigInt(tx.value??0n);
   assert(gasLimit*maxFeePerGas<=e.parseEther('0.003'),'STAGING_GAS_FEE_CAP');
   assert(BigInt(tx.value??0n)<=e.parseEther(label==='checkout'?'0.12':'0'),'STAGING_PAYMENT_VALUE_CAP');
   const committed=Object.values(state.transactions).reduce((n,t)=>n+BigInt(t.maximumWei),0n);
   assert(committed+maximum<=e.parseEther('0.13'),'STAGING_TOTAL_CAP');
   assert(await provider.getBalance(actor.address)>=maximum+e.parseEther('0.0001'),'STAGING_ACTOR_GAS_LOW');
   const pending=await provider.getTransactionCount(actor.address,'pending'),latest=await provider.getTransactionCount(actor.address,'latest');assert.equal(pending,latest,'STAGING_ACTOR_PENDING');
   const raw=await actor.signTransaction({...tx,nonce:pending,chainId:11155111,type:2,gasLimit,maxFeePerGas,maxPriorityFeePerGas});
   saved=state.transactions[label]={raw,hash:e.keccak256(raw),maximumWei:String(maximum)};await save();
  }
  const signed=e.Transaction.from(saved.raw);assert.equal(e.keccak256(saved.raw),saved.hash);assert.equal(signed.hash,saved.hash);assert.equal(signed.chainId,11155111n);assert.equal(signed.from.toLowerCase(),actor.address.toLowerCase());assert.equal(signed.to.toLowerCase(),tx.to.toLowerCase());assert.equal(signed.data,tx.data);assert.equal(signed.value,BigInt(tx.value??0n));assert.equal(BigInt(saved.maximumWei),signed.gasLimit*(signed.maxFeePerGas??signed.gasPrice)+signed.value);
  assert(signed.gasLimit*(signed.maxFeePerGas??signed.gasPrice)<=e.parseEther('0.003'),'STAGING_GAS_FEE_CAP');assert(signed.value<=e.parseEther(label==='checkout'?'0.12':'0'),'STAGING_PAYMENT_VALUE_CAP');assert(Object.values(state.transactions).reduce((n,t)=>n+BigInt(t.maximumWei),0n)<=e.parseEther('0.13'),'STAGING_TOTAL_CAP');
  let receipt=await provider.getTransactionReceipt(saved.hash);
  if(!receipt){if(!await provider.getTransaction(saved.hash))await provider.broadcastTransaction(saved.raw);receipt=await provider.waitForTransaction(saved.hash,1,180000);}
  assert(receipt&&receipt.status===1,'STAGING_TX_FAILED_OR_PENDING');saved.confirmed=true;await save();return saved.hash;
 }
 if(!state.id){
  currentPhase='CREATE_LOBBY';
  const gameConfig={humans:2,npcs:0,rounds:15,visibility:'private',funding:'maker',guests:1};
  const q=await directory('creationQuote',{config:gameConfig});
  assert.equal(q.checkout.toLowerCase(),deployment.addresses.MatchCheckoutV8.toLowerCase());
  state.creation={config:gameConfig,key:q.key,id:q.id,expires:q.expires};state.id=q.id;await save();
  const room=await directory('room',{config:gameConfig,creationKey:q.key});assert.equal(room.id,state.id);state.created=true;await save();
 }
 if(!state.created){
  const list=await directory('list',{scope:'player'});assert([...list.rooms,...list.games].some(x=>x.id===state.id),'STAGING_ROOM_CREATION_REQUIRES_RECONCILIATION');state.created=true;await save();
 }
 const initialList=await directory('list',{scope:'player'});
 if(!initialList.games.some(g=>g.id===state.id)){
  currentPhase='CHECKOUT';
  if(!state.quote){state.quote=await directory('checkoutQuote',{id:state.id});await save();}
  const q=state.quote;assert.equal(q.checkoutV8.toLowerCase(),deployment.addresses.MatchCheckoutV8.toLowerCase());assert.equal(q.backing.toLowerCase(),deployment.backing.toLowerCase());
  safeLog('checkout-quote',{id:state.id,gasWei:q.gasWei,stakeCredits:q.stakeCredits,expires:q.expires});
  const token=new e.Contract(q.backing,['function balanceOf(address) view returns(uint256)','function allowance(address,address) view returns(uint256)','function approve(address,uint256) returns(bool)'],provider);
  if(!state.transactions.checkout){
   assert(await token.balanceOf(actor.address)>=BigInt(q.stakeBackingWei),'STAGING_ACTOR_TOKENS_LOW');
   assert(q.expires>Date.now(),'STAGING_UNPAID_QUOTE_EXPIRED');
   const allowance=await token.allowance(actor.address,q.checkoutV8);
   if(allowance!==BigInt(q.stakeBackingWei))await transact('approve',await token.approve.populateTransaction(q.checkoutV8,BigInt(q.stakeBackingWei)));
   assert.equal(await token.allowance(actor.address,q.checkoutV8),BigInt(q.stakeBackingWei),'STAGING_ALLOWANCE_NOT_EXACT');
   await directory('checkoutCheck',{id:state.id,revision:q.revision,orderKey:q.orderKey});
  }
  const checkout=new e.Interface(['function payWithBacking(bytes32 roomId,uint64 credits) payable']);
  const hash=await transact('checkout',{to:q.checkoutV8,data:checkout.encodeFunctionData('payWithBacking',[q.orderKey,BigInt(q.stakeCredits)]),value:BigInt(q.gasWei)});
  await directory('checkoutSubmit',{id:state.id,hash});safeLog('checkout-confirmed',{id:state.id,hash});
 }
 currentPhase='WAIT_OPEN';let publicGame=await until(async()=>{try{const g=await api({op:'view',id:state.id});return g.frames?.length&&g.accounts?.length===2?g:null;}catch(err){if(err.apiReason==='Match not found.')return null;throw err;}});
 assert.equal(publicGame.config.version,9);assert.equal(publicGame.users[0].toLowerCase(),actor.address.toLowerCase());assert.equal(publicGame.config.humans,2);assert.equal(publicGame.config.npcs,0);
 const session=new e.Wallet(state.sessionKey),guest=new e.Wallet(state.guestKey),tickets=[],epochs=[];
 if(!publicGame.complete){
  currentPhase='PLAYER_AUTH';
  const {epoch}=await api({op:'sessionEpoch',id:state.id,seat:0});epochs[0]=epoch;
  const expiry=Math.floor(Date.now()/1000)+7200,a=sessionData(publicGame.accounts[0],publicGame.match,0,session.address,expiry,epoch);
  const auth={session:session.address,expiry,epoch,signature:await actor.signTypedData(a.domain,a.types,a.value)};
  const loginTime=Date.now().toString();tickets[0]=(await api({op:'login',id:state.id,seat:0,auth,challenge:loginTime,proof:await session.signMessage('Ranked login '+loginTime)})).ticket;
  if(!state.guestLink){const grant=await directory('guestLink',{id:state.id,seat:1});state.guestLink=grant.link;await save();}
  const guestTime=Date.now().toString(),grant=await api({op:'guestClaim',id:state.id,seat:1,link:state.guestLink,challenge:guestTime,proof:await guest.signMessage(guestProof(state.id,guestTime))});tickets[1]=grant.ticket;epochs[1]=grant.epoch;
 }
 const map=boardFor(publicGame.config),actAbi=new e.Interface(['function act(uint16,(uint8 seat,uint8 kind,uint8 dst,bytes sources),bytes32[],bytes)']);
 const client=await makeClient(rpc);
 try{
  while(!publicGame.complete){
   currentPhase='PLAY_POLL';
   progress({id:state.id,confirmedOrders:state.moves.length});
   assert(Date.now()<deadline&&state.moves.length<120,'STAGING_PLAY_LIMIT');
   publicGame=await api({op:'view',id:state.id});
   if(publicGame.complete)break;
   for(const f of publicGame.frames)assert(!f.private&&!f.views&&!f.observer,'STAGING_PUBLIC_PRIVACY');
   const frame=publicGame.frames.at(-1),seat=frame.slot%2;
   const own=await api({op:'view',id:state.id,ticket:tickets[seat]});assert.equal(own.seat,seat);
   for(const f of own.frames)assert(!f.views&&!f.observer,'STAGING_SEAT_PRIVACY');
   if(!own.canAct){await new Promise(r=>setTimeout(r,4000));continue;}
   const f=own.frames.at(-1);assert(f.private);
   if(state.pending&&state.pending.step<f.step){state.moves.push({step:state.pending.step,kind:state.pending.kind});delete state.pending;await save();}
   if(!state.pending){
    const remaining=Math.max(1,own.config.rounds-Math.floor((f.slot-own.frames[0].slot)/2));
    const order=validate(map,f.owners,seat,f.private,tactical(map,f.owners,seat,f.private,{},remaining,{economy:own.economy}).order);
    assert(order.kind!==4,'STAGING_NO_AUTOMATIC_WITHDRAW');
    let handles=[],proof='0x';
    if(order.parts.length){currentPhase='FHE_ENCRYPT';const encrypted=await client.sdk.encrypt({values:order.parts.map(([,v])=>({type:'euint16',value:BigInt(v)})),contractAddress:own.match,userAddress:own.accounts[seat]});handles=encrypted.encryptedValues;proof=encrypted.inputProof;}
    const data=actAbi.encodeFunctionData('act',[f.step,[seat,order.kind,order.target,e.hexlify(Uint8Array.from(order.parts.map(([i])=>i)))],handles,proof]);
    state.pending={step:f.step,seat,kind:order.kind,data,signature:await [session,guest][seat].signMessage(e.getBytes(orderHash(e,own.accounts[seat],own.match,seat,data,epochs[seat])))};await save();
   }
   assert.equal(state.pending.step,f.step);assert.equal(state.pending.seat,seat);
   currentPhase='SUBMIT_ORDER';await api({op:'act',id:state.id,ticket:tickets[seat],step:f.step,data:state.pending.data,signature:state.pending.signature});
   safeLog('order-accepted',{id:state.id,step:f.step,seat,kind:state.pending.kind});
   await new Promise(r=>setTimeout(r,4000));
  }
 }finally{client.close();provider.destroy();}
 currentPhase='VERIFY_SETTLEMENT_REPLAY';assert(publicGame.complete&&publicGame.settlement&&publicGame.frames.at(-1).observer);
 const money=publicGame.settlement.payouts.reduce((n,p)=>n+Math.round(p.paid*1e6),0)+Math.round(publicGame.settlement.sponsor.paid*1e6);
 assert.equal(money,Math.round(publicGame.economy.stake*1e6),'STAGING_SETTLEMENT_CONSERVATION');
 for(let i=0;i<publicGame.frames.length;i++)for(const perspective of [0,1,2]){const p=projectReplay(publicGame,map,i,{perspective,filters:{units:true,neutralUnits:true,fragments:true}});assert.equal(p.units.length,map.cells.length);}
 const replay=new Replay(publicGame.frames.length-1);assert.equal(replay.index,0);replay.setSpeed(10);replay.play();replay.setFilter('fragments',true);replay.setPerspective(1,2);assert(replay.playing);replay.advance(publicGame.frames.length*1.2);assert.equal(replay.index,publicGame.frames.length-1);
 state.completed=true;state.result={id:state.id,frames:publicGame.frames.length,moves:publicGame.frames.at(-1).step,winner:publicGame.frames.at(-1).winner,stake:publicGame.economy.stake,paid:money/1e6,privacy:true,replay:true,checkoutHash:state.transactions.checkout?.hash};await save();
 await writeFile('/staging/full-flow-evidence.json',JSON.stringify(state.result,null,2)+'\n',{mode:0o600});safeLog('PASS',state.result);
}
main().catch(err=>{const reason=knownApiReasons.get(err.apiReason)??(/^STAGING_[A-Z_]+$/.test(err.message??'')?err.message:'UNCLASSIFIED_FAILURE');console.error(JSON.stringify({status:'STAGING_FULL_FLOW_STOPPED',phase:currentPhase,reason,action:'Retain private staging state and transaction hashes; reconcile before retry'}));process.exitCode=1;});
