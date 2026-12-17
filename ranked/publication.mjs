import {ZeroHash} from 'ethers';

export class PublicationReadError extends Error {
 constructor(message){
  super(message);
  this.name='PublicationReadError';
 }
}

// Use one explicit head for both contract reads. A load-balanced RPC can
// otherwise serve the two "latest" calls from different blocks.
export async function publicationHandle(provider,game,receipt,step){
 const head=Number(await provider.send('eth_blockNumber',[]));
 if(head<receipt.block)throw new PublicationReadError('RPC head is behind act receipt');

 let actBlock=receipt.block;
 if(receipt.hash&&typeof provider.getTransactionReceipt==='function'){
  const live=await provider.getTransactionReceipt(receipt.hash);
  if(live?.status!==1||!Number.isInteger(live.blockNumber))
   throw new PublicationReadError('RPC has not served the committed act receipt');
  actBlock=live.blockNumber;
  if(head<actBlock)throw new PublicationReadError('RPC head is behind act receipt');
 }

 const [currentStep,currentHandle]=await Promise.all([
  game.step({blockTag:head}),
  game.pending({blockTag:head}),
 ]);
 if(currentStep>BigInt(step))
  throw Error('Publication step advanced outside the local journal');

 let actStep=currentStep,actHandle=currentHandle;
 if(head-actBlock<=64){
  try{
   [actStep,actHandle]=await Promise.all([
    game.step({blockTag:actBlock}),
    game.pending({blockTag:actBlock}),
   ]);
  }catch(err){
   if(err?.code!=='CALL_EXCEPTION')throw err;
  }
 }
 if(actStep!==BigInt(step)||actHandle===ZeroHash)
  throw new PublicationReadError('RPC has not served the committed act state');
 if(currentStep!==BigInt(step)||currentHandle!==actHandle)
  throw new PublicationReadError('RPC reads disagree about the pending result');
 return actHandle;
}
