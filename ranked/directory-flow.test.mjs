import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import * as ethers from 'ethers';
import {createRoom,present,update} from './rooms.mjs';
import {economyFor} from './public/openings.mjs';
import {ADAPTIVE} from './public/profiles.mjs';

// Execute the actual browser controller with an isolated DOM, wallet and API.
// No network, browser profile, production server or real wallet is touched.
async function browserFixture({allowance=true,decline=false,changedCost=false,guestsWaiting=false,adaptive=false,seats=4,mode='standard',playerFunded=false}={}){
 const actor=ethers.getAddress('0x'+'11'.repeat(20)),keeper=ethers.getAddress('0x'+'22'.repeat(20)),backing='0x'+'33'.repeat(20),wrapper='0x'+'44'.repeat(20),checkout='0x'+'55'.repeat(20);
 const store=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};};
 const sessionStorage=store(),localStorage=store();sessionStorage.setItem('ranked.lobby','test');
 const node=()=>({innerHTML:'',hidden:false,tagName:'DIV',classList:{toggle(){}},addEventListener(){},append(){},value:'',querySelector:()=>null});
 const root=node(),toast=node(),sent=[],calls=[];let room,quote,paid=false,approved=allowance,clockSkew=0;
 const erc=new ethers.Interface(['function balanceOf(address) view returns(uint256)','function allowance(address,address) view returns(uint256)','function approve(address,uint256)']);
 const call=async({data})=>erc.encodeFunctionResult(data.slice(0,10)===erc.getFunction('allowance').selector?'allowance':'balanceOf',[data.slice(0,10)===erc.getFunction('allowance').selector&&!approved?0n:10n**30n]);
 const wallet={isMetaMask:true,on(){},request:async({method,params})=>{
  if(method==='eth_accounts'||method==='eth_requestAccounts')return [actor];
  if(method==='eth_chainId')return '0xaa36a7';
  if(method==='personal_sign')return 'test-signature';
  if(method==='eth_call')return call(params[0]);
  if(method==='eth_sendTransaction'){
   if(decline)throw Object.assign(Error('declined'),{code:4001});
   sent.push(params[0]);if(params[0].to===backing)approved=true;
   return '0x'+String(sent.length).padStart(64,'0');
  }
  throw Error('Unexpected wallet call '+method);
 }};
 const listing=()=>({actor,canHost:false,free:2,share:'1',held:'0',treasury:'1',ready:true,v8Ready:true,v9Ready:true,adaptiveReady:adaptive,creditChoice:true,credits:{backing,wrapper},checkoutV8:checkout,games:[],rooms:room?[present(room,actor)]:[],budget:room?{id:room.id,required:'100',available:'1000'}:null});
 const api=async b=>{
  calls.push(b.op);
  if(b.op==='list')return listing();
  if(b.op==='creationQuote'){
   room=undefined;const preview=createRoom(actor,b.config,keeper,{version:9,...(adaptive&&{rulesetId:ADAPTIVE})});
   const econ=economyFor(preview.config);
   quote={key:'quote',expires:Date.now()+300000,id:preview.id,gasWei:'100',stakeCredits:String(econ.stake*1e6),entryCredits:String(econ.entry*1e6),checkout,token:wrapper,backing};
   quote.preview=preview;return quote;
  }
  if(b.op==='room'){assert.equal(b.creationKey,'quote');room=quote.preview;return {id:room.id};}
  if(b.op==='quote')return {key:'start-quote',message:'Start this match',gas:'100'};
  if(b.op==='start')return {id:room.id};
  if(b.op==='join'){update(room,actor,b);return {ok:true};}
  if(b.op==='checkoutQuote')return {id:room.id,revision:0,checkoutV8:checkout,wrapper,backing,gasWei:changedCost?'101':'100',stakeCredits:quote.stakeCredits,stakeBackingWei:String(BigInt(quote.stakeCredits)*10n**12n),orderKey:ethers.id(room.id),expires:quote.expires};
  if(b.op==='checkoutCheck')return {ok:true};
  if(b.op==='checkoutSubmit'){paid=true;room.state='paying';room.checkout={v8:true,to:checkout,amount:'100',credits:quote.stakeCredits,hash:b.hash};return {ok:true};}
  throw Error('Unexpected API '+b.op);
 };
 class BrowserDate extends Date{static now(){return Date.now()+clockSkew;}}
 const context=vm.createContext({console,URL,URLSearchParams,Date:BrowserDate,Intl,setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){},sessionStorage,localStorage,
  location:{pathname:'/player',hash:'',origin:'http://local.invalid',assign(){}},history:{replaceState(){}},navigator:{},
  document:{head:{append(){}},getElementById:id=>id==='root'?root:id==='toast'?toast:null,createElement:node,activeElement:null,hidden:false},window:{ethereum:wallet},
  fetch:async(_,init)=>({ok:true,json:async()=>api(JSON.parse(init.body))})});
 class BrowserProvider {async call(args){return call(args)}async waitForTransaction(){return {status:1}}}
 const exported={...ethers,BrowserProvider};
 const eth=new vm.SyntheticModule(Object.keys(exported),function(){for(const [k,v]of Object.entries(exported))this.setExport(k,v)},{context});
 const modules=new Map();
 async function load(url){
  if(url.endsWith('/ethers.mjs'))return eth;
  if(modules.has(url))return modules.get(url);
  let source=await readFile(new URL(url),'utf8');
  if(url.endsWith('/directory.mjs'))source+='\nexport {action,activate,refresh,continueCreatedLobby};';
  const mod=new vm.SourceTextModule(source,{context,identifier:url});modules.set(url,mod);
  await mod.link((name,ref)=>load(new URL(name,ref.identifier).href));return mod;
 }
 const mod=await load(new URL('./public/directory.mjs',import.meta.url).href);await mod.evaluate();await mod.namespace.refresh(true);
 await mod.namespace.action('new');if(guestsWaiting)await mod.namespace.action('humans:2');
 if(adaptive){await mod.namespace.action('map:'+seats);await mod.namespace.action('matchMode:'+mode);}
 if(playerFunded)await mod.namespace.action('funding:players');
 const click=async()=>{await mod.namespace.activate({tagName:'BUTTON',disabled:false,dataset:{op:'create'}});for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r));};
 const join=async()=>{
  room=createRoom(keeper,{humans:2,npcs:0,rounds:30,visibility:'public',funding:'players'},keeper,{version:9});
  await mod.namespace.refresh(true);await mod.namespace.action('open:'+room.id);
  const position=present(room,actor).positions.findIndex(p=>p.joinSeat>=0);
  await mod.namespace.action('join:'+position);
 };
 const expireAndReady=async()=>{clockSkew=300001;room.seats[1].address=keeper;await mod.namespace.refresh(true);await mod.namespace.continueCreatedLobby();};
 return {click,join,expireAndReady,html:()=>root.innerHTML,sent,calls,toast,paid:()=>paid,config:()=>room?.config,quote:()=>quote,entry:()=>JSON.parse(sessionStorage.getItem('ranked.entryIntent.v2.'+room?.id))};
}
test('Create lobby immediately requests payment without a second UI approval',async()=>{
 const b=await browserFixture();await b.click();assert.equal(b.sent.length,1);assert(b.paid());assert(b.calls.includes('checkoutSubmit'));
});
test('missing allowance chains exact authorization then payment',async()=>{
 const b=await browserFixture({allowance:false});await b.click();assert.equal(b.sent.length,2);assert(b.paid());
});
test('changed gas cost or wallet refusal stops automatic payment; waiting seats do not charge early',async()=>{
 for(const options of [{changedCost:true},{decline:true},{guestsWaiting:true}]){const b=await browserFixture(options);await b.click();assert.equal(b.sent.length,0);assert(!b.paid());}
});
test('adaptive UI sends map-specific rounds and the matching reserve price through checkout',async()=>{
 for(const [seats,mode,rounds,reserve] of [[2,'blitz',20,15],[4,'standard',35,20],[8,'campaign',60,30]]){
  const b=await browserFixture({adaptive:true,seats,mode});await b.click();
  assert(b.paid());assert.equal(b.config().rulesetId,ADAPTIVE);assert.equal(b.config().rounds,rounds);
  assert.equal(b.quote().entryCredits,String((45+reserve)*500000));
  assert.equal(b.sent.length,1);
 }
});

