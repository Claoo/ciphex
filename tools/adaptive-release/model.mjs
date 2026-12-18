import assert from 'node:assert/strict';
import {RULESET,NAMES,EXTRA,sha,address,runtime,immutableValues,validateBundle} from '../../ranked/adaptive-runtime.mjs';
export {RULESET,NAMES,EXTRA,sha,address,runtime,immutableValues,validateBundle};
export function order(artifacts){
 const done=new Set(),active=new Set(),result=[];
 function visit(name){assert(NAMES.includes(name)&&artifacts[name],'Unknown deployment dependency');if(done.has(name))return;assert(!active.has(name),'Cyclic deployment graph');active.add(name);
  const deps=Object.values(artifacts[name].linkReferences??{}).flatMap(v=>Object.keys(v));if(name==='GameFactoryV8')deps.push('RankArenaV9Adaptive');
  for(const dep of deps)visit(dep);active.delete(name);done.add(name);result.push(name);
 }NAMES.forEach(visit);return result;
}
export function argsFor(name,config,addresses){
 if(name==='RankArenaV9Adaptive')return [config.keeper,config.token];
 if(name==='GameFactoryV8')return [addresses.RankArenaV9Adaptive];
 if(name==='MatchCheckoutV8')return [config.backing,config.token,config.keeper];
 return [];
}
export function gasLimit(name,estimate){
 const limit=(estimate*(estimate>13_400_000n?115n:125n)+99n)/100n;
 const large=['RankArenaV9Adaptive','RankBoardV9Adaptive','RankSecretsV9','TopologyCatalog'].includes(name);
 assert(limit<=(large?30_000_000n:16_777_216n),'Deployment exceeds reviewed gas ceiling');return limit;
}
export function budgetCheck({projections,balance,spent=0n,totalCap,perTxCap,reserve}){
 for(const n of [balance,spent,totalCap,perTxCap,reserve])assert(typeof n==='bigint'&&n>=0n);
 assert(totalCap>0n&&perTxCap>0n&&reserve>0n,'Explicit positive caps/reserve required');
 const total=projections.reduce((sum,p)=>sum+BigInt(p.maximumCostWei),0n);
 return {total,affordable:spent+total<=totalCap&&balance>=total+reserve&&projections.every(p=>BigInt(p.maximumCostWei)<=perTxCap)};
}
export function profiles(){const rows=[];for(let n=2;n<=8;n++)for(const [i,t]of(n<=3?[20,30,45]:n<=5?[25,35,50]:[25,40,60]).entries()){const reserve=(t<=25?15:t<=40?20:25)+(n>=6?5:0);rows.push({seats:n,mode:['blitz','standard','campaign'][i],rounds:t,reserve,entry:(10+reserve)/2+17.5});}return rows;}
export function validateState(state,config,bundleHash){
 assert(state.kind==='fresh-adaptive-sepolia-v1'&&state.chainId===11155111&&config.chainId===11155111);
 assert(state.deploymentId===config.deploymentId&&state.bundleHash===bundleHash&&state.topologyHash===config.topologyHash,'Checkpoint identity differs');
 for(const key of ['keeper','backing','token'])assert(address(state[key])===address(config[key]),'Checkpoint account differs');
}
export async function execute({apply,state,config,artifacts,makeTransaction,provider,ledger,save,hash,createAddress,onStage=()=>{}}){
 validateState(state,config,config.bundleHash);if(apply)assert(address(ledger.address)===address(config.keeper),'Keeper mismatch');
 for(const name of order(artifacts)){
  const label=config.deploymentId+':deploy '+name;
  if(!apply&&!state.transactions[name]&&!ledger?.recorded(label))continue;
  onStage('creation',name);const tx=await makeTransaction(name,state.addresses),creationHash=hash(tx.data);
  let receipt=state.transactions[name];
  if(!receipt&&ledger){const saved=ledger.recorded(label);if(saved){assert(saved.contractAddress);receipt={hash:saved.hash,creationHash,address:saved.contractAddress};state.addresses[name]=receipt.address;state.transactions[name]=receipt;}}
  if(receipt){
   const [r,t]=await Promise.all([provider.getTransactionReceipt(receipt.hash),provider.getTransaction(receipt.hash)]);
   assert(r?.status===1&&address(r.contractAddress)===address(state.addresses[name]),'Receipt mismatch');assert(address(t.from)===address(config.keeper)&&!t.to&&hash(t.data)===creationHash&&receipt.creationHash===creationHash,'Creation input mismatch');
  }else{
   assert(apply,'Missing deployment; quote first');onStage('send',name);const r=await ledger.send(label,tx);assert(r.status===1&&r.contractAddress);state.addresses[name]=r.contractAddress;receipt={hash:r.hash,creationHash,address:r.contractAddress};state.transactions[name]=receipt;
   const t=await provider.getTransaction(r.hash);assert(address(t.from)===address(config.keeper)&&!t.to&&hash(t.data)===creationHash,'Creation mismatch');
  }
  onStage('runtime',name);const expected=runtime(artifacts[name],state.addresses,immutableValues(name,config,state.addresses,createAddress)),actual=await provider.getCode(state.addresses[name]);assert(actual.toLowerCase()===expected,'Runtime bytecode mismatch');
  state.codeHashes[name]=hash(actual);if(apply)await save(state);
 }
 if(state.addresses.GameFactoryV8)for(const [name,nonce]of [['GameAccount',1],['NpcController',2]]){const at=createAddress(state.addresses.GameFactoryV8,nonce);assert((await provider.getCode(at)).toLowerCase()===runtime(artifacts[name],state.addresses),'Factory child runtime mismatch');}
 return state;
}

