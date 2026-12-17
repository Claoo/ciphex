// Isolated replay of a confirmed order waiting for its public result.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {request} from 'node:http';
import {setTimeout as delay} from 'node:timers/promises';
import {mock} from 'node:test';
import {Interface,Wallet,ZeroHash} from 'ethers';
import {boardFor} from './public/openings.mjs';
import {serialQueue} from '../arena/capacity.mjs';
import {sessionData} from './public/auth.mjs';

assert.equal(process.env.ISOLATED_LOBBY_TEST,'1');
const id='ranked-publication-recovery';
const match=Wallet.createRandom().address;
const config={version:3,humans:1,npcs:1,rounds:15,seed:2258187004};
const act={label:'act 16',block:100,hash:'0x'+'a'.repeat(64),status:1};
const publication={label:'publish 16',block:102,hash:'0x'+'b'.repeat(64),status:1};
const map=boardFor(config),owners=[...map.initial],target=map.labels.indexOf('D5');
const human=Wallet.createRandom(),owner=human.address;
const handle='0x'+'1'.repeat(64),proof='0x1234';
const testActRetry=process.argv.includes('--act-retry');
const testMissingAct=process.argv.includes('--missing-act');
const testPublishRevert=process.argv.includes('--publish-revert');
assert([testActRetry,testMissingAct,testPublishRevert].filter(Boolean).length<=1);
const acts=testActRetry||testMissingAct?[]:[act];
const now=Date.now();
const frame={step:16,slot:17,owners,alive:3,views:[{balances:{},found:{}},{balances:{},found:{}}]};
const checkpoint={match,stage:testActRetry?act.label:'kms',since:now,changed:now,history:[],addresses:{},
 keys:Array.from({length:3},()=>Wallet.createRandom().privateKey),
 accounts:Array.from({length:2},()=>Wallet.createRandom().address),
 frames:Array.from({length:17},(_,index)=>index===16?frame:{...frame,step:index,slot:index+1}),
 pending:{started:now,seat:1,kind:1,target,sources:[map.homes[1]],data:'0x'},
};

const abi=new Interface(JSON.parse(await readFile(new URL('./compiled/RankArena.sol/RankArenaV3.json',import.meta.url))).abi);
const accountAbi=new Interface(['function epoch() view returns(uint256)']);
let reads=0,proofs=0,published=false,publishAttempts=0,actMined=!testActRetry,actEstimates=0;
const provider={
 _getConnection:()=>({url:'http://127.0.0.1:0'}),
 async send(method){
  assert.equal(method,'eth_blockNumber');
  return '0x'+(!actMined||reads++===0?act.block-1:act.block).toString(16);
 },
 async call({data,blockTag}){
  if(data===accountAbi.encodeFunctionData('epoch'))return accountAbi.encodeFunctionResult('epoch',[0n]);
  const {name}=abi.parseTransaction({data});
  const after=Number(blockTag)===publication.block;
  const board=[...owners];
  if(after)board[target]=1;
  const empty=owners.map(()=>ZeroHash);
  const results={step:[after?17:16],pending:[actMined?handle:ZeroHash],board:[board],alive:[3],slot:[after?18:17],
   ready:[true],ended:[false],winner:[2],cells:[empty,empty],stateOf:[ZeroHash,ZeroHash]};
  return abi.encodeFunctionResult(name,results[name]);
 },
};
const files=new Map([
 ['/secrets/ranked-lobby.json',[{id,state:'started',maker:owner,seats:[{address:owner}],config,gasWei:'750000000000000'}]],
 ['/matches/treasury/transactions.json',{receipts:acts.map(r=>({...r,label:id+':'+r.label}))}],
 ['/secrets/'+id+'/state.json',checkpoint],
]);
const chain=await import('../arena/chain.mjs');
mock.module('../arena/chain.mjs',{namedExports:{...chain,newProvider:()=>provider,
 readRecord:async(path,fallback=null)=>structuredClone(files.get(path)??fallback),
 writeRecord:async(path,value)=>{files.set(path,structuredClone(value))},
}});
mock.module('../dist/client.js',{namedExports:{makeClient:async()=>({sdk:{decryption:{
 async decryptPublicValues(values){
  assert.deepEqual(values,[handle]);
  proofs++;
  if(proofs===1)throw Object.assign(new Error('missing revert data'),{code:'CALL_EXCEPTION'});
  return {clearValues:{[handle]:3},decryptionProof:proof};
 },
}}})}});

