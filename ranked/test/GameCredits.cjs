const {ethers:e,fhevm}=require("hardhat");
const {FhevmType}=require("@fhevm/hardhat-plugin");
const {expect}=require("chai");

describe("Game Credits",function(){
 it("shields a paid seat's worth of backing 1:1 into the player's confidential balance",async function(){
  const [issuer,player]=await e.getSigners();
  const backing=await e.deployContract("TestBackingToken",[18]);
  const wrapper=await e.deployContract("ShieldUnshieldProbe",[backing.target]);
  const credits=32500000n,amount=credits*10n**12n;
  expect(await wrapper.rate()).equal(10n**12n);
  expect(await wrapper.underlying()).equal(backing.target);
  await backing.connect(issuer).mint(player.address,amount);
  await expect(wrapper.connect(player).wrap(player.address,amount)).to.be.reverted;
  await backing.connect(player).approve(wrapper.target,amount);
  const receipt=await (await wrapper.connect(player).wrap(player.address,amount)).wait();
  const transfer=receipt.logs.filter(l=>l.address===wrapper.target)
   .map(l=>wrapper.interface.parseLog(l)).find(l=>l?.name==='ConfidentialTransfer');
  expect(transfer.args.from).equal(e.ZeroAddress);
  expect(transfer.args.to).equal(player.address);
  expect(await backing.balanceOf(player.address)).equal(0n);
  expect(await backing.balanceOf(wrapper.target)).equal(amount);
  expect(await backing.allowance(player.address,wrapper.target)).equal(0n);
  const confidential=await wrapper.confidentialBalanceOf(player.address);
  expect(await fhevm.userDecryptEuint(FhevmType.euint64,confidential,wrapper.target,player)).equal(credits);
 });
});
