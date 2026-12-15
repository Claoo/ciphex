const delays=[3000,6000,12000,24000];
const temporary=new Set(['NETWORK_ERROR','SERVER_ERROR','TIMEOUT','DECRYPTION_FAILED']);

function recoverable(error){
 return error?.name==='PublicationReadError'||temporary.has(error?.code)||
  error?.code==='CALL_EXCEPTION'&&(error.data==null||error.data==='0x')&&
   String(error.shortMessage??error.message).includes('missing revert data');
}

export function confirmedKmsRetry(){
 let pinned=null,attempts=0;
 return {
  classify({error,stage,step,order,receipt,published}){
   if(stage!=='kms'||!Number.isInteger(step)||!order||![1,2,3].includes(order.kind)||published||!recoverable(error))return null;
   if(receipt?.status!==1||!receipt.hash||!Number.isInteger(receipt.block))return {delay:null,reason:'The original act receipt is missing'};
   if(pinned&&(step!==pinned.step||receipt.hash!==pinned.hash||receipt.block!==pinned.block))return {delay:null,reason:'The original act receipt changed'};
   pinned??={step,hash:receipt.hash,block:receipt.block};
   const delay=delays[attempts++];
   return delay?{delay}: {delay:null,reason:'Public proof or RPC unavailable after four retries'};
  },
  actReceipt(step,receipt){
   if(pinned&&(pinned.step!==step||receipt?.hash!==pinned.hash||receipt?.status!==1||receipt?.block!==pinned.block))
    throw Error('Order retry state mismatch');
   return receipt?.status===1?receipt:null;
  },
  reset(){pinned=null;attempts=0;},
 };
}
