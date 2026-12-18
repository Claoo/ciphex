// Runs ONLY inside an isolated container on the VM. Never prints private keys/raw tx.
import {readFile,writeFile,rename,open,chmod,mkdir} from 'node:fs/promises';
import {Wallet,Transaction,JsonRpcProvider,parseEther,formatEther,keccak256} from '/runner/node_modules/ethers/lib.esm/index.js';
let failureStage='INITIALIZE';
async function main(){
const args=new Set(process.argv.slice(2)), apply=args.has('--apply');
const dir='/staging',keyPath=dir+'/keeper',journalPath='/matches/treasury/transactions.json';
const amountArg=process.argv.find(x=>x.startsWith('--amount='));
const amount=parseEther(amountArg?.slice(9)??'0.02');
const fundingId=process.argv.find(x=>x.startsWith('--funding-id='))?.slice(13);
if(fundingId!==undefined&&!/^[a-z][a-z0-9-]{2,47}$/.test(fundingId))throw Error('Invalid explicit funding id');
if(fundingId&&process.argv.some(x=>x.startsWith('--retry-reverted=')))throw Error('Funding id and reverted retry are mutually exclusive');
if(amount<=0n||amount>parseEther(fundingId?'0.20':'0.05'))throw Error('Funding outside bounded amount');
await mkdir(dir,{recursive:true,mode:0o700});
if(args.has('--init')){
 try{const h=await open(keyPath,'wx',0o600);try{await h.writeFile(Wallet.createRandom().privateKey+'\n');}finally{await h.close();}}catch(e){if(e.code!=='EEXIST')throw e;}
 await chmod(keyPath,0o600);
}
const recipient=new Wallet((await readFile(keyPath,'utf8')).trim()).address;
failureStage='RPC_AND_IDENTITY';
const provider=new JsonRpcProvider(process.env.SOLO_RPC??'https://ethereum-sepolia-rpc.publicnode.com',undefined,{batchMaxCount:1});
if(Number((await provider.getNetwork()).chainId)!==11155111)throw Error('Sepolia only');
const sponsor=new Wallet((await readFile(process.env.SOLO_KEEPER_FILE??'/run/secrets/keeper','utf8')).trim(),provider);
if(process.env.CIPHEX_SPONSOR&&sponsor.address.toLowerCase()!==process.env.CIPHEX_SPONSOR.toLowerCase())throw Error('Sponsor mismatch');
if(sponsor.address===recipient)throw Error('Staging key must differ');
const baseLabel='staging-fund:'+recipient.toLowerCase()+':'+(fundingId??'v1');
let label=baseLabel;
failureStage='JOURNAL_READ';
const journal=JSON.parse(await readFile(journalPath,'utf8'));
if(!Array.isArray(journal.receipts)||!Object.hasOwn(journal,'pending')||(journal.queued??[]).length)throw Error('Journal not idle');
const retry=process.argv.find(x=>x.startsWith('--retry-reverted='))?.slice(17);
if(retry){
 failureStage='CONFIRMED_REVERT_RETRY';
 if(!/^0x[0-9a-f]{64}$/i.test(retry))throw Error('Invalid reverted hash');
 const prior=journal.receipts.find(r=>r.label===baseLabel&&r.hash===retry&&r.status===0);
 if(!prior)throw Error('Original reverted receipt required');
 const [receipt,tx]=await Promise.all([provider.getTransactionReceipt(retry),provider.getTransaction(retry)]);
 if(receipt?.status!==0||receipt.from?.toLowerCase()!==sponsor.address.toLowerCase()||tx?.from?.toLowerCase()!==sponsor.address.toLowerCase()||tx?.to?.toLowerCase()!==recipient.toLowerCase()||tx.value!==amount||tx.chainId!==11155111n)throw Error('Reverted transfer mismatch');
 label='staging-fund:'+recipient.toLowerCase()+':v2';
}
const recorded=journal.receipts.find(r=>r.label===label);
if(recorded){console.log(JSON.stringify({alreadyFunded:true,recipient,hash:recorded.hash,status:recorded.status}));process.exit(recorded.status===1?0:1);}
if(journal.pending&&journal.pending.label!==label)throw Error('Other pending transaction');
async function save(){const temp=journalPath+'.staging-tmp';await writeFile(temp,JSON.stringify(journal,null,2)+'\n',{mode:0o600});await rename(temp,journalPath);}
const [balance,recipientBalance,fees,estimate]=await Promise.all([provider.getBalance(sponsor.address),provider.getBalance(recipient),provider.getFeeData(),provider.estimateGas({from:sponsor.address,to:recipient,value:amount})]);
failureStage='FUNDING_LIMITS';
const gasLimit=(estimate*125n+99n)/100n,maxPriorityFeePerGas=fees.maxPriorityFeePerGas??1n,maxFeePerGas=fees.maxFeePerGas??(fees.gasPrice??1n)*2n+maxPriorityFeePerGas;
if(gasLimit>500000n)throw Error('Unexpected native transfer gas');
const maximumGasCost=gasLimit*maxFeePerGas;
if(maximumGasCost>parseEther('0.001'))throw Error('Transfer gas exceeds 0.001 SepETH cap');
if(balance<amount+maximumGasCost+parseEther('0.05'))throw Error('Keep at least 0.05 SepETH on sponsor');
console.log(JSON.stringify({mode:apply?'apply':'dry-run',sponsor:sponsor.address,recipient,amount:formatEther(amount),sponsorBalance:formatEther(balance),recipientBalance:formatEther(recipientBalance),estimatedGas:String(estimate),gasLimit:String(gasLimit),maximumGasCost:formatEther(maximumGasCost),retryOf:retry??null}));
if(!apply)process.exit(0);
if(process.env.CIPHEX_STAGING_EXCLUSIVE!=='1')throw Error('Use stopped-worker orchestrator');
if(!journal.pending){
 failureStage='NONCE_GUARD';
 const nonce=await provider.getTransactionCount(sponsor.address,'pending');
 const lastNonce=journal.receipts.at(-1)?.preflight?.nonce;
 if(!Number.isInteger(lastNonce)||nonce!==lastNonce+1)throw Error('Untracked sponsor nonce; reconcile first');
 const raw=await sponsor.signTransaction({to:recipient,value:amount,chainId:11155111,type:2,nonce,gasLimit,maxFeePerGas,maxPriorityFeePerGas});
 failureStage='PENDING_PERSIST';
 journal.pending={label,hash:keccak256(raw),raw,preflight:{at:Date.now(),nonce,estimate:String(estimate),limit:String(gasLimit),maxFeeWei:String(maxFeePerGas),maxCostWei:String(maximumGasCost)}};
 await save();
}
const pending=journal.pending;
failureStage='PENDING_VALIDATE';
if(keccak256(pending.raw)!==pending.hash)throw Error('Pending hash mismatch');
const signed=Transaction.from(pending.raw);
if(signed.from?.toLowerCase()!==sponsor.address.toLowerCase()||signed.to?.toLowerCase()!==recipient.toLowerCase()||signed.value!==amount||signed.chainId!==11155111n||signed.nonce!==pending.preflight.nonce)throw Error('Pending transfer differs');
let receipt=await provider.getTransactionReceipt(pending.hash);
failureStage='BROADCAST_OR_RECEIPT';
if(!receipt){try{await provider.broadcastTransaction(pending.raw);}catch{if(!await provider.getTransaction(pending.hash))throw Error('Funding broadcast unavailable; retain journal');}receipt=await provider.waitForTransaction(pending.hash,1,45000);}
if(!receipt)throw Error('Pending receipt; keep journal and resume old worker');
if(receipt.from.toLowerCase()!==sponsor.address.toLowerCase())throw Error('Receipt signer mismatch');
failureStage='RECEIPT_PERSIST';
journal.receipts.push({label,hash:pending.hash,preflight:pending.preflight,observedAt:Date.now(),status:receipt.status,block:receipt.blockNumber,contractAddress:receipt.contractAddress,gasUsed:String(receipt.gasUsed),costWei:String(receipt.fee)});
journal.pending=null;await save();
if(receipt.status!==1)throw Error('Funding reverted');
failureStage='PUBLIC_FUNDING_RECORD';
await writeFile(dir+'/funding.json',JSON.stringify({recipient,hash:receipt.hash,amount:String(amount),block:receipt.blockNumber},null,2),{mode:0o600});
console.log(JSON.stringify({funded:true,recipient,hash:receipt.hash,block:receipt.blockNumber}));
}
main().catch(()=>{console.error('STAGING_FAILURE:'+failureStage);process.exitCode=1;});
