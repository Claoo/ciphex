// Global process-wide FIFO queue for CPU/RAM-intensive Zama FHEVM operations
// (WASM client init, ZK input encryption, public KMS decryption, private reader decryption).
// Ensures at most ONE heavy FHE operation runs at a time across all concurrent matches
// and yields to the Node.js event loop between jobs/batches so HTTP health checks and API
// requests never starve on resource-constrained hosts (e.g. GCP e2-micro).

const isRelayerError=err=>err?.code==='RELAYER_REQUEST_FAILED'||/RELAYER_REQUEST_FAILED|!this\._state\.terminated/i.test(String(err?.message));

const pause=ms=>ms>0?new Promise(r=>setTimeout(r,ms).unref()):new Promise(r=>setImmediate(r));

export function createFheQueue({createClient,yieldMs=25,maxReaderClients=16}={}){
 let tail=Promise.resolve();
 let active=0,queued=0,completed=0;
 let sharedMaster=null;
 const readers=new Map();

 function enqueue(fn){
  queued++;
  const run=tail.then(async()=>{
   queued--;
   active++;
   await pause(yieldMs);
   try{
    return await fn();
   }finally{
    active--;
    completed++;
    await pause(yieldMs);
   }
  });
  tail=run.catch(()=>{});
  return run;
 }

 function resetMaster(){
  sharedMaster=null;
 }

 function resetReaders(keys){
  if(!keys){readers.clear();return;}
  for(const k of keys)readers.delete(k);
 }

 async function getMaster(){
  sharedMaster??=await createClient();
  return sharedMaster;
 }

 async function getReader(key){
  let client=readers.get(key);
  if(client){
   // Refresh LRU order
   readers.delete(key);
   readers.set(key,client);
   return client;
  }
  client=await createClient(key);
  readers.set(key,client);
  while(readers.size>maxReaderClients){
   const oldest=readers.keys().next().value;
   readers.delete(oldest);
  }
  return client;
 }

 async function publicDecrypt(handles){
  return enqueue(async()=>{
   try{
    const client=await getMaster();
    return await client.sdk.decryption.decryptPublicValues(handles);
   }catch(err){
    if(isRelayerError(err))resetMaster();
    throw err;
   }
  });
 }

 async function encrypt(params){
  return enqueue(async()=>{
   try{
    const client=await getMaster();
    return await client.sdk.encrypt(params);
   }catch(err){
    if(isRelayerError(err))resetMaster();
    throw err;
   }
  });
 }

 async function privateDecrypt(key,contractAddress,handles,batchSize=8){
  const unique=[...new Set(handles)];
  const out={};
  for(let k=0;k<unique.length;k+=batchSize){
   const chunk=unique.slice(k,k+batchSize);
   const partial=await enqueue(async()=>{
    try{
     const client=await getReader(key);
     return await client.sdk.decryption.decryptValues(
      chunk.map(encryptedValue=>({encryptedValue,contractAddress}))
     );
    }catch(err){
     if(isRelayerError(err))readers.delete(key);
     throw err;
    }
   });
   for(const h of chunk){
    if(partial[h]===undefined)throw Error('Missing decrypted handle '+h);
    out[h]=Number(partial[h]);
   }
  }
  return out;
 }

 function stats(){
  return {active,queued,completed};
 }

 return {enqueue,publicDecrypt,encrypt,privateDecrypt,resetMaster,resetReaders,stats,isRelayerError};
}
