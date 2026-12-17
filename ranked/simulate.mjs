// Clear, seeded reference for the Ranked contract rules and the production NPC policy.
import {layout,decide,defence} from './public/rules.mjs';
import {tactical,observe} from './tactics.mjs';
import {splitOpening} from './openings.mjs';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {random} from './openings.mjs';
export {random};
export function generate(m,seed){
 const rand=random(seed),cells=m.initial.flatMap((x,i)=>x===m.n?[i]:[]);
 const order=m.opening?.tiles??cells;
 const troops=m.cells.map(()=>10),pieces=m.cells.map(()=>0);
 const neutral=()=>rand(2)+rand(2);
 for(let i=0;i<Math.floor(cells.length/2);i++){
  const a=cells[i*2],b=cells[i*2+1],k=i%5;
  if(m.independent){
   troops[a]=neutral();troops[b]=neutral();
  }else{
   const j=rand(8)+1,value=m.opening?.pairs.has(i)?splitOpening(j):j;
   troops[order[2*i]]=value;troops[order[2*i+1]]=10-value;
  }
  const bit=rand(2),u=rand(2);
  pieces[a]=(1<<(k+bit*5))|(1<<(10+(i+u)%3));
  pieces[b]=(1<<(k+(1-bit)*5))|(1<<(10+(i+1-u)%3));
  if(!i&&cells.length%2){
   const last=cells.at(-1);troops[order.at(-1)]=m.independent?neutral():5;
   pieces[last]=(1<<(rand(2)?2:8))|(1<<(10+rand(2)));
  }
 }
 return {troops,pieces};
}
export function match(m,board,reserve,rounds=15,avoid=false,capital=10,policy='greedy',initiative=0,defendedSeat){
 const {n,homes}=m,owners=m.initial.slice(),t=board.troops.slice(),alive=homes.map(()=>true);
 for(const i of homes)t[i]=capital;
 const initialTotal=t.reduce((a,b)=>a+b,0);
 const views=homes.map(i=>({blocked:{},balances:{[i]:capital},reserve,found:{},types:0}));
 let actions=0,passes=0,attacks=0,captures=0,winner=-1,peak=10,firstU=0,spent=0;
 assert(['greedy','baseline','tactical','capital'].includes(policy));
 const tacticalPolicy=policy==='tactical'||policy==='capital';
 const books=homes.map(()=>({}));
 const blockedStart=policy==='greedy'?0:homes.filter(src=>m.links[src].every(j=>j<0||capital-1<=t[j]+defence(m,owners,j))).length;
 let transfers=0,reinforcements=0,repeatLosses=0,wonRound=0,missedPass=0,strandedPass=0,combined=0,firstTry=0,superCharged=0;
 function track(seat,o,result){
  if(policy==='greedy')return;
  const move={seat,target:o.target,sources:o.parts.map(p=>p[0]),kind:o.kind,result};
  for(let player=0;player<n;player++)observe(books[player],m,owners,player,move,player===seat?o.amount:undefined);
 }
 const visited=new Set(),wonBy=homes.map(()=>0),firstCapture=homes.map(()=>0),reachable=homes.map(()=>false);
 const capitalStats=homes.map(()=>({turns:0,exposed:0,eliminated:0,reinforce:0,transfer:0,defensive:0,preventive:0}));
 function capitalExposed(home,seat){
  const threats=new Array(n).fill(0);
  for(const src of m.links[home]){
   const enemy=owners[src];
   if(src>=0&&enemy!==seat&&enemy<n&&alive[enemy])threats[enemy]+=Math.max(0,t[src]-1);
  }
  return Math.max(...threats)>t[home]+defence(m,owners,home);
 }
 for(let slot=0;slot<n*rounds;slot++){
  const seat=(slot+initiative)%n;if(!alive[seat])continue;
  const v=views[seat],round=1+Math.floor(slot/n);
  if(round===1&&tacticalPolicy){
   const src=homes[seat];
   reachable[seat]=m.links[src].some(j=>j>=0&&owners[j]===n&&t[src]-1>t[j]+defence(m,owners,j));
   if(m.opening||m.independent)assert(reachable[seat],'Opening lost before seat '+seat);
  }
  const defendCapital=policy==='capital'&&(defendedSeat===undefined||defendedSeat===seat);
  const {order:o,defensive}=tacticalPolicy?tactical(m,owners,seat,v,books[seat],rounds-round+1,{defendCapital}):decide(m,owners,seat,v);
  const stats=capitalStats[seat];
  stats.turns++;
  if(capitalExposed(homes[seat],seat))stats.exposed++;
  if(defensive){
   stats.defensive++;
   if(o.target!==homes[seat])stats.preventive++;
  }
  actions++;
  const j=o.target;
  if(o.kind===0){
   passes++;
   // Omniscient audit only after the order is committed. Never passed to either policy.
   if(wonBy[seat]===0)strandedPass++;
   if(owners.some((owner,i)=>owner!==seat&&m.links[i].reduce((a,k)=>a+(owners[k]===seat?t[k]-1:0),0)>t[i]+defence(m,owners,i)))missedPass++;
   continue
  }
  if(o.kind===2){
   track(seat,o,1);transfers++;
   if(j===homes[seat])stats.transfer++;
   for(const [src,a]of o.parts){t[src]-=a;v.balances[src]=t[src];assert(t[src]>0)}
   t[j]+=o.amount;assert(t[j]<=10);v.balances[j]=t[j];continue
  }
  if(o.kind===3){
   track(seat,o,1);reinforcements++;
   if(j===homes[seat])stats.reinforce++;
   v.reserve-=o.amount;spent+=o.amount;t[j]+=o.amount;v.balances[j]=t[j];continue
  }
  assert.equal(o.kind,1);attacks++;
  if(o.parts.length>1)combined++;
  if(o.amount>10)superCharged++;
  const victim=owners[j],win=o.amount>t[j]+defence(m,owners,j);
  if(!win&&books[seat][j]&&o.amount<=defence(m,owners,j)+books[seat][j])repeatLosses++;
  track(seat,o,win?3:1);
  for(const [src,a]of win?o.parts:[[o.parts[0][0],1]]){
   t[src]-=a;t[j]+=a;v.balances[src]=t[src];assert(t[src]>0)
  }
  peak=Math.max(peak,t[j]);
  if(!win){if(avoid)v.blocked[j]=o.amount-defence(m,owners,j)+1;if(victim<n)views[victim].balances[j]=t[j];continue}
  const duplicate=m.retreatRequired&&!(j in v.found)&&(v.types&board.pieces[j]&63)!==0;
  if(round===1)firstTry++;
  if(!wonBy[seat])firstCapture[seat]=round;
  if(victim<n){
   delete views[victim].balances[j];
   if(homes[victim]===j&&alive[victim]){
    alive[victim]=false;
    capitalStats[victim].eliminated++;
    v.types|=views[victim].types&1023;
    for(let i=0;i<t.length;i++)if(owners[i]===victim)owners[i]=n;
    views[victim].balances={};
   }
  }
  if(avoid)for(const x of views)delete x.blocked[j];
  owners[j]=seat;v.balances[j]=t[j];captures++;visited.add(j);wonBy[seat]++;
  v.types|=board.pieces[j];v.found[j]=board.pieces[j];
  if(duplicate){
   const missing=(~v.types)&7168;
   v.types|=missing&-missing;
  }
  if(!firstU&&(v.types&7168)===7168)firstU=1+Math.floor(slot/n);
  const required=m.retreatRequired?8191:1023;
  if((v.types&required)===required){winner=seat;wonRound=round;break}
 }
 const used=views.map(v=>reserve-v.reserve);
 const winnerTroops=winner>=0?views[winner].reserve+Object.values(views[winner].balances).reduce((a,b)=>a+b,0):0;
 const entry=(capital+reserve)*0.5+17.5;
 const winnerProfit=winner>=0?+(winnerTroops*0.5-entry).toFixed(6):0;
 assert.equal(t.reduce((a,b)=>a+b,0),initialTotal+spent);
 return {firstCapture,reachable,capitalStats,completedU:views.map(v=>(v.types&7168)===7168),missedPass,strandedPass,combined,firstTry,superCharged,transfers,reinforcements,repeatLosses,blockedStart,wonRound,actions,passes,attacks,captures,winner,winnerTroops,winnerProfit,spent,peak,firstU,used,visited:visited.size,stuck:wonBy.filter(x=>x===0).length,
  unlocked:views.filter(v=>(v.types&7168)===7168).length};
}
function run(count,reserves,avoid,rounds=15,capital=10,policy='greedy'){
 const rows=[];
 for(let n=2;n<=8;n++){
  const m=layout(n),seeds=Array.from({length:count},(_,i)=>generate(m,n*100000+i));
  let base;
  for(const r of reserves){
   const games=seeds.map(b=>match(m,b,r,rounds,avoid,capital,policy));
   base??=games;
   const sum=k=>games.reduce((a,g)=>a+g[k],0),pct=(v,den=count)=>+(v*100/den).toFixed(2);
   const usage=games.flatMap(g=>g.used).sort((a,b)=>a-b);
   const wins=games.filter(g=>g.winner>=0).length;
   const positiveProfitWins=games.filter(g=>g.winner>=0&&g.winnerProfit>0).length;
   const row={n,rounds,capital,map:m.name,reserve:r,games:count,wins,
    positiveProfitWins,
    avgWinnerTroops:+(wins?sum('winnerTroops')/wins:0).toFixed(3),
    avgWinnerProfit:+(wins?sum('winnerProfit')/wins:0).toFixed(3),
    superChargedAttacks:sum('superCharged'),
    seatWins:m.homes.map((_,i)=>games.filter(g=>g.winner===i).length),
    avgCaptures:+(sum('captures')/count).toFixed(3),avgVisited:+(sum('visited')/count).toFixed(3),
    passPct:pct(sum('passes'),sum('actions')),uPct:pct(sum('unlocked'),count*n),zeroCapturePct:pct(sum('stuck'),count*n),
    meanUsed:+(sum('spent')/count/n).toFixed(3),p95Used:usage[Math.ceil(usage.length*.95)-1],
    exhaustedPct:pct(usage.filter(x=>x===r).length,usage.length),maxTroops:Math.max(...games.map(g=>g.peak)),
    winnerChanges:games.filter((g,i)=>g.winner!==base[i].winner).length};
   rows.push(row);
  }
  console.error('Done',m.name);
 }
 return rows
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const avoid=process.argv.includes('--avoid');
 const sensitivity=process.argv.includes('--sensitivity');
 const rows=process.argv.includes('--long')?[30,50].flatMap(rounds=>run(1000,[90,40,60],false,rounds)):sensitivity?[...run(1000,[15],false),...run(1000,[20],false,15,8),...run(1000,[20],false,15,6),...[5,30,50].flatMap(rounds=>run(1000,[90,20],false,rounds))]:run(1000,avoid?[90,20,10]:[90,40,20,10,5,0],avoid);
 writeFileSync(process.argv[2],JSON.stringify({avoid,seeds:'100000*n + [0..999]',rows},null,2)+'\n');
}
