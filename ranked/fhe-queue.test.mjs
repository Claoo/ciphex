import test from 'node:test';
import assert from 'node:assert/strict';
import {createFheQueue} from './fhe-queue.mjs';

test('global FHE queue serializes concurrent encrypt/decrypt work strictly one at a time in FIFO order',async()=>{
 let running=0,maxRunning=0,clientInits=0;
 const order=[];
 const q=createFheQueue({
  yieldMs:0,
  createClient:async(key)=>{
   clientInits++;
   return {
    key,
    sdk:{
     encrypt:async({id})=>{
      running++;maxRunning=Math.max(maxRunning,running);
      order.push('start:enc:'+id);
      await new Promise(r=>setTimeout(r,15));
      order.push('end:enc:'+id);
      running--;
      return {encryptedValues:['0x1'],inputProof:'0x2'};
     },
     decryption:{
      decryptPublicValues:async(handles)=>{
       running++;maxRunning=Math.max(maxRunning,running);
       order.push('start:pub:'+handles[0]);
       await new Promise(r=>setTimeout(r,15));
       order.push('end:pub:'+handles[0]);
       running--;
       return {clearValues:{[handles[0]]:1n},decryptionProof:'0x'};
      },
      decryptValues:async(items)=>{
       running++;maxRunning=Math.max(maxRunning,running);
       order.push('start:priv:'+items[0].encryptedValue);
       await new Promise(r=>setTimeout(r,15));
       order.push('end:priv:'+items[0].encryptedValue);
       running--;
       return Object.fromEntries(items.map(x=>[x.encryptedValue,7n]));
      },
     },
    },
   };
  },
 });

 const jobs=[
  q.encrypt({id:'g1'}),
  q.publicDecrypt(['h1']),
  q.privateDecrypt('k1','0xmatch',['p1']),
  q.encrypt({id:'g2'}),
 ];
 assert.ok(q.stats().queued+q.stats().active>=3);
 const results=await Promise.all(jobs);
 assert.equal(maxRunning,1,'Never run two FHE tasks concurrently');
 assert.deepEqual(order,[
  'start:enc:g1','end:enc:g1',
  'start:pub:h1','end:pub:h1',
  'start:priv:p1','end:priv:p1',
  'start:enc:g2','end:enc:g2',
 ]);
 assert.equal(results[2].p1,7);
 // Shared master client was initialized only once across g1, h1, g2; plus 1 reader client for k1 = 2 total
 assert.equal(clientInits,2);
 assert.deepEqual(q.stats(),{active:0,queued:0,completed:4});
});

test('global FHE queue recovers from relayer failure without stalling subsequent matches and evicts old readers',async()=>{
 let failOnce=true,masterInits=0,readerInits=0;
 const q=createFheQueue({
  yieldMs:0,
  maxReaderClients:2,
  createClient:async(key)=>{
   if(!key){
    masterInits++;
    return {
     sdk:{
      decryption:{
       decryptPublicValues:async(handles)=>{
        if(failOnce){
         failOnce=false;
         const err=new Error('Assertion failed: !this._state.terminated');
         err.code='RELAYER_REQUEST_FAILED';
         throw err;
        }
        return {clearValues:{[handles[0]]:42n},decryptionProof:'0x'};
       },
      },
     },
    };
   }
   readerInits++;
   return {
    sdk:{
     decryption:{
      decryptValues:async(items)=>Object.fromEntries(items.map(x=>[x.encryptedValue,3n])),
     },
    },
   };
  },
 });

 const [r1,r2]=await Promise.allSettled([q.publicDecrypt(['a']),q.publicDecrypt(['b'])]);
 assert.equal(r1.status,'rejected');
 assert.equal(r2.status,'fulfilled');
 assert.equal(r2.value.clearValues.b,42n);
 assert.equal(masterInits,2,'Master client must reset after RELAYER_REQUEST_FAILED');

 // LRU reader eviction (maxReaderClients = 2)
 await q.privateDecrypt('k1','0xm',['x']);
 await q.privateDecrypt('k2','0xm',['x']);
 await q.privateDecrypt('k3','0xm',['x']); // evicts k1
 await q.privateDecrypt('k1','0xm',['x']); // must re-init k1
 assert.equal(readerInits,4);
});
