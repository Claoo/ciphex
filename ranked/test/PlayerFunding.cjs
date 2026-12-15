const {ethers:e,fhevm}=require("hardhat");
const {FhevmType}=require("@fhevm/hardhat-plugin");
const {expect}=require("chai");

for(const version of [6,7])describe("Player-funded Ranked v"+version,function(){
 let arena,factory,backing,wrapper,m,economy,funding,keeper,observer,players,readers;
 const entry=32500000n;
 const deploy=async(name,libraries={},...args)=>{
  const c=await (await e.getContractFactory(name,{libraries})).deploy(...args);
  await c.waitForDeployment();return c;
 };
 before(async function(){
  const {boardFor,economyFor,fundingFor}=await import('../public/openings.mjs');
  const config={version,funding:"players",humans:2,npcs:0,rounds:30,seed:42};
  [keeper,observer,...players]=await e.getSigners();readers=players.slice(2,4);players=players.slice(0,2);
  m=boardFor(config);economy=economyFor(config);funding=fundingFor(config);
  const board=await deploy("RankBoard"),puzzle=await deploy("RankSecrets");
  const combat=await deploy("RankCombat",{RankBoard:board.target,RankSecrets:puzzle.target});
  const settlement=await deploy("Settlement",{RankBoard:board.target});
  const awards=await deploy("RankAwards"),entries=await deploy("RankEntry");
  backing=await deploy("TestBackingToken",{},18);
  wrapper=await deploy("ShieldUnshieldProbe",{},backing.target);
  arena=await deploy(version===7?"UnifiedArenaFixture":"FundedArenaFixture",{RankBoard:board.target,RankCombat:combat.target,
   Settlement:settlement.target,RankAwards:awards.target,RankEntry:entries.target},keeper.address,wrapper.target);
  factory=await deploy("GameFactory",{},arena.target);
 });
 async function create(id){
  await factory[version===7?'createV7':'create'](e.id(id),players.map(a=>a.address),readers.map(a=>a.address),observer.address,
   Uint8Array.from(m.cells.flat(),v=>v+32),Uint8Array.from(m.homes),30,...(version===7?[2]:[]));
  return arena.attach(await factory.matches(e.id(id)));
 }
 async function shield(wallet,amount,target=wallet.address){
  const units=amount*10n**12n;
  await backing.mint(wallet.address,units);
  await backing.connect(wallet).approve(wrapper.target,units);
  await wrapper.connect(wallet).wrap(target,units);
 }
 async function deposit(game,seat,amount=entry,encodedSeat=seat){
  const user=players[seat];
  const {handles,inputProof}=await fhevm.createEncryptedInput(wrapper.target,user.address).add64(amount).encrypt();
  return wrapper.connect(user)['confidentialTransferAndCall(address,bytes32,bytes,bytes)'](game.target,handles[0],inputProof,e.hexlify(Uint8Array.of(encodedSeat)));
 }
 async function balance(user){
  return fhevm.userDecryptEuint(FhevmType.euint64,await wrapper.confidentialBalanceOf(user.address),wrapper.target,user);
 }
 async function confirms(game){
  const handles=await Promise.all(players.map((_,seat)=>game.depositStatus(seat)));
  return (await fhevm.publicDecrypt(handles)).decryptionProof;
 }
 async function open(id){
  const {seedPlan}=await import('../public/openings.mjs');
  const game=await create(id);
  for(let seat=0;seat<2;seat++){
   await shield(players[seat],entry);
   await deposit(game,seat);
  }
  await game.confirmDeposits(await confirms(game));
  await shield(keeper,BigInt(funding.sponsored*1e6),game.target);
  for(const {size} of seedPlan(m))await game.seed(size);
  await game.open((await fhevm.publicDecrypt([await game.backing()])).decryptionProof);
  return game;
 }
 async function cancelVote(game){
  const deadline=(await e.provider.getBlock('latest')).timestamp+600;
  const domain={name:'HexOrion Ranked',version:'3',chainId:31337,verifyingContract:game.target};
  const types={CancelMatch:[{name:'refundTo',type:'address'},{name:'deadline',type:'uint64'}]};
  const signatures=await Promise.all(players.map(w=>w.signTypedData(domain,types,{refundTo:keeper.address,deadline})));
  await game.cancel(await game.step(),deadline,e.concat(signatures));
 }
 async function retreat(game,seat){
  const user=players[seat],controller=await e.getContractAt("GameAccount",await game.accounts(seat));
  const expiry=(await e.provider.getBlock('latest')).timestamp+600;
  const sessionTypes={Play:[{name:'game',type:'address'},{name:'seat',type:'uint8'},{name:'session',type:'address'},{name:'expiry',type:'uint256'},{name:'epoch',type:'uint256'}]};
  const auth=await user.signTypedData({name:'HexOrion Ranked',version:'1',chainId:31337,verifyingContract:controller.target},
   sessionTypes,{game:game.target,seat,session:user.address,expiry,epoch:0});
  const data=game.interface.encodeFunctionData('act',[await game.step(),[seat,4,0,'0x'],[],'0x']);
  const hash=e.keccak256(e.AbiCoder.defaultAbiCoder().encode(['uint256','address','address','uint8','uint256','bytes32'],
   [31337,controller.target,game.target,seat,0,e.keccak256(data)]));
  await controller.execute(game.target,seat,user.address,expiry,auth,data,await user.signMessage(e.getBytes(hash)));
 }
 async function finishCancellation(game){
  await game.settleCancelled();
  await game.settleCancelled();
  await game.settleCancelled();
  expect(await game.released()).equal(true);
  await expect(game.settleCancelled()).to.be.reverted;
 }

 it("accepts only each exact wallet deposit once and refunds an incomplete lobby cancelled by agreement",async function(){
  const g=await create('funding-incomplete'),alice=players[0],before=entry*2n;
  expect(await g.stake()).equal(BigInt(economy.stake*1e6));
  expect(await g.entryAmount()).equal(entry);
  await shield(alice,before);
  await expect(g.seed(1)).to.be.reverted;
  await expect(deposit(g,0,entry,1)).to.be.reverted;
  await deposit(g,0,entry-1n);
  expect(await balance(alice)).equal(before);
  await deposit(g,0);
  expect(await balance(alice)).equal(entry);
  await deposit(g,0);
  expect(await balance(alice)).equal(entry);
  await expect(g.confirmDeposits('0x')).to.be.reverted;
  await expect(g.cancel(0,0,'0x')).to.be.reverted;
  await cancelVote(g);
  await finishCancellation(g);
  expect(await balance(alice)).equal(before);
 });

 it("pays a Safe Retreat immediately and caps agreed cancellation refunds at the pool balance",async function(){
  const g=await open('funding-cancel'),seat=Number(await g.slot())%2,other=1-seat;
  const [leaving,remaining]=[players[seat],players[other]];
  const leftBefore=await balance(leaving),otherBefore=await balance(remaining);
  await g.setProtectedReserve(seat,146); // Controlled position; 146 reserve + 10 capital.
  await retreat(g,seat);
  expect(await balance(leaving)-leftBefore).equal(78000000n);
  await cancelVote(g);
  await expect(g.settleCancelled()).to.be.reverted;
  const available=await g.cancellationBalance(),withdrawn=await g.payouts(seat);
  const clear=await fhevm.publicDecrypt([available,withdrawn]);
  const values=seat===0?[78000000n,0]:[0,78000000n];
  await expect(g.confirmRefunds(11000000n,values,clear.decryptionProof)).to.be.reverted;
  await g.confirmRefunds(clear.clearValues[available],values,clear.decryptionProof);
  await finishCancellation(g);
  expect(await balance(leaving)).equal(leftBefore+78000000n);
  expect(await balance(remaining)-otherBefore).equal(10000000n);
 });

 it("returns each human's prize contribution when there is no winner",async function(){
  const g=await open('funding-no-winner');
  const before=await Promise.all(players.map(balance));
  await g.endWithoutWinner();
  await g.settle();await g.settle();await g.settle();
  expect(await g.released()).equal(true);
  for(let seat=0;seat<2;seat++)expect(await balance(players[seat])-before[seat]).equal(15000000n);
 });
});
