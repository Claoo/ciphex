const {ethers:e,fhevm}=require("hardhat");
const {FhevmType}=require("@fhevm/hardhat-plugin");
const {expect}=require("chai");
describe("Ranked",function(){
 it("executes both tactical seats through their own NpcController and publishes encrypted results",async function(){
  const {layout}=await import('../public/rules.mjs');
  const [keeper,user,observer,...readers]=await e.getSigners();
  const dep=async(n,l={},...a)=>{const f=await e.getContractFactory(n,{libraries:l});const c=await f.deploy(...a);await c.waitForDeployment();return c};
  const t=await dep("MockFunding"),board=await dep("RankBoard"),puzzle=await dep("RankSecrets");
  const combat=await dep("RankCombat",{RankBoard:board.target,RankSecrets:puzzle.target});
  const settlement=await dep("Settlement",{RankBoard:board.target});
  const template=await dep("RankArena",{RankBoard:board.target,Settlement:settlement.target,RankCombat:combat.target},keeper.address,t.target);
  const factory=await dep("GameFactory",{},template.target);
  const {tactical,observe}=await import('../tactics.mjs');
  const m=layout(2),id=e.id('tactical-controllers');
  await factory.create(id,[],readers.slice(0,2).map(a=>a.address),observer.address,Uint8Array.from(m.cells.flat(),v=>v+32),Uint8Array.from(m.homes),1);
  const game=template.attach(await factory.matches(id));
  await t.fund(game.target);
  for(const n of [1,4,4,2])await game.seed(n);
  const d=await fhevm.publicDecrypt([await game.backing()]);
  await game.open(d.decryptionProof);
  for(let seat=0;seat<2;seat++){
   const npc=await e.getContractAt("NpcController",await game.accounts(seat));
   const base=m.homes[seat],before=(await game.board()).map(Number);
   const read=h=>fhevm.userDecryptEuint(FhevmType.euint16,h,game.target,readers[seat]).then(Number);
   const balance=await read((await game.cells())[0][base]);
   const reserve=await read((await game.stateOf(seat))[0]);
   const view={balances:{[base]:balance},reserve,found:{},types:0};
   const {order}=tactical(m,before,seat,view,{},1);
   expect(order.kind).equal(1);
   const enc=fhevm.createEncryptedInput(game.target,npc.target);
   for(const [,value]of order.parts)enc.add16(value);
   const {handles,inputProof}=await enc.encrypt();
   const sources=order.parts.map(([j])=>j);
   const data=game.interface.encodeFunctionData('act',[seat,[seat,1,order.target,Uint8Array.from(sources)],handles,inputProof]);
   await npc.execute(data);
   const pending=await game.pending(),dec=await fhevm.publicDecrypt([pending]);
   const result=Number(dec.clearValues[pending]);
   expect(result&1).equal(1);
   await game.publish(seat,result,dec.decryptionProof);
   const memory={};
   observe(memory,m,before,seat,{seat,kind:1,sources,target:order.target,result},order.amount);
   expect(Boolean(memory[order.target])).equal(!(result&2));
   expect(await read((await game.cells())[0][base])).equal(balance-(result&2?order.amount:1));
  }
  expect(await game.ended()).equal(true);
 });
});
