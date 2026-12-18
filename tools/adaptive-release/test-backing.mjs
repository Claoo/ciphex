import assert from 'node:assert/strict';
export const TEST_BACKING='0x9216f67a276b4bf1d883c4ec24095c2bc53c2ef4';
export const MAX_TEST_MINT=1000n*10n**18n;
// Minting is opt-in and confined to this known mock token on Sepolia. Intent is
// pinned before actorJournal signs; resume uses the original exact amount.
export async function ensureTestBacking({config,backing,actor,required,token,state,save,transact}){
 required=BigInt(required);assert(required>=0n);let balance=await token.balanceOf(actor);
 if(balance>=required&&!state.testBackingMint)return {mintedWei:'0',balanceWei:String(balance)};
 assert(config.chainId===11155111&&config.mintTestBacking===true,'TEST_MINT_NOT_AUTHORIZED');
 assert(backing.toLowerCase()===TEST_BACKING,'TEST_MINT_WRONG_TOKEN');
 assert.equal(Number(await token.decimals()),18,'TEST_MINT_DECIMALS');
 let intent=state.testBackingMint;
 if(!intent){
  const amount=required-balance;assert(amount>0n&&amount<=MAX_TEST_MINT,'TEST_MINT_CAP');
  intent=state.testBackingMint={token:TEST_BACKING,recipient:actor.toLowerCase(),stakeWei:String(required),balanceBeforeWei:String(balance),amountWei:String(amount)};await save();
 }
 assert.equal(intent.token,TEST_BACKING);assert.equal(intent.recipient,actor.toLowerCase());assert.equal(BigInt(intent.stakeWei),required);
 const amount=BigInt(intent.amountWei);assert(amount>0n&&amount<=MAX_TEST_MINT,'TEST_MINT_CAP');
 assert.equal(amount,required-BigInt(intent.balanceBeforeWei),'TEST_MINT_NOT_EXACT_SHORTFALL');
 if(!state.transactions.mint)assert.equal(balance,BigInt(intent.balanceBeforeWei),'TEST_MINT_BALANCE_CHANGED_BEFORE_SIGNING');
 const tx=await token.mint.populateTransaction(actor,amount);assert.equal(tx.to.toLowerCase(),TEST_BACKING);assert(BigInt(tx.value??0n)===0n);
 const hash=await transact('mint',{...tx,value:0n});
 balance=await token.balanceOf(actor);assert(balance>=required,'TEST_MINT_BALANCE_NOT_FUNDED');
 return {mintedWei:String(amount),balanceWei:String(balance),hash};
}
