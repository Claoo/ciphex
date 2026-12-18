import {maps} from './maps.mjs';
export const colors=['#73edcb','#ff997d','#bda0ff','#ffd073','#7fcaff','#ec93e2','#b3dc6b','#ff838f','#849fbd'];
export const dirs=[[1,-1],[1,0],[0,1],[-1,1],[-1,0],[0,-1]];
export function layout(n){
 const data=maps[n-2];
 if(!data||data.n!==n)throw Error('Invalid seats');
 const {cells,homes}=data,ids=new Map(cells.map((c,i)=>[c.join(),i]));
 const links=cells.map(([x,y])=>dirs.map(([a,b])=>ids.get([x+a,y+b].join())??-1));
 const low=Math.min(...cells.map(c=>c[1]));
 const labels=cells.map(([x,y])=>String.fromCharCode(65+y-low)+(1+cells.filter(([a,b])=>b===y&&a<x).length));
 const initial=cells.map((_,i)=>homes.includes(i)?homes.indexOf(i):n);
 return {...data,links,labels,initial};
}
export function cost(n,rounds,reserve=90,neutralUnits=5){
 const total=(10+reserve)*n+neutralUnits*(layout(n).cells.length-n)+(5+rounds)*n;
 const rate=total<=1450?0.5:0.25;
 return {stake:rate*total,rate,entry:rate*(15+reserve+rounds)};
}
export function defence(m,owners,i){
 const ok=m.links[i].map(j=>j<0||owners[j]===owners[i]);
 return ok.filter((v,k)=>v&&ok[(k+5)%6]).length;
}
export function linkedSystems(m,owners,seat){
 const home=m.homes?.[seat];
 if(!Number.isInteger(seat)||seat<0||seat>=m.n||!Number.isInteger(home)||home<0||owners[home]!==seat)return new Set();
 const linked=new Set([home]),queue=[home];
 for(let head=0;head<queue.length;head++){
  for(const next of m.links[queue[head]]){
   if(next>=0&&owners[next]===seat&&!linked.has(next)){
    linked.add(next);queue.push(next);
   }
  }
 }
 return linked;
}
export function borderSides(m,i){
 const links=m.links?.[i];
 if(!links)return [];
 const sides=[];
 for(let k=0;k<links.length;k++)if(links[k]<0)sides.push(k);
 return sides;
}
export function label(m,o,i){return [o[i]===m.n?0:o[i]+1,m.labels[i],defence(m,o,i)].join('-')}
export function turnHistory(frames,seat){
 const current=frames.at(-1);
 if(!current)return {firstTurn:true,events:[],lost:[]};
 let start=frames.length-1;
 while(start>0&&frames[start].move?.seat!==seat)start--;
 const baseline=frames[start];
 const ownershipChanges=(before,after)=>before.flatMap((from,system)=>{
  const to=after[system];
  return to===undefined||from===to?[]:[{system,from,to}];
 });
 const events=frames.slice(start+1).flatMap((frame,index)=>{
  const before=frames[start+index].owners,{move}=frame;
  const changes=ownershipChanges(before,frame.owners);
  if(!(move?.kind||changes.length))return [];
  return [{
   seat:move?.seat,kind:move?.kind,target:move?.target,result:move?.result,
   defender:before[move?.target],changes
  }];
 });
 const lost=ownershipChanges(baseline.owners,current.owners).filter(change=>change.from===seat);
 return {firstTurn:baseline.move?.seat!==seat,events,lost};
}
export function progress(types=0){
 const bits=(k,n)=>Array.from({length:n},(_,i)=>(types>>(i+k))&1).reduce((a,b)=>a+b,0);
 return [bits(10,3),bits(0,6),bits(6,4)]
}
export function validate(m,owners,seat,view,order){
 const {kind,target,parts}=order;
 if(!Number.isInteger(seat)||seat<0||seat>=m.n||![0,1,2,3,4].includes(kind))throw Error('Invalid actor or kind');
 if(kind===0||kind===4)return {kind,target:0,parts:[],amount:0};
 if(!Number.isInteger(target)||target<0||target>=owners.length||!Array.isArray(parts)||parts.length>6||
 (kind===1)===(owners[target]===seat))throw Error('Invalid target');
 if(m.linkedSupply&&kind===3&&!linkedSystems(m,owners,seat).has(target))throw Error('Reinforce requires Link to Capital');
 const seen=new Set(),turn=m.links[target];
 let amount=0;
 const checked=parts.map(([src,value])=>{
  if(!Number.isSafeInteger(value)||value<1||value>65535||!Number.isInteger(src)||seen.has(src))throw Error('Invalid amount');
  if(kind===3?src!==255||!(value<=view.reserve):!turn.includes(src)||owners[src]!==seat||!(value<view.balances[src]))throw Error('Invalid source');
  amount+=value;seen.add(src);return [src,value];
 }).sort((a,b)=>turn.indexOf(a[0])-turn.indexOf(b[0]));
 if(!amount||kind!==1&&!(amount+view.balances[target]<=10))throw Error('Invalid total');
 return {kind,target,parts:checked,amount};
}
export function decide(m,owners,seat,view){
 const candidates=[];
 for(let target=0;target<owners.length;target++){
  if(owners[target]===seat)continue;
  const parts=m.links[target].filter(i=>owners[i]===seat&&view.balances[i]>1).map(i=>[i,view.balances[i]-1]);
  const d=defence(m,owners,target);
  const a=parts.reduce((s,[,v])=>s+v,0);
  const fresh=!Object.hasOwn(view.found||{},target);
  if(a>d+(view.blocked?.[target]??0))candidates.push({target,parts,score:(fresh?25:0)+Math.min(a-d,10)+(owners[target]!==m.n?2:0),d});
 }
 if(candidates.length){
  const best=candidates.sort((a,b)=>b.score-a.score||a.target-b.target)[0];
  return {order:validate(m,owners,seat,view,{kind:1,...best}),reason:'Targeted '+m.labels[best.target]+' based on Defence '+best.d+' and support from nearby systems.'};
 }
 const linked=m.linkedSupply?linkedSystems(m,owners,seat):null;
 const weak=owners.flatMap((o,i)=>o===seat&&(!linked||linked.has(i))&&view.balances[i]<10&&m.links[i].some(j=>j>=0&&owners[j]!==seat)?[i]:[]);
 if(weak.length&&view.reserve>0){
  const target=weak.sort((a,b)=>view.balances[a]-view.balances[b])[0];
  return {order:validate(m,owners,seat,view,{kind:3,target,parts:[[255,Math.min(10-view.balances[target],view.reserve)]]}),reason:'Reinforces the frontier for the next attack.'};
 }
 return {order:{kind:0,target:0,parts:[],amount:0},reason:'Passes. There is no viable attack or useful reinforcement.'};
}
