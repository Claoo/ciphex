const {ethers:e,fhevm}=require("hardhat");
const {expect}=require("chai");
describe("Ranked v3 cancellation",function(){
 it("requires all human owners, binds the match, returns only to the sponsor and blocks replay",async function(){
  this.timeout(150000);
  const {boardFor,seedPlan}=await import('../public/openings.mjs');
  const {cancellation}=await import('../public/auth.mjs');
  const [keeper,observer,...others]=await e.getSigners();
  const readers=others.slice(0,8),users=others.slice(8,16);
  const dep=async(n,l={},...a)=>{const f=await e.getContractFactory(n,{libraries:l});const c=await f.deploy(...a);await c.waitForDeployment();return c};
  const board=await dep("RankBoard"),puzzle=await dep("RankSecrets");
  const combat=await dep("RankCombat",{RankBoard:board.target,RankSecrets:puzzle.target});
  const settlement=await dep("Settlement",{RankBoard:board.target});
  for(const [n,h] of [[2,0],[3,1],[4,2],[5,4],[6,2],[7,7],[8,8]]){
   const t=await dep("MockFunding");
   const template=await dep("RankArenaV3",{RankBoard:board.target,Settlement:settlement.target,RankCombat:combat.target},keeper.address,t.target);
   const factory=await dep("GameFactory",{},template.target);
   const m=boardFor({version:3,seed:65,rounds:15,humans:h,npcs:n-h});
   const id=e.id('cancel-'+n);
   await factory.create(id,users.slice(0,h).map(x=>x.address),readers.slice(0,n).map(x=>x.address),observer.address,Uint8Array.from(m.cells.flat(),v=>v+32),Uint8Array.from(m.homes),15);
   const game=template.attach(await factory.matches(id));
   await t.fund(game.target);
   for(const {size} of seedPlan(m))await game.seed(size);
   await game.open((await fhevm.publicDecrypt([await game.backing()])).decryptionProof);
   const deadline=(await e.provider.getBlock('latest')).timestamp+3600;
   async function signatures(address,owners=users.slice(0,h)){
    const {domain,types,value}=cancellation(address,keeper.address,deadline,31337);
    return e.concat(await Promise.all(owners.map(s=>s.signTypedData(domain,types,value))));
   }
   const sig=await signatures(game.target);
   await expect(game.connect(observer).cancel(0,deadline,sig)).to.be.reverted;
   await expect(game.cancel(0,1,sig)).to.be.reverted;
   await expect(game.cancel(1,deadline,sig)).to.be.reverted;
   if(h){
    await expect(game.cancel(0,deadline,await signatures(template.target))).to.be.reverted;
    await expect(game.cancel(0,deadline,sig.slice(0,-130))).to.be.reverted;
    await expect(game.cancel(0,deadline,await signatures(game.target,readers.slice(0,h)))).to.be.reverted;
   }
   let step=0;
   if(!h){
    const seat=Number(await game.slot()),src=m.homes[seat],dst=m.links[src].find(j=>j>=0);
    const bot=await e.getContractAt("NpcController",await game.accounts(seat));
    const enc=await fhevm.createEncryptedInput(game.target,bot.target).add16(7).encrypt();
    await bot.execute(game.interface.encodeFunctionData('act',[0,[seat,1,dst,Uint8Array.of(src)],enc.handles,enc.inputProof]));
    await expect(game.cancel(0,deadline,sig)).to.be.reverted;
    const hash=await game.pending(),dec=await fhevm.publicDecrypt([hash]);
    await game.publish(0,Number(dec.clearValues[hash]),dec.decryptionProof);
    step=1;
   }
   await expect(game.cancel(step,deadline,sig)).to.emit(game,'Cancelled').withArgs(step,keeper.address);
   expect(await t.paid()).equal(true);
   expect(await game.cancelled()).equal(true);
   expect(await game.released()).equal(true);
   expect(await game.ended()).equal(true);
   await expect(game.cancel(step,deadline,sig)).to.be.reverted;
   await expect(game.settle()).to.be.reverted;
   await expect(game.grant(1)).to.be.reverted;
  }
 });
});
