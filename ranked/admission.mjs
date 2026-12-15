export const matchGasCeiling=2_000_000_000_000_000n;

// Setup and settlement observed across the seven maps, rounded up in gas units.
const fixedGas=[0n,0n,42_000_000n,58_000_000n,78_000_000n,92_000_000n,114_000_000n,129_000_000n,145_000_000n];
const gasPerMove=3_200_000n;

export function matchBudget({config,share,free,balance,held,treasury,sponsored,fees,deploymentGas=0n,createGas=0n}){
 const seats=config.humans+config.npcs;
 const expectedPrice=fees.gasPrice??fees.maxFeePerGas;
 if(!expectedPrice||expectedPrice<=0n)return {reason:'Sepolia fee estimate is unavailable. Try again shortly.'};
 const maxFee=fees.maxFeePerGas??expectedPrice*2n+(fees.maxPriorityFeePerGas??1n);
 const projectedGas=fixedGas[seats]+gasPerMove*BigInt(seats*config.rounds)+deploymentGas;
 const forecast=(projectedGas*expectedPrice*120n+99n)/100n;
 const createMaximum=((createGas*125n+99n)/100n)*maxFee;
 const required=forecast>createMaximum?forecast:createMaximum;
 // Slots count concurrency. Each match reserves its own quote from the pool.
 const unreserved=BigInt(share)*BigInt(free);
 const available=[unreserved,balance,matchGasCeiling].reduce((a,b)=>a<b?a:b);
 const reason=free<=0?'All match slots are in use.':
  held+sponsored>treasury?'The sponsor has insufficient test tokens.':
  required>matchGasCeiling?'This configuration exceeds the per-match gas limit. Choose fewer rounds or seats.':
  required>available?'The sponsor has insufficient gas budget for this match.':'';
 return {required:String(required),available:String(available),reason};
}
