import test from 'node:test';import assert from 'node:assert/strict';import * as ethers from 'ethers';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';import {join} from 'node:path';import {tmpdir} from 'node:os';import {registerHooks} from 'node:module';
import {validateDrainJournal,reconcileOnly} from './drain.mjs';
const id='ranked-'+'a'.repeat(24),rooms=[{id}],wallet=ethers.Wallet.createRandom(),to=ethers.Wallet.createRandom().address;
async function fixture(){const rows=[];for(let nonce=7;nonce<9;nonce++){const tx={chainId:11155111,type:2,nonce,to,data:'0x12345678',value:0n,gasLimit:100000n,maxFeePerGas:2n,maxPriorityFeePerGas:1n},raw=await wallet.signTransaction(tx);rows.push({label:id+':'+(nonce===7?'open':'confirm deposits'),raw,hash:ethers.keccak256(raw),preflight:{nonce,estimate:'80000',limit:'100000',maxFeeWei:'2',maxCostWei:'200000'}});}return {receipts:[{label:id+':seed 0',hash:'0x'+'1'.repeat(64),status:1,preflight:{nonce:6}}],pending:rows[0],queued:[rows[1]]};}
const validate=j=>validateDrainJournal(j,rooms,{keeper:wallet.address,parse:ethers.Transaction.from,hash:ethers.keccak256});
test('valid persisted registered chain/sender/nonce/preflight inventory',async()=>{const j=await fixture();assert.deepEqual(validate(j),{pending:2,receipts:1,hashes:[j.pending.hash,j.queued[0].hash]});});
test('unknown label, suffix, chain/sender/hash/nonces and preflight mutation are refused',async()=>{
 for(const mutate of [j=>j.pending.label='other:open',j=>j.pending.label=id+':open suffix',j=>j.queued[0].label=id+':confirm deposits suffix',j=>j.queued[0].label='ranked-'+'b'.repeat(24)+':open',j=>j.pending.hash='0x'+'2'.repeat(64),j=>j.pending.preflight.nonce=99,j=>j.pending.preflight.limit='1',j=>j.pending.preflight.maxFeeWei='3',j=>j.pending.preflight.maxCostWei='1',j=>j.receipts[0].preflight.nonce=1,j=>{j.pending=null;},j=>j.queued.push(j.pending)]){const j=await fixture();mutate(j);assert.throws(()=>validate(j));}
 const j=await fixture();assert.throws(()=>validateDrainJournal(j,rooms,{keeper:to,parse:ethers.Transaction.from,hash:ethers.keccak256}));
 const tx=ethers.Transaction.from(j.pending.raw);const raw=await wallet.signTransaction({...tx.toJSON(),chainId:1});j.pending.raw=raw;j.pending.hash=ethers.keccak256(raw);assert.throws(()=>validate(j));
});
test('real old signer drains exact raw bytes without signing and persists original ordered receipts',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'ciphex-old-drain-')),key=join(dir,'key'),prior=process.env.SOLO_KEEPER_FILE;
 try{
  const journal=await fixture();await writeFile(key,wallet.privateKey,{mode:0o600});await writeFile(join(dir,'transactions.json'),JSON.stringify(journal));process.env.SOLO_KEEPER_FILE=key;
  const unused='const fail=()=>{throw Error("No FHE in drain test")};export const createConfig=fail,memoryStorage=fail,ZamaSDK=fail,EthersProvider=fail,sepolia={},node=fail;';
  const hooks=registerHooks({resolve(s,c,next){return s.startsWith('@zama-fhe/sdk')?{url:'data:text/javascript,'+encodeURIComponent(unused),shortCircuit:true}:next(s,c);}});
  let signerQueue;try{({signerQueue}=await import('../../artifacts/release-candidate/candidate-5242dea85f35481e/arena/chain.mjs?drain-test'));}finally{hooks.deregister();}
  const sent=[];const pending=[journal.pending,...journal.queued],confirmed=new Set();
  const provider={send:async()=> '0xaa36a7',getTransactionReceipt:async hash=>confirmed.has(hash)?{hash,from:wallet.address,status:1,blockNumber:100,gasUsed:80000n,fee:160000n}:null,
   broadcastTransaction:async raw=>{assert(pending.some(r=>r.raw===raw));sent.push(raw);confirmed.add(ethers.keccak256(raw));return {hash:ethers.keccak256(raw)};},
   waitForTransaction:async hash=>provider.getTransactionReceipt(hash)};
  const result=await reconcileOnly({signerQueue,provider,journal,rooms,ethers,evidence:dir,keeper:wallet.address});
  assert.equal(result.newSignatures,0);assert.equal(result.existingTransactions,2);assert.deepEqual(sent,pending.map(r=>r.raw));
  const saved=JSON.parse(await readFile(join(dir,'transactions.json')));assert.equal(saved.pending,null);assert.equal(saved.queued,undefined);assert.deepEqual(saved.receipts[0],journal.receipts[0]);assert.deepEqual(saved.receipts.slice(1).map(r=>r.hash),pending.map(r=>r.hash));
 }finally{if(prior===undefined)delete process.env.SOLO_KEEPER_FILE;else process.env.SOLO_KEEPER_FILE=prior;await rm(dir,{recursive:true,force:true});}
});
test('signing trap blocks an accidental new signature and restores methods afterwards',async()=>{
 const journal=await fixture(),original=ethers.Wallet.prototype.signTransaction;
 await assert.rejects(reconcileOnly({journal,rooms,ethers,keeper:wallet.address,provider:{},evidence:'unused',signerQueue:async()=>{await wallet.signTransaction({to,value:0n});throw Error('must not pass');}}),/forbids new signatures/);
 assert.equal(ethers.Wallet.prototype.signTransaction,original);
});
