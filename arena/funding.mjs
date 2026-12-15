// The treasury serializes funding. An approved match owns the allowance
// until its shield receipt is confirmed. Other matches should wait.
export function checkFundingTurn(owners,id){
 if(owners.some(owner=>owner!==id))throw Error('Waiting for another match shield approval');
}

// Retry only the read-only gas estimate of the exact approved wrap.
// A failed receipt, a different method or a submission error never enters here.
export async function estimateForLabel(provider,call,label,receipts,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 const approved=label.endsWith(':shield')&&receipts.some(r=>
  r.status===1&&r.label===label.slice(0,-7)+':approve');
 const delays=[1500,3000];
 for(let attempt=0;;attempt++){
  try{return await provider.estimateGas(call)}
  catch(error){
   if(!approved||error.code!=='CALL_EXCEPTION'||error.action!=='estimateGas'||attempt>=delays.length)throw error;
   await wait(delays[attempt]);
  }
 }
}
