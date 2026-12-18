// Ranked NPC logic. The policy receives public geometry and one seat's own observations.
import {defence,linkedSystems,validate} from './public/rules.mjs';
import {openingReserve} from './public/openings.mjs';

const isV9=m=>Boolean(m.linkedSupply||m.strictRetreat||m.hangarDefense);

const plans=new WeakMap();
function catalogue(m){
 let plan=plans.get(m);
 if(plan)return plan;
 const tiles=m.initial.flatMap((owner,j)=>owner===m.n?[j]:[]);
 plan=m.cells.map((_,j)=>({home:m.homes.indexOf(j),min:1,mask:0,mate:-1}));
 for(let i=0;i<tiles.length;i++){
  const pair=i>>1,k=pair%5,last=(i^1)>=tiles.length;
  // The fragment pair schedule is public in RankSecrets.seedPair. Its random orientation is private.
  plan[tiles[i]]={home:-1,min:last?5:1+i%2,mask:last?260:(33<<k),
   mate:tiles[i^1]??-1,u:last?3:1<<(pair%3)|1<<((pair+1)%3)};
 }
 if(m.opening){
  const {tiles,pairs}=m.opening;
  tiles.forEach((j,i)=>{
   plan[j].opening=pairs.has(i>>1);
   plan[j].min=plan[j].opening?1:(i^1)>=tiles.length?5:1+i%2;
  });
 }
 plans.set(m,plan);return plan;
}

// If a legal attack failed, troops >= attack - public defence before the donation.
// Hidden debits can invalidate a lower bound. A repelled attack has a public debit.
export function observe(memory,m,before,seat,move,ownAmount,opts){
 const v9=isV9(m);
 if(v9){
  const initRes=m.initialReserve??(opts?.rounds!=null?openingReserve(opts.rounds):m.rounds!=null?openingReserve(m.rounds):10);
  if(!memory.oppReserves){
   memory.oppReserves=Array(m.n).fill(initRes);
   memory.oppSpent=Array(m.n).fill(0);
   memory.oppReinforces=Array(m.n).fill(0);
   memory.oppDead=Array(m.n).fill(false);
   if(opts?.rounds!=null||m.rounds!=null||m.initialReserve!=null)memory._initReserve=initRes;
  }else if(!memory._initReserve&&(opts?.rounds!=null||m.rounds!=null||m.initialReserve!=null)){
   memory._initReserve=initRes;
   for(let s=0;s<m.n;s++)if(!memory.oppDead?.[s])memory.oppReserves[s]=Math.max(0,initRes-(memory.oppSpent?.[s]??0));
  }
  if(move?.kind===3&&(move.result&1)&&move.seat>=0&&move.seat<m.n){
   const estAmt=seat===move.seat&&Number.isSafeInteger(ownAmount)?ownAmount:Math.min(9,Math.max(1,10-(memory[move.target]??4)));
   memory.oppSpent[move.seat]=(memory.oppSpent[move.seat]??0)+estAmt;
   memory.oppReserves[move.seat]=Math.max(0,(memory._initReserve??initRes)-memory.oppSpent[move.seat]);
   memory.oppReinforces[move.seat]=(memory.oppReinforces[move.seat]??0)+1;
  }
 }
 if(m.independent&&move){
  // Public donations shift the initial distribution. Former player territory
  // has no reliable upper bound, even after it becomes neutral again.
  const j=move.target;
  if(move.kind===4){
   for(let i=0;i<before.length;i++)if(before[i]===move.seat)memory['d'+i]=-1;
  }else if(move.kind===1&&(move.result&1)){
   if(move.result&2)memory['d'+j]=-1;
   else if(before[j]===m.n&&memory['d'+j]!==-1)memory['d'+j]=(memory['d'+j]??0)+1;
  }else if(move.kind===3&&(move.result&1)&&seat===move.seat&&Number.isSafeInteger(ownAmount)){
   memory.r=(memory.r??0)+ownAmount;
  }
 }
 if(v9){
  const eliminated=new Set();
  if(opts?.beforeAlive!==undefined&&opts?.alive!==undefined){
   for(let s=0;s<m.n;s++)if((opts.beforeAlive&(1<<s))&&!(opts.alive&(1<<s)))eliminated.add(s);
  }else if(move?.kind===1&&(move.result&2)){
   const victim=before[move.target];
   if(victim>=0&&victim<m.n&&m.homes[victim]===move.target)eliminated.add(victim);
  }
  if(move?.kind===4&&move.seat>=0&&move.seat<m.n){
   memory.oppDead[move.seat]=true;
   memory.oppReserves[move.seat]=0;
   eliminated.delete(move.seat);
  }
  for(const elim of eliminated){
   memory.oppDead[elim]=true;
   memory.oppReserves[elim]=0;
   for(let i=0;i<before.length;i++){
    if(before[i]===elim){delete memory[i];memory['d'+i]=-1;}
   }
  }
 }
 if(move?.kind===4){
  // Withdrawal can leave an empty neutral system. Its previous floor no longer applies.
  for(let i=0;i<before.length;i++)if(before[i]===move.seat)memory[i]=0;
  return;
 }
 if(!move||!(move.result&1)||move.kind<1||move.kind>3)return;
 const j=move.target;
 if(move.kind!==1||move.result&2){
  for(const i of move.sources)delete memory[i];
  delete memory[j];
  return;
 }
 // RankCombat charges one troop to the first source only on a valid repel.
 const first=move.sources[0];
 if(Object.hasOwn(memory,first))memory[first]=Math.max(1,memory[first]-1);
 if(seat===move.seat){
  const floor=ownAmount-defence(m,before,j)+1;
  if(!Number.isSafeInteger(floor))throw Error('Missing private attack amount');
  memory[j]=Math.max(1,floor,(memory[j]??0)+1);
 }else if(memory[j])memory[j]++;
}

