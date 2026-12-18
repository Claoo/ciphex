// Setup and settlement observed across the seven maps, rounded up in gas units.
const fixedGas=[0n,0n,42_000_000n,58_000_000n,78_000_000n,92_000_000n,114_000_000n,129_000_000n,145_000_000n];
const gasPerMove=3_200_000n;

export function matchBudget({config,free,balance,gasAvailable,held,treasury,sponsored,fees,deploymentGas=0n,createGas=0n}){
 const seats=config.humans+config.npcs;
 const expectedPrice=fees.gasPrice??fees.maxFeePerGas;
 if(!expectedPrice||expectedPrice<=0n)return {reason:'Sepolia fee estimate is unavailable. Try again shortly.'};
 const maxFee=fees.maxFeePerGas??expectedPrice*2n+(fees.maxPriorityFeePerGas??1n);
 const projectedGas=fixedGas[seats]+gasPerMove*BigInt(seats*config.rounds)+deploymentGas;
 const forecast=(projectedGas*expectedPrice*120n+99n)/100n;
 const createMaximum=((createGas*125n+99n)/100n)*maxFee;
 const required=forecast>createMaximum?forecast:createMaximum;
 // This remains a full-match forecast for admission/prepayment, never an
 // execution cap. Maker-funded checkout deposits the quoted gas before launch.
 const current=gasAvailable==null?BigInt(balance):BigInt(gasAvailable)<BigInt(balance)?BigInt(gasAvailable):BigInt(balance);
 const available=current+(config.funding==='maker'?required:0n);
 const reason=free<=0?'All match slots are in use.':
  held+sponsored>treasury?'The sponsor has insufficient test tokens.':
  required>available?'The sponsor has insufficient gas balance for the estimated match cost.':'';
 return {required:String(required),available:String(available),reason};
}
