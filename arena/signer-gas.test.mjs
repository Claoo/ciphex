import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {registerHooks} from 'node:module';
import {Wallet,Transaction,keccak256} from 'ethers';
import {guardFor} from './capacity.mjs';

test('real signerQueue follows the wallet balance and preserves journals and concurrent nonce reservations',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'ciphex-gas-test-')),key=join(dir,'test-key');
 const wallet=Wallet.createRandom(),prior=process.env.SOLO_KEEPER_FILE;
 await writeFile(key,wallet.privateKey,{mode:0o600});process.env.SOLO_KEEPER_FILE=key;
 // FHE is unrelated to signer funding. Fail if invoked, while testing the real
 // chain module, filesystem journal and ethers signing with an offline provider.
 const unused='const fail=()=>{throw Error("FHE is not part of this offline signer test")};export const createConfig=fail,memoryStorage=fail,ZamaSDK=fail,EthersProvider=fail,sepolia={},node=fail;';
 const hooks=registerHooks({resolve(specifier,context,next){return specifier.startsWith('@zama-fhe/sdk')?{url:'data:text/javascript,'+encodeURIComponent(unused),shortCircuit:true}:next(specifier,context);}});
 let signerQueue;
 try{({signerQueue}=await import('./chain.mjs?gas-policy-test'));}
 finally{hooks.deregister();if(prior===undefined)delete process.env.SOLO_KEEPER_FILE;else process.env.SOLO_KEEPER_FILE=prior;}
 const id='ranked-81f480ebfdd4433810aa7d99',target=Wallet.createRandom().address;
 const receipt=(tx,fee)=>({hash:tx.hash,from:wallet.address,status:1,blockNumber:12360069+tx.nonce,gasUsed:4_000_000n,fee,contractAddress:null});
 try{
  await t.test('act 41 passes the old tiny quote, a spent global cap and later resumes after an actual refill',async()=>{
   await writeFile(join(dir,'transactions.json'),JSON.stringify({pending:null,receipts:[
    {label:'old-match:settle',status:1,costWei:'6000000000000000',preflight:{nonce:39}},
    {label:id+':publish 40',status:1,costWei:'19900000000',preflight:{nonce:40}}
   ]}));
   let balance=10n**18n,nonce=41;const sent=new Map();
   const provider={send:async method=>method==='eth_chainId'?'0xaa36a7':'0x'+nonce.toString(16),
    estimateGas:async()=>4_000_000n,getFeeData:async()=>({gasPrice:3500n,maxFeePerGas:7001n,maxPriorityFeePerGas:1n}),getBalance:async()=>balance,
    broadcastTransaction:async raw=>{const tx=Transaction.from(raw);assert.equal(tx.from,wallet.address);assert.equal(tx.nonce,nonce++);sent.set(tx.hash,tx);balance-=14_000_000_000n;return {hash:keccak256(raw)};},
    getTransactionReceipt:async hash=>receipt(sent.get(hash),14_000_000_000n)};
   const job={id,gasWei:'33182400000'},ledger=await signerQueue(provider,{evidence:dir,budget:null,guard:guardFor([job]),window:2});
   const result=await ledger.send(id+':act 41',{to:target,data:'0x'});
   assert.equal(result.status,1);assert.equal(sent.size,1);assert.equal(result.preflight.maxCostWei,'35005000000');
   await ledger.send(id+':act 41',{to:target,data:'0x'});assert.equal(sent.size,1,'Confirmed act must never be resubmitted');
   balance=1n;
   await assert.rejects(ledger.send(id+':act 42',{to:target,data:'0x'}),{code:'SPONSOR_GAS_FUNDS'});
   assert.equal(sent.size,1);assert.equal(JSON.parse(await readFile(join(dir,'transactions.json'),'utf8')).pending,null);
   balance=10n**18n;
   const resumed=await ledger.send(id+':act 42',{to:target,data:'0x'});
   assert.equal(resumed.preflight.nonce,42);assert.equal(sent.size,2);assert.equal(job.gasWei,'33182400000');
  });
  await t.test('two matches reserve the sum of signed maximum fees before assigning the next nonce',async()=>{
   await writeFile(join(dir,'transactions.json'),JSON.stringify({receipts:[],pending:null}));
   const jobs=[{id:'one',gasWei:'1'},{id:'two',gasWei:'1'}],sent=[];
   let balance=150n,release,waitingResolve,secondResolve,firstSettled=false;
   const waiting=new Promise(resolve=>waitingResolve=resolve),secondBroadcast=new Promise(resolve=>secondResolve=resolve);
   const provider={send:async method=>method==='eth_chainId'?'0xaa36a7':'0x'+sent.length.toString(16),
    estimateGas:async()=>80n,getFeeData:async()=>({gasPrice:1n,maxFeePerGas:1n,maxPriorityFeePerGas:0n}),getBalance:async()=>balance,
    getBlock:async()=>({number:12362000,hash:'0x'+'d'.repeat(64),gasLimit:60_000_000n}),
    broadcastTransaction:async raw=>{const tx=Transaction.from(raw);assert.equal(tx.nonce,sent.length);sent.push(tx);if(sent.length===2)secondResolve();return {hash:tx.hash};},
    getTransactionReceipt:async hash=>{const tx=sent.find(x=>x.hash===hash);if(tx.nonce===0&&!firstSettled)return null;balance-=80n;return receipt(tx,80n);},
    waitForTransaction:async hash=>new Promise(resolve=>{release=()=>{firstSettled=true;balance-=80n;resolve(receipt(sent.find(x=>x.hash===hash),80n));};waitingResolve();})};
   const ledger=await signerQueue(provider,{evidence:dir,budget:null,guard:guardFor(jobs),window:2,networkGasCeiling:true});
   const first=ledger.send('one:act 1',{to:target,data:'0x'});await waiting;
   await assert.rejects(ledger.send('two:act 1',{to:target,data:'0x'}),{code:'SPONSOR_GAS_FUNDS'});assert.equal(sent.length,1);
   balance=200n;const second=ledger.send('two:act 1',{to:target,data:'0x'});await secondBroadcast;
   const journal=JSON.parse(await readFile(join(dir,'transactions.json'),'utf8'));
   assert.equal(journal.pending.preflight.maxCostWei,'100');assert.equal(journal.queued[0].preflight.maxCostWei,'100');
   release();await Promise.all([first,second]);assert.equal(ledger.receipts().length,2);assert.equal(balance,40n);
  });
  await t.test('registered Ranked lifecycle uses fresh network limits and persists block provenance',async()=>{
   await writeFile(join(dir,'transactions.json'),JSON.stringify({receipts:[],pending:null}));
   let nonce=0,blockReads=0;const sent=new Map(),block={number:12362000,hash:'0x'+'b'.repeat(64),gasLimit:60_000_000n};
   const provider={send:async method=>method==='eth_chainId'?'0xaa36a7':'0x'+nonce.toString(16),
    estimateGas:async()=>15_200_000n,getFeeData:async()=>({maxFeePerGas:2n,maxPriorityFeePerGas:1n}),getBalance:async()=>10n**18n,
    getBlock:async tag=>{assert.equal(tag,'latest');blockReads++;return {...block};},
    broadcastTransaction:async raw=>{const tx=Transaction.from(raw);assert.equal(tx.from,wallet.address);assert.equal(tx.nonce,nonce++);assert.equal(tx.gasLimit,19_000_000n);sent.set(tx.hash,tx);return {hash:tx.hash};},
    getTransactionReceipt:async hash=>({...receipt(sent.get(hash),30_400_000n),gasUsed:15_200_000n})};
   const ledger=await signerQueue(provider,{evidence:dir,budget:null,guard:guardFor([{id}]),networkGasCeiling:true});
   for(const action of ['create','seed 0','open','act 0','settle','grant 0']){
    const result=await ledger.send(id+':'+action,{to:target,data:'0x12345678'});
    assert.equal(result.preflight.limit,'19000000');assert.equal(result.preflight.maxCostWei,'38000000');
    assert.deepEqual(result.preflight.network,{blockNumber:block.number,blockHash:block.hash,gasLimit:'60000000'});
    block.number++;block.hash='0x'+String(block.number).padStart(64,'0');
   }
   assert.equal(sent.size,6);assert.equal(blockReads,6);
   const saved=JSON.parse(await readFile(join(dir,'transactions.json'),'utf8'));
   assert.equal(saved.pending,null);assert.equal(saved.receipts.length,6);
   assert.deepEqual(saved.receipts.map(r=>r.preflight.network.blockNumber),[12362000,12362001,12362002,12362003,12362004,12362005]);
  });
  await t.test('network policy refuses unsafe requests before signing or persisting and caps only margin',async()=>{
   const originalSign=Wallet.prototype.signTransaction;let signs=0;
   Wallet.prototype.signTransaction=async function(...args){signs++;return originalSign.apply(this,args);};
   try{
    async function scenario({estimate=15_200_000n,balance=10n**18n,block={number:12362000,hash:'0x'+'c'.repeat(64),gasLimit:60_000_000n},jobs=[{id}],policy=true,budget=null,expectedCode,expectedMessage,expectedLimit}){
     const before=JSON.stringify({receipts:[],pending:null});await writeFile(join(dir,'transactions.json'),before);
     let sent=null,blockReads=0;const startSigns=signs;
     const provider={send:async method=>method==='eth_chainId'?'0xaa36a7':'0x0',estimateGas:async()=>estimate,
      getFeeData:async()=>({maxFeePerGas:1n,maxPriorityFeePerGas:0n}),getBalance:async()=>balance,
      getBlock:async()=>{blockReads++;return block;},broadcastTransaction:async raw=>{sent=Transaction.from(raw);return {hash:sent.hash};},
      getTransactionReceipt:async()=>({...receipt(sent,estimate),gasUsed:estimate})};
     const ledger=await signerQueue(provider,{evidence:dir,budget,guard:guardFor(jobs),networkGasCeiling:policy});
     const call=()=>ledger.send(id+':seed 0',{to:target,data:'0x12345678'});
     if(expectedCode||expectedMessage){
      await assert.rejects(call,expectedCode?{code:expectedCode}:expectedMessage);
      assert.equal(signs,startSigns,'Rejected operation must not invoke signing');assert.equal(sent,null);
      assert.equal(await readFile(join(dir,'transactions.json'),'utf8'),before,'Rejected operation must not persist signed data');
     }else{
      const result=await call();assert.equal(signs,startSigns+1);assert.equal(sent.gasLimit,expectedLimit);assert.equal(result.preflight.limit,String(expectedLimit));
     }
     assert.equal(blockReads,policy?1:0);
    }
    await scenario({block:null,expectedCode:'NETWORK_GAS_LIMIT_UNAVAILABLE'});
    await scenario({block:{number:1,hash:'0x'+'c'.repeat(64),gasLimit:0n},expectedCode:'NETWORK_GAS_LIMIT_UNAVAILABLE'});
    await scenario({block:{number:1,hash:'bad',gasLimit:60_000_000n},expectedCode:'NETWORK_GAS_LIMIT_UNAVAILABLE'});
    await scenario({estimate:60_000_001n,expectedCode:'TRANSACTION_GAS_LIMIT'});
    await scenario({balance:18_999_999n,expectedCode:'SPONSOR_GAS_FUNDS'});
    await scenario({jobs:[{id,retired:true}],expectedMessage:/retired/});
    await scenario({jobs:[],expectedMessage:/not registered/});
    await scenario({estimate:55_000_000n,expectedLimit:60_000_000n});
    await scenario({policy:false,expectedCode:'TRANSACTION_GAS_LIMIT'});
    await scenario({policy:false,estimate:1_000_000n,budget:1n,expectedCode:'KEEPER_GAS_BUDGET'});
   }finally{Wallet.prototype.signTransaction=originalSign;}
  });
 }finally{await rm(dir,{recursive:true,force:true});}
});
