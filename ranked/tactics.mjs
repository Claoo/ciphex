// Ranked NPC logic. The policy receives public geometry and one seat's own observations.
import {defence,validate} from './public/rules.mjs';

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
// An outgoing order or change of hands can invalidate this lower bound.
export function observe(memory,m,before,seat,move,ownAmount){
 if(m.independent&&move){
  // Public donations shift the initial distribution. Former player territory
  // has no reliable upper bound, even after it becomes neutral again.
  const j=move.target;
  if(move.kind===4){
   for(let i=0;i<before.length;i++)if(before[i]===move.seat)memory['d'+i]=-1;
  }else if(move.kind===1&&(move.result&1)){
   if(move.result&2)memory['d'+j]=-1;
   else if(before[j]===m.n&&memory['d'+j]!==-1)memory['d'+j]=(memory['d'+j]??0)+1;
  }
 }
 if(move?.kind===4){
  // Withdrawal can leave an empty neutral system. Its previous floor no longer applies.
  for(let i=0;i<before.length;i++)if(before[i]===move.seat)memory[i]=0;
  return;
 }
 if(!move||!(move.result&1)||move.kind<1||move.kind>3)return;
 const j=move.target;
 for(const i of move.sources)delete memory[i];
 if(move.kind!==1||move.result&2){delete memory[j];return}
 if(seat===move.seat){
  const floor=ownAmount-defence(m,before,j)+1;
  if(!Number.isSafeInteger(floor))throw Error('Missing private attack amount');
  memory[j]=Math.max(1,floor,(memory[j]??0)+1);
 }else if(memory[j])memory[j]++;
}

function opportunity(info,view){
 if(info.home>=0)return 0;
 const known=view.found[info.mate]??0;
 const possible=info.mask&~known;
 const missing=possible&~view.types;
 const u=info.u&~(known>>10);
 const needU=u&~(view.types>>10);
 return (missing?(possible===missing?1:0.5):0)+(needU?(needU===u?0.24:0.12):0);
}

export function tactical(m,owners,seat,view,memory={},remaining=Infinity){
 const {balances,reserve}=view,plan=catalogue(m),front=new Set();
 const result=(kind,target,parts,reason)=>({order:validate(m,owners,seat,view,{kind,target,parts}),reason});
 for(const src in balances){
  for(const j of m.links[src])if(j>=0&&owners[j]!==seat)front.add(j);
 }
 const worth=j=>Object.hasOwn(view.found,j)?0:opportunity(plan[j],view);
 let best,build;
 for(const target of front){
  const info=plan[target],neutral=owners[target]===m.n,capital=info.home===owners[target];
  const d=defence(m,owners,target);
  const donations=memory['d'+target]??0;
  const fresh=m.independent&&neutral&&donations>=0;
  const floor=fresh?Math.max(memory[target]??0,donations):memory[target]??1;
  const donors=m.links[target].filter(i=>i>=0&&owners[i]===seat);
  const parts=donors.filter(i=>balances[i]>1).map(i=>[i,balances[i]-1]);
  const amount=parts.reduce((s,p)=>s+p[1],0);
  const priority=worth(target)+(capital?1.5:0);
  const margin=amount-d;
  if(margin>floor){
   const base=floor===0?0:Math.max(floor,info.min);
   const upper=info.min===5?5:info.min+7;
   const weights=[0,1,3,4],cdf=k=>weights[Math.max(0,Math.min(3,k-donations))];
   const chance=fresh?(cdf(margin)-cdf(floor))/Math.max(1,4-cdf(floor))
    :neutral&&info.opening&&!memory[target]
    ?(Math.min(4,margin-1)+Math.max(0,Math.min(4,margin-6)))/8
    :neutral?Math.min(1,Math.max(0,margin-base)/Math.max(1,upper+1-base)):
    Math.min(1,(margin-floor)/(capital?10:6));
   let next=0,exits=0;
   for(const j of m.links[target]){
    if(j<0||owners[j]===seat)continue;
    next=Math.max(next,worth(j));exits++;
   }
   const score=chance*(6+priority*7+next*2+exits*0.16)+Math.min(margin,15)*0.12;
   if(!best||score>best.score)best={score,target,parts,capital,priority};
  }
  if(remaining<=1||margin>=10)continue;
  for(const dest of donors){
   const room=10-balances[dest];if(room<=0)continue;
   // Move idle troops first. Moving between two donors for the same target adds no strength.
   const idle=m.links[dest].filter(j=>j>=0&&owners[j]===seat&&balances[j]>1&&!donors.includes(j));
   idle.sort((a,b)=>balances[b]-balances[a]);
   const supply=[];let left=room;
   for(const j of idle){
    const offered=Math.min(left,balances[j]-1);
    supply.push([j,offered]);left-=offered;if(!left)break;
   }
   const transfer=room-left,reinforce=Math.min(room,reserve);
   const shift=transfer>0&&transfer>=reinforce;
   const gain=shift?transfer:reinforce;
   if(!gain||margin+gain<=floor)continue;
   const score=Math.min(margin+gain-floor,9)+priority*3+(shift?1:0);
   if(!build||score>build.score)build={score,dest,shift,supply:shift?supply:[[255,gain]],target};
  }
 }
 if(best&&(!build||best.score>=5||remaining<=1)){
  const {target,parts,capital,priority}=best;
  const why=capital?'the capital may yield the opponent’s G/S fragments':priority?'it may contain new fragments':'it opens a route to other systems';
  return result(1,target,parts,'Attacks '+m.labels[target]+(parts.length>1?' from multiple systems':'')+' because '+why+'.');
 }
 if(build){
  const {dest,shift,supply,target}=build;
  return result(shift?2:3,dest,supply,(shift?'Transfers troops to ':'Reinforces ')+m.labels[dest]+' to prepare an attack on '+m.labels[target]+'.');
 }
 return result(0,0,[],'Passes while waiting for the frontier to change.');
}
