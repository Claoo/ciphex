const {ethers:e,fhevm}=require("hardhat");
const {FhevmType}=require("@fhevm/hardhat-plugin");
const {expect}=require("chai");
describe("Ranked",function(){
 it("isolates accounts, enforces FHE caller binding, rejects replay and gates the jury",async function(){
  const {layout}=await import('../public/rules.mjs');
  const [keeper,user,observer,...readers]=await e.getSigners();
  const dep=async(n,l={},...a)=>{const f=await e.getContractFactory(n,{libraries:l});const c=await f.deploy(...a);await c.waitForDeployment();return c};
  const t=await dep("MockFunding"),board=await dep("RankBoard"),puzzle=await dep("RankSecrets");
  const combat=await dep("RankCombat",{RankBoard:board.target,RankSecrets:puzzle.target});
  const settlement=await dep("Settlement",{RankBoard:board.target});
  const template=await dep("RankArena",{RankBoard:board.target,Settlement:settlement.target,RankCombat:combat.target},keeper.address,t.target);
  const factory=await dep("GameFactory",{},template.target);
  const map=layout(2),args=[[user.address],readers.slice(0,2).map(a=>a.address),observer.address,Uint8Array.from(map.cells.flat(),v=>v+32),Uint8Array.from(map.homes),1];
  await factory.create(e.id('a'),...args);
  const game=template.attach(await factory.matches(e.id('a')));
  const wallet=await e.getContractAt("GameAccount",await game.accounts(0));
  const bot=await e.getContractAt("NpcController",await game.accounts(1));
  await factory.create(e.id('b'),...args);
  const other=template.attach(await factory.matches(e.id('b')));
  expect(await other.accounts(0)).equal(wallet.target);
  expect(await other.accounts(1)).not.equal(bot.target);
  expect(await bot.game()).equal(game.target);
  await t.fund(game.target);
  for(const n of [1,4,4,2])await game.seed(n);
  const d=await fhevm.publicDecrypt([await game.backing()]);
  await game.open(d.decryptionProof);
  const read=(handle,who)=>fhevm.userDecryptEuint(FhevmType.euint16,handle,game.target,who).then(Number);
  const before=(await game.cells())[0][4];expect(await read(before,readers[0])).equal(10);
  let denied=false;try{await read(before,observer)}catch{denied=true}expect(denied).equal(true);
  await expect(game.grant(1)).to.be.reverted;
  const session=e.Wallet.createRandom(),expiry=Math.floor(Date.now()/1000)+3600;
  const types={Play:[['game','address'],['seat','uint8'],['session','address'],['expiry','uint256'],['epoch','uint256']].map(([name,type])=>({name,type}))};
  const auth=await user.signTypedData({name:'HexOrion Ranked',version:'1',chainId:31337,verifyingContract:wallet.target},types,{game:game.target,seat:0,session:session.address,expiry,epoch:0});
  async function exec(data){
   const hash=e.keccak256(e.AbiCoder.defaultAbiCoder().encode(['uint256','address','address','uint8','uint256','bytes32'],[31337,wallet.target,game.target,0,0,e.keccak256(data)]));
   return wallet.execute(game.target,0,session.address,expiry,auth,data,await session.signMessage(e.getBytes(hash)));
  }
  const action=async identity=>{
   const enc=await fhevm.createEncryptedInput(game.target,identity).add16(9).encrypt();
   return game.interface.encodeFunctionData('act',[0,[0,1,3,'0x04'],enc.handles,enc.inputProof]);
  };
  await expect(exec(game.interface.encodeFunctionData('act',[0,[0,4,0,'0x'],[],'0x']))).to.be.reverted;
  await expect(exec(await action(keeper.address))).to.be.reverted;
  const order=await action(wallet.target);
  await expect(bot.execute(order)).to.be.reverted;
  await exec(order);
  const pending=await game.pending(),dec=await fhevm.publicDecrypt([pending]);
  await game.publish(0,dec.clearValues[pending],dec.decryptionProof);
  await expect(exec(order)).to.be.reverted;
  expect(await read((await game.cells())[0][4],readers[0])).equal(1+(Number(dec.clearValues[pending])===1?8:0));
  await bot.execute(game.interface.encodeFunctionData('act',[1,[1,0,0,'0x'],[],'0x']));
  expect(await game.ended()).equal(true);await game.settle();await game.grant(2);
  expect(await read((await game.cells())[0][0],observer)).greaterThan(0);
 });
});