export function validateConfig(config){
 assert(config.schema===1&&config.chainId===11155111&&['staging','production'].includes(config.scope),'Explicit Sepolia scope required');
 assert(/^adaptive-[a-zA-Z0-9][a-zA-Z0-9_-]{0,70}$/.test(config.deploymentId),'Invalid adaptive deployment id');
 assert(/^[0-9a-f]{64}$/.test(config.topologyHash),'Invalid topology hash');
 assert(/^.+@sha256:[0-9a-f]{64}$/.test(config.image),'Immutable candidate image required');
 assert(!config.libraries&&!config.reuseVerifiedLibraries,'Fresh deployment only');
 for(const name of ['keeper','backing','token'])address(config[name]);
 for(const name of ['total','perTransaction','reserve'])assert(typeof config.caps?.[name]==='string'&&/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,18})?$/.test(config.caps[name]),'Explicit decimal spending caps required');
 return config;
}
export async function quote({state,artifacts,nonce,keeper,maxFee,makeTransaction,estimate,createAddress}){
 const predicted={...state.addresses},projections=[];let next=nonce;
 for(const name of order(artifacts)){
  if(predicted[name])continue;
  const tx=await makeTransaction(name,predicted),override=name==='GameFactoryV8'?{[predicted.RankArenaV9Adaptive]:{code:'0x00'}}:null;
  const gas=await estimate(tx,override),limit=gasLimit(name,gas);
  projections.push({name,nonce:next,estimate:String(gas),gasLimit:String(limit),maximumCostWei:String(limit*maxFee),counterfactual:!!override});
  predicted[name]=createAddress(keeper,next++);
 }
 return {projections,predicted};
}
export function deploymentSpend(receipts,id){return receipts.filter(r=>r.label.startsWith(id+':')).reduce((n,r)=>n+BigInt(r.costWei),0n);}
export function transactionGuard({id,totalCap,perTxCap,reserve,balance}){return ({label,cost,receipts})=>{
 assert(label.startsWith(id+':deploy '),'Unexpected deployment transaction');
 assert(cost<=perTxCap&&deploymentSpend(receipts,id)+cost<=totalCap,'Deployment budget exceeded');
 assert(balance()>=cost+reserve,'Deployment reserve would be spent');
};}

export function checkpointInventory(state,recorded,id){
 for(const name of new Set([...Object.keys(state.addresses),...Object.keys(state.transactions),...Object.keys(state.codeHashes)])){
  assert(NAMES.includes(name),'Unknown checkpoint contract');
  const receipt=state.transactions[name]??recorded(id+':deploy '+name);
  assert(state.addresses[name]&&receipt,'Orphan checkpoint address or transaction');
  if(receipt.address??receipt.contractAddress)assert(address(receipt.address??receipt.contractAddress)===address(state.addresses[name]),'Checkpoint receipt address differs');
 }
}
export function reconcileGuard({pending,receipts,config,totalCap,perTxCap,reserve,balance,parse,hash,expectedData}){
 let reserved=0n,prior;
 for(const entry of pending){
  const name=entry.label.slice((config.deploymentId+':deploy ').length);
  assert(entry.label===config.deploymentId+':deploy '+name&&NAMES.includes(name),'Unknown pending deployment label');
  const tx=parse(entry.raw),cost=tx.gasLimit*(tx.maxFeePerGas??tx.gasPrice);
  assert(hash(entry.raw)===entry.hash&&tx.hash===entry.hash,'Pending hash differs');
  assert(address(tx.from)===address(config.keeper)&&!tx.to&&tx.value===0n&&tx.chainId===11155111n,'Pending sender/chain/value differs');
  assert(tx.data.toLowerCase()===expectedData[name]?.toLowerCase(),'Pending creation input differs');
  assert(tx.nonce===entry.preflight.nonce&&tx.gasLimit===BigInt(entry.preflight.limit)&&cost===BigInt(entry.preflight.maxCostWei),'Pending preflight differs');
  assert(tx.gasLimit===gasLimit(name,BigInt(entry.preflight.estimate)),'Pending gas limit differs');
  if(prior!==undefined)assert(tx.nonce===prior+1,'Pending nonce sequence differs');prior=tx.nonce;
  assert(cost<=perTxCap,'Pending transaction exceeds reviewed cap');reserved+=cost;
 }
 assert(deploymentSpend(receipts,config.deploymentId)+reserved<=totalCap,'Pending deployment exceeds reviewed total');
 assert(balance>=reserved+reserve,'Pending deployment would spend reserve');return reserved;
}