/** Count set bits in a non-negative 32-bit mask. */
function popcount(x){
 let c=0;
 while(x){x&=x-1;c++}
 return c;
}

/** Score the fragment and Safe Retreat Code discovery value of a system. */
function opportunity(info,view,v9=false,activeTypes=view.types){
 if(info.home>=0)return 0;
 const known=view.found[info.mate]??0;
 const possible=info.mask&~known;
 const missing=possible&~activeTypes;
 const u=info.u&~(known>>10);
 const needU=u&~(activeTypes>>10);
 if(v9){
  const pScore=missing?(possible===missing?1:0.5):0;
  const uScore=needU?(needU===u?0.95:0.48):0;
  return pScore+uScore;
 }
 return (missing?(possible===missing?1:0.5):0)+(needU?(needU===u?0.24:0.12):0);
}

/** Find BFS articulation points (chokepoints) inside `seat`'s linked territory. */
function supplyArticulationPoints(m,seat,linked,balances=null){
 const points=new Map();
 const home=m.homes[seat];
 if(!linked||!linked.has(home)||linked.size<=2)return points;
 for(const u of linked){
  if(u===home)continue;
  let deg=0;
  for(const nb of m.links[u])if(nb>=0&&linked.has(nb))deg++;
  if(deg<2)continue;
  const seen=new Set([home]);
  const q=[home];
  for(let head=0;head<q.length;head++){
   for(const v of m.links[q[head]]){
    if(v>=0&&v!==u&&linked.has(v)&&!seen.has(v)){seen.add(v);q.push(v);}
   }
  }
  const cutCells=linked.size-1-seen.size;
  if(cutCells>0){
   let cutTroops=0;
   if(balances)for(const v of linked)if(v!==u&&!seen.has(v))cutTroops+=balances[v]??0;
   points.set(u,{cutCells,cutTroops});
  }
 }
 return points;
}

/** Breadth-first hop distances from `starts` across cells satisfying `passable`. */
function distanceField(m,starts,passable){
 const dist=new Int16Array(m.cells.length).fill(-1);
 const queue=[];
 for(const s of starts){
  if(s>=0&&dist[s]<0&&passable(s)){dist[s]=0;queue.push(s)}
 }
 for(let head=0;head<queue.length;head++){
  const u=queue[head],next=dist[u]+1;
  for(const v of m.links[u]){
   if(v>=0&&dist[v]<0&&passable(v)){dist[v]=next;queue.push(v)}
  }
 }
 return dist;
}

/** Collect friendly neighbor attack contributions `(src, troops)` toward `target`. */
function collectParts(m,owners,seat,target,availFn){
 const donors=m.links[target].filter(i=>i>=0&&owners[i]===seat);
 const parts=[];
 let amount=0;
 for(const i of donors){
  const offer=availFn(i);
  if(offer>0){parts.push([i,offer]);amount+=offer}
 }
 return {donors,parts,amount};
}

/** Greedily pack up to `room` troops from strongest `sources` using `availFn`. */
function packSupply(sources,room,availFn,balances){
 const sorted=sources.slice().sort((a,b)=>(balances[b]??0)-(balances[a]??0));
 const supply=[];
 let left=room;
 for(const j of sorted){
  const offered=Math.min(left,availFn(j));
  if(offered>0){supply.push([j,offered]);left-=offered}
  if(!left)break;
 }
 return {supply,total:room-left};
}

