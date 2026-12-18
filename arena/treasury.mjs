import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {Contract,Interface,formatEther,getAddress} from 'ethers';
import {newProvider,ensureSepolia,signerQueue} from './chain.mjs';
import {guardFor,projection,serialQueue,unresolvedRevert} from './capacity.mjs';

const address=name=>process.env[name]?getAddress(process.env[name]):null;
export const payer=address('CIPHEX_SPONSOR');
export const mock=address('CIPHEX_BACKING');
export const wrap=address('CIPHEX_WRAPPER');
export const enabled=Boolean(payer&&mock&&wrap);
export const bankPath='/matches/treasury';
const tokenABI=new Interface(['function balanceOf(address) view returns(uint256)','function allowance(address,address) view returns(uint256)',
 'function decimals() view returns(uint8)','function approve(address,uint256)','event Transfer(address indexed from,address indexed to,uint256 value)']);

export function verifyPayment(receipt,from,to,amount){
 assert.equal(receipt.status,1);
 const transfers=receipt.logs.filter(l=>l.address===mock).map(l=>tokenABI.parseLog(l)).filter(e=>e?.name==='Transfer');
 assert.equal(transfers.length,1);
 assert.deepEqual([...transfers[0].args],[from,to,amount]);
}

export async function treasuryBalance(provider){
 if(!enabled)return 0;
 await ensureSepolia(provider);
 const asset=new Contract(mock,tokenABI,provider);
 return Number(formatEther(await asset.balanceOf(payer)));
}

export function coordinator(ranked){
 const funding=serialQueue(),queues=new WeakMap();
 let connection;
 async function connect(){
  assert(enabled,'Configure a dedicated Sepolia sponsor, backing token and wrapper');
  const provider=newProvider();
  await ensureSepolia(provider);
  const asset=new Contract(mock,tokenABI,provider);
  const wrapper=new Contract(wrap,['function underlying() view returns(address)','function rate() view returns(uint256)','function wrap(address,uint256)'],provider);
  assert.equal(await asset.decimals(),18n);
  assert.equal(await wrapper.underlying(),mock);
  assert.equal(await wrapper.rate(),10n**12n);
  await mkdir(bankPath,{recursive:true});
  // Match admission and pending nonce concurrency are independent. Ten games
  // share the existing, journaled five-transaction sender window.
  const ledger=await signerQueue(provider,{deploymentMargin:15n,evidence:bankPath,budget:null,guard:guardFor(ranked.entries),networkGasCeiling:true,window:5});
  assert.equal(ledger.address,payer);
  await ledger.reconcile();
  return {ledger,asset,wrapper,provider};
 }
 async function execute(entry,req){
  assert(ranked.entries.includes(entry));
  connection??=connect().catch(err=>{connection=undefined;throw err});
  const {ledger,provider,asset,wrapper}=await connection;
  await ledger.reconcile(entry.id+':');
  const rows=()=>projection(ledger.receipts(),entry.id);
  if(unresolvedRevert(rows()))throw Error('Reverted receipt. Review required');
  if(req.op!=='sync')await ranked.execute({entry,req,provider,ledger,asset,wrapper});
  return rows();
 }
 return (entry,req)=>{
  if(!queues.has(entry))queues.set(entry,serialQueue());
  return queues.get(entry)(()=>req.op==='fund'?funding(()=>execute(entry,req)):execute(entry,req));
 };
}
