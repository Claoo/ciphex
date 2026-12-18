// Fresh legacy-v9 staging contracts; no production key, journal or manifests.
import assert from 'node:assert/strict';
import {readFile,writeFile,rename,access} from 'node:fs/promises';
import {Wallet,Contract,parseEther,keccak256,getAddress,getCreateAddress,toQuantity} from '/runner/node_modules/ethers/lib.esm/index.js';
import {NAMES,artifactName,gasGuard,deployFresh,deploymentOrder,constructorArgs,deploymentGasLimit} from './deploy-model.mjs';
import {verifyLibraries,parsePublicJSON} from './library-verification.mjs';
let phase='VALIDATE_MOUNTS',contract=null;
const onStage=(p,n)=>{phase=p;contract=n;};
async function main(){
 const apply=process.argv.includes('--apply');
 assert.equal(process.env.SOLO_KEEPER_FILE,'/staging/keeper');assert(!process.env.CIPHEX_LOCAL_ADAPTIVE_MANIFEST);
 for(const path of ['/matches/treasury/transactions.json','/secrets/ranked-lobby.json','/run/secrets/keeper']){try{await access(path);throw Error('Production-like mount forbidden');}catch(e){if(e.code!=='ENOENT')throw e;}}
 const {newProvider,signerQueue}=await import('/runner/arena/chain.mjs');const {linkedFactory}=await import('/runner/arena/deployment.mjs');
 phase='RPC_CHAIN';
 const provider=newProvider();assert.equal(Number((await provider.getNetwork()).chainId),11155111);
 phase='READ_STAGING_KEY';const keeper=new Wallet((await readFile('/staging/keeper','utf8')).trim()).address;
 phase='READ_CONFIG';const config=parsePublicJSON(await readFile('/staging/config.json','utf8'));assert(config.schema===1&&config.chainId===11155111&&!config.libraries);
 phase='CHECK_TOKEN_CODE';
 const backing=getAddress(config.backing),wrapper=getAddress(config.wrapper);assert.notEqual(await provider.getCode(backing),'0x');assert.notEqual(await provider.getCode(wrapper),'0x');
 phase='READ_MANIFEST';let state;try{state=parsePublicJSON(await readFile('/staging/deployment.json','utf8'));}catch(e){if(e.code!=='ENOENT')throw e;state={kind:'fresh-v9-staging-v1',schema:2,chainId:11155111,keeper,backing,wrapper,addresses:{},transactions:{}};}
 const artifacts={};for(const name of NAMES){onStage('READ_ARTIFACT',name);const n=artifactName(name);artifacts[name]=parsePublicJSON(await readFile('/runner/ranked/compiled/'+n+'.sol/'+n+'.json','utf8'));}
 if(config.reuseVerifiedLibraries===true){
  onStage('READ_VERIFIED_LIBRARIES',null);const saved=parsePublicJSON(await readFile('/staging/verified-libraries.json','utf8'));assert(saved.kind==='candidate-byte-exact-libraries'&&saved.chainId===11155111);
  const addresses=Object.fromEntries(Object.entries(saved.libraries).map(([name,value])=>[name,value.address]));
  const verified=await verifyLibraries({artifacts,addresses,getCode:a=>provider.getCode(a),hash:keccak256,onStage});assert.deepEqual(verified,saved.libraries);
  for(const [name,value] of Object.entries(verified)){assert(!state.addresses[name]||state.addresses[name]===value.address,'Cannot replace existing staged library');state.addresses[name]=value.address;}
  state.reusedLibraries=verified;
 }else assert(!state.reusedLibraries,'Previously reused libraries require explicit verification');
 onStage('READ_JOURNAL',null);let journal;try{journal=parsePublicJSON(await readFile('/staging/transactions.json','utf8'));}catch(e){if(e.code!=='ENOENT')throw e;journal={receipts:[],pending:null};}
 assert(!journal.pending&&!(journal.queued??[]).length,'Pending staging transaction requires reconciliation before planning');
 // Recover a confirmed deployment whose journal was saved before its manifest.
 // deployFresh below revalidates the full expected candidate creation input.
 for(const name of NAMES){if(state.addresses[name])continue;const receipt=journal.receipts.find(r=>r.label==='v9:deploy '+name&&r.status===1);if(!receipt)continue;assert(receipt.contractAddress);const tx=await provider.getTransaction(receipt.hash);assert(tx?.from?.toLowerCase()===keeper.toLowerCase()&&!tx.to);state.addresses[name]=receipt.contractAddress;state.transactions[name]={hash:receipt.hash,creationHash:keccak256(tx.data)};}
 await deployFresh({apply:false,state,keeper,backing,wrapper,artifacts,hash:keccak256,makeFactory:linkedFactory,provider,onStage,save:async()=>{throw Error('Dry-run write forbidden');}});
 onStage('READ_NONCE_FEES_BALANCE',null);
 const nonce=await provider.getTransactionCount(keeper,'pending'),fees=await provider.getFeeData(),balance=await provider.getBalance(keeper),maxFee=fees.maxFeePerGas??(fees.gasPrice??1n)*2n+(fees.maxPriorityFeePerGas??1n);
 const predicted=structuredClone(state);let next=nonce,total=0n;const projections=[];
 for(const name of deploymentOrder(artifacts)){
  if(predicted.addresses[name])continue;
  onStage('PROJECT_CREATION',name);
  const factory=linkedFactory(artifacts[name],predicted.addresses),tx=await factory.getDeployTransaction(...constructorArgs(name,predicted));
  // Factory checks model code.length; a read-only RPC state override provides only
  // that predicate. It does not execute or persist a simulated model on-chain.
  const override=name==='GameFactoryV9'?{[predicted.addresses.RankArenaV9]:{code:'0x00'}}:null;
  onStage(override?'PROJECT_FACTORY_STATE_OVERRIDE':'PROJECT_ESTIMATE',name);
  const estimate=override?BigInt(await provider.send('eth_estimateGas',[{from:keeper,data:tx.data},'latest',override])):await provider.estimateGas({...tx,from:keeper});
  const limit=deploymentGasLimit(name,estimate),cost=limit*maxFee;total+=cost;
  projections.push({name,estimate:String(estimate),gasLimit:String(limit),maximumCostWei:String(cost),counterfactual:!!override});
  predicted.addresses[name]=getCreateAddress({from:keeper,nonce:next++});
 }
 const spent=journal.receipts.reduce((v,r)=>v+BigInt(r.costWei),0n),budget=parseEther('0.20'),reserve=parseEther('0.001');
 const affordable=spent+total<=budget&&balance>=total+reserve&&projections.every(p=>BigInt(p.maximumCostWei)<=parseEther('0.05'));
 console.log(JSON.stringify({mode:apply?'apply':'dry-run',keeper,nonce,projections,maximumRemainingCostWei:String(total),spentWei:String(spent),balanceWei:String(balance),reserveWei:String(reserve),affordable,perTransactionCapWei:String(parseEther('0.05')),totalCapWei:String(budget)}));
 if(!apply)return;
 onStage('AFFORDABILITY_GUARD',null);
 assert(affordable,'Insufficient staging budget before first transaction');
 phase='OPEN_STAGING_LEDGER';const ledger=await signerQueue(provider,{evidence:'/staging',deploymentMargin:15n,budget,guard:gasGuard});assert.equal(ledger.address,keeper);
 const save=async s=>{await writeFile('/staging/deployment.json.tmp',JSON.stringify(s,null,2)+'\n',{mode:0o600});await rename('/staging/deployment.json.tmp','/staging/deployment.json');};
 const report=await deployFresh({apply,state,keeper,backing,wrapper,artifacts,hash:keccak256,makeFactory:linkedFactory,provider,ledger,save,onStage});
 onStage('VERIFY_DEPLOYED_CONFIGURATION',null);
 await save(state);
 if(state.addresses.RankArenaV9){const c=new Contract(state.addresses.RankArenaV9,['function keeper() view returns(address)','function token() view returns(address)'],provider);assert.equal(await c.keeper(),keeper);assert.equal(await c.token(),wrapper);}
 if(state.addresses.GameFactoryV9){const c=new Contract(state.addresses.GameFactoryV9,['function keeper() view returns(address)','function model() view returns(address)'],provider);assert.equal(await c.keeper(),keeper);assert.equal((await c.model()).toLowerCase(),state.addresses.RankArenaV9.toLowerCase());}
 if(state.addresses.MatchCheckoutV8){const c=new Contract(state.addresses.MatchCheckoutV8,['function keeper() view returns(address)','function backing() view returns(address)','function wrapper() view returns(address)'],provider);assert.equal(await c.keeper(),keeper);assert.equal(await c.backing(),backing);assert.equal(await c.wrapper(),wrapper);}
 console.log(JSON.stringify(report));
}
main().catch(error=>{
 const result={error:'STAGING_DEPLOY_STOPPED',phase,contract};
 if(['ENOENT','EACCES','EPERM','NETWORK_ERROR','TIMEOUT','SERVER_ERROR','BAD_DATA','INSUFFICIENT_FUNDS','CALL_EXCEPTION','NONCE_EXPIRED','REPLACEMENT_UNDERPRICED'].includes(error.code))result.code=error.code;
 else if(error instanceof SyntaxError)result.code='INVALID_JSON';else if(error.code==='ERR_ASSERTION')result.code='VALIDATION_FAILED';
 if(Number.isInteger(error.info?.error?.code))result.rpcCode=error.info.error.code;
 if(error.diagnostic)for(const k of ['reason','expectedBytes','actualBytes','firstMismatchByte'])result[k]=error.diagnostic[k];
 console.error(JSON.stringify(result));process.exitCode=1;
});