test('player-funded Create & Pay carries its own exact entry through arena setup, without charging the whole match',async()=>{
 const b=await browserFixture({playerFunded:true,adaptive:true,seats:5,mode:'standard'});await b.click();
 assert(b.calls.includes('start'));assert(!b.calls.includes('checkoutQuote'));assert.equal(b.sent.length,0);
 const entry=b.entry();assert.equal(entry.credits,b.quote().entryCredits);assert.notEqual(entry.credits,b.quote().stakeCredits);
 assert.equal(entry.source,'backing');assert.equal(entry.paused,false);assert(entry.identity);assert(entry.configKey.includes('ranked-v9-adaptive-1'));
 assert.equal(entry.expires,undefined,'An accepted seat payment must not expire with the setup gas quote');
});

test('Join & Pay records the joining wallet’s own entry without invoking maker checkout',async()=>{
 const b=await browserFixture();await b.join();assert(b.calls.includes('join'));
 assert.equal(b.sent.length,0);assert(!b.calls.includes('checkoutQuote'));assert.equal(b.entry().credits,String(economyFor(b.config()).entry*1e6));
 assert.equal(b.entry().source,'backing');assert.equal(b.entry().paused,false);
});

test('a lobby waiting past its gas quote exposes Resume instead of remaining stuck in checkout progress',async()=>{
 const b=await browserFixture({playerFunded:true,guestsWaiting:true});await b.click();
 assert.match(b.html(),/Create &amp; Pay is continuing/);
 await b.expireAndReady();assert.doesNotMatch(b.html(),/Create &amp; Pay is continuing/);assert.match(b.html(),/Resume Create & Pay/);
 assert.equal(b.sent.length,0);assert(!b.calls.includes('start'));assert(b.entry().identity);
});
