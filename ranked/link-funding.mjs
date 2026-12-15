import {Interface,id} from 'ethers';
import {check} from './rooms.mjs';

const wrapper=new Interface(['function wrap(address,uint256)']);
export const gasPaymentTag=room=>id('cipheX Play by Link · '+room);
export const wrapPaymentData=(arena,amount)=>wrapper.encodeFunctionData('wrap',[arena,amount]);

export async function confirmedPayment(provider,hash,expected){
 check(typeof hash==='string'&&/^0x[0-9a-f]{64}$/i.test(hash),'Enter a valid Sepolia transaction hash.');
 const receipt=await provider.getTransactionReceipt(hash);
 if(!receipt)return null;
 check(receipt.status===1,'The payment reverted on Sepolia. You can try again.');
 if(await receipt.confirmations()<2)return null;
 const tx=await provider.getTransaction(hash);
 if(!tx||tx.blockHash!==receipt.blockHash)return null;
 check(tx.chainId===11155111n&&tx.from===expected.from&&tx.to===expected.to&&
  tx.value===expected.value&&tx.data.toLowerCase()===expected.data.toLowerCase(),
  'This transaction does not match the payment for this room.');
 return {hash:receipt.hash,block:receipt.blockNumber};
}
