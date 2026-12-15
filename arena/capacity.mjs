import {parseEther} from 'ethers';

export const slots=5;
export const cap=parseEther(process.env.CIPHEX_MAX_GAS_ETH??'0.005');
export const fees=rows=>rows.reduce((v,r)=>v+BigInt(r.costWei),0n);
export const projection=(rows,id)=>rows.filter(r=>r.label.startsWith(id+':'))
  .map(r=>({...r,label:r.label.slice(id.length+1)}));
export function gasBudget(entries,rows){
 return cap+entries.reduce((total,entry)=>total+(entry.prepaidGas?
  (entry.completed||entry.retired?fees(projection(rows,entry.id)):BigInt(entry.gasWei)):0n),0n);
}

export function capacity(entries,rows){
 const unsettled=entries.filter(e=>!e.completed);
 // Retired Ranked contracts cannot be cancelled. Their pool stays locked,
 // but their workers will never sign another order or reserve a nonce.
 const held=unsettled.reduce((a,e)=>a+e.rankedStake,0);
 const funded=new Set(rows.filter(r=>r.status===1&&r.label.endsWith(':shield')).map(r=>r.label.split(':')[0]));
 const fundedStake=unsettled.reduce((a,e)=>a+(funded.has(e.id)?e.rankedStake:0),0);
 const active=unsettled.filter(e=>!e.retired);
 const reserved=active.reduce((a,e)=>a+BigInt(e.gasWei)-fees(projection(rows,e.id)),0n);
 const available=gasBudget(entries,rows)-fees(rows);
 const free=slots-active.length;
 if(free<0||reserved<0n||reserved>available)throw Error('Invalid pool reservations');
 return {free,held,fundedStake,share:free?(available-reserved)/BigInt(free):0n};
}
export function guardFor(entries){
 return ({label,cost,nonce,receipts,estimate})=>{
   // A stale RPC can estimate a call to a just-deployed board as an empty account.
   if(label.endsWith(':create')&&estimate<100000n)throw Error('Waiting for arena deployment');
   const last=receipts.at(-1);
   if(last&&nonce!==last.preflight.nonce+1)throw Error('Pending nonce not synchronized');
   if(receipts.some(r=>r.label===label))throw Error('Reverted receipt. Review required');
   const job=entries.find(e=>label.startsWith(e.id+':'));
   if(!job||job.retired||fees(projection(receipts,job.id))+cost>BigInt(job.gasWei))throw Error('Match gas budget limit');
 };
}
export function serialQueue(){
 let tail=Promise.resolve();
 return task=>{
   const result=tail.then(task);
   tail=result.catch(()=>{});
   return result;
 };
}
export function outstanding(rows){
 const funded=new Set(rows.filter(r=>r.status===1&&r.label.endsWith(':shield')).map(r=>r.label.split(':')[0]));
 return rows.filter(r=>r.status===1&&r.label.endsWith(':approve')).map(r=>r.label.split(':')[0]).filter(id=>!funded.has(id));
}
