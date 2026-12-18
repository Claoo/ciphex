// Native-coin balances already reflect confirmed fees. Only signed, unconfirmed
// transactions still need a reservation; forecasts are not spending limits.
export function pendingGasCost(pending=[]){
 return pending.filter(Boolean).reduce((sum,entry)=>sum+BigInt(entry.preflight.maxCostWei),0n);
}
export function availableGasBalance(balance,pending=[]){
 const available=BigInt(balance)-pendingGasCost(pending);
 return available>0n?available:0n;
}
export function transactionGasCeiling(label,to){
 const legacy=/^(?:ranked-[0-9a-f]{24}|v9):deploy (?:RankArenaV7|RankArenaV9|RankSecretsV9|RankBoardV9)$/.test(label);
 const adaptive=/^adaptive-[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}:deploy (?:RankArenaV9Adaptive|RankBoardV9Adaptive|RankSecretsV9|TopologyCatalog)$/.test(label);
 return !to&&(legacy||adaptive)?30_000_000n:16_777_216n;
}
export function networkGasLimit(estimate,padded,block){
 if(!block||typeof block.gasLimit!=='bigint'||block.gasLimit<=0n||
    !Number.isSafeInteger(block.number)||block.number<0||!/^0x[0-9a-f]{64}$/i.test(block.hash??''))
  throw Object.assign(Error('Current network gas limit is unavailable'),{code:'NETWORK_GAS_LIMIT_UNAVAILABLE'});
 if(estimate>block.gasLimit)
  throw Object.assign(Error(`Estimated gas ${estimate} exceeds current network block limit ${block.gasLimit}`),{code:'TRANSACTION_GAS_LIMIT'});
 return {gasLimit:padded>block.gasLimit?block.gasLimit:padded,ceiling:block.gasLimit,
  blockNumber:block.number,blockHash:block.hash};
}
export function checkGasFunding({gasLimit,ceiling,cost,balance,reserved=0n,spent=0n,budget=null}){
 if(gasLimit>ceiling)throw Object.assign(Error(`Transaction gas limit ${gasLimit} exceeds ${ceiling}`),{code:'TRANSACTION_GAS_LIMIT'});
 if(cost+reserved>balance)throw Object.assign(Error('Sponsor has insufficient gas funds'),{code:'SPONSOR_GAS_FUNDS'});
 // Standalone/deployment tools can still choose an explicit spending budget.
 // Ranked matches pass null and are funded from the current sponsor balance.
 if(budget!=null&&cost+reserved>budget-spent)throw Object.assign(Error('Keeper gas budget limit'),{code:'KEEPER_GAS_BUDGET'});
}
