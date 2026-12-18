import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import * as ethers from 'ethers';
import {creditWallet} from './public/credits.mjs';
import {authorizeEntry,readEntry,payEntry,entryConfig,entryKey} from './public/entry-flow.mjs';

test('real Player entry controller continues approve → wrap → confidential deposit without session validation',async()=>{
 const actor=ethers.getAddress('0x'+'11'.repeat(20)),token=ethers.getAddress('0x'+'22'.repeat(20)),backing=ethers.getAddress('0x'+'33'.repeat(20)),match=ethers.getAddress('0x'+'44'.repeat(20));
 const store=new Map(),sessionStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 const id='entry-controller',config={humans:2,npcs:0,rounds:20,funding:'players',rulesetId:'ranked-v9-adaptive-1'};
 const g={id,config,users:[actor],names:['You'],match,funding:{token,backing,perPlayer:30,paid:[false],deadline:Math.floor(Date.now()/1000)+3600}};
 const erc=new ethers.Interface(['function balanceOf(address) view returns(uint256)','function allowance(address,address) view returns(uint256)','function decimals() view returns(uint8)','function approve(address,uint256)','event Approval(address indexed owner,address indexed spender,uint256 value)','event Transfer(address indexed from,address indexed to,uint256 amount)']);
 const wrapper=new ethers.Interface(['function underlying() view returns(address)','function rate() view returns(uint256)','function decimals() view returns(uint8)','function wrap(address,uint256)','function confidentialTransferAndCall(address,bytes32,bytes,bytes)','event ConfidentialTransfer(address indexed from,address indexed to,bytes32 indexed amount)']);
 const sent=[],receipts=new Map();let allowance=0n;
 const event=(address,abi,name,args)=>({address,...abi.encodeEventLog(abi.getEvent(name),args)});
 const wallet={request:async({method,params})=>{
  if(['eth_accounts','eth_requestAccounts'].includes(method))return [actor];
  if(method==='eth_chainId')return '0xaa36a7';
  if(method==='eth_call'){
   const tx=params[0],abi=tx.to===backing?erc:wrapper,call=abi.parseTransaction(tx);
   const value={balanceOf:10n**22n,allowance,decimals:tx.to===backing?18n:6n,underlying:backing,rate:10n**12n}[call.name];
   return abi.encodeFunctionResult(call.name,[value]);
  }
  if(method==='eth_sendTransaction'){
   const tx=params[0],abi=tx.to===backing?erc:wrapper,call=abi.parseTransaction(tx),hash='0x'+String(sent.length+1).padStart(64,'0'),logs=[];
   sent.push({name:call.name,to:tx.to,args:[...call.args]});
   if(call.name==='approve'){allowance=call.args[1];logs.push(event(backing,erc,'Approval',[actor,token,allowance]));}
   if(call.name==='wrap'){logs.push(event(backing,erc,'Transfer',[actor,token,call.args[1]]),event(token,wrapper,'ConfidentialTransfer',[ethers.ZeroAddress,actor,ethers.ZeroHash]));}
   receipts.set(hash,{status:1,from:actor,to:tx.to,logs});return hash;
  }
  throw Error('Unexpected wallet operation: '+method);
 }};
 class BrowserProvider{async waitForTransaction(hash){return receipts.get(hash)}async getTransactionReceipt(hash){return receipts.get(hash)}}
 const source=await readFile(new URL('./public/game.mjs',import.meta.url),'utf8');
 const context=vm.createContext({console,Date,JSON,String,Number,BigInt,Uint8Array,e:{...ethers,BrowserProvider},id,g,sessionStorage,
  authorizeEntry,readEntry,payEntry,entryConfig,entryKey,creditWallet,provider:()=>wallet,chain:11155111,depositSeat:-1,depositHash:'',busy:'',
  cache:key=>'ranked.'+id+'.'+key,render(){},$:()=>null});
 const encrypted=new vm.SyntheticModule(['encryptEntry'],function(){this.setExport('encryptEntry',async(units,t,a)=>{assert.equal(units,30000000n);assert.equal(t,token);assert.equal(a,actor);return {encryptedValues:[ethers.ZeroHash],inputProof:'0x'};});},{context});
 await encrypted.link(()=>{});await encrypted.evaluate();
 const body=source.slice(source.indexOf('async function runEntryPayment(){'),source.indexOf('function zoomControls(){'));
 const mod=new vm.SourceTextModule(body+'\nexport {runEntryPayment,beginEntryPayment};',{context,importModuleDynamically:async()=>encrypted});
 await mod.link(()=>{});await mod.evaluate();
 authorizeEntry(sessionStorage,{id,actor,token,backing,credits:'30000000',source:'backing',configKey:entryConfig(config)});
 await mod.namespace.runEntryPayment();assert.deepEqual(sent.map(x=>x.name),['approve','wrap','confidentialTransferAndCall']);
 assert.equal(sent[0].args[1],30000000n*10n**12n);assert.equal(sent[1].args[0],actor);assert.equal(sent[1].args[1],sent[0].args[1]);
 assert.equal(sent[2].args[0],match);assert.equal(sent[2].args[3],'0x00');
 assert.equal(readEntry(sessionStorage,id).depositHash,'0x'+String(3).padStart(64,'0'));
 await mod.namespace.runEntryPayment();assert.equal(sent.length,3,'Polling/reload must not deposit again');
 assert(!sent.some(x=>/validate|session|mint/i.test(x.name)));
 // Existing browsers can have a legacy pending deposit but no new flow state.
 store.delete(entryKey(id));
 authorizeEntry(sessionStorage,{id,actor,token,backing,credits:'30000000',source:'backing',configKey:entryConfig(config)});
 await mod.namespace.runEntryPayment();assert.equal(sent.length,3,'A legacy deposit must be recovered before any new wrap or transfer');
});
