// Actual image signerQueue + real ethers signatures, OFFLINE provider only.
// Cloud Build must run network=none, with only disposable /journal-state mounted.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {Wallet,Transaction,keccak256} from '/runner/node_modules/ethers/lib.esm/index.js';
const phase=process.argv[2],root='/journal-state/private';
let check='initialize',signatures=0;const checks=[];
async function main(){
 assert(['old-before','candidate','old-after'].includes(phase));
 await mkdir(root,{recursive:true,mode:0o700});
 const keyFile=root+'/ephemeral-key';
 if(phase==='old-before')await writeFile(keyFile,Wallet.createRandom().privateKey,{flag:'wx',mode:0o600});
 process.env.SOLO_KEEPER_FILE=keyFile;
 const wallet=new Wallet((await readFile(keyFile,'utf8')).trim()),target='0x'+'2'.repeat(40);
 // Import the image's unmodified module. No SDK hook or FHE stub is required.
 const {signerQueue}=await import('/runner/arena/chain.mjs');
 const originalSign=Wallet.prototype.signTransaction;
 Wallet.prototype.signTransaction=async function(...args){signatures++;return originalSign.apply(this,args);};
 const load=async dir=>JSON.parse(await readFile(dir+'/transactions.json','utf8'));
 const store=async(dir,value)=>{await mkdir(dir,{recursive:true,mode:0o700});await writeFile(dir+'/transactions.json',JSON.stringify(value),{mode:0o600});};
 const pendingRows=j=>[j.pending,...(j.queued??[])].filter(Boolean);
 function offline({seed=[],timeout=false,pauseFirst=false}={}){
  const accepted=new Map(seed.map(r=>[r.hash,Transaction.from(r.raw)])),broadcasts=[];
  let nextNonce=seed.length?Math.max(...seed.map(r=>r.preflight.nonce))+1:0,waitingResolve,release,journalDir;
  const waiting=new Promise(r=>waitingResolve=r),gate=new Promise(r=>release=r);
  const receipt=tx=>({hash:tx.hash,from:wallet.address,status:1,blockNumber:100+tx.nonce,gasUsed:21000n,fee:21000n,contractAddress:null});
  return {broadcasts,waiting,release,setJournal:dir=>journalDir=dir,
   send:async method=>{assert(['eth_chainId','eth_getTransactionCount'].includes(method));return method==='eth_chainId'?'0xaa36a7':'0x'+nextNonce.toString(16);},
   estimateGas:async()=>21000n,getFeeData:async()=>({maxFeePerGas:2n,maxPriorityFeePerGas:1n}),getBalance:async()=>10n**18n,
   broadcastTransaction:async raw=>{const tx=Transaction.from(raw);assert.equal(tx.from,wallet.address);assert.equal(tx.chainId,11155111n);assert.equal(tx.value,0n);
    const durable=pendingRows(await load(journalDir)).find(r=>r.hash===tx.hash);
    assert(durable,'signed transaction must be persisted before broadcast');assert.equal(durable.raw,raw);assert.equal(durable.preflight.nonce,tx.nonce);
    if(!accepted.has(tx.hash)){assert.equal(tx.nonce,nextNonce);nextNonce++;accepted.set(tx.hash,tx);}else assert.equal(keccak256(raw),tx.hash);
    broadcasts.push({hash:tx.hash,nonce:tx.nonce});return {hash:tx.hash};},
   getTransaction:async hash=>accepted.get(hash)??null,
   getTransactionReceipt:async hash=>timeout?null:accepted.has(hash)?receipt(accepted.get(hash)):null,
   waitForTransaction:async hash=>{waitingResolve();if(pauseFirst)await gate;return timeout?null:receipt(accepted.get(hash));},
  };
 }
 const ledger=async(provider,dir,window=1)=>{provider.setJournal(dir);return signerQueue(provider,{evidence:dir,budget:10n**18n,window,...(window>1?{guard:()=>{}}:{})});};
 async function queuedCase(name){
  const dir=root+'/'+name;await store(dir,{receipts:[],pending:null});
  const p=offline({timeout:true,pauseFirst:true}),q=await ledger(p,dir,2),start=signatures;
  const first=q.send(name+':one',{to:target,data:'0x'});first.catch(()=>{});await p.waiting;
  const second=q.send(name+':two',{to:target,data:'0x'});second.catch(()=>{});
  // Wait for actual durable suffix and second broadcast, not elapsed time.
  for(let i=0;i<1000&&p.broadcasts.length<2;i++)await new Promise(r=>setTimeout(r,10));
  assert.equal(p.broadcasts.length,2,'two broadcasts before timeout');p.release();
  const results=await Promise.allSettled([first,second]);assert(results.every(r=>r.status==='rejected'));
  const j=await load(dir);assert.equal(j.pending.preflight.nonce,0);assert.equal(j.queued.length,1);assert.equal(j.queued[0].preflight.nonce,1);assert.equal(signatures-start,2);
  await writeFile(dir+'/expected.json',JSON.stringify({hashes:pendingRows(j).map(r=>r.hash),labels:pendingRows(j).map(r=>r.label)}),{mode:0o600});
  return {dir,j};
 }
 async function recover(name,append=true){
  check='recover-'+name;const dir=root+'/'+name,j=await load(dir),expected=JSON.parse(await readFile(dir+'/expected.json','utf8'));
  assert.deepEqual(pendingRows(j).map(r=>r.hash),expected.hashes);
  const p=offline({seed:pendingRows(j)}),before=signatures,q=await ledger(p,dir,2);await q.reconcile();
  assert.equal(signatures,before,'reconcile must not sign');assert.equal(p.broadcasts.length,0,'confirmed receipt must not rebroadcast');
  let written=await load(dir);assert.equal(written.pending,null);assert.equal(written.queued?.length??0,0);assert.deepEqual(written.receipts.map(r=>r.hash),expected.hashes);
  await q.send(expected.labels[0],{to:target,data:'0x'});assert.equal(signatures,before);assert.equal(p.broadcasts.length,0);
  if(append){await q.send(name+':three',{to:target,data:'0x'});assert.equal(signatures,before+1);assert.equal(p.broadcasts[0].nonce,2);written=await load(dir);assert.equal(written.receipts.length,3);}
  checks.push(check);
 }
 async function standalone(){
  check='broadcast-timeout-resume';const dir=root+'/'+phase+'-single';await store(dir,{receipts:[],pending:null});const p=offline({timeout:true}),q=await ledger(p,dir),start=signatures;
  await assert.rejects(q.send('single',{to:target,data:'0x'}));const j=await load(dir);assert(j.pending);assert.equal(signatures,start+1);assert.equal(j.pending.hash,p.broadcasts[0].hash);
  const resumed=offline({seed:[j.pending]}),q2=await ledger(resumed,dir);await q2.send('single',{to:target,data:'0x'});assert.equal(signatures,start+1);assert.equal(resumed.broadcasts.length,0);assert.equal((await load(dir)).receipts.length,1);checks.push(check);
  check='signed-before-broadcast-recovery';const missing=root+'/'+phase+'-missing';await store(missing,j);const empty=offline(),q3=await ledger(empty,missing);await q3.reconcile();assert.equal(signatures,start+1);assert.equal(empty.broadcasts.length,1);assert.equal(empty.broadcasts[0].hash,j.pending.hash);checks.push(check);
  check='corrupted-hash-rejected';const corrupt=root+'/'+phase+'-corrupt';await store(corrupt,{...j,pending:{...j.pending,hash:'0x'+'f'.repeat(64)}});const noSend=offline();await assert.rejects(ledger(noSend,corrupt));assert.equal(noSend.broadcasts.length,0);assert.equal(signatures,start+1);checks.push(check);
  check='queued-gap-rejected';const queued=await queuedCase(phase+'-gap');queued.j.queued[0].preflight.nonce=3;await store(queued.dir,queued.j);const before=signatures;await assert.rejects(ledger(offline(),queued.dir,2));assert.equal(signatures,before);checks.push(check);
 }
 try{
  await standalone();
  if(phase==='old-before'){check='prepare-old-journal';await queuedCase('old-to-candidate');checks.push(check);}
  if(phase==='candidate'){await recover('old-to-candidate');check='prepare-candidate-journal';await queuedCase('candidate-to-old');checks.push(check);}
  if(phase==='old-after'){
   check='old-reads-new-confirmed-journal';const dir=root+'/old-to-candidate',j=await load(dir),p=offline(),q=await ledger(p,dir,2),before=signatures;await q.send(j.receipts[0].label,{to:target,data:'0x'});assert.equal(p.broadcasts.length,0);assert.equal(signatures,before);assert.equal((await load(dir)).receipts.length,3);checks.push(check);
   await recover('candidate-to-old');
  }
  console.log(JSON.stringify({status:'PASS',phase,checks,checkCount:checks.length,actualSignerQueue:true,realEthersSignatures:true,offlineProvider:true,noNetwork:true,noProductionKeys:true}));
 }finally{Wallet.prototype.signTransaction=originalSign;if(phase==='old-after')await rm(root,{recursive:true,force:true});}
}
main().catch(()=>{console.error(JSON.stringify({status:'FAIL',phase,check,details:'No key or signed raw transaction output; inspect probe assertions'}));process.exitCode=1;});