/** Estimate win probability and expected absorbed troops for a candidate target. */
function targetStats(m,owners,info,target,memory,margin,v9Stats){
 const neutral=owners[target]===m.n,capital=!neutral&&info.home===owners[target];
 const donations=memory['d'+target]??0;
 const fresh=m.independent&&neutral&&donations>=0;
 const floor=fresh?Math.max(memory[target]??0,donations):memory[target]??1;
 if(capital&&m.hangarDefense){
  const estRes=v9Stats?.oppReserve??0,reinforces=v9Stats?.oppReinforces??0;
  const unc=Math.min(estRes,reinforces*3);
  const lowDef=Math.max(floor,1+Math.max(0,estRes-unc));
  const highDef=Math.max(lowDef+9,10+estRes+unc);
  if(margin<=lowDef)return {floor:lowDef,chance:0,expectedTroops:lowDef,neutral,capital,absorbedReserve:estRes};
  const chance=Math.min(1,(margin-lowDef)/Math.max(1,highDef+1-lowDef));
  const maxWin=Math.min(highDef,margin-1);
  const expectedTroops=maxWin>=lowDef?(lowDef+maxWin)/2:lowDef;
  return {floor:lowDef,chance,expectedTroops,neutral,capital,absorbedReserve:estRes};
 }
 if(margin<=floor)return {floor,chance:0,expectedTroops:floor,neutral,capital};
 let chance=0,expectedTroops=floor;
 if(fresh){
  let totalW=0,winW=0,sumG=0;
  for(let x=0;x<=2;x++){
   const w=x===1?2:1,g=x+donations;
   if(g<floor)continue;
   totalW+=w;
   if(g<margin){winW+=w;sumG+=w*g}
  }
  if(totalW>0){
   chance=winW/totalW;
   expectedTroops=winW>0?sumG/winW:floor;
  }else{
   chance=Math.min(1,Math.max(0,margin-floor)/4);
   expectedTroops=floor+0.5;
  }
 }else if(neutral&&info.opening&&!memory[target]){
  let totalC=0,winC=0,sumG=0;
  for(const g of [1,2,3,4,6,7,8,9]){
   if(g<floor)continue;
   totalC++;
   if(g<margin){winC++;sumG+=g}
  }
  chance=totalC>0?winC/totalC:0;
  expectedTroops=winC>0?sumG/winC:floor;
 }else if(neutral){
  const base=floor===0?0:Math.max(floor,info.min);
  const upper=m.independent?Math.max(8,floor+5):info.min===5?5:info.min+7;
  chance=Math.min(1,Math.max(0,margin-base)/Math.max(1,upper+1-base));
  if(m.independent){
   // Former player tiles usually retain 1-2 trail troops unless prior repels proved more.
   const cap=Math.min(margin-1,Math.max(3,floor+1));
   expectedTroops=margin>floor?(floor+cap)/2:floor;
  }else{
   expectedTroops=margin>base?(base+Math.min(upper,margin-1))/2:base;
  }
 }else{
  const span=capital?10:6;
  chance=Math.min(1,(margin-floor)/span);
  const maxWin=Math.min(floor+span-1,margin-1);
  expectedTroops=maxWin>=floor?(floor+maxWin)/2:floor;
 }
 return {floor,chance,expectedTroops,neutral,capital};
}

/** Whether capturing `target` can immediately complete all required puzzle/retreat pieces. */
function couldClose(m,view,info,target,capital,activeTypes=view.types){
 const missP=(~activeTypes)&1023,missU=m.retreatRequired?((~activeTypes)&7168):0;
 const nP=popcount(missP),nU=popcount(missU);
 if(nP===0&&nU===0)return false;
 if(capital)return nU===0&&nP<=2;
 if(Object.hasOwn(view.found,target))return false;
 const canP=nP===0||(nP===1&&(info.mask&missP)!==0);
 const allowKtoU=!m.strictRetreat&&!isV9(m);
 const canU=nU===0||(nU===1&&(((info.u&(missU>>10))!==0)||(allowKtoU&&nP===0&&(activeTypes&info.mask&63)!==0)));
 return canP&&canU;
}

