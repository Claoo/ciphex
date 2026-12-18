import test from 'node:test';
import assert from 'node:assert/strict';
import {authorizeEntry,readEntry,payEntry} from './public/entry-flow.mjs';

function fixture(source='backing'){
 const records=new Map(),storage={getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)};
 const quote={id:'match-a',actor:'0xAA',token:'0xBB',backing:'0xCC',credits:'32500000',source,configKey:'adaptive-35'};
 const context={...quote,chainId:11155111,closed:false,paid:false},sent=[];let allowance=0n,fail=null,status=true;
 const io={context:async()=>context,onState:()=>{},balance:async()=>10n**24n,allowance:async()=>allowance,
  send:async(action,onPending)=>{if(fail===action)throw Object.assign(Error('Wallet declined'),{code:4001});sent.push(action);onPending({action,hash:'tx-'+action});if(action==='approve')allowance=BigInt(quote.credits)*10n**12n;},
  check:async()=>status,depositStatus:async()=>status,
  deposit:async onSent=>{if(fail==='deposit')throw Object.assign(Error('Wallet declined'),{code:4001});sent.push('deposit');onSent('tx-deposit');},
 };
 authorizeEntry(storage,quote);
 return {storage,quote,context,io,sent,fail:value=>fail=value,status:value=>status=value};
}
test('one accepted entry chains exact approval, wrap and deposit, without a second UI authorization',async()=>{
 const f=fixture();await Promise.all([payEntry(f.storage,f.quote.id,f.io),payEntry(f.storage,f.quote.id,f.io)]);
 assert.deepEqual(f.sent,['approve','shield','deposit']);assert.equal(readEntry(f.storage,f.quote.id).depositHash,'tx-deposit');
 await payEntry(f.storage,f.quote.id,f.io);assert.equal(f.sent.length,3);
});
test('existing credits skip approval/wrap; completed seats never pay again',async()=>{
 const f=fixture('credits');await payEntry(f.storage,f.quote.id,f.io);assert.deepEqual(f.sent,['deposit']);
 f.context.paid=true;await payEntry(f.storage,f.quote.id,f.io);assert.equal(readEntry(f.storage,f.quote.id).complete,true);assert.equal(f.sent.length,1);
});
test('declining after wrap pauses and explicit resume sends only the missing deposit',async()=>{
 const f=fixture();f.fail('deposit');await assert.rejects(payEntry(f.storage,f.quote.id,f.io),/declined/);
 assert.equal(readEntry(f.storage,f.quote.id).paused,true);assert.equal(readEntry(f.storage,f.quote.id).wrapped,true);
 await payEntry(f.storage,f.quote.id,f.io);assert.deepEqual(f.sent,['approve','shield']);
 f.fail(null);authorizeEntry(f.storage,f.quote);await payEntry(f.storage,f.quote.id,f.io);assert.deepEqual(f.sent,['approve','shield','deposit']);
});
test('pending wrapper transaction survives reload; recovery never wraps twice',async()=>{
 const f=fixture();const check=f.io.check;f.io.check=async tx=>tx.action==='shield'?null:check(tx);
 await assert.rejects(payEntry(f.storage,f.quote.id,f.io),/pending/);assert.equal(readEntry(f.storage,f.quote.id).pending.action,'shield');
 assert.equal(readEntry(f.storage,f.quote.id).paused,false);f.io.check=check;
 await payEntry(f.storage,f.quote.id,f.io);assert.deepEqual(f.sent,['approve','shield','deposit']);
});
test('changed wallet, network, token, amount, rules or closed window stop before spending',async()=>{
 for(const change of [{actor:'0xDD'},{chainId:1},{token:'0xDD'},{credits:'33000000'},{configKey:'adaptive-50'},{closed:true}]){
  const f=fixture();Object.assign(f.context,change);await assert.rejects(payEntry(f.storage,f.quote.id,f.io));assert.deepEqual(f.sent,[]);
 }
});
test('a failed deposit can be retried explicitly without rewrapping; expiry of the old gas quote does not discard entry intent',async()=>{
 const f=fixture();f.quote.expires=1;authorizeEntry(f.storage,f.quote);await payEntry(f.storage,f.quote.id,f.io);
 f.status(false);await assert.rejects(payEntry(f.storage,f.quote.id,f.io),/failed/);assert.equal(readEntry(f.storage,f.quote.id).depositHash,null);
 f.status(true);authorizeEntry(f.storage,f.quote);await payEntry(f.storage,f.quote.id,f.io);assert.deepEqual(f.sent,['approve','shield','deposit','deposit']);
});
test('a wrapped or pending payment cannot be reassigned to a new source, amount or actor',async()=>{
 const f=fixture();f.fail('deposit');await assert.rejects(payEntry(f.storage,f.quote.id,f.io));
 for(const change of [{source:'credits'},{actor:'0xDD'},{credits:'34000000'}])assert.throws(()=>authorizeEntry(f.storage,{...f.quote,...change}),/Recover/);
});
