import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile,rename,readdir} from 'node:fs/promises';
import path from 'node:path';
import {boardFor,economyFor,seedPlan} from '../../ranked/public/openings.mjs';
import {ADAPTIVE,selectMode,publicModes} from '../../ranked/public/profiles.mjs';
import {validate} from '../../ranked/public/rules.mjs';
import {tactical,observe} from '../../ranked/tactics.mjs';
import {reconstructObserver} from '../../ranked/replay-archive.mjs';
import {projectReplay} from '../../ranked/public/replay.mjs';

export async function createContractService(hre,{root,archiveDirectory}={}) {
  const {ethers:e,fhevm}=hre;
  assert.equal(hre.network.name,'hardhat');assert.equal(fhevm.isMock,true);
  assert.equal((await e.provider.getNetwork()).chainId,31337n);
  const dir=archiveDirectory??path.join(root,'artifacts/local-contracts/archives');
  await mkdir(dir,{recursive:true});
  const sessionId=randomUUID(),signers=await e.getSigners();
  const [keeper,player,observer]=signers,readers=signers.slice(3,11);
  const lobbies=new Map(),archives=new Map(),cache=new Map();let queue=Promise.resolve();
  const json=value=>JSON.stringify(value,(_,v)=>typeof v==='bigint'?v.toString():v instanceof Set?[...v]:v);
  const copy=value=>JSON.parse(json(value));
  for(const name of await readdir(dir))if(/^[a-f0-9-]+\.json$/.test(name)) {
    const item=JSON.parse(await readFile(path.join(dir,name),'utf8'));
    if(item.source==='local-contracts'&&item.stage==='complete')archives.set(item.id,{...item,archived:true,canAct:false});
  }
  async function deploy(name,libraries={},args=[]) {
    const f=await e.getContractFactory(name,{libraries}),c=await f.deploy(...args);await c.waitForDeployment();return c;
  }
  const catalog=await deploy('TopologyCatalog'),board=await deploy('RankBoardV9Adaptive',{TopologyCatalog:catalog.target}),secrets=await deploy('RankSecretsV9');
  const links={RankBoardV9Adaptive:board.target,RankSecretsV9:secrets.target};
  const combat=await deploy('RankCombatV9Adaptive',links),settlement=await deploy('SettlementV9Adaptive',links);
  const awards=await deploy('RankAwardsV9Adaptive',{RankSecretsV9:secrets.target}),entry=await deploy('RankEntry');
  const backing=await deploy('TestBackingToken',{},[18]),wrapper=await deploy('ShieldUnshieldProbe',{},[backing.target]);
  const arena=await deploy('RankArenaV9Adaptive',{...links,RankCombatV9Adaptive:combat.target,SettlementV9Adaptive:settlement.target,RankAwardsV9Adaptive:awards.target,RankEntry:entry.target},[keeper.address,wrapper.target]);
  const factory=await deploy('GameFactoryV8',{},[arena.target]);
  const checkout=await deploy('MatchCheckoutV8',{},[backing.target,wrapper.target,keeper.address]);
  await (await backing.mint(player.address,e.parseEther('100000'))).wait();
  const manifest={sessionId,chainId:31337,rulesetId:ADAPTIVE,backing:backing.target,wrapper:wrapper.target,checkout:checkout.target,factory:factory.target,arena:arena.target};
  let wallet;
  async function decrypt(type,handle,contract,reader) {
    if(handle===e.ZeroHash)return 0;
    const key=[type,handle,contract,reader.address].join(':');
    if(!cache.has(key))cache.set(key,Number(await fhevm.userDecryptEuint(type,handle,contract,reader)));
    return cache.get(key);
  }
  // Enum values are taken from the installed plugin, rather than duplicated.
  const {createRequire}=await import('node:module');
  const require=createRequire(path.join(root,'artifacts/backend-implementation/hardhat/package.json'));
  const {FhevmType:T}=require('@fhevm/hardhat-plugin');
  async function updateWallet(){wallet={backing:Number(e.formatEther(await backing.balanceOf(player.address))),credits:(await decrypt(T.euint64,await wrapper.confidentialBalanceOf(player.address),wrapper.target,player))/1e6,eth:Number(e.formatEther(await e.provider.getBalance(player.address)))};}
  await updateWallet();
  const info=()=>({source:'local-contracts',fhe:'mock',chainId:31337,sessionId,player:{address:player.address,label:'Local Player'},manifest,wallet,
    profiles:Array.from({length:7},(_,i)=>{const seats=i+2,m=boardFor({version:9,rulesetId:ADAPTIVE,humans:1,npcs:seats-1,...selectMode(seats),seed:42});return {seats,name:m.name,modes:publicModes(seats)};})});
  const summary=l=>({id:l.id,revision:l.revision,stage:l.stage,config:l.config,archived:!!l.archived});
  function dto(l) {
    if(l.archived)return l;
    const complete=l.stage==='complete';
    const frames=l.frames.map(f=>complete?f:{...f,private:f.views[0],views:f.views.map((v,i)=>i===0?v:null)});
    const game={id:l.id,seat:0,config:l.config,complete,frames};
    const f=frames.at(-1),turn=f?f.slot%l.map.n:0;
    return {source:'local-contracts',chainId:31337,sessionId,id:l.id,revision:l.revision,stage:l.stage,error:l.error??null,busy:l.busy??false,
      config:l.config,economy:l.economy,quote:l.quote,map:l.map,playerSeat:0,turn,canAct:l.stage==='playing'&&!l.busy&&turn===0,
      game,projection:f?projectReplay(game,l.map,frames.length-1,{perspective:complete?l.map.n:0,filters:{units:true,neutralUnits:complete,fragments:true}}):null,
      transactions:l.transactions,wallet,results:l.results??null,match:l.contract?.target??null};
  }
  async function tx(l,kind,promise){const receipt=await (await promise).wait();assert.equal(receipt.status,1);l.transactions.push({kind,hash:receipt.hash,blockNumber:receipt.blockNumber,gasUsed:receipt.gasUsed.toString()});return receipt;}
  async function snapshot(l,move=null) {
    const g=l.contract,owners=(await g.board()).map(Number),[values,masks]=await g.cells(),views=[];
    const previous=l.frames.at(-1);
    for(let seat=0;seat<l.map.n;seat++) {
      const reader=readers[seat],[rh,th]=await g.stateOf(seat),balances={},found={...previous?.views[seat]?.found};
      for(let j=0;j<owners.length;j++)if(owners[j]===seat)balances[j]=await decrypt(T.euint16,values[j],g.target,reader);
      if(move?.seat===seat&&move.kind===1&&(move.result&2)&&masks[move.target]!==e.ZeroHash)found[move.target]=await decrypt(T.euint32,masks[move.target],g.target,reader);
      const v={balances,found,reserve:await decrypt(T.euint16,rh,g.target,reader),types:await decrypt(T.euint32,th,g.target,reader)};
      if(previous?.views[seat]?.paid!=null)v.paid=previous.views[seat].paid;
      if(move?.seat===seat&&move.kind===4)v.paid=(await decrypt(T.euint64,await g.payouts(seat),g.target,reader))/1e6;
      views.push(v);
    }
    // Amount is needed only by the acting seat's NPC memory. Public history must
    // not expose the plaintext sum of another seat's encrypted contributions.
    const publicMove=move?{seat:move.seat,kind:move.kind,target:move.target,sources:move.sources,result:move.result,hash:move.hash}:null;
    const f={step:Number(await g.step()),slot:Number(await g.slot()),alive:Number(await g.alive()),ended:await g.ended(),winner:Number(await g.winner()),owners,views,move:publicMove,at:Date.now()};
    if(move&&previous)for(let seat=0;seat<l.map.n;seat++)observe(l.memories[seat],l.map,previous.owners,seat,move,move.seat===seat?move.amount:undefined,{rounds:l.config.rounds,alive:f.alive,beforeAlive:previous.alive,owners});
    l.frames.push(f);l.revision++;
  }
  async function execute(l,seat,raw) {
    const frame=l.frames.at(-1),g=l.contract;
    assert(!frame.ended&&frame.slot%l.map.n===seat,'Not this seat’s turn');
    const order=validate(l.map,frame.owners,seat,frame.views[seat],raw),{kind,target,parts}=order;
    const controller=await e.getContractAt(seat===0?'GameAccount':'NpcController',await g.accounts(seat));
    let enc={handles:[],inputProof:'0x'};
    if(parts.length){const b=fhevm.createEncryptedInput(g.target,controller.target);for(const [,amount]of parts)b.add16(amount);enc=await b.encrypt();}
    const step=await g.step(),data=g.interface.encodeFunctionData('act',[step,[seat,kind,target,Uint8Array.from(parts.map(([id])=>id))],enc.handles,enc.inputProof]);
    if(seat===0){
      const expiry=(await e.provider.getBlock('latest')).timestamp+3600,epoch=await controller.epoch();
      const auth=await player.signTypedData({name:'HexOrion Ranked',version:'1',chainId:31337,verifyingContract:controller.target},{Play:[{name:'game',type:'address'},{name:'seat',type:'uint8'},{name:'session',type:'address'},{name:'expiry',type:'uint256'},{name:'epoch',type:'uint256'}]},{game:g.target,seat,session:player.address,expiry,epoch});
      const hash=e.keccak256(e.AbiCoder.defaultAbiCoder().encode(['uint256','address','address','uint8','uint256','bytes32'],[31337,controller.target,g.target,seat,epoch,e.keccak256(data)]));
      await tx(l,'human act',controller.execute(g.target,seat,player.address,expiry,auth,data,await player.signMessage(e.getBytes(hash))));
    }else await tx(l,'NPC act',controller.execute(data));
    let result=0;
    if(kind>=1&&kind<=3){const pending=await g.pending(),clear=await fhevm.publicDecrypt([pending]);result=Number(clear.clearValues[pending]);await tx(l,'publish',g.publish(step,result,clear.decryptionProof));}
    await snapshot(l,{seat,kind,target,sources:parts.map(([j])=>j),result,amount:order.amount,hash:l.transactions.at(-1).hash});
  }
  function suggestion(l,seat){const f=l.frames.at(-1);return tactical(l.map,f.owners,seat,f.views[seat],l.memories[seat],l.config.rounds-Math.floor((f.slot-l.frames[0].slot)/l.map.n),{economy:l.economy}).order;}
  async function finish(l) {
    l.stage='settling';l.revision++;
    const g=l.contract,awarded=[];let sponsorPaid=0;
    for(let i=0;i<=l.map.n;i++) {
      const rc=await tx(l,'settle '+i,g.settle());
      for(const log of rc.logs){let event;try{event=g.interface.parseLog(log);}catch{}if(!event)continue;
        if(event.name==='SeatAward')awarded.push({seat:Number(event.args.seat),paid:(await decrypt(T.euint64,event.args.amount,g.target,observer))/1e6,prize:Number(event.args.prize)/1e6,hash:rc.hash});
        if(event.name==='SponsorSettlement')sponsorPaid=(await decrypt(T.euint64,event.args.amount,g.target,observer))/1e6;
      }
    }
    assert.equal(await g.released(),true);
    for(let offset=0;offset<l.map.cells.length;offset+=32)await tx(l,'grant '+offset,g.grant(Math.min(32,l.map.cells.length-offset)));
    const [values,masks]=await g.cells(),balances=[],fragments=[];
    for(let j=0;j<values.length;j++){balances.push(await decrypt(T.euint16,values[j],g.target,observer));fragments.push(await decrypt(T.euint32,masks[j],g.target,observer));}
    const history=reconstructObserver(l.map,l.frames,{balances,fragments});l.frames.forEach((f,i)=>f.observer=history[i]);
    const last=l.frames.at(-1),withdrawals=last.views.map(v=>v.paid??0);
    const totalPaid=awarded.reduce((sum,a)=>sum+a.paid,0)+withdrawals.reduce((a,b)=>a+b,0)+sponsorPaid;
    assert.equal(Math.round(totalPaid*1e6),Number(l.quote.credits),'Settlement must conserve exactly the funded stake');
    l.results={winner:last.winner<l.map.n?last.winner:null,draw:last.winner>=l.map.n,moves:l.frames.length-1,stake:l.economy.stake,
      payouts:awarded,withdrawals,sponsorPaid,totalPaid,conserved:true,playerInvested:l.economy.stake,playerReceived:withdrawals[0]+(awarded.find(a=>a.seat===0)?.paid??0)};
    l.stage='complete';l.busy=false;l.revision++;await updateWallet();
    const serialized=copy(dto(l)),file=path.join(dir,l.id+'.json');
    await writeFile(file+'.tmp',JSON.stringify(serialized));await rename(file+'.tmp',file);
  }
  async function npcTurns(l){let count=0;while(!l.frames.at(-1).ended&&l.frames.at(-1).slot%l.map.n!==0&&count++<l.map.n)await execute(l,l.frames.at(-1).slot%l.map.n,suggestion(l,l.frames.at(-1).slot%l.map.n));
    if(l.frames.at(-1).ended)await finish(l);
    else if(l.frames.at(-1).slot%l.map.n!==0){l.busy=true;setImmediate(()=>enqueue(()=>npcTurns(l)).catch(error=>{l.stage='error';l.error=error.message;l.busy=false;}));}
    else l.busy=false;
  }
  const enqueue=work=>{const task=queue.then(work);queue=task.catch(()=>{});return task;};
  async function mutate(body) {
    if(body.op==='create'){
      const seats=body.config?.seats??2,mode=body.config?.mode??'blitz',seed=body.config?.seed??42;
      assert(Number.isInteger(seed)&&seed>=0&&seed<=0xffffffff,'Invalid seed');
      const config={version:9,humans:1,npcs:seats-1,funding:'maker',seed,...selectMode(seats,mode)},map=boardFor(config),economy=economyFor(config),id=randomUUID();
      const l={id,config,map,economy,quote:{credits:String(Math.round(economy.stake*1e6)),creditsDisplay:economy.stake,gasWei:e.parseEther('0.001').toString()},key:e.id(sessionId+id),stage:'lobby',revision:0,frames:[],transactions:[],memories:Array.from({length:seats},()=>({_initReserve:map.initialReserve}))};
      lobbies.set(id,l);return dto(l);
    }
    const l=lobbies.get(body.id);assert(l,'Unknown current-session lobby');
    if(body.op==='pay'){
      if(l.stage!=='lobby')return dto(l);
      const credits=BigInt(l.quote.credits),amount=credits*10n**12n;
      assert((await backing.balanceOf(player.address))>=amount,'Insufficient local test tokens');
      const existing=await checkout.orders(l.key);
      if(existing.payer===e.ZeroAddress){
        if((await backing.allowance(player.address,checkout.target))<amount)await tx(l,'approve',backing.connect(player).approve(checkout.target,amount));
        await tx(l,'payWithBacking',checkout.connect(player).payWithBacking(l.key,credits,{value:BigInt(l.quote.gasWei)}));
      }
      const order=await checkout.orders(l.key),clear=await fhevm.publicDecrypt([order.accepted]);
      assert.equal(Number(clear.clearValues[order.accepted]),1);assert.equal(order.expectedCredits,credits);
      l.stage='paid';l.revision++;await updateWallet();return dto(l);
    }
    if(body.op==='start'){
      if(l.stage==='playing'||l.stage==='complete')return dto(l);
      assert.equal(l.stage,'paid','Payment must be confirmed first');const m=l.map;
      let address=await factory.matches(l.key);
      if(address===e.ZeroAddress){await tx(l,'createV8',factory.createV8(l.key,[player.address],0,readers.slice(0,m.n).map(r=>r.address),observer.address,Uint8Array.from(m.cells.flat(),v=>v+32),Uint8Array.from(m.homes),l.config.rounds,3));address=await factory.matches(l.key);}
      const g=l.contract=arena.attach(address);assert.equal(await g.stake(),BigInt(l.quote.credits));
      if(!(await checkout.orders(l.key)).settled)await tx(l,'forwardToArena',checkout.forwardToArena(l.key,g.target));
      for(const {offset,size}of seedPlan(m))if(!l.transactions.some(t=>t.kind==='seed '+offset))await tx(l,'seed '+offset,g.seed(size));
      if(!await g.ready()){const clear=await fhevm.publicDecrypt([await g.backing()]);await tx(l,'open',g.open(clear.decryptionProof));}
      if(!l.frames.length)await snapshot(l);l.stage='playing';await npcTurns(l);return dto(l);
    }
    if(body.op==='act'||body.op==='autoplay'){
      assert.equal(l.stage,'playing','Match is not playing');assert(!l.busy,'NPC turn is processing');
      assert.equal(body.revision,l.revision,'Stale match revision; refresh before retrying');
      assert.equal(l.frames.at(-1).slot%l.map.n,0,'Not your turn');
      await execute(l,0,body.op==='autoplay'?suggestion(l,0):body.order);await npcTurns(l);await updateWallet();return dto(l);
    }
    throw Error('Unknown local contract operation');
  }
  async function api(body={}){
    if(body.op==='catalog'||body.op==='status')return copy(info());
    if(body.op==='list')return copy({...info(),lobbies:[...lobbies.values(),...archives.values()].map(summary)});
    if(body.op==='view'||body.op==='replay'){
      const l=lobbies.get(body.id)??archives.get(body.id);assert(l,'Unknown lobby');const data=dto(l);
      if(body.op==='view')return copy(data);
      assert.equal(data.stage,'complete','Replay is available after settlement');
      return copy({map:data.map,game:data.game,projection:projectReplay(data.game,data.map,body.index??0,{perspective:body.perspective??data.map.n,filters:body.filters??{units:true,neutralUnits:true,fragments:true}})});
    }
    return copy(await enqueue(()=>mutate(body)));
  }
  return {api,info:()=>copy(info()),root,sessionId};
}