const {start}=await import('./server.mjs');
const journal=[...acts],broadcasts=[];
await start(async(_entry,operation)=>{
 if(operation.op==='sync')return [...journal];
 assert.equal(operation.op,'ranked');
 if(testActRetry&&operation.name===act.label){
  assert.equal(operation.tx.to,checkpoint.accounts[1]);
  if(actEstimates++===0){
   throw Object.assign(new Error('execution reverted'),{code:'CALL_EXCEPTION'});
  }
  assert(!actMined,'Duplicate act');
  actMined=true;
  journal.push(act);broadcasts.push(act.label);
  return [...journal];
 }
 broadcasts.push(operation.name);
 assert.equal(operation.name,publication.label);
 assert.equal(operation.tx.to,match);
 assert.deepEqual([...abi.decodeFunctionData('publish',operation.tx.data)],[16n,3n,proof]);
 assert(!published,'Duplicate publication');
 if(testPublishRevert&&publishAttempts++===0){
  const revertedHash='0x'+'e'.repeat(64);
  journal.push({label:publication.label,block:101,hash:revertedHash,status:0,costWei:'7122709'});
  throw Error('Sepolia receipt reverted: '+revertedHash);
 }
 published=true;
 journal.push(publication);
 return [...journal];
},async()=>({free:1}),serialQueue());

const post=(op,body={})=>new Promise((resolve,reject)=>{
 const host='127.0.0.1:18869';
 const req=request({hostname:'127.0.0.1',port:8082,path:'/api',method:'POST',
  headers:{host,origin:'http://'+host,'x-ranked':'1'}},async response=>{
  let text='';
  for await(const chunk of response)text+=chunk;
  resolve(JSON.parse(text));
 });
 req.on('error',reject);req.end(JSON.stringify({op,id,...body}));
});
const key=Wallet.createRandom(),expiry=Math.floor(Date.now()/1000)+7*86400-300;
const epoch=(await post('sessionEpoch',{seat:0})).epoch;
const typed=sessionData(checkpoint.accounts[0],match,0,key.address,expiry,epoch);
const auth={session:key.address,expiry,epoch,signature:await human.signTypedData(typed.domain,typed.types,typed.value)};
async function login(){
 const challenge=Date.now().toString();
 const signature=await key.signMessage('Ranked login '+challenge);
 return (await post('login',{seat:0,auth,challenge,proof:signature})).ticket;
}
const originalTicket=await login();
assert(originalTicket);
let sawRetry=false,sawActRetry=false,sawKmsRetry=false,sawPublishRevert=false;
const priorBroadcasts=testActRetry?[act.label]:[];
for(let attempt=0;attempt<250;attempt++){
 const state=await post('view',{ticket:originalTicket});
 if(testPublishRevert&&state.pause?.includes('Sepolia reverted the publication proof')){
  assert.equal(state.stage,publication.label);
  sawPublishRevert=true;
 }
 if(testMissingAct&&state.pause?.includes('Sepolia state differs from the transaction log')){
  assert.equal(state.stage,'kms');
  assert.equal(state.frames.at(-1).step,16);
  assert.equal(proofs,0);
  assert.deepEqual(broadcasts,[]);
  console.log('Missing act receipt requires review. No simulated submissions.');
  process.exit(0);
 }
 if(state.pause?.includes('Sepolia rejected the order estimate')){
  assert.equal(state.stage,act.label);
  assert.deepEqual(broadcasts,[]);
  assert.equal((await post('view')).publicOrder,null);
  sawActRetry=true;
 }
 if(state.pause?.includes('Retrying public result')){
  assert.equal(state.stage,'kms');
  if(proofs===1)sawKmsRetry=true;
  assert(proofs<=1);
  assert.deepEqual(broadcasts,priorBroadcasts);
  const guest=await post('view');
  assert.equal(guest.pendingOrder,null);
  assert.equal(guest.frames.at(-1).private,undefined);
  assert.deepEqual(guest.publicOrder,{
   step:16,seat:1,kind:1,target,sources:[map.homes[1]],started:state.changed,submitted:act.hash,
  });
  assert.deepEqual(state.publicOrder,guest.publicOrder);
  assert.equal(state.pendingOrder,null);
  sawRetry=true;
 }
 if(state.stage==='input'){
  assert(sawRetry&&sawKmsRetry);
  if(testActRetry){assert(sawActRetry);assert.equal(actEstimates,2)}
  if(testPublishRevert){assert(sawPublishRevert);assert.equal(publishAttempts,2)}
  assert.equal(state.frames.at(-1).step,17);
  assert.equal(state.frames.at(-1).slot,18);
  assert.equal(state.frames.at(-1).move.hash,publication.hash);
  assert.equal(state.publicOrder,null);
  assert.deepEqual(broadcasts,[...priorBroadcasts,...(testPublishRevert?[publication.label,publication.label]:[publication.label])]);
  assert.equal(proofs,testPublishRevert?3:2);
  assert.equal(state.seat,0);assert(state.canAct);
  const renewedTicket=await login();
  assert(renewedTicket);assert.notEqual(renewedTicket,originalTicket);
  assert((await post('view',{ticket:renewedTicket})).canAct);
  console.log('Same worker resumed at step 17.',broadcasts,'Simulated submissions. Existing and renewed tickets both work.');
  process.exit(0);
 }
 await delay(100);
}
throw Error('Recovery did not reach the expected match state');
