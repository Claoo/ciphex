// Reconcile only exact persisted Ranked transactions, using the old-image signer.
// This helper never imports server/startup modules and never constructs an order.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
export const DRAIN_KEEPER='0xF8bEc33eA7CA978E1790427f7f082593098af18f';
export function validateDrainJournal(journal,rooms,{parse,hash,keeper=DRAIN_KEEPER}){
 assert(journal&&Array.isArray(journal.receipts)&&Array.isArray(journal.queued??[])&&Array.isArray(rooms),'Invalid drain inventory');
 const ids=new Set();for(const room of rooms){assert(/^ranked-[0-9a-f]{24}$/.test(room.id)&&!ids.has(room.id),'Invalid registered room');ids.add(room.id);}
 const pending=[journal.pending,...(journal.queued??[])].filter(Boolean);assert(pending.length<=5&&(!pending.length||journal.pending),'Invalid pending window');
 const hashes=new Set();let previous=journal.receipts.at(-1)?.preflight?.nonce;
 for(const row of pending){
  const match=/^(ranked-[0-9a-f]{24}):(create|open|approve|shield|forward checkout|confirm deposits|confirm refunds|cancel|release cancelled|settle|(?:seed|act|publish|award|grant|refund) \d+|deploy (?:RankEntry|RankBoardV[789]|RankSecretsV[789]|RankCombatV[789]|RankAwardsV[789]|SettlementV[789]|RankArenaV[789]|GameFactoryV[789]|MatchCheckoutV8))$/.exec(row.label??'');
  assert(match&&ids.has(match[1]),'Pending label is not a registered Ranked operation');
  const tx=parse(row.raw);assert(tx.signature&&tx.hash===row.hash&&hash(row.raw)===row.hash&&!hashes.has(row.hash),'Signed hash mismatch');hashes.add(row.hash);
  assert(tx.chainId===11155111n&&tx.from?.toLowerCase()===keeper.toLowerCase()&&tx.type===2&&tx.value===0n,'Signed identity differs');
  assert(Number.isSafeInteger(row.preflight?.nonce)&&tx.nonce===row.preflight.nonce&&(previous===undefined||tx.nonce===previous+1),'Nonce continuity differs');previous=tx.nonce;
  for(const name of ['estimate','limit','maxFeeWei','maxCostWei'])assert(typeof row.preflight[name]==='string'&&/^\d+$/.test(row.preflight[name]),'Invalid signed preflight');
  assert(BigInt(row.preflight.limit)===tx.gasLimit&&BigInt(row.preflight.maxFeeWei)===tx.maxFeePerGas&&BigInt(row.preflight.maxCostWei)===tx.gasLimit*tx.maxFeePerGas,'Signed preflight differs');
  assert(tx.gasLimit>0n&&BigInt(row.preflight.estimate)>0n&&BigInt(row.preflight.estimate)<=tx.gasLimit&&tx.maxPriorityFeePerGas<=tx.maxFeePerGas,'Invalid signed gas fields');
 }
 return {pending:pending.length,receipts:journal.receipts.length,hashes:[...hashes]};
}
export async function reconcileOnly({signerQueue,provider,journal,rooms,ethers,evidence,keeper=DRAIN_KEEPER}){
 const inventory=validateDrainJournal(journal,rooms,{parse:ethers.Transaction.from,hash:ethers.keccak256,keeper});
 const traps=[];const refuse=()=>{throw Error('Drain forbids new signatures');};
 for(const [object,name]of [[ethers.Wallet.prototype,'signTransaction'],[ethers.Wallet.prototype,'signMessage'],[ethers.Wallet.prototype,'signTypedData'],[ethers.SigningKey.prototype,'sign']]){
  const own=Object.getOwnPropertyDescriptor(object,name);traps.push(()=>own?Object.defineProperty(object,name,own):delete object[name]);Object.defineProperty(object,name,{value:refuse,writable:true,configurable:true});
 }
 try{
  const ledger=await signerQueue(provider,{evidence,budget:0n,guard:refuse,window:5});
  assert(ledger.address.toLowerCase()===keeper.toLowerCase(),'Drain keeper differs');
  await ledger.reconcile();
  const rows=ledger.receipts();assert(rows.length===inventory.receipts+inventory.pending,'Drain did not consume exactly the persisted queue');
  assert.deepEqual(rows.slice(inventory.receipts).map(r=>r.hash),inventory.hashes,'Drain receipt order differs');
  return {status:'RANKED_DRAIN_RECONCILED',existingTransactions:inventory.pending,receipts:rows.length,reverted:rows.slice(inventory.receipts).filter(r=>r.status!==1).length,newSignatures:0};
 }finally{traps.reverse().forEach(fn=>fn());}
}
async function main(){
 assert(process.argv.length===2&&process.env.CIPHEX_DRAIN_EXCLUSIVE==='1','Explicit exclusive drain invocation required');
 const timer=setTimeout(()=>{process.stderr.write('{"status":"RANKED_DRAIN_TIMEOUT"}\n');process.exit(124);},115_000);
 let provider;
 try{
  const ethers=await import('/runner/node_modules/ethers/lib.esm/index.js');
  const {newProvider,signerQueue}=await import('/runner/arena/chain.mjs');provider=newProvider();
  const journal=JSON.parse(await readFile('/matches/treasury/transactions.json','utf8')),rooms=JSON.parse(await readFile('/secrets/ranked-lobby.json','utf8'));
  const result=await reconcileOnly({signerQueue,provider,journal,rooms,ethers,evidence:'/matches/treasury'});
  const saved=JSON.parse(await readFile('/matches/treasury/transactions.json','utf8'));assert(!saved.pending&&!(saved.queued??[]).length,'Drain journal remains pending');
  console.log(JSON.stringify(result));
 }finally{clearTimeout(timer);provider?.destroy();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('{"status":"RANKED_DRAIN_STOPPED","action":"Keep original journal and worker stopped; inspect restricted evidence"}');process.exitCode=1;});
