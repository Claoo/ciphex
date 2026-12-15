const {ethers:e,fhevm}=require("hardhat");
const {FhevmType}=require("@fhevm/hardhat-plugin");
const {expect}=require("chai");

describe("cipheX Ranked v5 discovery and settlement",function(){
 let arena,factory,token,m,players,readers,observer,keeper;
 const deploy=async(name,libraries={},...args)=>{
  const c=await (await e.getContractFactory(name,{libraries})).deploy(...args);
  await c.waitForDeployment();return c;
 };
 before(async function(){
  const {boardFor}=await import('../public/openings.mjs');
  const accounts=await e.getSigners();
  [keeper,observer]=accounts;
  players=accounts.slice(2,5);
  readers=accounts.slice(5,8);
  m=boardFor({version:5,humans:3,npcs:0,rounds:15,seed:42});
  const board=await deploy("RankBoard"),puzzle=await deploy("RankSecrets");
  const common={RankBoard:board.target};
  const combat=await deploy("RankCombat",{...common,RankSecrets:puzzle.target});
  const settlement=await deploy("Settlement",common);
  const awards=await deploy("RankAwards");
  token=await deploy("PrizeTokenMock");
  arena=await deploy("RetreatArenaFixture",{...common,RankCombat:combat.target,
   Settlement:settlement.target,RankAwards:awards.target},keeper.address,token.target);
  factory=await deploy("GameFactory",{},arena.target);
 });
 async function game(id){
  const {seedPlan}=await import('../public/openings.mjs');
  await factory.create(e.id(id),players.map(a=>a.address),readers.map(a=>a.address),observer.address,
   Uint8Array.from(m.cells.flat(),v=>v+32),Uint8Array.from(m.homes),15);
  const instance=arena.attach(await factory.matches(e.id(id)));
  await token.fund(instance.target,await instance.stake());
  for(const {size} of seedPlan(m))await instance.seed(size);
  await instance.open((await fhevm.publicDecrypt([await instance.backing()])).decryptionProof);
  return instance;
 }
 async function act(g,seat,kind,target=0,sources='0x',amount=0){
  const controller=await e.getContractAt("GameAccount",await g.accounts(seat));
  const user=players[seat],expiry=(await e.provider.getBlock('latest')).timestamp+3600,epoch=await controller.epoch();
  const types={Play:[['game','address'],['seat','uint8'],['session','address'],['expiry','uint256'],['epoch','uint256']].map(([name,type])=>({name,type}))};
  const auth=await user.signTypedData({name:'HexOrion Ranked',version:'1',chainId:31337,verifyingContract:controller.target},
   types,{game:g.target,seat,session:user.address,expiry,epoch});
  const encrypted=kind?await fhevm.createEncryptedInput(g.target,controller.target).add16(amount).encrypt():{handles:[],inputProof:'0x'};
  const step=await g.step(),data=g.interface.encodeFunctionData('act',[step,[seat,kind,target,sources],encrypted.handles,encrypted.inputProof]);
  const hash=e.keccak256(e.AbiCoder.defaultAbiCoder().encode(['uint256','address','address','uint8','uint256','bytes32'],
   [31337,controller.target,g.target,seat,epoch,e.keccak256(data)]));
  await controller.execute(g.target,seat,user.address,expiry,auth,data,await user.signMessage(e.getBytes(hash)));
  if(kind===0)return;
  const pending=await g.pending(),result=await fhevm.publicDecrypt([pending]);
  expect(await g.ended()).equal(false);
  expect(await g.winner()).equal(3n);
  const value=result.clearValues[pending];
  await g.publish(step,value,result.decryptionProof);
  return Number(value);
 }
 async function attack(g,seat,target,mask,troops=0){
  let turn=Number(await g.slot())%3;
  while(turn!==seat){
   await act(g,turn,0);
   turn=Number(await g.slot())%3;
  }
  const owners=await g.board();
  const source=m.links[target].find(cell=>cell>=0&&owners[cell]===BigInt(seat));
  await g.setTarget(source,target,mask,troops);
  return act(g,seat,1,target,e.hexlify(Uint8Array.of(source)),8);
 }
 async function known(g,seat){
  const [,mask]=await g.stateOf(seat);
  return Number(await fhevm.userDecryptEuint(FhevmType.euint32,mask,g.target,readers[seat]));
 }
 const targets=seat=>m.links[m.homes[seat]].filter(target=>target>=0&&m.initial[target]===m.n);
 const frontier=(first,second)=>m.links[first].find(target=>target>=0&&target!==second&&m.initial[target]===m.n);

 it("converts a newly captured physical duplicate once and preserves the original XKey fragment",async function(){
  const g=await game('duplicates');
  const [a,b]=targets(0),c=frontier(a,b);
  expect(await attack(g,0,a,1)).equal(3);
  expect(await known(g,0)).equal(1);
  expect(await attack(g,0,b,1,8)).equal(1);
  expect(await known(g,0)).equal(1);
  expect(await attack(g,0,b,1)).equal(3);
  expect(await known(g,0)).equal(1025);
  expect(await attack(g,0,b,1)).equal(3);
  expect(await known(g,0)).equal(1025);
  expect(await attack(g,0,c,1|2048)).equal(3);
  expect(await known(g,0)).equal(7169);
  expect(await g.ended()).equal(false);
 });

 it("requires both a valid X and a complete code, then pays a non-winner who completed a code from a duplicate",async function(){
  const g=await game('winner');
  const [a,b]=targets(0),c=frontier(a,b),[retreat]=targets(1);
  await g.setPuzzle(0,1023|3072,1,0x123456);
  await g.setPuzzle(1,1|3072,0,0);
  expect(await attack(g,1,retreat,1)).equal(3);
  expect(await known(g,1)).equal(7169);
  expect(await attack(g,0,a,1)).equal(3);
  expect(await known(g,0)).equal(8191);
  expect(await g.ended()).equal(false);
  await g.setPuzzle(0,1023|3072,0,0x123456);
  expect(await attack(g,0,b,0)).equal(3);
  expect(await known(g,0)).equal(4095);
  expect(await g.ended()).equal(false);
  expect(await attack(g,0,c,1)).equal(7);
  expect(await known(g,0)).equal(8191);
  expect(await g.ended()).equal(true);
  expect(await g.winner()).equal(0n);
  const events=[];
  for(let seat=0;seat<3;seat++){
   const receipt=await (await g.settle()).wait();
   events.push(receipt.logs.map(l=>g.interface.parseLog(l)).find(l=>l?.name==='SeatAward').args);
  }
  expect(events[0].prize).equal(45000000n);
  expect(events[1].prize).equal(0n);
  expect(events[1].recipient).equal(players[1].address);
  expect(await fhevm.userDecryptEuint(FhevmType.euint64,events[1].amount,g.target,observer)).equal(10000000n);
  expect(await fhevm.userDecryptEuint(FhevmType.euint64,events[2].amount,g.target,observer)).equal(0n);
  await g.settle();
  await expect(g.settle()).to.be.reverted;
 });
});
