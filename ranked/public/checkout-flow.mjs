// Application intent, not a wallet signature. One intent covers one exact quote.
export function quoteIdentity(q){
 const keys=['actor','chainId','roomId','revision','rulesetId','deploymentId','token','checkout','credits','gasWei','orderKey'];
 return JSON.stringify(keys.map(k=>[k,String(q[k]??'')]));
}
export class CheckoutFlow {
 constructor({load=()=>null,save=()=>{},now=Date.now,onState=()=>{}}={}){Object.assign(this,{load,save,now,onState});this.running=null;this.intent=null;this.state='idle';}
 setState(state){this.state=state;this.onState(state);}
 authorize(quote){
  if(this.running)throw Error('Checkout is in progress');
  if(!Number.isFinite(quote.expires)||quote.expires<=this.now())throw Error('Quote expired');
  if(!quote.actor||!quote.roomId||!quote.orderKey||!/^\d+$/.test(String(quote.credits))||!/^\d+$/.test(String(quote.gasWei)))throw Error('Invalid quote');
  this.intent={quote:{...quote},identity:quoteIdentity(quote)};this.setState('authorized');
 }
 cancel(){this.intent=null;this.setState('cancelled');}
 run(io){
  if(this.running)return this.running;
  this.running=this.execute(io).finally(()=>{this.running=null;});return this.running;
 }
 async execute(io){
  const intent=this.intent;if(!intent)throw Error('No checkout intent');
  const q=intent.quote,key=q.roomId;
  const assertCurrent=async()=>{
   if(this.intent!==intent)throw Error('Checkout cancelled');
   if(this.now()>=q.expires)throw Error('Quote expired');
   const current=await io.context();
   if(current.actor.toLowerCase()!==q.actor.toLowerCase()||current.chainId!==q.chainId)throw Error('Wallet or network changed');
   if(io.quote&&quoteIdentity(await io.quote())!==intent.identity)throw Error('Checkout quote changed');
  };
  try{
   const saved=this.load(key);
   if(saved){
    if(saved.identity!==intent.identity)throw Error('Existing payment requires recovery');
    this.setState('recovering');await io.submit(saved.hash);this.setState('submitted');return saved.hash;
   }
   await assertCurrent();
   if(!await io.authorized()){
    this.setState('token-authorization');await io.approve();await assertCurrent();
    if(!await io.authorized())throw Error('Token authorization not confirmed');
   }
   this.setState('payment');await assertCurrent();
   const hash=await io.pay();
   // Persist before the API call: a timeout must never cause a second payment.
   this.save(key,{hash,identity:intent.identity});this.setState('confirming');
   await io.submit(hash);this.setState('submitted');return hash;
  }catch(error){this.intent=null;this.setState(error.code===4001?'declined':'failed');throw error;}
 }
}
