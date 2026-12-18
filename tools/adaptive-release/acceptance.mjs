// Isolated real-Sepolia acceptance. Dry-run is inert; --apply is explicit.
import assert from 'node:assert/strict';
import {readFile,writeFile,rename,open,unlink} from 'node:fs/promises';
import {cases,pin,privacy,nextOrder,numericHistory} from './acceptance-model.mjs';
import {localApi} from './http-client.mjs';
import {actorJournal} from './actor-journal.mjs';
import {ensureTestBacking} from './test-backing.mjs';
const caseName=process.argv.find(a=>a.startsWith('--case='))?.slice(7)??'gemini';
const selected=caseName==='gemini-npc'?{...cases.gemini,npcs:1}:caseName==='gemini-guest'?{...cases.gemini,guests:1}:cases[caseName];assert(selected,'Unknown acceptance case');
const p={...selected,npcs:selected.npcs??0,guests:selected.guests??0},path='/adaptive/acceptance-'+caseName+'.json';
let phase='PREPARE',provider,client,lock;
const json=async path=>JSON.parse(await readFile(path,'utf8'));
const sleep=()=>new Promise(r=>setTimeout(r,4000));
async function main(){
 if(!process.argv.includes('--apply')){console.log(JSON.stringify({mode:'prepared-only',caseName,profile:p,flow:'maker payment, FHE attack/reinforce/transfer, controlled withdrawal, settlement and numeric replay'}));return;}
 assert(process.argv.slice(2).every(a=>a==='--apply'||a==='--case='+caseName));assert.equal(process.env.CIPHEX_ADAPTIVE_ACCEPTANCE,'1');
 lock=await open('/adaptive/acceptance.lock','wx',0o600);
 const e=await import('/runner/node_modules/ethers/lib.esm/index.js'),{makeClient}=await import('/runner/dist/client.js');
 const {sessionData,orderHash,guestProof}=await import('/runner/ranked/public/auth.mjs');
 const {boardFor}=await import('/runner/ranked/public/openings.mjs'),{validate}=await import('/runner/ranked/public/rules.mjs');
 const {Replay,projectReplay}=await import('/runner/ranked/public/replay.mjs');
 const config=await json('/adaptive/acceptance-config.json'),manifest=await json('/adaptive/manifest.json');
 assert(config.schema===1&&config.chainId===11155111&&config.deploymentId===manifest.deploymentId&&config.allowEarlyWithdrawal===true);
 assert.equal(manifest.chainId,11155111);assert.equal(manifest.rulesetId,'ranked-v9-adaptive-1');
 const caps=Object.fromEntries(['paymentValue','gasFeePerTransaction','totalCommitted','actorReserve'].map(k=>{assert(typeof config.caps?.[k]==='string');const v=e.parseEther(config.caps[k]);assert(v>0n);return[k,v];}));
 const rpc=process.env.SOLO_RPC??'https://ethereum-sepolia-rpc.publicnode.com';provider=new e.JsonRpcProvider(rpc,undefined,{batchMaxCount:1});assert.equal(Number((await provider.getNetwork()).chainId),11155111);
 const actor=new e.Wallet((await readFile('/adaptive/actor','utf8')).trim(),provider);assert.notEqual(actor.address.toLowerCase(),manifest.keeper.toLowerCase());
 let state;try{state=await json(path);}catch(err){if(err.code!=='ENOENT')throw err;state={schema:1,caseName,deploymentId:manifest.deploymentId,profile:p,actor:actor.address,keeper:manifest.keeper,transactions:{},sessionKey:e.Wallet.createRandom().privateKey,guestKeys:Array.from({length:p.seats},()=>e.Wallet.createRandom().privateKey),guestLinks:{},moves:[],orders:[],initialReserves:{},createdAt:Date.now()};}
 assert.equal(state.caseName,caseName);assert.equal(state.deploymentId,manifest.deploymentId);assert.deepEqual(state.profile,p);assert.equal(state.actor,actor.address);assert.equal(state.keeper,manifest.keeper);
 const save=async()=>{await writeFile(path+'.tmp',JSON.stringify(state,null,2)+'\n',{mode:0o600});await rename(path+'.tmp',path);};await save();
 const api=localApi(),transact=actorJournal({provider,actor,state,save,e,caps}),deadline=Date.now()+2*60*60*1000;let lastProgress=0;
 function progress(){if(Date.now()-lastProgress>30000){console.log(JSON.stringify({phase,caseName,id:state.id,orders:state.orders.length}));lastProgress=Date.now();}}
 async function until(fn){const end=Math.min(deadline,Date.now()+10*60*1000);while(Date.now()<end){progress();const r=await fn();if(r)return r;await sleep();}throw Error('ACCEPTANCE_SETUP_DEADLINE');}
 phase='LOGIN';const challenge=await api({op:'challenge',address:actor.address});assert(challenge.message.includes('Chain ID: 11155111')&&challenge.message.includes(actor.address));
 const identity=await api({op:'identify',address:actor.address,key:challenge.key,signature:await actor.signMessage(challenge.message)}),directory=(op,data={})=>api({op,login:identity.login,...data});
 const info=await directory('list',{scope:'player'});assert.equal(info.adaptiveReady,true);assert.equal(info.rulesetId,manifest.rulesetId);assert.equal(info.adaptiveDeployment.deploymentId,manifest.deploymentId);assert.equal(info.adaptiveDeployment.bundleHash,manifest.bundleHash);assert.equal(info.adaptiveDeployment.model.toLowerCase(),manifest.model.toLowerCase());
 const advertised=info.adaptiveDeployment.profiles.find(v=>v.seats===p.seats&&v.mode===p.mode);assert(advertised);assert.equal(advertised.rounds,p.rounds);assert.equal(advertised.reserve,p.reserve);
 if(!state.id){
  phase='CREATE';const gameConfig={humans:p.seats-p.npcs,npcs:p.npcs,rounds:p.rounds,mode:p.mode,rulesetId:manifest.rulesetId,visibility:'public',funding:'maker',guests:p.guests};
  const q=await directory('creationQuote',{config:gameConfig});pin(q,manifest,p);assert.equal(q.checkout.toLowerCase(),manifest.checkout.toLowerCase());
  state.creation={config:gameConfig,key:q.key,id:q.id,expires:q.expires};state.id=q.id;await save();
  const room=await directory('room',{config:gameConfig,creationKey:q.key});assert.equal(room.id,state.id);state.created=true;await save();
 }
 if(!state.created){const list=await directory('list',{scope:'player'});assert([...list.rooms,...list.games].some(x=>x.id===state.id),'Uncertain lobby creation; reconcile manually');state.created=true;await save();}
 const owners=state.guestKeys.map(k=>new e.Wallet(k));owners[0]=actor;
 if(!p.guests)for(let seat=1;seat<p.seats-p.npcs;seat++){
  const current=await directory('list',{scope:'player'});if(current.games.some(g=>g.id===state.id))break;
  const room=current.rooms.find(r=>r.id===state.id);assert(room);if(room.seats[seat].address){assert.equal(room.seats[seat].address.toLowerCase(),owners[seat].address.toLowerCase());continue;}
  phase='JOIN_TEST_WALLET';const c=await api({op:'challenge',address:owners[seat].address});assert(c.message.includes('Chain ID: 11155111')&&c.message.includes(owners[seat].address));
  const login=await api({op:'identify',address:owners[seat].address,key:c.key,signature:await owners[seat].signMessage(c.message)});
  await api({op:'join',id:state.id,seat,revision:room.revision,login:login.login});
 }
 const list=await directory('list',{scope:'player'});
 if(!list.games.some(g=>g.id===state.id)){
  phase='PAYMENT';if(!state.quote){state.quote=await directory('checkoutQuote',{id:state.id});await save();}
  const q=state.quote;pin(q,manifest,p);assert.equal(q.checkoutV8.toLowerCase(),manifest.checkout.toLowerCase());assert.equal(q.backing.toLowerCase(),manifest.backing.toLowerCase());
  console.log(JSON.stringify({phase:'QUOTE',caseName,id:state.id,gasWei:q.gasWei,stakeCredits:q.stakeCredits}));
  const token=new e.Contract(q.backing,['function balanceOf(address) view returns(uint256)','function allowance(address,address) view returns(uint256)','function approve(address,uint256) returns(bool)','function decimals() view returns(uint8)','function mint(address,uint256)'],provider);
  if(!state.transactions.checkout){
   assert(q.expires>Date.now(),'Unpaid quote expired');
   phase='TEST_BACKING';await ensureTestBacking({config,backing:q.backing,actor:actor.address,required:BigInt(q.stakeBackingWei),token,state,save,transact});phase='PAYMENT';
   if(await token.allowance(actor.address,q.checkoutV8)!==BigInt(q.stakeBackingWei))await transact('approve',await token.approve.populateTransaction(q.checkoutV8,BigInt(q.stakeBackingWei)));
   assert.equal(await token.allowance(actor.address,q.checkoutV8),BigInt(q.stakeBackingWei));await directory('checkoutCheck',{id:state.id,revision:q.revision,orderKey:q.orderKey});
  }
  const iface=new e.Interface(['function payWithBacking(bytes32 roomId,uint64 credits) payable']);
  const hash=await transact('checkout',{to:q.checkoutV8,data:iface.encodeFunctionData('payWithBacking',[q.orderKey,BigInt(q.stakeCredits)]),value:BigInt(q.gasWei)});
  await directory('checkoutSubmit',{id:state.id,hash});
 }
 phase='WAIT_OPEN';let game=await until(async()=>{try{const g=await api({op:'view',id:state.id});return g.frames?.length&&g.accounts?.length===p.seats?g:null;}catch(err){if(err.apiReason==='Match not found.')return null;throw err;}});
 pin(game,manifest,p);assert.equal(game.config.version,9);assert.equal(game.users[0].toLowerCase(),actor.address.toLowerCase());assert.equal(game.config.humans,p.seats-p.npcs);assert.equal(game.config.npcs,p.npcs);
 const session=new e.Wallet(state.sessionKey),guests=state.guestKeys.map(k=>new e.Wallet(k)),tickets=[],epochs=[];
 if(!game.complete){
  phase='AUTHORIZE';
  for(let seat=0;seat<p.seats-p.npcs;seat++){
   if(p.guests&&seat>0){
    if(!state.guestLinks[seat]){const grant=await directory('guestLink',{id:state.id,seat});state.guestLinks[seat]=grant.link;await save();}
    const time=Date.now().toString(),grant=await api({op:'guestClaim',id:state.id,seat,link:state.guestLinks[seat],challenge:time,proof:await guests[seat].signMessage(guestProof(state.id,time))});tickets[seat]=grant.ticket;epochs[seat]=grant.epoch;
   }else{
    const {epoch}=await api({op:'sessionEpoch',id:state.id,seat});epochs[seat]=epoch;
    const signer=seat===0?session:owners[seat],expiry=Math.floor(Date.now()/1000)+7200,a=sessionData(game.accounts[seat],game.match,seat,signer.address,expiry,epoch),auth={session:signer.address,expiry,epoch,signature:await owners[seat].signTypedData(a.domain,a.types,a.value)};
    const time=Date.now().toString();tickets[seat]=(await api({op:'login',id:state.id,seat,auth,challenge:time,proof:await signer.signMessage('Ranked login '+time)})).ticket;
   }
  }
 }
 phase='ONCHAIN_PROFILE';const creation=game.receipts.find(r=>r.label==='create'||r.label.endsWith(':create'));assert(creation);
 const tx=await provider.getTransaction(creation.hash),receipt=await provider.getTransactionReceipt(creation.hash);assert.equal(receipt.status,1);assert.equal(tx.to.toLowerCase(),manifest.factory.toLowerCase());
 const bundle=await json('/runner/ranked/compiled/adaptive-release-artifacts.json'),decoded=new e.Interface(bundle.artifacts.GameFactoryV8.abi).parseTransaction({data:tx.data});assert.equal(decoded.name,'createV8');assert.equal(Number(decoded.args.rounds),p.rounds);assert.equal(decoded.args.readers.length,p.seats);
 const proxy=await provider.getCode(game.match);assert.equal(proxy.toLowerCase(),'0x363d3d373d3d3d363d73'+manifest.model.slice(2).toLowerCase()+'5af43d82803e903d91602b57fd5bf3');
 const arena=new e.Contract(game.match,bundle.artifacts.RankArenaV9Adaptive.abi,provider);assert.equal(await arena.rulesetId(),manifest.rulesetId);assert.equal(Number(await arena.initialReserveFor(p.seats,p.rounds)),p.reserve);
 const opened=game.receipts.find(r=>r.label==='open'||r.label.endsWith(':open'));assert(opened);const openReceipt=await provider.getTransactionReceipt(opened.hash);assert.equal(openReceipt.status,1);
 // Sepolia ACL from candidate @fhevm/solidity/config/ZamaConfig.sol.
 const acl=new e.Contract('0xf0Ffdc93b7E186bC2f8CB3dAA75D86d1930A433D',['function isAllowed(bytes32,address) view returns(bool)'],provider);
 for(let seat=0;seat<p.seats;seat++){
  const [handle]=await arena.stateOf(seat,{blockTag:openReceipt.blockNumber});
  assert(await acl.isAllowed(handle,decoded.args.readers[seat],{blockTag:openReceipt.blockNumber}));assert.equal(await acl.isAllowed(handle,decoded.args.readers[(seat+1)%p.seats],{blockTag:openReceipt.blockNumber}),false);
 }
 state.onchain={creationHash:creation.hash,openHash:opened.hash,rounds:p.rounds,reserve:p.reserve,model:manifest.model,aclSeats:p.seats};
 if(!game.complete)for(let seat=0;seat<p.seats-p.npcs;seat++){const own=await api({op:'view',id:state.id,ticket:tickets[seat]});privacy(own,seat);assert.equal(own.frames[0].private.reserve,p.reserve);state.initialReserves[seat]=own.frames[0].private.reserve;}await save();
 const map=boardFor(game.config),actAbi=new e.Interface(['function act(uint16,(uint8 seat,uint8 kind,uint8 dst,bytes sources),bytes32[],bytes)']);
 async function confirmed(g){if(state.pending&&g.frames.some(f=>f.step===state.pending.step+1)){
  const f=g.frames.find(f=>f.step===state.pending.step+1);assert.equal(f.move.seat,state.pending.seat);assert.equal(f.move.kind,state.pending.kind);state.moves.push({step:state.pending.step,kind:state.pending.kind});
  if([1,2,3].includes(state.pending.kind)){assert(f.move.result&1);state.orders.push({step:state.pending.step,seat:state.pending.seat,kind:state.pending.kind,target:state.pending.target,parts:state.pending.parts});}delete state.pending;await save();
 }}
 client=await makeClient(rpc);
 while(!game.complete){
  phase='PLAY';progress();assert(Date.now()<deadline&&state.moves.length<120,'ACCEPTANCE_PLAY_LIMIT');game=await api({op:'view',id:state.id});await confirmed(game);if(game.complete)break;privacy(game);
  const seat=game.frames.at(-1).slot%p.seats;if(seat>=p.seats-p.npcs){await sleep();continue;}
  const own=await api({op:'view',id:state.id,ticket:tickets[seat]});privacy(own,seat);if(!own.canAct){await sleep();continue;}const f=own.frames.at(-1);assert(f.private);
  if(!state.pending){
   const order=p.guests&&seat>0?{kind:0,target:0,parts:[],amount:0}:nextOrder(map,f,seat,state.orders.map(o=>o.kind),validate);let handles=[],proof='0x';
   if(order.parts.length){phase='FHE_ENCRYPT';const encrypted=await client.sdk.encrypt({values:order.parts.map(([,v])=>({type:'euint16',value:BigInt(v)})),contractAddress:own.match,userAddress:own.accounts[seat]});handles=encrypted.encryptedValues;proof=encrypted.inputProof;}
   const data=actAbi.encodeFunctionData('act',[f.step,[seat,order.kind,order.target,e.hexlify(Uint8Array.from(order.parts.map(([i])=>i)))],handles,proof]);
   let exit,signer=seat===0?session:guests[seat];
   if(order.kind===4){assert(!p.guests||seat===0);const expiry=Math.floor(Date.now()/1000)+7200,a=sessionData(own.accounts[seat],own.match,seat,owners[seat].address,expiry,epochs[seat]);exit={session:owners[seat].address,expiry,epoch:epochs[seat],signature:await owners[seat].signTypedData(a.domain,a.types,a.value)};signer=owners[seat];}
   state.pending={step:f.step,seat,kind:order.kind,target:order.target,parts:order.parts,data,exit,signature:await signer.signMessage(e.getBytes(orderHash(e,own.accounts[seat],own.match,seat,data,epochs[seat])))};await save();
  }
  assert.equal(state.pending.step,f.step);assert.equal(state.pending.seat,seat);phase='SUBMIT';await api({op:'act',id:state.id,ticket:tickets[seat],step:f.step,data:state.pending.data,signature:state.pending.signature,exit:state.pending.exit});await sleep();
 }
 phase='SETTLEMENT_REPLAY';await confirmed(game);assert(game.complete&&game.settlement&&game.frames.at(-1).observer);
 const earlierWithdrawals=game.frames.at(-1).views.reduce((n,v)=>n+Math.round((v.paid??0)*1e6),0);
 const paid=earlierWithdrawals+game.settlement.payouts.reduce((n,r)=>n+Math.round(r.paid*1e6),0)+Math.round(game.settlement.sponsor.paid*1e6);assert.equal(paid,Math.round(game.economy.stake*1e6));
 const numeric=numericHistory(game,map,state.orders,projectReplay);for(let seat=0;seat<p.seats;seat++)assert.equal(game.frames[0].views[seat].reserve,p.reserve);
 if(p.npcs)assert(game.frames.some(f=>f.move?.seat>=p.seats-p.npcs),'No adaptive NPC command observed');
 const replay=new Replay(game.frames.length-1);assert.equal(replay.index,0);replay.setSpeed(10);replay.play();replay.setFilter('fragments',true);replay.setPerspective(1,p.seats);assert(replay.playing);replay.advance(game.frames.length*1.2);assert.equal(replay.index,game.frames.length-1);
 const initialSlot=game.frames[0].slot,finalSlot=game.frames.at(-1).slot,slotLimit=initialSlot+p.rounds*p.seats;
 assert(Number.isInteger(initialSlot)&&initialSlot>=0&&initialSlot<p.seats);
 assert(Number.isInteger(finalSlot)&&finalSlot>=initialSlot&&finalSlot<=slotLimit);
 assert.equal(game.frames.at(-1).ended,true);
 state.completed=true;state.result={id:state.id,caseName,deploymentId:manifest.deploymentId,rulesetId:manifest.rulesetId,profile:p,onchain:state.onchain,numeric,endedEarly:finalSlot<slotLimit,withdrawals:game.frames.filter(f=>f.move?.kind===4).length,npcMoves:game.frames.filter(f=>f.move?.seat>=p.seats-p.npcs).length,frames:game.frames.length,moves:game.frames.at(-1).step,winner:game.frames.at(-1).winner,stake:game.economy.stake,paid:paid/1e6,earlierWithdrawals:earlierWithdrawals/1e6,privacy:true,replay:true,checkoutHash:state.transactions.checkout?.hash,...(state.transactions.mint&&{mockMintHash:state.transactions.mint.hash,mockMintWei:state.testBackingMint.amountWei})};await save();
 await writeFile('/adaptive/acceptance-'+caseName+'-evidence.json',JSON.stringify(state.result,null,2)+'\n',{mode:0o600});console.log(JSON.stringify({status:'ADAPTIVE_ACCEPTANCE_PASS',...state.result}));
}
try{await main();}catch(err){console.error(JSON.stringify({status:'ADAPTIVE_ACCEPTANCE_STOPPED',phase,caseName,code:err.code==='ERR_ASSERTION'?'VALIDATION_FAILED':err.code==='ENOENT'?'MISSING_INPUT':'OPERATION_FAILED',action:'Retain private actor state; reconcile before retry'}));process.exitCode=1;}
finally{await client?.close();provider?.destroy();if(lock){await lock.close();await unlink('/adaptive/acceptance.lock');}}
// This standalone runner has persisted every result/payment and released its
// lock above. SDK worker handles can outlive terminate(); they must not retain
// the host's exclusive actor lock after the test has finished.
await new Promise(resolve=>process.stdout.write('',resolve));
await new Promise(resolve=>process.stderr.write('',resolve));
process.exit(process.exitCode??0);
