const {ethers:e,fhevm}=require("hardhat");
const {FhevmType}=require("@fhevm/hardhat-plugin");
const {expect}=require("chai");

describe("Ranked sponsored prizes",function(){
 it("pays human winners, refunds NPC or no-winner matches and conserves backing",async function(){
  const {boardFor,economyFor,seedPlan}=await import('../public/openings.mjs');
  const [keeper,observer,alice,bob,...readers]=await e.getSigners();
  const dep=async(n,l={},...a)=>{const f=await e.getContractFactory(n,{libraries:l});const c=await f.deploy(...a);await c.waitForDeployment();return c};
  const board=await dep("RankBoard"),puzzle=await dep("RankSecrets");
  const combat=await dep("RankCombat",{RankBoard:board.target,RankSecrets:puzzle.target});
  const settlement=await dep("Settlement",{RankBoard:board.target});
  const awards=await dep("RankAwards");
  const token=await dep("PrizeTokenMock");
  const template=await dep("PrizeArenaFixture",{RankBoard:board.target,RankCombat:combat.target,
   Settlement:settlement.target,RankAwards:awards.target},keeper.address,token.target);
  const factory=await dep("GameFactory",{},template.target);
  async function decrypt(h,game){
   return fhevm.userDecryptEuint(FhevmType.euint64,h,game.target,observer);
  }
  async function event(tx,arena,name){
   const receipt=await tx.wait();
   return receipt.logs.find(l=>l.address===arena.target&&l.topics[0]===arena.interface.getEvent(name).topicHash);
  }
  for(const winner of [0,2,3]){
   const config={version:4,seed:42,humans:2,npcs:1,rounds:30};
   const m=boardFor(config),id=e.id('prize-'+winner);
   await factory.create(id,[alice.address,bob.address],readers.slice(0,3).map(a=>a.address),observer.address,Uint8Array.from(m.cells.flat(),v=>v+32),Uint8Array.from(m.homes),30);
   const arena=template.attach(await factory.matches(id));
   const amount=BigInt(economyFor(config).stake*1e6);
   expect(amount).equal(130500000n);
   expect(await arena.stake()).equal(amount);
   await token.fund(arena.target,amount);
   for(const {size} of seedPlan(m))await arena.seed(size);
   await arena.open((await fhevm.publicDecrypt([await arena.backing()])).decryptionProof);
   await expect(arena.settle()).to.be.reverted;
   await arena.finishFixture(winner,winner===2?6:7,1);
   await expect(arena.connect(alice).settle()).to.be.reverted;
   const first=arena.interface.parseLog(await event(await arena.settle(),arena,'SeatAward')).args;
   expect(first.recipient).equal(alice.address);
   expect(first.prize).equal(winner===0?45000000n:0n);
   const alicePaid=await decrypt(first.amount,arena);
   expect(alicePaid).equal((winner===0?45000000n:0n)+(winner===2?10000000n:15000000n));
   const second=arena.interface.parseLog(await event(await arena.settle(),arena,'SeatAward')).args;
   expect(second.recipient).equal(bob.address);
   expect(await decrypt(second.amount,arena)).equal(0n);
   expect(await event(await arena.settle(),arena,'SeatAward')).equal(undefined);
   const refund=arena.interface.parseLog(await event(await arena.settle(),arena,'SponsorSettlement')).args;
   expect(refund.prizeRefund).equal(winner===0?0n:45000000n);
   expect(await decrypt(refund.amount,arena)+alicePaid).equal(amount);
   await expect(arena.settle()).to.be.reverted;
  }
 });
});
