import * as ranked from '../ranked/server.mjs';
import {newProvider,readRecord} from './chain.mjs';
import {bankPath,coordinator,enabled,treasuryBalance} from './treasury.mjs';
import {capacity,serialQueue} from './capacity.mjs';

const provider=newProvider();
async function status(){
 const {receipts}=await readRecord(bankPath+'/transactions.json',{receipts:[]});
 const {fundedStake,free,share,held}=capacity(ranked.entries,receipts);
 const treasury=enabled?await treasuryBalance(provider).then(balance=>balance+fundedStake).catch(()=>0):0;
 return {free,held,treasury,share:String(share)};
}

await ranked.start(coordinator(ranked),status,serialQueue());
