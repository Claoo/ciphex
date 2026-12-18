// READ ONLY: no signing, writing, broadcasting, or private/raw output.
import {readFile,access} from 'node:fs/promises';
import {constants} from 'node:fs';
import {Wallet,JsonRpcProvider,formatEther,parseEther,keccak256} from '/runner/node_modules/ethers/lib.esm/index.js';
const report={mode:'read-only'};
async function main(){
 const recipient=new Wallet((await readFile('/staging/keeper','utf8')).trim()).address;
 const sponsor=new Wallet((await readFile(process.env.SOLO_KEEPER_FILE??'/run/secrets/keeper','utf8')).trim()).address;
 const provider=new JsonRpcProvider(process.env.SOLO_RPC??'https://ethereum-sepolia-rpc.publicnode.com',undefined,{batchMaxCount:1});
 const journal=JSON.parse(await readFile('/matches/treasury/transactions.json','utf8'));
 const label='staging-fund:'+recipient.toLowerCase()+':v1';
 const selected=(journal.receipts??[]).filter(r=>r.label===label);
 const compact=r=>r?{label:String(r.label).slice(0,100),hash:r.hash,nonce:r.preflight?.nonce,status:r.status,block:r.block}:null;
 Object.assign(report,{recipient,sponsor,chainId:Number((await provider.getNetwork()).chainId),receipts:journal.receipts?.length,queued:journal.queued?.length??0,last:compact(journal.receipts?.at(-1)),pending:compact(journal.pending),fundingReceipts:selected.map(compact)});
 const [latest,pending,balance]=await Promise.all([provider.getTransactionCount(sponsor,'latest'),provider.getTransactionCount(sponsor,'pending'),provider.getBalance(recipient)]);
 Object.assign(report,{providerLatestNonce:latest,providerPendingNonce:pending,recipientBalance:formatEther(balance)});
 const hash=journal.pending?.label===label?journal.pending.hash:selected.at(-1)?.hash;
 if(hash){const [receipt,tx]=await Promise.all([provider.getTransactionReceipt(hash),provider.getTransaction(hash)]);report.chainReceipt=receipt?{hash:receipt.hash,status:receipt.status,from:receipt.from,to:receipt.to,block:receipt.blockNumber,gasUsed:String(receipt.gasUsed),gasLimit:tx?String(tx.gasLimit):null,value:tx?formatEther(tx.value):null}:null;}
 const [estimate,code]=await Promise.all([provider.estimateGas({from:sponsor,to:recipient,value:parseEther('0.02')}),provider.getCode(recipient)]);
 report.currentTransferEstimate=String(estimate);report.recipientCode={empty:code==='0x',hash:keccak256(code)};
 report.writable={};for(const path of ['/matches/treasury','/matches/treasury/transactions.json','/staging']){try{await access(path,constants.W_OK);report.writable[path]=true;}catch{report.writable[path]=false;}}
 console.log(JSON.stringify(report));
}
main().catch(()=>{console.error(JSON.stringify({...report,error:'READ_ONLY_DIAGNOSTIC_FAILED'}));process.exitCode=1;});
