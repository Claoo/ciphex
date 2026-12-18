import assert from 'node:assert/strict';
import {LIBRARIES,verifyLibraryCode} from './library-verification.mjs';
export const NAMES=['RankEntry','RankBoardV9','RankSecretsV9','SettlementV9','RankCombatV9','RankAwardsV9','RankArenaV9','GameFactoryV9','MatchCheckoutV8'];
export const artifactName=name=>name==='GameFactoryV9'?'GameFactoryV8':name;
export function dependencies(name,artifact){return [...new Set([...Object.values(artifact.linkReferences??{}).flatMap(x=>Object.keys(x)),...(name==='GameFactoryV9'?['RankArenaV9']:[])])];}
export function deploymentOrder(artifacts){
 const done=new Set(),active=new Set(),order=[];
 function visit(name){assert(NAMES.includes(name),'Unrecognized dependency '+name);if(done.has(name))return;assert(!active.has(name),'Cyclic library references');assert(artifacts[name],'Missing artifact '+name);active.add(name);for(const dep of dependencies(name,artifacts[name]))visit(dep);active.delete(name);done.add(name);order.push(name);}
 NAMES.forEach(visit);return order;
}
export function gasGuard({cost,receipts=[]},total=200_000_000_000_000_000n,perTx=50_000_000_000_000_000n){assert(cost<=perTx,'Per-transaction staging gas cap');assert(receipts.reduce((v,r)=>v+BigInt(r.costWei),0n)+cost<=total,'Total staging gas cap');}
export function deploymentGasLimit(name,estimate){const limit=(estimate*(estimate>13_400_000n?115n:125n)+99n)/100n;const ceiling=['RankBoardV9','RankSecretsV9','RankArenaV9'].includes(name)?30_000_000n:16_777_216n;assert(limit<=ceiling,'Deployment gas ceiling: '+name);return limit;}
export function constructorArgs(name,state){return name==='RankArenaV9'?[state.keeper,state.wrapper]:name==='GameFactoryV9'?[state.addresses.RankArenaV9]:name==='MatchCheckoutV8'?[state.backing,state.wrapper,state.keeper]:[];}
export async function deployFresh({apply,state,keeper,backing,wrapper,artifacts,hash,makeFactory,provider,ledger,save,onStage=()=>{}}){
 onStage('VALIDATE_DEPLOYMENT_STATE',null);
 assert.equal(state.kind,'fresh-v9-staging-v1');assert.equal(state.chainId,11155111);assert.equal(state.keeper,keeper);assert.equal(state.backing,backing);assert.equal(state.wrapper,wrapper);
 if(apply)assert.equal(ledger.address,keeper,'Staging ledger keeper mismatch');
 const report=[];
 for(const name of deploymentOrder(artifacts)){
  onStage('VALIDATE_DEPENDENCIES',name);
  if(state.reusedLibraries?.[name]){
   onStage('REVERIFY_REUSED_LIBRARY',name);
   assert(LIBRARIES.includes(name),'Only libraries may be reused');const record=state.reusedLibraries[name];assert.equal(state.addresses[name],record.address);
   const code=await provider.getCode(record.address);assert.equal(hash(code),record.codeHash);assert.equal(verifyLibraryCode(name,artifacts[name],state.addresses,code),record.artifactFingerprint);
   report.push({name,address:record.address,reused:true});continue;
  }
  const missing=dependencies(name,artifacts[name]).filter(d=>!state.addresses[d]);
  if(missing.length){assert(!apply,'Missing deployed dependency');report.push({name,blockedBy:missing});continue;}
  onStage('LINK_CREATION',name);
  const factory=makeFactory(artifacts[name],state.addresses),tx=await factory.getDeployTransaction(...constructorArgs(name,state)),creationHash=hash(tx.data);
  const previous=state.transactions[name];
  if(state.addresses[name]){
   onStage('VERIFY_EXISTING_CREATION',name);
   assert(previous?.hash&&previous.creationHash===creationHash,'Existing deployment artifact/config mismatch');
   const [receipt,onchain,code]=await Promise.all([provider.getTransactionReceipt(previous.hash),provider.getTransaction(previous.hash),provider.getCode(state.addresses[name])]);
   assert(receipt?.status===1&&receipt.contractAddress?.toLowerCase()===state.addresses[name].toLowerCase(),'Existing deployment receipt mismatch');
   assert(onchain?.from?.toLowerCase()===keeper.toLowerCase()&&hash(onchain.data)===creationHash,'Existing creation input mismatch');assert(code!=='0x','Existing contract missing');
   report.push({name,address:state.addresses[name],existing:true});continue;
  }
  onStage('ESTIMATE_CREATION',name);
  const estimate=await provider.estimateGas({...tx,from:keeper});report.push({name,estimatedGas:String(estimate)});
  if(!apply)continue;
  onStage('SEND_CREATION',name);
  const receipt=await ledger.send('v9:deploy '+name,{data:tx.data});assert.equal(receipt.status,1);assert(receipt.contractAddress);
  onStage('VERIFY_NEW_CREATION',name);
  const transaction=await provider.getTransaction(receipt.hash);
  assert(transaction?.from?.toLowerCase()===keeper.toLowerCase()&&hash(transaction.data)===creationHash,'Confirmed creation input mismatch');
  state.addresses[name]=receipt.contractAddress;state.transactions[name]={hash:receipt.hash,creationHash};onStage('SAVE_MANIFEST',name);await save(state);
 }
 return {mode:apply?'apply':'dry-run',keeper,steps:report,complete:NAMES.every(n=>state.addresses[n]),partialEstimate:report.some(s=>s.blockedBy)};
}
