const {ethers:e}=require('hardhat');
const {expect}=require('chai');
describe('adaptive release profile and admission boundaries',function(){
 let model,factory,signers,openings,profiles;
 async function deploy(name,libs={},args=[]){const f=await e.getContractFactory(name,{libraries:libs});const c=await f.deploy(...args);await c.waitForDeployment();return c;}
 before(async()=>{
  signers=await e.getSigners();openings=await import('../public/openings.mjs');profiles=await import('../public/profiles.mjs');
  const catalog=await deploy('TopologyCatalog');const board=await deploy('RankBoardV9Adaptive',{TopologyCatalog:catalog.target});
  const secrets=await deploy('RankSecretsV9');const links={RankBoardV9Adaptive:board.target,RankSecretsV9:secrets.target};
  const combat=await deploy('RankCombatV9Adaptive',links),settlement=await deploy('SettlementV9Adaptive',links),awards=await deploy('RankAwardsV9Adaptive',{RankSecretsV9:secrets.target}),entry=await deploy('RankEntry');
  model=await deploy('RankArenaV9Adaptive',{...links,RankCombatV9Adaptive:combat.target,SettlementV9Adaptive:settlement.target,RankAwardsV9Adaptive:awards.target,RankEntry:entry.target},[signers[0].address,signers[19].address]);
  factory=await deploy('GameFactoryV8',{},[model.target]);
 });
 it('all 21 profiles use the JS reserve, stake, entry and seeded map; permits 60 and refuses 61',async()=>{
  expect(await model.rulesetId()).equal(profiles.ADAPTIVE);
  for(let n=2;n<=8;n++)for(const rounds of profiles.modeRounds(n)){
   const c={version:9,rulesetId:profiles.ADAPTIVE,humans:1,npcs:n-1,rounds,seed:42},m=openings.boardFor(c),id=e.id('adaptive-'+n+'-'+rounds);
   expect(await model.initialReserveFor(n,rounds)).equal(BigInt(profiles.reserveFor(c)));
   await factory.createV8(id,[signers[2].address],0,signers.slice(3,3+n).map(s=>s.address),signers[1].address,Uint8Array.from(m.cells.flat(),v=>v+32),Uint8Array.from(m.homes),rounds,2);
   const game=model.attach(await factory.matches(id));
   expect(await game.stake()).equal(BigInt(openings.economyFor(c).stake*1e6));
   expect(await game.entryAmount()).equal(BigInt(openings.economyFor(c).entry*1e6));
  }
  await expect(model.initialReserveFor(8,61)).to.be.reverted;
 });
 it('rejects repeated coordinates and non-capital homes in catalog maps',async()=>{
  const c={version:9,humans:1,npcs:1,rounds:30,seed:42},m=openings.boardFor(c),coords=Uint8Array.from(m.cells.flat(),v=>v+32);
  const call=(id,p,h)=>factory.createV8(e.id(id),[signers[2].address],0,signers.slice(3,5).map(s=>s.address),signers[1].address,p,h,30,2);
  const bad=coords.slice();bad[0]=bad[2];bad[1]=bad[3];
  await expect(call('duplicate',bad,Uint8Array.from(m.homes))).to.be.reverted;
  await expect(call('bad-home',coords,Uint8Array.from([0,m.homes[1]]))).to.be.reverted;
 });
});
