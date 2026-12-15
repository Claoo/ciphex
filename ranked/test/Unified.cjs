const {ethers:e,fhevm}=require('hardhat');
const {expect}=require('chai');

describe('Ranked v7 shared arena',function(){
 let keeper,observer,seats,readers,factory,arena,token,openings,creationCall;
 async function deploy(name,libraries={},...args){
  const c=await (await e.getContractFactory(name,{libraries})).deploy(...args);
  await c.waitForDeployment();return c;
 }
 before(async function(){
  [keeper,observer,...seats]=await e.getSigners();readers=seats.splice(8,8).map(x=>x.address);
  openings=await import('../public/openings.mjs');
  ({creationCall}=await import('../provision.mjs'));
  const board=await deploy('RankBoard'),puzzle=await deploy('RankSecrets');
  const combat=await deploy('RankCombat',{RankBoard:board.target,RankSecrets:puzzle.target});
  const settlement=await deploy('Settlement',{RankBoard:board.target});
  const awards=await deploy('RankAwards'),entries=await deploy('RankEntry');
  token=await deploy('PrizeTokenMock');
  arena=await deploy('RankArenaV7',{RankBoard:board.target,RankCombat:combat.target,
   Settlement:settlement.target,RankAwards:awards.target,RankEntry:entries.target},keeper.address,token.target);
  factory=await deploy('GameFactory',{},arena.target);
 });
 function plan(tag,n,h,funding){
  const config={version:7,humans:h,npcs:n-h,rounds:5,seed:42,funding,guest:funding==='maker'};
  const m=openings.boardFor(config),users=config.guest?[keeper.address]:seats.slice(0,h).map(s=>s.address);
  const c=creationCall(config,e.id(tag),users,readers.slice(0,n),observer.address,m);
  return {...c,m,config};
 }
 async function create(tag,n,h,mode){
  const {args,method,m,config}=plan(tag,n,h,mode);
  await factory[method](...args);
  const game=arena.attach(await factory.matches(args[0]));
  expect(await game.fundingMode()).equal({sponsor:1,players:2,maker:3}[mode]);
  expect(await game.entriesConfirmed()).equal(mode!=='players');
  expect(await game.stake()).equal(BigInt(openings.economyFor(config).stake*1e6));
  expect(await game.entryAmount()).equal(BigInt(openings.fundingFor(config).perPlayer*1e6));
  expect(await game.board()).to.deep.equal(m.initial.map(BigInt));
  return {game,m};
 }
 async function open({game,m}){
  await token.fund(game.target,await game.stake());
  for(const {size} of openings.seedPlan(m))await game.seed(size);
  await game.open((await fhevm.publicDecrypt([await game.backing()])).decryptionProof);
  expect(await game.ready()).equal(true);
 }
 it('pins the funding mode at creation and rejects a legacy setup or incompatible seats',async function(){
  const {args}=plan('invalid',2,0,'sponsor'),plain=args.slice(0,-1);
  await expect(factory.create(...plain)).to.be.reverted;
  for(const mode of [0,2,3,4])await expect(factory.createV7(...plain,mode)).to.be.reverted;
  await expect(factory.connect(seats[0]).createV7(...args)).to.be.reverted;
  await expect(factory.createV7(...plan('invalid',2,1,'players').args.slice(0,-1),3)).to.be.reverted;
  expect(await factory.matches(args[0])).equal(e.ZeroAddress);
  const {game}=await create('invalid',2,0,'sponsor');
  await expect(factory.createV7(...args)).to.be.reverted;
  await expect(game.setupV7([],[],observer.address,'0x','0x',5,2)).to.be.reverted;
  await expect(game.confirmDeposits('0x')).to.be.reverted;
  expect(await game.fundingDeadline()).equal(0);
  expect(await game.fundingMode()).equal(1);
 });
 it('uses the same model for all 42 sponsored, 35 player-funded and 7 maker seat splits',async function(){
  for(let n=2;n<=8;n++){
   for(let h=0;h<=n;h++){
    await create('s'+n+h,n,h,'sponsor');
    if(h){
     const {game}=await create('p'+n+h,n,h,'players');
     expect(await game.fundingDeadline()).greaterThan(0);
     await expect(game.seed(1)).to.be.reverted;
    }
   }
   const {game}=await create('m'+n,n,1,'maker');
   expect(await (await e.getContractAt('GameAccount',await game.accounts(0))).owner()).equal(keeper.address);
  }
 });
 it('opens sponsored humans and prepaid guests without personal deposits and requires cancellation votes',async function(){
  for(const mode of ['sponsor','maker']){
   const next=await create('open-'+mode,2,1,mode),g=next.game;
   await open(next);
   const deadline=(await e.provider.getBlock('latest')).timestamp+600;
   await expect(g.cancel(0,deadline,'0x')).to.be.reverted;
   const owner=mode==='maker'?keeper:seats[0];
   const signature=await owner.signTypedData({name:'HexOrion Ranked',version:'3',chainId:31337,verifyingContract:g.target},
    {CancelMatch:[{name:'refundTo',type:'address'},{name:'deadline',type:'uint64'}]},{refundTo:keeper.address,deadline});
   await expect(g.connect(seats[1]).cancel(0,deadline,signature)).to.be.reverted;
   await g.cancel(0,deadline,signature);
   expect(await g.released()).equal(true);
   await expect(g.confirmRefunds(0,[],'0x')).to.be.reverted;
   await expect(g.settleCancelled()).to.be.reverted;
   await expect(g.settle()).to.be.reverted;
  }
 });
 it('plays an NPC-only game to the round limit and releases the sponsor pool once',async function(){
  const next=await create('demo',2,0,'sponsor'),g=next.game;
  await open(next);
  for(let i=0;i<10;i++){
   const j=Number(await g.slot())%2;
   const npc=await e.getContractAt('NpcController',await g.accounts(j));
   await npc.execute(g.interface.encodeFunctionData('act',[i,[j,0,0,'0x'],[],'0x']));
  }
  expect(await g.ended()).equal(true);
  await g.settle();await g.settle();await expect(g.settle()).to.emit(g,'SponsorSettlement');
  expect(await g.released()).equal(true);
  await expect(g.settle()).to.be.reverted;
 });
});
