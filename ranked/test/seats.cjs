const {ethers:e,fhevm}=require("hardhat");
const {FhevmType}=require("@fhevm/hardhat-plugin");
const {expect}=require("chai");
describe("Ranked",function(){
 it("verifies all Ranked seat splits and opens each map on mock FHE",async function(){
  const {layout}=await import('../public/rules.mjs');
  const [keeper,user,observer,...readers]=await e.getSigners();
  const dep=async(n,l={},...a)=>{const f=await e.getContractFactory(n,{libraries:l});const c=await f.deploy(...a);await c.waitForDeployment();return c};
  const t=await dep("MockFunding"),board=await dep("RankBoard"),puzzle=await dep("RankSecrets");
  const combat=await dep("RankCombat",{RankBoard:board.target,RankSecrets:puzzle.target});
  const settlement=await dep("Settlement",{RankBoard:board.target});
  const template=await dep("RankArena",{RankBoard:board.target,Settlement:settlement.target,RankCombat:combat.target},keeper.address,t.target);
  const factory=await dep("GameFactory",{},template.target);
  const {cost}=await import('../public/rules.mjs');let matches=0,opened=0;
  for(let n=2;n<=8;n++){
   const m=layout(n), rounds=15, ids=readers.slice(0,n).map(x=>x.address), people=readers.slice(8,8+n).map(x=>x.address);
   for(let h=0;h<=n;h++){
    const id=e.id('ranked-'+n+'-'+h);
    await factory.create(id,people.slice(0,h),ids,observer.address,Uint8Array.from(m.cells.flat(),v=>v+32),Uint8Array.from(m.homes),rounds);
    const game=template.attach(await factory.matches(id));
    expect((await game.board()).map(Number)).deep.equal(m.initial);
    expect(await game.stake()).equal(BigInt(cost(n,rounds).stake*1e6));
    expect(await game.alive()).equal((1<<n)-1);
    const accounts=new Set();
    for(let i=0;i<n;i++){
     const a=await game.accounts(i);accounts.add(a);
     if(i<h)expect(await (await e.getContractAt("GameAccount",a)).owner()).equal(people[i]);
     else {const npc=await e.getContractAt("NpcController",a);expect(await npc.game()).equal(game.target);expect(await npc.seat()).equal(i)}
    }
    expect(accounts.size).equal(n);matches++;
    if(h!==Math.min(n,2))continue;
    await t.fund(game.target);
    for(let left=Math.floor((m.cells.length-n)/2),k=1;left>0;k=Math.min(4,left)){await game.seed(k);left-=k}
    const d=await fhevm.publicDecrypt([await game.backing()]);await game.open(d.decryptionProof);
    expect(await game.ready()).equal(true);
    const [values]=await game.cells();
    const read=(handle,i)=>fhevm.userDecryptEuint(FhevmType.euint16,handle,game.target,readers[i]).then(Number);
    for(let i=0;i<n;i++){
      expect(await read(values[m.homes[i]],i)).equal(10);
      expect(await read((await game.stateOf(i))[0],i)).equal(90);
    }
    opened++;
   }
   console.log(m.name,n,m.cells.length,cost(n,rounds).stake,matches,opened);
  }
  expect(matches).equal(42);expect(opened).equal(7)
 });
});
