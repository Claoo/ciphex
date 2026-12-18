import * as ranked from '../ranked/server.mjs';
import {newProvider,readRecord} from './chain.mjs';
import {bankPath,coordinator,enabled,payer,treasuryBalance} from './treasury.mjs';
import {capacity,serialQueue} from './capacity.mjs';

const provider=newProvider();
async function status(){
 const {receipts,pending,queued=[]}=await readRecord(bankPath+'/transactions.json',{receipts:[]});
 const balance=enabled?await provider.getBalance(payer):0n;
 const {limit,active,fundedStake,free,share,held,available}=capacity(ranked.entries,receipts,balance,[pending,...queued]);
 const treasury=enabled?await treasuryBalance(provider).then(balance=>balance+fundedStake).catch(()=>0):0;
 return {limit,active,free,held,treasury,share:String(share),gasAvailable:String(available)};
}

await ranked.start(coordinator(ranked),status,serialQueue());