/** Active 1-3 turn capital defense: spoiling counter-attacks, approach reinforcement, and reserve floors. */
function capitalGuard(m,owners,seat,balances,reserve,memory,remaining,plan,distFromHome,linked,chokepoints,oppEstFn){
 const home=m.homes[seat],floor=new Map(),posts=[];
 if(owners[home]!==seat)return {floor};
 const hangarDef=Boolean(m.hangarDefense),hangarReserve=hangarDef?reserve:0;
 const pressure=(target,estimate,ignore=-1)=>{
  const strength=new Array(m.n).fill(0);
  for(const src of m.links[target]){
   const enemy=owners[src];
   if(src<0||src===ignore||enemy===seat||enemy===m.n)continue;
   strength[enemy]+=Math.max(estimate,(memory[src]??0)-1);
  }
  return Math.max(...strength);
 };
 const dHome=defence(m,owners,home),homeBal=balances[home]??0,effectiveHome=homeBal+hangarReserve;
 // Enemy ship counts stay encrypted. Use a public-route estimate and any lower
 // bound inferred by this seat from its own failed attacks.
 const direct=pressure(home,7);
 if(remaining>1){
  let nearEnemy=0,midEnemy=0;
  for(let i=0;i<owners.length;i++){
   if(owners[i]===seat||owners[i]===m.n)continue;
   if(distFromHome[i]===2)nearEnemy++;
   else if(distFromHome[i]===3)midEnemy++;
  }
  const hasFieldArmy=Object.entries(balances).some(([k,v])=>Number(k)!==home&&v>=5);
  if(nearEnemy>0&&(hasFieldArmy||effectiveHome>=6)){
   const keep=Math.max(1,Math.min(homeBal,3-hangarReserve));
   if(!hangarDef||keep>1)floor.set(home,keep);
  }else if(remaining>2&&midEnemy>=2&&hasFieldArmy){
   const keep=Math.max(1,Math.min(homeBal,2-hangarReserve));
   if(!hangarDef||keep>1)floor.set(home,keep);
  }
 }
 // Spoiling counter-attack against immediate (depth 1) or approaching (depth 2) threats.
 const counterStrike=(candidates,urgent)=>{
  let strike=null;
  for(const eCell of candidates){
   const dE=defence(m,owners,eCell),otherDirect=pressure(home,7,eCell);
   const homeKeep=otherDirect===0
    ?(urgent?1:Math.max(1,Math.min(homeBal,3-hangarReserve)))
    :Math.max(1,Math.max(hangarDef?1:4,otherDirect-dHome-hangarReserve+1));
   const {parts,amount}=collectParts(m,owners,seat,eCell,src=>{
    const bal=balances[src]??0;
    if(src===home)return Math.max(0,bal-homeKeep);
    const otherThreat=pressure(src,6,eCell);
    const keep=Math.max(floor.get(src)??1,otherThreat>0?Math.min(bal,Math.max(1,otherThreat-defence(m,owners,src))):1);
    return Math.max(0,bal-keep);
   });
   if(!amount)continue;
   const opp=owners[eCell];
   const stats=targetStats(m,owners,plan[eCell],eCell,memory,amount-dE,opp<m.n?oppEstFn?.(opp):undefined);
   if(amount-dE<=stats.floor||stats.chance<=0)continue;
   if(!(urgent?stats.chance>=0.5:stats.chance>=0.85))continue;
   const score=stats.chance*(4+stats.expectedTroops+(stats.capital?4:0))+Math.min(amount,15)*0.1;
   if(!strike||score>strike.score)strike={score,target:eCell,parts};
  }
  return strike;
 };
 const d1Enemies=direct?m.links[home].filter(i=>i>=0&&owners[i]!==seat&&owners[i]<m.n):[];
 if(direct){
  const minimum=direct-dHome-hangarReserve;
  const keep=Math.max(1,Math.min(homeBal,4-hangarReserve));
  if(!hangarDef||keep>1)floor.set(home,keep);
  if(remaining>1&&(!hangarDef||minimum>0)){
   const strike=counterStrike(d1Enemies,minimum>10);
   if(strike&&(minimum>10||homeBal>=minimum||strike.score>=9.5)){
    return {
     floor,
     order:{kind:1,target:strike.target,parts:strike.parts,
      reason:'Counter-attacks '+m.labels[strike.target]+' to eliminate a direct threat to the capital.'},
    };
   }
  }
  // Save the reserve when even a full garrison falls below the estimated attack.
  if((!hangarDef||minimum>0)&&minimum<=10)posts.unshift({
   target:home,minimum:Math.max(1,minimum),desired:Math.min(10,Math.max(hangarDef?1:4,minimum+3)),priority:Infinity,
  });
 }
 if(remaining>1){
  const d2Threats=[];
  for(const gateway of m.links[home]){
   if(gateway<0||owners[gateway]!==seat)continue;
   const approach=pressure(gateway,6);
   const minimum=approach-defence(m,owners,gateway);
   const cp=chokepoints?.get(gateway);
   const cpBoost=cp?12+cp.cutCells*2+Math.min(cp.cutTroops,30)*0.4:0;
   for(const e of m.links[gateway]){
    if(e>=0&&owners[e]!==seat&&owners[e]<m.n&&!d1Enemies.includes(e)&&!d2Threats.includes(e))d2Threats.push(e);
   }
   // Intervene before a breakthrough when public routes show concentrated pressure or an exposed supply chokepoint.
   if((approach>=10||(approach>=7&&(balances[gateway]??0)<minimum)||(cp&&approach>=5&&(balances[gateway]??0)<minimum))&&minimum<=10){
    posts.push({target:gateway,minimum,desired:Math.min(10,minimum+1),priority:minimum-(balances[gateway]??0)+10+cpBoost});
   }
   if(cp&&approach>0)floor.set(gateway,Math.max(floor.get(gateway)??1,Math.min(balances[gateway]??1,Math.max(1,minimum))));
  }
  if(remaining>2||chokepoints?.size){
   for(let post=0;post<owners.length;post++){
    if(owners[post]!==seat||post===home||m.links[home].includes(post))continue;
    if(linked&&!linked.has(post))continue;
    const cp=chokepoints?.get(post);
    if(!cp&&(distFromHome[post]!==2||remaining<=2))continue;
    const approach=pressure(post,6);
    const minimum=approach-defence(m,owners,post);
    const cpBoost=cp?12+cp.cutCells*2+Math.min(cp.cutTroops,30)*0.4:0;
    if((cp?approach>=5:approach>=10)&&minimum<=10&&(balances[post]??0)<minimum){
     posts.push({target:post,minimum,desired:Math.min(10,minimum+1),priority:minimum-(balances[post]??0)+cpBoost});
    }
    if(cp&&approach>0)floor.set(post,Math.max(floor.get(post)??1,Math.min(balances[post]??1,Math.max(1,minimum))));
   }
  }
  if(!direct&&d2Threats.length){
   const strike=counterStrike(d2Threats,false);
   if(strike&&strike.score>=8.5){
    return {
     floor,
     order:{kind:1,target:strike.target,parts:strike.parts,
      reason:'Counter-attacks '+m.labels[strike.target]+' to stop an approaching threat to the capital.'},
    };
   }
  }
 }
 posts.sort((a,b)=>b.priority-a.priority);
 const protectedPosts=new Map(posts.map(({target,minimum})=>[target,minimum]));
 let order;
 for(const {target,desired,minimum} of posts){
  const needed=desired-(balances[target]??0);
  if(needed<=0)continue;
  const supply=[];
  let left=needed;
  for(const src of m.links[target]){
   if(src<0||owners[src]!==seat)continue;
   const keep=Math.max(floor.get(src)??1,protectedPosts.get(src)??1);
   const spare=Math.min(left,(balances[src]??0)-keep);
   if(spare>0){supply.push([src,spare]);left-=spare}
   if(!left)break;
  }
  const why=target===home?' the capital against an adjacent threat.':
   ' '+m.labels[target]+' to protect the approach to the capital.';
  const canReinforce=(!m.linkedSupply||!linked||linked.has(target))&&!(hangarDef&&target===home);
  const transfer=needed-left,fromReserve=canReinforce?Math.min(reserve,needed):0,gain=Math.max(transfer,fromReserve);
  if(!gain||(balances[target]??0)+gain<minimum)continue;
  order=transfer>=fromReserve&&transfer>0
   ?{kind:2,target,parts:supply,reason:'Transfers troops to'+why}
   :{kind:3,target,parts:[[255,fromReserve]],reason:'Reinforces'+why};
  break;
 }
 return {floor,order};
}

