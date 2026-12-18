// Separate test actor. Run exclusively before starting the staging app.
import assert from 'node:assert/strict';import {readFile,writeFile,rename,access} from 'node:fs/promises';
import {fundingAmount,fundingTarget,mintAmount,actorGasGuard,assertDeploymentReady} from './actor-model.mjs';
async function main(){
 const targetText=process.argv.find(v=>v.startsWith('--funding-target='))?.split('=')[1]??'0.02',target=fundingTarget(targetText);
 if(!process.argv.includes('--apply')){console.log(JSON.stringify({mode:'prepared-only',fundingTargetSepETH:targetText,oneTimeFunding:true,mintTargetTestTokens:500,fundingValueCapSepETH:'0.12',gasFeeCapSepETH:'0.003',keeperReserveSepETH:'0.01'}));return;}
 assert.equal(process.env.CIPHEX_STAGING_EXCLUSIVE,'1');
 try{await access('/staging/app-running');throw Error('STAGING_APP_MUST_STOP');}catch(e){if(e.code!=='ENOENT')throw e;}
 const e=await import('/runner/node_modules/ethers/lib.esm/index.js');
 const config=JSON.parse(await readFile('/staging/config.json','utf8')),deployment=JSON.parse(await readFile('/staging/deployment.json','utf8'));
 assertDeploymentReady(deployment,JSON.parse(await readFile('/staging/transactions.json','utf8')));
 assert(config.chainId===11155111&&deployment.kind==='fresh-v9-staging-v1');assert.equal(config.backing.toLowerCase(),'0x9216f67a276b4bf1d883c4ec24095c2bc53c2ef4');
 const provider=new e.JsonRpcProvider(process.env.SOLO_RPC??'https://ethereum-sepolia-rpc.publicnode.com',undefined,{batchMaxCount:1});
 assert.equal(Number((await provider.getNetwork()).chainId),11155111);
 const keeper=new e.Wallet((await readFile('/staging/keeper','utf8')).trim(),provider);assert.equal(keeper.address.toLowerCase(),deployment.keeper.toLowerCase());
 let key;try{key=(await readFile('/staging/actor','utf8')).trim();}catch(err){if(err.code!=='ENOENT')throw err;key=e.Wallet.createRandom().privateKey;await writeFile('/staging/actor',key+'\n',{mode:0o600,flag:'wx'});}
 const actor=new e.Wallet(key,provider);assert.notEqual(actor.address,keeper.address);
 let state;try{state=JSON.parse(await readFile('/staging/actor-state.json','utf8'));}catch(err){if(err.code!=='ENOENT')throw err;state={actor:actor.address,keeper:keeper.address,transactions:{}};}
 assert.equal(state.actor,actor.address);assert.equal(state.keeper,keeper.address);
 const save=async()=>{await writeFile('/staging/actor-state.json.tmp',JSON.stringify(state,null,2)+'\n',{mode:0o600});await rename('/staging/actor-state.json.tmp','/staging/actor-state.json');};
 async function tx(label,wallet,request){
  let t=state.transactions[label];
  if(!t){
   const nonce=await provider.getTransactionCount(wallet.address,'pending');assert.equal(nonce,await provider.getTransactionCount(wallet.address,'latest'),'STAGING_PENDING_NONCE');
   const fees=await provider.getFeeData(),gasLimit=(await provider.estimateGas({...request,from:wallet.address}))*125n/100n,maxFeePerGas=fees.maxFeePerGas??fees.gasPrice;
   actorGasGuard({value:BigInt(request.value??0n),gasLimit,maxFee:maxFeePerGas,balance:await provider.getBalance(wallet.address),funding:label==='fund'});
   const raw=await wallet.signTransaction({...request,nonce,chainId:11155111,type:2,gasLimit,maxFeePerGas,maxPriorityFeePerGas:fees.maxPriorityFeePerGas??0n});
   t=state.transactions[label]={raw,hash:e.keccak256(raw)};await save();
  }
  const signed=e.Transaction.from(t.raw);assert.equal(e.keccak256(t.raw),t.hash);assert.equal(signed.hash,t.hash);assert.equal(signed.from.toLowerCase(),wallet.address.toLowerCase());assert.equal(signed.to.toLowerCase(),request.to.toLowerCase());assert.equal(signed.chainId,11155111n);
  assert(signed.gasLimit*(signed.maxFeePerGas??signed.gasPrice)<=e.parseEther('0.003'));
  if(label==='fund'){assert(signed.value>0n&&signed.value<=e.parseEther('0.12'));assert.equal(signed.data,'0x');}else{assert.equal(signed.value,0n);const decoded=new e.Interface(['function mint(address,uint256)']).parseTransaction({data:signed.data});assert.equal(decoded.name,'mint');assert.equal(decoded.args[0].toLowerCase(),actor.address.toLowerCase());assert(decoded.args[1]>0n&&decoded.args[1]<=500n*10n**18n);}
  let r=await provider.getTransactionReceipt(t.hash);if(!r){if(!await provider.getTransaction(t.hash)){actorGasGuard({value:signed.value,gasLimit:signed.gasLimit,maxFee:signed.maxFeePerGas??signed.gasPrice,balance:await provider.getBalance(wallet.address),funding:label==='fund'});await provider.broadcastTransaction(t.raw);}r=await provider.waitForTransaction(t.hash,1,180000);}
  assert(r?.status===1,'STAGING_ACTOR_TX_PENDING_OR_FAILED');t.confirmed=true;await save();return t.hash;
 }
 const value=fundingAmount(await provider.getBalance(actor.address),state.transactions.fund?.confirmed===true,target);
 if(state.transactions.fund||value)await tx('fund',keeper,{to:actor.address,value});
 const token=new e.Contract(config.backing,['function balanceOf(address) view returns(uint256)','function mint(address,uint256)'],provider);
 const amount=mintAmount(await token.balanceOf(actor.address));
 if(state.transactions.mint||amount)await tx('mint',actor,await token.mint.populateTransaction(actor.address,amount));
 const result={actor:actor.address,keeper:keeper.address,backing:config.backing,ethWei:String(await provider.getBalance(actor.address)),tokenWei:String(await token.balanceOf(actor.address)),fundHash:state.transactions.fund?.hash,mintHash:state.transactions.mint?.hash};
 await writeFile('/staging/actor-info.json',JSON.stringify(result,null,2)+'\n',{mode:0o600});console.log(JSON.stringify(result));provider.destroy();
}
main().catch(()=>{console.error('STAGING_ACTOR_STOPPED: retain actor-state.json; reconcile recorded hashes before retry');process.exitCode=1;});
