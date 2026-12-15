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

 const [actStep,actHandle,currentStep,currentHandle]=await Promise.all([
  game.step({blockTag:receipt.block}),
  game.pending({blockTag:receipt.block}),
  game.step({blockTag:head}),
  game.pending({blockTag:head}),
 ]);
 if(actStep!==BigInt(step)||actHandle===ZeroHash)
  throw new PublicationReadError('RPC has not served the committed act state');
 if(currentStep>BigInt(step))
  throw Error('Publication step advanced outside the local journal');
 if(currentStep!==BigInt(step)||currentHandle!==actHandle)
  throw new PublicationReadError('RPC reads disagree about the pending result');
 return actHandle;
}
