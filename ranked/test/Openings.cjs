const {ethers:e,fhevm,artifacts}=require("hardhat");
const {FhevmType}=require("@fhevm/hardhat-plugin");
const {expect}=require("chai");
describe("Ranked",function(){
 it("keeps the shared template within the measured Sepolia deployment size budget",async function(){
  // 9,019 runtime bytes estimated at 16,538,866 gas with the keeper margin.
  // A size guard flags growth early. The live RPC estimate remains authoritative.
  const {deployedBytecode}=await artifacts.readArtifact("RankArenaOpen");
  expect((deployedBytecode.length-2)/2).to.be.at.most(9100);
 });
 it("checks every guaranteed opening and executes a legal first capture for all 35 seats",async function(){
  const {layout}=await import('../public/rules.mjs');
  const [keeper,user,observer,...readers]=await e.getSigners();
  const dep=async(n,l={},...a)=>{const f=await e.getContractFactory(n,{libraries:l});const c=await f.deploy(...a);await c.waitForDeployment();return c};
  const t=await dep("MockFunding"),board=await dep("RankBoard"),puzzle=await dep("RankSecrets");
  const combat=await dep("RankCombat",{RankBoard:board.target,RankSecrets:puzzle.target});
  const settlement=await dep("Settlement",{RankBoard:board.target});
  const template=await dep("RankArenaOpen",{RankBoard:board.target,Settlement:settlement.target,RankCombat:combat.target},keeper.address,t.target);
  const factory=await dep("GameFactory",{},template.target);
  const {openingLayout,openingReserve,openingCost}=await import('../openings.mjs');
  const {defence}=await import('../public/rules.mjs');
  this.timeout(180000);
  let total=0;
  for(let n=2;n<=8;n++){
   const m=openingLayout(n),rounds=[15,30,50][n%3];
   const coords=Uint8Array.from(m.cells.flat(),v=>v+32),homes=Uint8Array.from(m.homes);
   const tiles=Uint8Array.from(m.initial.flatMap((owner,i)=>owner===n?[i]:[]));
   const [order,bits]=await board.openingPlan(coords,homes,tiles);
   expect([...e.getBytes(order)]).deep.equal(m.opening.tiles);
   expect(bits).equal([...m.opening.pairs].reduce((b,k)=>b|(1n<<BigInt(k)),0n));
   const id=e.id('opening-'+n);
   await factory.create(id,[],readers.slice(0,n).map(x=>x.address),observer.address,coords,homes,rounds);
   const game=template.attach(await factory.matches(id));
   expect(await game.stake()).equal(BigInt(openingCost(n,rounds).stake*1e6));
   await t.fund(game.target);
   for(let left=Math.floor(tiles.length/2),k=1;left>0;k=Math.min(4,left)){
    await game.seed(k);left-=k;
   }
   const proof=await fhevm.publicDecrypt([await game.backing()]);
   await game.open(proof.decryptionProof);
   // Test-only oracle to prove the winning attack exists, never given to an NPC.
   const [values]=await game.cells();
   const troops=[];
   for(const h of values)troops.push(Number(await fhevm.debugger.decryptEuint(FhevmType.euint16,h)));
   expect(troops.reduce((s,x)=>s+x,0)).equal(10*n+tiles.length*5);
   for(let k=0;k<Math.floor(tiles.length/2);k++){
    const a=troops[m.opening.tiles[2*k]],b=troops[m.opening.tiles[2*k+1]];
    expect(a+b).equal(10);
    if(m.opening.pairs.has(k))expect(Math.min(a,b)).within(1,4);
   }
   const first=Number(await game.slot());
   expect(first).within(0,n-1);
   for(let step=0;step<n;step++){
    const seat=(first+step)%n;
    const src=m.homes[seat],before=(await game.board()).map(Number);
    const reserve=await fhevm.userDecryptEuint(FhevmType.euint16,(await game.stateOf(seat))[0],game.target,readers[seat]);
    expect(Number(reserve)).equal(openingReserve(rounds));
    expect(troops[src]).equal(10);
    const j=m.links[src].find(k=>k>=0&&before[k]===n&&troops[k]+defence(m,before,k)<9);
    expect(j).not.equal(undefined);
    const npc=await e.getContractAt("NpcController",await game.accounts(seat));
    const enc=await fhevm.createEncryptedInput(game.target,npc.target).add16(9).encrypt();
    await npc.execute(game.interface.encodeFunctionData('act',[step,[seat,1,j,Uint8Array.of(src)],enc.handles,enc.inputProof]));
    const pending=await game.pending(),dec=await fhevm.publicDecrypt([pending]);
    const result=Number(dec.clearValues[pending]);
    expect(result&3).equal(3);
    await game.publish(step,result,dec.decryptionProof);
    expect(Number((await game.board())[j])).equal(seat);total++;
   }
   expect(Number(await game.slot())).equal(first+n);
  }
  expect(total).equal(35);
 });
});