/** Choose a legal tactical order from public occupancy, private view, and inferred memory. */
export function tactical(m,owners,seat,view,memory={},remaining=Infinity,{defendCapital=true,economy}={}){
 const {balances,reserve}=view,plan=catalogue(m),front=new Set(),v9=isV9(m);
 const result=(kind,target,parts,reason)=>({order:validate(m,owners,seat,view,{kind,target,parts}),reason});
 const home=m.homes[seat];
 const distFromHome=distanceField(m,[home],()=>true);
 const linked=m.linkedSupply||v9?linkedSystems(m,owners,seat):null;
 const ownTroops=reserve+Object.values(balances).reduce((a,b)=>a+b,0);
 const ownLinkedTroops=linked
  ?reserve+Object.entries(balances).reduce((sum,[k,v])=>sum+(linked.has(Number(k))?v:0),0)
  :ownTroops;
 const hasRate=Number.isFinite(economy?.rate)&&economy.rate>0;
 const initReserve=hasRate&&Number.isFinite(economy.territory)
  ?Math.max(0,economy.territory/economy.rate-10)
  :(remaining>15&&remaining<Infinity?20:10);
 const estReserve=Math.max(initReserve,reserve+(memory.r??0));
 const baseBreakEven=hasRate&&Number.isFinite(economy.prize)&&Number.isFinite(economy.fee)
  ?10+(economy.prize+economy.fee)/economy.rate+estReserve
  :hasRate&&Number.isFinite(economy.entry)
   ?economy.entry/economy.rate+Math.max(0,estReserve-initReserve)
   :45+estReserve;
 const poolTroops=v9
  ?(hasRate&&Number.isFinite(economy?.prizePool)?economy.prizePool/economy.rate
   :hasRate&&Number.isFinite(economy?.prize)?(economy.prize*m.n)/economy.rate:m.n*30)
  :0;
 const breakEvenTroops=v9?Math.max(0,baseBreakEven-poolTroops):baseBreakEven;
 const troopDeficit=Math.max(0,(breakEvenTroops+1)-ownLinkedTroops);
 const oppEst=opp=>{
  if(memory.oppDead?.[opp]||owners[m.homes[opp]]!==opp)return {oppReserve:0,oppReinforces:0};
  const spent=memory.oppSpent?.[opp]??0;
  return {oppReserve:Math.max(0,initReserve-spent),oppReinforces:memory.oppReinforces?.[opp]??0};
 };

 let activeTypes=view.types;
 const enclaveComps=[];
 const enclaveCompOf=new Map();
 if(v9){
  let linkedFound=0,enclaveFound=0;
  const enclaves=[];
  for(let i=0;i<owners.length;i++){
   if(owners[i]!==seat)continue;
   const f=view.found[i]??0;
   if(linked.has(i))linkedFound|=f;
   else{enclaveFound|=f;enclaves.push(i);}
  }
  activeTypes=(view.types&~(enclaveFound&~linkedFound))|linkedFound;
  for(const start of enclaves){
   if(enclaveCompOf.has(start))continue;
   const comp={cells:[],troops:0,frags:0};
   const q=[start];enclaveCompOf.set(start,comp);
   for(let head=0;head<q.length;head++){
    const u=q[head];comp.cells.push(u);
    comp.troops+=balances[u]??0;
    comp.frags+=popcount(view.found[u]??0);
    for(const nb of m.links[u]){
     if(nb>=0&&owners[nb]===seat&&!linked.has(nb)&&!enclaveCompOf.has(nb)){
      enclaveCompOf.set(nb,comp);q.push(nb);
     }
    }
   }
   enclaveComps.push(comp);
  }
 }
 const missP=popcount((~activeTypes)&1023),missU=m.retreatRequired?popcount((~activeTypes)&7168):0;
 const chokepoints=v9?supplyArticulationPoints(m,seat,linked,balances):null;
 const oppCuts=new Map();
 if(v9){
  for(let opp=0;opp<m.n;opp++){
   if(opp===seat||owners[m.homes[opp]]!==opp)continue;
   const oppLink=linkedSystems(m,owners,opp);
   for(const [cell,info] of supplyArticulationPoints(m,opp,oppLink))oppCuts.set(cell,info);
  }
 }

 const guard=defendCapital?capitalGuard(m,owners,seat,balances,reserve,memory,remaining,plan,distFromHome,linked,chokepoints,oppEst):null;
 if(guard?.order){
  // Before executing a passive defense, verify no high-confidence winning close is available.
  if(guard.order.kind!==1&&missP+missU>0&&(ownLinkedTroops>breakEvenTroops||remaining<=2)){
   let quickWin=null;
   for(const src in balances){
    if(balances[src]<=1)continue;
    for(const target of m.links[src]){
     if(target<0||owners[target]===seat)continue;
     const info=plan[target],d=defence(m,owners,target),opp=owners[target];
     const {parts,amount}=collectParts(m,owners,seat,target,i=>Math.max(0,(balances[i]??0)-1));
     const stats=targetStats(m,owners,info,target,memory,amount-d,v9&&opp<m.n?oppEst(opp):undefined);
     if(amount-d<=stats.floor||stats.chance<0.85)continue;
     if(!couldClose(m,view,info,target,stats.capital,activeTypes))continue;
     if(ownLinkedTroops+stats.expectedTroops>breakEvenTroops||remaining<=2){
      const score=stats.chance*(10+stats.expectedTroops);
      if(!quickWin||score>quickWin.score)quickWin={score,target,parts};
     }
    }
   }
   if(quickWin){
    const {target,parts}=quickWin;
    return result(1,target,parts,'Attacks '+m.labels[target]+(parts.length>1?' from multiple systems':'')+' to win the match.');
   }
  }
  const {kind,target,parts,reason}=guard.order;
  return {...result(kind,target,parts,reason),defensive:true};
 }
 const available=i=>Math.max(0,(balances[i]??0)-(guard?.floor.get(i)??1));
 for(const src in balances){
  for(const j of m.links[src])if(j>=0&&owners[j]!==seat)front.add(j);
 }
 const worth=j=>Object.hasOwn(view.found,j)?0:opportunity(plan[j],view,v9,activeTypes);
 const latePush=remaining<=8&&remaining<Infinity&&missP+missU>0?1+(9-remaining)*0.35:1;
 const enemyOnBoard=owners.some(o=>o!==seat&&o<m.n);
 const absorbWeight=troopDeficit>0?(enemyOnBoard?2.2+Math.min(1.6,troopDeficit*0.05):1.0):0.7;
 const fragWeight=(troopDeficit>0?(missP+missU>=2?10.0:5.5):12.0)*latePush;
 const needFragCells=missP+missU>0?m.cells.flatMap((_,j)=>owners[j]!==seat&&worth(j)>0?[j]:[]):[];
 const fragDist=needFragCells.length?distanceField(m,needFragCells,()=>true):null;
 const linkedDist=enclaveComps.length&&linked?.size?distanceField(m,[...linked],()=>true):null;
 const enclaveDist=enclaveComps.length?distanceField(m,enclaveComps.flatMap(c=>c.cells),()=>true):null;

 const scoreAttack=(target,stats,amount,margin)=>{
  const absorbEV=stats.chance*stats.expectedTroops-(1-stats.chance);
  let next=0,exits=0;
  for(const j of m.links[target]){
   if(j<0||owners[j]===seat)continue;
   next=Math.max(next,worth(j));exits++;
  }
  const tDist=distFromHome[target];
  const threatBonus=!stats.neutral&&tDist>0&&tDist<=3?(4-tDist)*2.0
   :(stats.neutral&&tDist===1&&m.links[target].some(k=>k>=0&&owners[k]!==seat&&owners[k]<m.n))?1.6:0;
  const enemyBonus=stats.neutral?0:stats.chance*(troopDeficit>0?4.0:2.0);
  const deadEnd=exits===0&&missP+missU>0;
  const hangarFinishBonus=v9&&stats.capital&&m.hangarAbsorb
   ?stats.chance*(Math.min(stats.absorbedReserve??0,15)*0.25+((stats.absorbedReserve??0)<=4?3.0:0)):0;
  const capitalBonus=(stats.capital?stats.chance*((missU>0?5.5:3.2)-(deadEnd&&remaining<=15?3.0:0)):0)+hangarFinishBonus;
  const superChargeBonus=amount>10&&stats.chance>=0.7&&exits>0?1.6:0;
  const fDist=fragDist?fragDist[target]:-1;
  const fragGuide=fDist>=0?Math.max(0,8-fDist)*(troopDeficit===0||remaining<=8?0.45:0.25):0;
  let supplyBonus=0;
  if(v9){
   const cutInfo=oppCuts.get(target);
   if(cutInfo)supplyBonus+=stats.chance*(2.5+Math.min(cutInfo.cutCells,6)*1.2);
   if(enclaveComps.length){
    const touchesLinked=m.links[target].some(nb=>nb>=0&&linked.has(nb));
    const adjComps=new Set();
    for(const nb of m.links[target])if(nb>=0&&enclaveCompOf.has(nb))adjComps.add(enclaveCompOf.get(nb));
    if(touchesLinked&&adjComps.size){
     let recTroops=0,recFrags=0;
     for(const comp of adjComps){recTroops+=comp.troops;recFrags+=comp.frags;}
     supplyBonus+=stats.chance*(4.0+Math.min(recTroops,25)*0.4+recFrags*3.0);
    }else if(touchesLinked&&enclaveDist&&enclaveDist[target]>=2&&enclaveDist[target]<=3){
     supplyBonus+=stats.chance*(1.2+(3-enclaveDist[target])*0.6);
    }else if(adjComps.size&&linkedDist&&linkedDist[target]>=2&&linkedDist[target]<=3){
     let adjTroops=0,adjFrags=0;
     for(const comp of adjComps){adjTroops+=comp.troops;adjFrags+=comp.frags;}
     supplyBonus+=stats.chance*(1.5+(3-linkedDist[target])*0.7+Math.min(adjTroops,20)*0.15+adjFrags*1.5);
    }
   }
  }
  return stats.chance*(4+worth(target)*fragWeight+next*1.6+exits*0.2+fragGuide-(deadEnd?1.5:0))
   +absorbEV*absorbWeight+enemyBonus+capitalBonus+threatBonus+superChargeBonus+supplyBonus
   +Math.min(margin,15)*0.12;
 };

 let best,fallbackClose,build;
 const closingCandidates=[];
 for(const target of front){
  const info=plan[target],d=defence(m,owners,target),opp=owners[target];
  const {donors,parts,amount}=collectParts(m,owners,seat,target,available);
  const margin=amount-d;
  const stats=targetStats(m,owners,info,target,memory,margin,v9&&opp<m.n?oppEst(opp):undefined);
  const priority=worth(target)+(stats.capital?1.5:0);
  const closes=couldClose(m,view,info,target,stats.capital,activeTypes);
  if(margin>stats.floor&&stats.chance>0){
   const score=scoreAttack(target,stats,amount,margin);
   const projected=ownLinkedTroops+stats.expectedTroops;
   const maxGainPerTurn=enemyOnBoard?3.0:1.0;
   const reachableDeficit=remaining===Infinity||(remaining>4&&troopDeficit<=(remaining-3)*maxGainPerTurn);
   const gateBlocked=closes&&projected<=breakEvenTroops&&remaining>3&&reachableDeficit;
   if(gateBlocked){
    closingCandidates.push({score,target,parts,capital:stats.capital,priority});
   }else{
    if(!best||score>best.score)best={score,target,parts,capital:stats.capital,priority,chance:stats.chance,neutral:stats.neutral};
   }
  }
  if(remaining<=1)continue;
  // Stage multi-source super-charge strikes or reinforcements when an attack is not yet overwhelming.
  if(stats.chance>=0.95&&(!(!stats.neutral&&amount<=10)))continue;
  for(const dest of donors){
   const room=10-(balances[dest]??0);if(room<=0)continue;
   // Move idle troops first. Moving between two donors for the same target adds no strength.
   const idle=m.links[dest].filter(j=>j>=0&&owners[j]===seat&&available(j)>0&&!donors.includes(j));
   const {supply,total:transfer}=packSupply(idle,room,available,balances);
   const hasOtherFront=owners.some((o,i)=>o===seat&&i!==home&&(balances[i]??0)<10&&m.links[i].some(j=>j>=0&&owners[j]!==seat));
   const canReinforce=(!m.linkedSupply||linked.has(dest))&&!(m.hangarDefense&&dest===home&&(donors.some(x=>x!==home&&(balances[x]??0)<10)||hasOtherFront));
   const reinforce=canReinforce?Math.min(room,reserve):0;
   const shift=transfer>0&&transfer>=reinforce;
   const gain=shift?transfer:reinforce;
   if(!gain)continue;
   const nextMargin=margin+gain,nextAmount=amount+gain;
   const nextStats=targetStats(m,owners,info,target,memory,nextMargin,v9&&opp<m.n?oppEst(opp):undefined);
   if(nextMargin<=nextStats.floor||nextStats.chance<=0)continue;
   if(closes&&ownLinkedTroops+nextStats.expectedTroops<=breakEvenTroops&&remaining>2)continue;
   const nextScore=scoreAttack(target,nextStats,nextAmount,nextMargin);
   const timeFactor=remaining>15?1.0:remaining>10?0.45:0.32;
   const superStage=(nextAmount>10&&!nextStats.neutral&&stats.chance<0.75)?3.0*timeFactor:0;
   const discount=(margin<=stats.floor?0.70:0.46)*timeFactor;
   const score=nextScore*discount+superStage+(shift?0.8:0);
   if(!build||score>build.score){
    build={score,dest,shift,supply:shift?supply:[[255,gain]],target,
     reason:(shift?'Transfers troops to ':'Reinforces ')+m.labels[dest]+' to prepare an attack on '+m.labels[target]+'.'};
   }
  }
 }
 if(closingCandidates.length){
  closingCandidates.sort((a,b)=>b.score-a.score);
  const topClose=closingCandidates[0];
  // In the final 6 turns, only defer closing if an immediate non-closing enemy attack can realistically bridge the deficit.
  if(remaining<=6&&(!best||best.neutral||best.chance<0.75||troopDeficit>(remaining-3)*3.5)){
   if(!best||topClose.score>best.score)best={...topClose,chance:1,neutral:false};
  }else{
   fallbackClose=topClose;
  }
 }

 // Interior mobilization: pull stranded behind-the-line troops monotonically toward the frontier.
 if(remaining>1){
  const frontCells=Object.keys(balances).map(Number).filter(i=>m.links[i].some(j=>j>=0&&owners[j]!==seat));
  const frontDist=distanceField(m,frontCells,c=>owners[c]===seat);
  for(const destStr in balances){
   const dest=Number(destStr);
   if(frontDist[dest]<0)continue;
   const room=10-(balances[dest]??0);
   if(room<=0)continue;
   const interior=m.links[dest].filter(j=>j>=0&&owners[j]===seat&&available(j)>0&&frontDist[j]>frontDist[dest]);
   if(!interior.length)continue;
   const {supply,total:offered}=packSupply(interior,room,available,balances);
   if(!offered)continue;
   const score=2.2+Math.min(offered,9)*0.35-frontDist[dest]*0.3+(frontDist[dest]===0?0.8:0);
   if(!build||score>build.score){
    build={score,dest,shift:true,supply,target:dest,
     reason:'Mobilizes interior troops to '+m.labels[dest]+' toward the frontier.'};
   }
  }
 }

 if(best&&(!build||best.score>=build.score||remaining<=1)){
  const {target,parts,capital,priority}=best;
  const why=capital?'the capital may yield the opponent’s G/S fragments':priority?'it may contain new fragments':'it opens a route to other systems';
  return result(1,target,parts,'Attacks '+m.labels[target]+(parts.length>1?' from multiple systems':'')+' because '+why+'.');
 }
 if(build){
  const {dest,shift,supply,reason}=build;
  return result(shift?2:3,dest,supply,reason);
 }
 if(fallbackClose){
  const {target,parts}=fallbackClose;
  return result(1,target,parts,'Attacks '+m.labels[target]+(parts.length>1?' from multiple systems':'')+' to close the match.');
 }
 return result(0,0,[],'Passes while waiting for the frontier to change.');
}
