const {ethers:e,fhevm}=require("hardhat");
const {FhevmType}=require("@fhevm/hardhat-plugin");
const {expect}=require("chai");

describe("Play by Link from a shielded wallet",function(){
 let keeper,observer,maker,other,readers,token,wrapper,model,factory,legacy,credits,m,seedPlan;
 const stake=175000000n;
 async function deploy(name,libraries,...args){
  const c=await (await e.getContractFactory(name,{libraries})).deploy(...args);
  await c.waitForDeployment();return c;
 }
 before(async function(){
  [keeper,observer,maker,other,...readers]=await e.getSigners();
  const maps=await import('../public/openings.mjs');
  seedPlan=maps.seedPlan;
  m=maps.boardFor({humans:1,npcs:3,seed:123,version:7,rounds:30});
  const board=await deploy("RankBoard",{}),puzzle=await deploy("RankSecrets",{});
  const combat=await deploy("RankCombat",{RankBoard:board.target,RankSecrets:puzzle.target});
  const settlement=await deploy("Settlement",{RankBoard:board.target});
  const awards=await deploy("RankAwards",{}),entry=await deploy("RankEntry",{});
  token=await deploy("TestBackingToken",{},18);
  wrapper=await deploy("ShieldUnshieldProbe",{},token.target);
  const links={RankBoard:board.target,RankCombat:combat.target,Settlement:settlement.target,RankAwards:awards.target};
  model=await deploy("RankArenaV7",{...links,RankEntry:entry.target},keeper.address,wrapper.target);
  const old=await deploy("RankArenaV4",links,keeper.address,wrapper.target);
  factory=await deploy("GameFactory",{},model.target);
  legacy=await deploy("GameFactory",{},old.target);
  credits=await deploy("LinkCredits",{},wrapper.target,factory.target,legacy.target);
 });
 async function create(id,mode=3){
  const f=mode===4?legacy:factory,room=e.id(id);
  await f[mode===4?'create':'createV7'](room,[keeper.address],readers.slice(0,4).map(x=>x.address),observer.address,
    Uint8Array.from(m.cells.flat(),v=>v+32),Uint8Array.from(m.homes),30,...(mode===4?[]:[mode]));
  const game=model.attach(await f.matches(room));
  expect(await game.stake()).equal(stake);
  return {room,game};
 }
 async function shield(user,units){
  await token.mint(user.address,units*10n**12n);
  await token.connect(user).approve(wrapper.target,units*10n**12n);
  await wrapper.connect(user).wrap(user.address,units*10n**12n);
 }
 async function balance(user){
  return fhevm.userDecryptEuint(FhevmType.euint64,await wrapper.confidentialBalanceOf(user.address),wrapper.target,user);
 }
 async function send(user,{room,game},amount=stake){
  const input=await fhevm.createEncryptedInput(wrapper.target,user.address).add64(amount).encrypt();
  const data=e.AbiCoder.defaultAbiCoder().encode(['bytes32','address'],[room,game.target]);
  return wrapper.connect(user)['confidentialTransferAndCall(address,bytes32,bytes,bytes)'](
   credits.target,input.handles[0],input.inputProof,data);
 }
 async function pay(user,target,amount=stake){
  const receipt=await (await send(user,target,amount)).wait();
  const event=receipt.logs.filter(l=>l.address===credits.target).map(l=>credits.interface.parseLog(l))[0];
  expect(event.name).equal('FundingChecked');
  const h=await credits.paid(target.game.target,user.address);
  expect([...event.args]).deep.equal([target.game.target,user.address,target.room,h]);
  expect(await credits.lastBlock(target.game.target,user.address)).equal(receipt.blockNumber);
  return !!(await fhevm.publicDecrypt([h])).clearValues[h];
 }
 it('shields 500 once, pays two Crux games, refunds duplicates and keeps the remaining 150',async function(){
  const a=await create('first'),b=await create('second');
  await shield(maker,500000000n);
  expect(await pay(maker,a)).equal(true);
  expect(await balance(maker)).equal(325000000n);
  expect(await pay(maker,a)).equal(true);
  expect(await balance(maker)).equal(325000000n);
  expect(await pay(maker,b)).equal(true);
  expect(await balance(maker)).equal(150000000n);
  for(const {size} of seedPlan(m))await a.game.seed(size);
  await a.game.open((await fhevm.publicDecrypt([await a.game.backing()])).decryptionProof);
  expect(await a.game.ready()).equal(true);
  await expect(send(maker,a)).to.be.reverted;
 });
 it('rejects encrypted zero or an incorrect amount, then admits a fully funded retry',async function(){
  const target=await create('retry',4);
  await shield(other,100000000n);
  expect(await pay(other,target)).equal(false);
  expect(await pay(other,target,90000000n)).equal(false);
  expect(await balance(other)).equal(100000000n);
  await shield(other,75000000n);
  expect(await pay(other,target)).equal(true);
  expect(await balance(other)).equal(0n);
 });
 it('refuses other rooms, regular matches and callbacks outside the token',async function(){
  const c=await create('closed');
  await expect(send(maker,{...c,room:e.id('different')})).to.be.reverted;
  await expect(send(maker,await create('ordinary',1))).to.be.reverted;
  await expect(credits.onConfidentialTransferReceived(maker.address,maker.address,e.ZeroHash,'0x')).to.be.reverted;
 });
});
