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
const id='ranked-withdrawal-recovery';
const match=Wallet.createRandom().address;
const config={version:process.argv.includes('--v7')?7:6,humans:2,npcs:0,rounds:30,seed:42,funding:'players'};
const receipt={label:'act 0',block:100,hash:'0x'+'a'.repeat(64),status:1};
const map=boardFor(config),owners=[...map.initial];
const humans=Array.from({length:2},()=>Wallet.createRandom());
const keys=Array.from({length:3},()=>Wallet.createRandom().privateKey);
const reserveHandle='0x'+'1'.repeat(64),paidHandle='0x'+'2'.repeat(64);
const notProtected=process.argv.includes('--no-payout');
const wrongState=process.argv.includes('--still-active');
const paid=notProtected?0:15_000_000;
const now=Date.now();
const frame={step:0,slot:1,owners,alive:3,ended:false,winner:2,views:[
 {balances:{[map.homes[0]]:10},found:{},types:0,reserve:20},
 {balances:{[map.homes[1]]:10},found:{},types:notProtected?1:7169,reserve:20},
]};
const checkpoint={match,stage:'private',since:now,changed:now,history:[],addresses:{},keys,
 accounts:Array.from({length:2},()=>Wallet.createRandom().address),frames:[frame],
 pending:{started:now,seat:1,kind:4,target:0,sources:[],data:'0x',signature:'0x',
  auth:{session:humans[1].address,expiry:Math.floor(now/1000)+3600,signature:'0x'}},
};

const abi=new Interface(JSON.parse(await readFile(new URL('./compiled/RankArena.sol/RankArenaV'+config.version+'.json',import.meta.url))).abi);
const accountAbi=new Interface(['function epoch() view returns(uint256)']);
const decrypts=[];
const provider={
 _getConnection:()=>({url:'http://127.0.0.1:0'}),
 async call({data,blockTag}){
  if(data===accountAbi.encodeFunctionData('epoch'))return accountAbi.encodeFunctionResult('epoch',[0n]);
  assert.equal(Number(blockTag),receipt.block);
  const {name}=abi.parseTransaction({data});
  const board=owners.map(seat=>seat===1&&!wrongState?map.n:seat);
  const empty=owners.map(()=>ZeroHash);
  const results={step:[1],board:[board],alive:[wrongState?3:1],slot:[2],ended:[false],winner:[2],
   cells:[empty,empty],stateOf:[reserveHandle,ZeroHash],payouts:[paidHandle]};
  return abi.encodeFunctionResult(name,results[name]);
 },
};
const files=new Map([
 ['/matches/retired.json',['ranked-orion-01']],
 ['/secrets/ranked-lobby.json',[{id,state:'started',maker:humans[0].address,seats:humans.map(p=>({address:p.address})),config,gasWei:'750000000000000'}]],
 ['/matches/treasury/transactions.json',{receipts:[{...receipt,label:id+':'+receipt.label}]}],
 ['/secrets/'+id+'/state.json',checkpoint],
]);
const chain=await import('../arena/chain.mjs');
mock.module('../arena/chain.mjs',{namedExports:{...chain,newProvider:()=>provider,
 readRecord:async(path,fallback=null)=>structuredClone(files.get(path)??fallback),
 writeRecord:async(path,value)=>{files.set(path,structuredClone(value))},
}});
mock.module('../dist/client.js',{namedExports:{makeClient:async(_url,key)=>({sdk:{decryption:{
 async decryptValues(values){
  const handles=values.map(entry=>entry.encryptedValue);
  decrypts.push(...handles);
  if(handles.includes(reserveHandle))throw Object.assign(new Error('Read explicitly denied'),{code:'NOT_ENTITLED'});
  assert.equal(key,keys[1]);
  assert.deepEqual(values,[{encryptedValue:paidHandle,contractAddress:match}]);
  return {[paidHandle]:paid};
 },
}}})}});

const {start}=await import('./server.mjs');
const broadcasts=[];
await start(async(_entry,operation)=>{
 if(operation.op==='sync')return [receipt];
 broadcasts.push(operation.name);
 throw Error('A confirmed withdrawal cannot be submitted again');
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
const human=humans[1],expiry=Math.floor(Date.now()/1000)+3600,epoch='0',seat=1;
const typed=sessionData(checkpoint.accounts[seat],match,seat,human.address,expiry,epoch);
const auth={session:human.address,expiry,epoch,signature:await human.signTypedData(typed.domain,typed.types,typed.value)};
const challenge=Date.now().toString();
const {ticket}=await post('login',{seat,auth,challenge,proof:await human.signMessage('Ranked login '+challenge)});
assert(ticket);
for(let attempt=0;attempt<80;attempt++){
 const publicState=await post('view');
 if(wrongState&&publicState.pause==='Waiting for setup review'){
  assert.equal(publicState.stage,'private');
  assert.equal(publicState.frames.length,1);assert.deepEqual(decrypts,[]);assert.deepEqual(broadcasts,[]);
  console.log('Inconsistent withdrawal checkpoint rejected without reading or sending data.');
  process.exit(0);
 }
 if(publicState.stage==='input'){
  const publicFrame=publicState.frames.at(-1);
  assert.equal(publicFrame.step,1);assert.equal(publicFrame.slot,2);assert.equal(publicFrame.alive,1);
  assert.equal(publicFrame.owners[map.homes[1]],map.n);
  assert.equal(publicFrame.move.kind,4);assert.equal(publicFrame.move.hash,receipt.hash);
  assert.equal(publicFrame.private,undefined);
  const state=await post('view',{ticket});
  assert.deepEqual(state.frames.at(-1).private,{balances:{},found:{},types:frame.views[1].types,reserve:0,paid:paid/1e6});
  assert.deepEqual(decrypts,[paidHandle]);
  assert.deepEqual(broadcasts,[]);
  console.log('Recovered confirmed withdrawal, advanced turn, no duplicate send.');
  process.exit(0);
 }
 await delay(50);
}
throw Error('Recovery did not reach expected state');
