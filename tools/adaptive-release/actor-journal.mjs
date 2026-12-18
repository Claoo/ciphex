import assert from 'node:assert/strict';
// State holds private signed bytes. Caller persists with mode0600 before send.
export function actorJournal({provider,actor,state,save,e,caps}){
 return async function transact(label,tx){
  let saved=state.transactions[label];
  if(!saved){
   const pending=await provider.getTransactionCount(actor.address,'pending'),latest=await provider.getTransactionCount(actor.address,'latest');assert.equal(pending,latest,'ACTOR_PENDING');
   const previous=Object.values(state.transactions).at(-1);if(previous)assert.equal(pending,e.Transaction.from(previous.raw).nonce+1,'ACTOR_NONCE_DRIFT');
   const fees=await provider.getFeeData(),gasLimit=((await provider.estimateGas({...tx,from:actor.address}))*125n+99n)/100n;
   const maxFeePerGas=fees.maxFeePerGas??fees.gasPrice,maxPriorityFeePerGas=fees.maxPriorityFeePerGas??0n,cost=gasLimit*maxFeePerGas,value=BigInt(tx.value??0n);
   assert(cost<=caps.gasFeePerTransaction&&value<=(label==='checkout'?caps.paymentValue:0n),'ACTOR_TRANSACTION_CAP');
   assert(Object.values(state.transactions).reduce((n,t)=>n+BigInt(t.maximumWei),0n)+cost+value<=caps.totalCommitted,'ACTOR_TOTAL_CAP');
   assert(await provider.getBalance(actor.address)>=cost+value+caps.actorReserve,'ACTOR_RESERVE');
   const raw=await actor.signTransaction({...tx,nonce:pending,chainId:11155111,type:2,gasLimit,maxFeePerGas,maxPriorityFeePerGas});
   saved=state.transactions[label]={raw,hash:e.keccak256(raw),maximumWei:String(cost+value)};await save();
  }
  const signed=e.Transaction.from(saved.raw),cost=signed.gasLimit*(signed.maxFeePerGas??signed.gasPrice);
  assert.equal(e.keccak256(saved.raw),saved.hash);assert.equal(signed.hash,saved.hash);assert.equal(signed.chainId,11155111n);assert.equal(signed.from.toLowerCase(),actor.address.toLowerCase());
  assert.equal(signed.to.toLowerCase(),tx.to.toLowerCase());assert.equal(signed.data,tx.data);assert.equal(signed.value,BigInt(tx.value??0n));assert.equal(BigInt(saved.maximumWei),cost+signed.value);
  assert(cost<=caps.gasFeePerTransaction&&signed.value<=(label==='checkout'?caps.paymentValue:0n),'ACTOR_TRANSACTION_CAP');
  assert(Object.values(state.transactions).reduce((n,t)=>n+BigInt(t.maximumWei),0n)<=caps.totalCommitted,'ACTOR_TOTAL_CAP');
  let receipt=await provider.getTransactionReceipt(saved.hash);
  if(!receipt){assert(await provider.getBalance(actor.address)>=cost+signed.value+caps.actorReserve,'ACTOR_RESERVE');if(!await provider.getTransaction(saved.hash))await provider.broadcastTransaction(saved.raw);receipt=await provider.waitForTransaction(saved.hash,1,180000);}
  assert(receipt?.status===1,'ACTOR_TX_PENDING_OR_REVERTED');assert.equal(receipt.from.toLowerCase(),actor.address.toLowerCase());saved.confirmed=true;await save();return saved.hash;
 };
}
