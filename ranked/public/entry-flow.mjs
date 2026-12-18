// One explicit Create/Join & Pay intent, separate from game-session validation.
// Persist each wallet transaction before waiting; never repeat a submitted step.
// Old clients must not consume this richer recovery ledger after a rollback.
export const entryKey=id=>'ranked.entryIntent.v2.'+id;
export const entryConfig=c=>JSON.stringify([c.rulesetId??null,c.humans,c.npcs,c.rounds,c.funding]);
export function readEntry(storage,id){try{return JSON.parse(storage.getItem(entryKey(id)));}catch{return null;}}
export function entryIdentity(x){return JSON.stringify(['id','actor','token','backing','credits','source','configKey'].map(k=>String(x[k]??'').toLowerCase()));}
export function authorizeEntry(storage,quote){
 if(!quote.id||!quote.actor||!quote.token||!/^\d+$/.test(quote.credits)||BigInt(quote.credits)<=0n||!['credits','backing'].includes(quote.source))throw Error('Invalid entry payment');
 if(quote.source==='backing'&&!quote.backing)throw Error('Entry payment token unavailable');
 const old=readEntry(storage,quote.id),identity=entryIdentity(quote);
 if(old?.identity&&old.identity!==identity&&(old.pending||old.wrapped||old.depositHash))throw Error('Recover the existing entry payment before changing its terms.');
 const intent=old?.identity===identity?{...old,paused:false}:{...quote,identity,paused:false,wrapped:false,pending:null,depositHash:null};
 storage.setItem(entryKey(quote.id),JSON.stringify(intent));return intent;
}
const running=new WeakMap();
export function payEntry(storage,id,io){
 let jobs=running.get(storage);if(!jobs){jobs=new Map();running.set(storage,jobs);}
 if(jobs.has(id))return jobs.get(id);
 const job=executeEntry(storage,id,io).finally(()=>jobs.delete(id));jobs.set(id,job);return job;
}
async function executeEntry(storage,id,io){
 const intent=readEntry(storage,id);if(!intent||intent.paused)return;
 const save=()=>storage.setItem(entryKey(id),JSON.stringify(intent));
 const check=async()=>{
  const c=await io.context();
  if(c.paid){intent.complete=true;save();return false;}
  if(c.closed)throw Error('Entry payments are closed.');
  if(c.chainId!==11155111||c.actor?.toLowerCase()!==intent.actor.toLowerCase())throw Error('The active wallet or network changed.');
  if(c.id!==id||c.configKey!==intent.configKey||c.token?.toLowerCase()!==intent.token.toLowerCase()||String(c.credits)!==intent.credits||
     intent.source==='backing'&&c.backing?.toLowerCase()!==intent.backing.toLowerCase())throw Error('Entry payment terms changed. Review before continuing.');
  return true;
 };
 const settle=async()=>{
  const pending=intent.pending;if(!pending)return;
  io.onState('Confirming '+pending.action);
  const result=await io.check(pending);
  if(result==null)throw Object.assign(Error('Transaction pending. Checkout will resume after confirmation.'),{pending:true});
  if(!result){intent.pending=null;save();throw Error('Transaction failed. Resume checkout to retry the failed step.');}
  if(pending.action==='shield')intent.wrapped=true;
  intent.pending=null;save();
 };
 const send=async action=>{
  if(!await check())return false;
  io.onState(action==='approve'?'Authorize the exact entry amount':action==='shield'?'Prepare game credits':'Pay your entry');
  await io.send(action,tx=>{intent.pending=tx;save();});
  await settle();return true;
 };
 try{
  if(!await check())return;
  if(intent.depositHash){
   if(await io.depositStatus(intent.depositHash)===false){intent.depositHash=null;save();throw Error('Entry transaction failed. Resume checkout to retry.');}
   io.onState('Entry submitted · waiting for verification');return;
  }
  await settle();
  if(intent.source==='backing'&&!intent.wrapped){
   if(BigInt(await io.balance())<BigInt(intent.credits)*10n**12n)throw Error('Not enough ZAMAMock for your entry. Your checkout is saved.');
   if(BigInt(await io.allowance())<BigInt(intent.credits)*10n**12n)if(!await send('approve'))return;
   if(!await send('shield'))return;
  }
  if(!await check())return;
  io.onState('Confirm your entry in MetaMask');
  await io.deposit(hash=>{intent.depositHash=hash;save();});
  io.onState('Entry submitted · waiting for verification');
 }catch(error){
  // Pending transactions are recoverable without a second payment or authorization.
  // A declined/failed wallet prompt requires an explicit Resume checkout click.
  intent.paused=!error.pending;save();throw error;
 }
}
