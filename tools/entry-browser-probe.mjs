// Real staging UI, isolated synthetic API/wallet/FHE input. No chain writes.
import {chromium} from '../artifacts/release-candidate/browser-tools/node_modules/playwright/index.mjs';
import * as e from 'ethers';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {entryConfig} from '../ranked/public/entry-flow.mjs';
const base='http://127.0.0.1:18883',out='artifacts/release-candidate/entry-checkout/browser-checkout';await mkdir(out,{recursive:true});
const actor=e.getAddress('0x'+'11'.repeat(20)),other=e.getAddress('0x'+'55'.repeat(20)),token=e.getAddress('0x'+'22'.repeat(20)),backing=e.getAddress('0x'+'33'.repeat(20)),match=e.getAddress('0x'+'44'.repeat(20));
const erc=new e.Interface(['function balanceOf(address) view returns(uint256)','function allowance(address,address) view returns(uint256)','function decimals() view returns(uint8)','function approve(address,uint256)','event Approval(address indexed owner,address indexed spender,uint256 value)','event Transfer(address indexed from,address indexed to,uint256 amount)']);
const wrapper=new e.Interface(['function underlying() view returns(address)','function rate() view returns(uint256)','function decimals() view returns(uint8)','function wrap(address,uint256)','function confidentialTransferAndCall(address,bytes32,bytes,bytes)','event ConfidentialTransfer(address indexed from,address indexed to,bytes32 indexed amount)']);
const evidence={base,synthetic:true,realTransactions:false,errors:[],cases:[]},browser=await chromium.launch({channel:'chrome',headless:true});
try{for(const source of ['credits','backing']){
 const id='synthetic-'+source,config={version:9,humans:2,npcs:0,rounds:20,mode:'blitz',seed:42,funding:'players',rulesetId:'ranked-v9-adaptive-1'};
 const game={id,config,users:[actor,other],names:['You','Player 2'],accounts:[match,other],addresses:{},match,since:Date.now(),changed:Date.now(),stage:'deposits',history:[],frames:[],receipts:[],seat:0,canAct:false,complete:false,
  economy:{entry:30,stake:83},funding:{token,backing,perPlayer:30,paid:[false,false],deadline:Math.floor(Date.now()/1000)+3600,confirmed:false,refundsPending:false}};
 const sent=[],receipts=new Map();let allowance=0n;
 const ctx=await browser.newContext({viewport:{width:1280,height:950},serviceWorkers:'block'});
 await ctx.exposeFunction('isolatedWallet',async({method,params})=>{
  if(['eth_accounts','eth_requestAccounts'].includes(method))return [actor];
  if(method==='eth_chainId')return '0xaa36a7';if(method==='eth_blockNumber')return '0x65';
  if(method==='eth_getTransactionReceipt')return receipts.get(params[0])??null;
  if(method==='eth_call'){
   const tx=params[0],abi=tx.to.toLowerCase()===backing.toLowerCase()?erc:wrapper,c=abi.parseTransaction(tx);
   return abi.encodeFunctionResult(c.name,[{balanceOf:10n**22n,allowance,decimals:tx.to.toLowerCase()===backing.toLowerCase()?18n:6n,underlying:backing,rate:10n**12n}[c.name]]);
  }
  if(method==='eth_sendTransaction'){
   const tx=params[0],to=e.getAddress(tx.to),abi=to===backing?erc:wrapper,c=abi.parseTransaction(tx),hash=e.id(id+sent.length),logs=[];
   sent.push(c.name);const event=(address,abi,name,args)=>logs.push({address,...abi.encodeEventLog(abi.getEvent(name),args)});
   if(c.name==='approve'){allowance=c.args[1];assert.equal(allowance,30n*10n**18n);event(backing,erc,'Approval',[actor,token,allowance]);}
   if(c.name==='wrap'){assert.equal(c.args[1],30n*10n**18n);event(backing,erc,'Transfer',[actor,token,c.args[1]]);event(token,wrapper,'ConfidentialTransfer',[e.ZeroAddress,actor,e.ZeroHash]);}
   if(c.name==='confidentialTransferAndCall'){assert.equal(c.args[0],match);assert.equal(c.args[3],'0x00');game.funding.paid[0]=true;}
   const blockHash=e.id('synthetic-block');receipts.set(hash,{to,from:actor,contractAddress:null,transactionIndex:'0x0',gasUsed:'0x5208',logsBloom:'0x'+'00'.repeat(256),blockHash,transactionHash:hash,
    logs:logs.map((l,i)=>({...l,removed:false,logIndex:e.toQuantity(i),transactionIndex:'0x0',transactionHash:hash,blockHash,blockNumber:'0x64'})),blockNumber:'0x64',cumulativeGasUsed:'0x5208',status:'0x1',type:'0x2',effectiveGasPrice:'0x1'});return hash;
  }
  throw Error('Forbidden wallet operation in probe: '+method);
 });
 await ctx.addInitScript(({id,actor,token,backing,source,configKey})=>{
  window.ethereum={isMetaMask:true,on(){},request:window.isolatedWallet};
  const intent={id,actor,token,backing,credits:'30000000',source,configKey,paused:false,wrapped:false,pending:null,depositHash:null};
  intent.identity=JSON.stringify(['id','actor','token','backing','credits','source','configKey'].map(k=>String(intent[k]??'').toLowerCase()));
  if(!sessionStorage.getItem('ranked.entryIntent.v2.'+id))sessionStorage.setItem('ranked.entryIntent.v2.'+id,JSON.stringify(intent));
 },{id,actor,token,backing,source,configKey:entryConfig(config)});
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());if(u.origin!==base)return route.abort();
  if(u.pathname==='/api'){assert.equal(req.postDataJSON().op,'view');return route.fulfill({json:game});}
  if(u.pathname==='/encrypt.js')return route.fulfill({contentType:'text/javascript',body:`export async function encryptEntry(){return {encryptedValues:['${e.ZeroHash}'],inputProof:'0x'}}`});
  assert.equal(req.method(),'GET');return route.continue();
 });
 const page=await ctx.newPage();page.on('pageerror',err=>evidence.errors.push(err.message));
 await page.goto(base+'/player?match='+id);await page.getByText('Your entry is paid.',{exact:false}).waitFor({timeout:45000});
 assert.deepEqual(sent,source==='credits'?['confidentialTransferAndCall']:['approve','wrap','confidentialTransferAndCall']);
 assert.equal(await page.locator('[data-k="deposit"]').count(),0);assert.equal(await page.getByText('Get Game Credits',{exact:true}).count(),0);
 await page.screenshot({path:out+'/'+source+'-desktop.png',fullPage:true});
 await page.reload();await page.getByText('Your entry is paid.',{exact:false}).waitFor();
 assert.equal(sent.length,source==='credits'?1:3);
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:out+'/'+source+'-mobile.png',fullPage:true});
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);assert.equal(overflow,false);
 evidence.cases.push({source,transactions:sent,reloadDidNotRepay:true,duplicatePaymentButtons:0,mobileOverflow:overflow});await ctx.close();
 }assert.deepEqual(evidence.errors,[]);
 await writeFile(out+'/evidence.json',JSON.stringify({...evidence,at:new Date().toISOString()},null,2));console.log(JSON.stringify(evidence));
}finally{await browser.close();}
