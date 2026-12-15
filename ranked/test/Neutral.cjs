const {ethers:e,fhevm,artifacts}=require("hardhat");
const {FhevmType}=require("@fhevm/hardhat-plugin");
const {expect}=require("chai");

describe("Ranked v3 neutral garrisons",function(){
 it("limits only generation, accepts six on fresh B5 and credits one on a tie",async function(){
  this.timeout(150000);
  const {boardFor,economyFor,seedPlan}=await import('../public/openings.mjs');
  const {defence}=await import('../public/rules.mjs');
  const [keeper,observer,...readers]=await e.getSigners();
  const dep=async(n,l={},...a)=>{const f=await e.getContractFactory(n,{libraries:l});const c=await f.deploy(...a);await c.waitForDeployment();return c};
  const t=await dep("MockFunding"),board=await dep("RankBoard"),puzzle=await dep("RankSecrets");
  const combat=await dep("RankCombat",{RankBoard:board.target,RankSecrets:puzzle.target});
  const settlement=await dep("Settlement",{RankBoard:board.target});
  const template=await dep("RankArenaV3",{RankBoard:board.target,Settlement:settlement.target,RankCombat:combat.target},keeper.address,t.target);
  const factory=await dep("GameFactory",{},template.target);
  expect((await artifacts.readArtifact("RankArenaV3")).deployedBytecode.length/2-1).at.most(9100);
  for(let n=2;n<=8;n++){
   const config={version:3,seed:4145273384,rounds:15,humans:0,npcs:n},m=boardFor(config);
   const id=e.id('neutral-'+n);
   await factory.create(id,[],readers.slice(0,n).map(x=>x.address),observer.address,Uint8Array.from(m.cells.flat(),v=>v+32),Uint8Array.from(m.homes),15);
   const game=template.attach(await factory.matches(id));
   expect(await game.stake()).equal(BigInt(economyFor(config).stake*1e6));
   await t.fund(game.target);
   for(const {size} of seedPlan(m))await game.seed(size);
   await game.open((await fhevm.publicDecrypt([await game.backing()])).decryptionProof);
   const troops=async()=>{const out=[];for(const h of (await game.cells())[0])out.push(Number(await fhevm.debugger.decryptEuint(FhevmType.euint16,h)));return out};
   const initial=await troops();
   for(const [j,x] of initial.entries())if(m.homes.includes(j))expect(x).equal(10);else expect(x).within(0,2);
   if(n!==2)continue;
   const idx=x=>m.labels.indexOf(x);
   async function play(seat,from,to,amount){
    const current=Number(await game.slot())%2;
    if(current!==seat){
     const other=await e.getContractAt("NpcController",await game.accounts(current));
     await other.execute(game.interface.encodeFunctionData('act',[await game.step(),[current,0,0,'0x'],[],'0x']));
    }
    const bot=await e.getContractAt("NpcController",await game.accounts(seat));
    const enc=await fhevm.createEncryptedInput(game.target,bot.target).add16(amount).encrypt();
    const step=await game.step();
    const reinforce=from==='reserve';
    await bot.execute(game.interface.encodeFunctionData('act',[step,[seat,reinforce?3:1,idx(to),Uint8Array.of(reinforce?255:idx(from))],enc.handles,enc.inputProof]));
    const h=await game.pending(),dec=await fhevm.publicDecrypt([h]);
    const result=Number(dec.clearValues[h]);
    await game.publish(step,result,dec.decryptionProof);
    return result;
   }
   expect(await play(0,'A5','A4',9)).equal(3);
   expect(await play(1,'E1','D1',9)).equal(3);
   expect(defence(m,(await game.board()).map(Number),idx('B5'))).equal(3);
   expect(await play(0,'A4','B5',6)).equal(3);
   expect((await troops())[idx('B5')]).equal(initial[idx('B5')]+6);
   for(let i=initial[idx('E2')];i<3;i++){
    const j=idx('E2'),before=await troops(),d=defence(m,(await game.board()).map(Number),j);
    expect(await play(1,'D1','E2',before[j]+d)).equal(1);
    const after=await troops();
    expect(after[j]).equal(before[j]+1);
    expect(after[idx('D1')]).equal(before[idx('D1')]-1);
   }
   const retained=(await troops())[idx('D1')];
   expect(retained).above(2);
   const path=['B5','C4','C3','D2','E2','E1'];
   for(let i=1;i<path.length;i++){
    const src=path[i-1],dest=path[i];
    let available=(await troops())[idx(src)];
    if((i===1||src==='D2')&&available<10){
     expect(await play(0,'reserve',src,10-available)).equal(1);
     available=10;
    }
    expect(await play(0,src,dest,available-1)).equal(3);
   }
   expect(Number((await game.board())[idx('D1')])).equal(2);
   expect((await troops())[idx('D1')]).equal(retained);
  }
 });
});
