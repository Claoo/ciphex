const {ethers:e,fhevm}=require('hardhat');
const {FhevmType}=require('@fhevm/hardhat-plugin');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
describe('adaptive clear model versus actual FHE mock game transitions',function(){
 this.timeout(240000);
 let model,factory,backing,wrapper,signers,reference,tactics,openings;
 const decrypt=async(type,handle)=>handle===e.ZeroHash?0:Number(await fhevm.debugger.decryptEuint(type,handle));
 const decryptAll=async(type,handles)=>{const values=[];for(const h of handles)values.push(await decrypt(type,h));return values;};
 async function deploy(name,libs={},args=[]){const f=await e.getContractFactory(name,{libraries:libs});const c=await f.deploy(...args);await c.waitForDeployment();return c;}
 before(async()=>{
  assert.equal(fhevm.isMock,true);
  signers=await e.getSigners();
  const root=path.resolve(__dirname,'../../../..');
  reference=await import(pathToFileURL(path.join(root,'design/local-replay-lab/model.mjs')));
  tactics=await import(pathToFileURL(path.join(root,'ranked/tactics.mjs')));
  openings=await import('../public/openings.mjs');
  const cat=await deploy('TopologyCatalog'),board=await deploy('RankBoardV9Adaptive',{TopologyCatalog:cat.target}),secrets=await deploy('RankSecretsV9');
  const links={RankBoardV9Adaptive:board.target,RankSecretsV9:secrets.target};
  const combat=await deploy('RankCombatV9Adaptive',links),settlement=await deploy('SettlementV9Adaptive',links),awards=await deploy('RankAwardsV9Adaptive',{RankSecretsV9:secrets.target}),entry=await deploy('RankEntry');
  backing=await deploy('TestBackingToken',{},[18]);wrapper=await deploy('ShieldUnshieldProbe',{},[backing.target]);
  model=await deploy('RankArenaV9Adaptive',{...links,RankCombatV9Adaptive:combat.target,SettlementV9Adaptive:settlement.target,RankAwardsV9Adaptive:awards.target,RankEntry:entry.target},[signers[0].address,wrapper.target]);
  factory=await deploy('GameFactoryV8',{},[model.target]);
 });
 for(const [n,rounds,count] of [[2,20,40],[4,35,30],[8,60,30]])it(`matches all fields for ${n} seats, ${rounds} rounds, up to ${count} actual moves`,async()=>{
  const config={version:9,rulesetId:'ranked-v9-adaptive-1',humans:0,npcs:n,rounds,seed:42},m=openings.boardFor(config),id=e.id('differential-'+n);
  await factory.createV8(id,[],0,signers.slice(2,n+2).map(s=>s.address),signers[1].address,Uint8Array.from(m.cells.flat(),v=>v+32),Uint8Array.from(m.homes),rounds,1);
  const game=model.attach(await factory.matches(id)),stake=await game.stake();
  await backing.mint(signers[0].address,stake*10n**12n);await backing.approve(wrapper.target,stake*10n**12n);await wrapper.wrap(game.target,stake*10n**12n);
  for(const {size}of openings.seedPlan(m))await game.seed(size);
  await game.open((await fhevm.publicDecrypt([await game.backing()])).decryptionProof);
  const s=reference.createState({seats:n,rounds,seed:42,first:Number(await game.slot())});
  const read=async()=>{
   const [values,masks]=await game.cells(),states=await Promise.all(Array.from({length:n},(_,i)=>game.stateOf(i)));
   return {troops:await decryptAll(FhevmType.euint16,values),fragments:await decryptAll(FhevmType.euint32,masks),reserves:await decryptAll(FhevmType.euint16,states.map(v=>v[0])),known:await decryptAll(FhevmType.euint32,states.map(v=>v[1]))};
  };
  const initial=await read();s.troops=initial.troops;s.reserves=initial.reserves;
  // Only test-local type masks are needed for transition equivalence. Puzzle data
  // is coherent with zero pad/payload/answer, never exposed by the real client.
  s.packed=initial.fragments.map(v=>BigInt(v)<<48n);s.secret=0;
  s.initialUnits=s.troops.reduce((a,b)=>a+b,0)+s.reserves.reduce((a,b)=>a+b,0);
  for(let k=0;k<count&&!s.ended;k++){
   const seat=s.slot%n,frame=s.frames.at(-1),balances=Object.fromEntries(s.owners.flatMap((o,i)=>o===seat?[[i,s.troops[i]]]:[]));
   const view={balances,reserve:s.reserves[seat],found:s.found[seat],types:reference.types(s.known[seat])};
   const {order}=tactics.tactical(s.m,s.owners,seat,view,s.memories[seat],rounds-Math.floor((s.slot-s.config.first)/n),{economy:openings.economyFor(config)});
   const valid=(await import('../public/rules.mjs')).validate(s.m,s.owners,seat,view,order);
   const npc=await e.getContractAt('NpcController',await game.accounts(seat)),step=await game.step();
   let enc={handles:[],inputProof:'0x'};
   if(valid.parts.length){const b=fhevm.createEncryptedInput(game.target,npc.target);valid.parts.forEach(([,a])=>b.add16(a));enc=await b.encrypt();}
   await npc.execute(game.interface.encodeFunctionData('act',[step,[seat,valid.kind,valid.kind===0||valid.kind===4?0:valid.target,Uint8Array.from(valid.parts.map(([j])=>j))],enc.handles,enc.inputProof]));
   let result=0;
   if(valid.kind>=1&&valid.kind<=3){const pending=await game.pending(),dec=await fhevm.publicDecrypt([pending]);result=Number(dec.clearValues[pending]);await game.publish(step,result,dec.decryptionProof);}
   const move=reference.applyOrder(s,seat,order),observed=await read();
   assert.equal(move.result,result,`result ${k}`);
   assert.deepEqual((await game.board()).map(Number),s.owners,`owners ${k}`);
   assert.deepEqual(observed.troops,s.troops,`units ${k}`);assert.deepEqual(observed.reserves,s.reserves,`reserve ${k}`);
   assert.deepEqual(observed.fragments,s.packed.map(reference.types),`fragments ${k}`);
   assert.deepEqual(observed.known,s.known.map(reference.types),`known ${k}`);
   assert.equal(Number(await game.alive()),s.alive);assert.equal(Number(await game.slot()),s.slot);assert.equal(await game.ended(),s.ended);
  }
 });
});
