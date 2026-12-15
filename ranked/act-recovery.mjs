import {ZeroHash} from 'ethers';
import {PublicationReadError} from './publication.mjs';

export async function verifyActRetry(provider,game,frame){
 const head=Number(await provider.send('eth_blockNumber',[]));
 const options={blockTag:head};
 const [step,slot,pending,ready,ended]=await Promise.all([
  game.step(options),game.slot(options),game.pending(options),game.ready(options),game.ended(options),
 ]);
 if(step<BigInt(frame.step))throw new PublicationReadError('RPC head is behind the committed frame');
 if(step!==BigInt(frame.step)||slot!==BigInt(frame.slot)||pending!==ZeroHash||!ready||ended)
  throw Error('Order retry state mismatch');
}
