// Run inside the exact reviewed candidate image; no deployment without --apply.
import assert from 'node:assert/strict';
import {readFile,writeFile,rename,open,unlink} from 'node:fs/promises';
import {NAMES,EXTRA,RULESET,address,validateConfig,validateBundle,validateState,quote,execute,budgetCheck,deploymentSpend,transactionGuard,argsFor,profiles,checkpointInventory,reconcileGuard} from './model.mjs';
import {verifyPackagedDeployment} from '../../ranked/adaptive-runtime.mjs';
let phase='CONFIG',contract=null,provider,lock;
const root='/adaptive',onStage=(p,n)=>{phase=p;contract=n;};
const json=async path=>JSON.parse(await readFile(path,'utf8'));
async function optional(path,fallback){try{return await json(path);}catch(e){if(e.code!=='ENOENT')throw e;return fallback;}}
async function save(path,value){await writeFile(path+'.tmp',JSON.stringify(value,null,2)+'\n',{mode:0o600});await rename(path+'.tmp',path);}
async function main(){
 const apply=process.argv.includes('--apply'),reconcile=process.argv.includes('--reconcile');
 assert(process.argv.slice(2).every(a=>['--apply','--reconcile'].includes(a))&&!(apply&&reconcile),'Unknown/mixed operation');
 const config=validateConfig(await json(root+'/config.json'));
 const bundle=await json('/runner/ranked/compiled/adaptive-release-artifacts.json'),artifacts=validateBundle(bundle);config.bundleHash=bundle.bundleHash;
 const {topologyCatalog}=await import('/runner/ranked/public/topology-catalog.mjs');assert.equal(config.topologyHash,topologyCatalog.hash,'Candidate topology differs');
 const e=await import('/runner/node_modules/ethers/lib.esm/index.js');
 const {newProvider,signerQueue}=await import('/runner/arena/chain.mjs');
 const {linkedFactory}=await import('/runner/arena/deployment.mjs');
 phase='CHAIN';provider=newProvider();assert.equal(Number((await provider.getNetwork()).chainId),11155111);
 const keeper=e.getAddress(config.keeper),createAddress=(from,nonce)=>e.getCreateAddress({from,nonce});
 const totalCap=e.parseEther(config.caps.total),perTxCap=e.parseEther(config.caps.perTransaction),reserve=e.parseEther(config.caps.reserve);
 assert(totalCap>0n&&perTxCap>0n&&reserve>0n);
 // The orchestrator owns the actual process stop and host lock. This marker is
 // an explicit attestation, not a substitute for checking those processes.
 if(apply||reconcile){
  phase='EXCLUSIVE_SIGNER';assert.equal(process.env.CIPHEX_ADAPTIVE_EXCLUSIVE,'1');
  const evidence=await json(root+'/exclusive.json');assert(evidence.deploymentId===config.deploymentId&&evidence.image===config.image&&address(evidence.keeper)===address(keeper)&&evidence.workersStopped===true&&evidence.chainId===11155111);
  assert(Number.isFinite(evidence.at)&&Date.now()-evidence.at>=0&&Date.now()-evidence.at<30*60*1000,'Exclusive attestation expired');
  lock=await open(root+'/deploy.lock','wx',0o600);await lock.writeFile(JSON.stringify({deploymentId:config.deploymentId,pid:process.pid}));
 }
 const journalDir=process.env.ADAPTIVE_JOURNAL_DIR??root+'/journal';
 assert(journalDir.startsWith('/')&&!journalDir.includes('..'),'Absolute journal path required');
 if(config.scope==='production')assert(process.env.ADAPTIVE_JOURNAL_DIR,'Explicit existing sponsor journal required');
 let journal=await optional(journalDir+'/transactions.json',{receipts:[],pending:null});
 let balance=await provider.getBalance(keeper);
 const guard=transactionGuard({id:config.deploymentId,totalCap,perTxCap,reserve,balance:()=>balance});
 phase='JOURNAL';assert(!journal.receipts.some(r=>r.label.startsWith(config.deploymentId+':')&&r.status!==1),'Reverted deployment requires a new reviewed deployment id');if(!reconcile)assert(!journal.pending&&!(journal.queued??[]).length,'Pending sender requires explicit reconciliation');
 let state=await optional(root+'/deployment.json',{schema:1,kind:'fresh-adaptive-sepolia-v1',chainId:11155111,deploymentId:config.deploymentId,bundleHash:bundle.bundleHash,topologyHash:config.topologyHash,keeper,token:config.token,backing:config.backing,addresses:{},transactions:{},codeHashes:{}});
 validateState(state,config,bundle.bundleHash);
 const makeTransaction=async(name,addresses)=>linkedFactory(artifacts[name],addresses).getDeployTransaction(...argsFor(name,config,addresses));
 // Read-only recovery from the sender's receipt journal; validate creation input
 // and runtime before trusting any address or updating a checkpoint.
 const recorded=label=>journal.receipts.findLast(r=>r.label===label&&r.status===1);
 checkpointInventory(state,recorded,config.deploymentId);
 phase='VERIFY_CHECKPOINT';await execute({apply:false,state,config,artifacts,makeTransaction,provider,ledger:{recorded},save:async()=>{throw Error('Read-only operation');},hash:e.keccak256,createAddress,onStage});
 if(reconcile){
  phase='RECONCILE_VERIFY';const pending=[journal.pending,...(journal.queued??[])].filter(Boolean),expectedData={};
  for(const entry of pending){const name=entry.label.slice((config.deploymentId+':deploy ').length);assert(NAMES.includes(name)&&!state.addresses[name],'Unexpected pending deployment');expectedData[name]=(await makeTransaction(name,state.addresses)).data;}
  reconcileGuard({pending,receipts:journal.receipts,config,totalCap,perTxCap,reserve,balance,parse:e.Transaction.from,hash:e.keccak256,expectedData});
  const ledger=await signerQueue(provider,{evidence:journalDir,budget:null,guard,deploymentMargin:15n});assert.equal(address(ledger.address),address(keeper));await ledger.reconcile();
  console.log(JSON.stringify({status:'RECONCILED',deploymentId:config.deploymentId,receipts:ledger.receipts().length}));return;
 }
 phase='TOKEN_IDENTITIES';const token=new e.Contract(config.token,['function underlying() view returns(address)','function rate() view returns(uint256)'],provider);
 assert.equal(address(await token.underlying()),address(config.backing));assert.equal(await token.rate(),1_000_000_000_000n);assert.notEqual(await provider.getCode(config.backing),'0x');
 phase='QUOTE';const [nonce,latest,fees]=await Promise.all([provider.getTransactionCount(keeper,'pending'),provider.getTransactionCount(keeper,'latest'),provider.getFeeData()]);assert.equal(nonce,latest,'Untracked pending signer transaction');
 const last=journal.receipts.at(-1);if(last)assert.equal(nonce,last.preflight.nonce+1,'Sender journal nonce differs; reconcile externally before continuing');
 const maxFee=fees.maxFeePerGas??(fees.gasPrice??1n)*2n+(fees.maxPriorityFeePerGas??1n);
 const plan=await quote({state,artifacts,nonce,keeper,maxFee,makeTransaction,createAddress,estimate:async(tx,override)=>{
  phase=override?'ESTIMATE_FACTORY_OVERRIDE':'ESTIMATE';return override?BigInt(await provider.send('eth_estimateGas',[{from:keeper,data:tx.data},'latest',override])):provider.estimateGas({...tx,from:keeper});
 }});
 balance=await provider.getBalance(keeper);const spent=deploymentSpend(journal.receipts,config.deploymentId),budget=budgetCheck({projections:plan.projections,balance,spent,totalCap,perTxCap,reserve});
 console.log(JSON.stringify({status:'QUOTE',mode:apply?'apply':'dry-run',deploymentId:config.deploymentId,image:config.image,bundleHash:bundle.bundleHash,keeper,nonce,projections:plan.projections,maximumRemainingCostWei:String(budget.total),spentWei:String(spent),balanceWei:String(balance),reserveWei:String(reserve),totalCapWei:String(totalCap),perTransactionCapWei:String(perTxCap),affordable:budget.affordable}));
 if(!apply)return;
 phase='BUDGET';assert(budget.affordable,'Deployment cannot complete inside reviewed budget');
 const ledger=await signerQueue(provider,{evidence:journalDir,deploymentMargin:15n,budget:null,guard});assert.equal(address(ledger.address),address(keeper));
 const planned=new Map(plan.projections.map(p=>[p.name,p.nonce]));
 await execute({apply:true,state,config,artifacts,provider,ledger,save:s=>save(root+'/deployment.json',s),hash:e.keccak256,createAddress,onStage,makeTransaction:async(name,addresses)=>{
  balance=await provider.getBalance(keeper);const tx=await makeTransaction(name,addresses);return planned.has(name)?{...tx,nonce:planned.get(name)}:tx;
 }});
 phase='VERIFY_PROFILE';const model=new e.Contract(state.addresses.RankArenaV9Adaptive,['function rulesetId() pure returns(string)','function initialReserveFor(uint8,uint8) pure returns(uint8)'],provider);
 assert.equal(await model.rulesetId(),RULESET);for(const p of profiles())assert.equal(Number(await model.initialReserveFor(p.seats,p.rounds)),p.reserve,'On-chain reserve differs');
 let rejected=false;try{await model.initialReserveFor(8,61);}catch{rejected=true;}assert(rejected,'Out-of-range rounds accepted');
 const libraries=Object.fromEntries(NAMES.slice(0,7).map(name=>[name,state.addresses[name]]));
 const codeHashes={...Object.fromEntries(NAMES.slice(0,7).map(name=>[name,state.codeHashes[name]])),model:state.codeHashes.RankArenaV9Adaptive,factory:state.codeHashes.GameFactoryV8,checkout:state.codeHashes.MatchCheckoutV8};
 const manifest={schema:1,rulesetId:RULESET,chainId:11155111,deploymentId:config.deploymentId,topologyHash:config.topologyHash,image:config.image,bundleHash:bundle.bundleHash,keeper,token:config.token,backing:config.backing,model:state.addresses.RankArenaV9Adaptive,factory:state.addresses.GameFactoryV8,checkout:state.addresses.MatchCheckoutV8,libraries,codeHashes};
 phase='VERIFY_PACKAGED_RUNTIME';await verifyPackagedDeployment(manifest,{bundle,getCode:a=>provider.getCode(a),hash:e.keccak256,createAddress});
 await save(root+'/manifest.json',manifest);console.log(JSON.stringify({status:'ADAPTIVE_DEPLOYMENT_VERIFIED',deploymentId:config.deploymentId,contracts:10,profiles:21,manifest:'/adaptive/manifest.json'}));
}
try{await main();}catch(error){const result={status:'ADAPTIVE_DEPLOY_STOPPED',phase,contract,action:'Keep journal/checkpoint; do not delete or automatically retry reverted transactions'};
 if(['ENOENT','EACCES','EEXIST','NETWORK_ERROR','TIMEOUT','SERVER_ERROR','BAD_DATA','INSUFFICIENT_FUNDS','CALL_EXCEPTION','NONCE_EXPIRED','ERR_ASSERTION'].includes(error.code))result.code=error.code;
 console.error(JSON.stringify(result));process.exitCode=1;
}finally{provider?.destroy();if(lock){await lock.close();await unlink('/adaptive/deploy.lock');}}
