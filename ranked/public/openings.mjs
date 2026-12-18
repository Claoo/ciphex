// Public geometry only. Keep the fragment schedule and every untouched troop pair in place.
import {layout,cost} from './rules.mjs';
import {ADAPTIVE,reserveFor,ruleset} from './profiles.mjs';
import {topologyCatalog} from './topology-catalog.mjs';

export const openingReserve=rounds=>rounds<=15?10:20;
export const openingCost=(n,rounds)=>cost(n,rounds,openingReserve(rounds));
export const neutralCost=(n,rounds)=>cost(n,rounds,openingReserve(rounds),2);
export function prizeCost(n,rounds,reserve=openingReserve(rounds)){
 const rate=0.5,prize=15,fee=2.5;
 const territory=(10+reserve)*rate;
 const entry=territory+prize+fee;
 return {stake:entry*n+(layout(n).cells.length-n),rate,entry,territory,prize,fee,prizePool:n*prize};
}
export function openingLayout(n,shuffle,independent=false,compiled=false){
 const topology=compiled?topologyCatalog.topologies.find(t=>t.n===n):null;
 let m=topology?{...topology,initial:topology.cells.map((_,i)=>topology.homes.includes(i)?topology.homes.indexOf(i):n)}:layout(n);
 if(shuffle){
  // Optional public indexing experiment. Home coordinates, seat numbers and labels stay fixed.
  const neutral=m.initial.flatMap((owner,i)=>owner===n?[i]:[]);
  const order=m.initial.map((_,i)=>i);
  for(let i=neutral.length-1;i>0;i--){
   const a=neutral[i],b=neutral[shuffle(i+1)];
   [order[a],order[b]]=[order[b],order[a]];
  }
  const inverse=[];order.forEach((v,i)=>inverse[v]=i);
  m={...m,cells:order.map(i=>m.cells[i]),labels:order.map(i=>m.labels[i]),
   links:order.map(i=>m.links[i].map(j=>j<0?-1:inverse[j]))};
 }
 if(independent)return {...m,independent:true};
 const selected=new Set(),replacement=[];
 for(const home of m.homes){
  const pair=m.links[home].filter(j=>j>=0&&m.initial[j]===n).sort((a,b)=>a-b).slice(0,2);
  if(pair.length!==2||pair.some(j=>selected.has(j)))throw Error('Missing private opening pair');
  for(const j of pair){selected.add(j);replacement.push(j)}
 }
 // No earlier first move may touch another player's reserved neighbors.
 for(const j of selected)if(m.links[j].filter(i=>i>=0&&m.initial[i]!==n).length!==1)throw Error('Overlapping capitals');
 const neutral=m.initial.flatMap((owner,i)=>owner===n?[i]:[]);
 const tiles=neutral.slice(),slots=[];
 for(let i=0;i<tiles.length;i+=2){
  if(i+1<tiles.length&&!selected.has(tiles[i])&&!selected.has(tiles[i+1]))continue;
  for(let k=i;k<Math.min(i+2,tiles.length);k++){
   slots.push(k);
   if(!selected.has(tiles[k]))replacement.push(tiles[k]);
  }
 }
 const pairs=new Set();
 slots.forEach((slot,k)=>{
  tiles[slot]=replacement[k];
  if(k<2*n)pairs.add(slot>>1);
 });
 return {...m,opening:{tiles,pairs}};
}
export function splitOpening(value){
 return value<=4?value:value+1;
}

export const isOpening=config=>[2,3,4,5,6,7,8,9].includes(config.version);
export const playerFunded=config=>config.version===6||config.funding==='players';
export function capitalOrder(config){
 const n=config.humans+config.npcs;
 const order=config.capitals??Array.from({length:n},(_,i)=>i);
 if(!Array.isArray(order)||order.length!==n||new Set(order).size!==n||
    order.some(i=>!Number.isInteger(i)||i<0||i>=n))throw Error('Invalid capital positions');
 return order;
}
export function fundingFor(config){
 const economy=economyFor(config);
 const perPlayer=playerFunded(config)?economy.entry:0;
 return {perPlayer,sponsored:economy.stake-perPlayer*config.humans};
}
export function economyFor(config){
 const n=config.humans+config.npcs;
 if(ruleset(config)===ADAPTIVE)return prizeCost(n,config.rounds,reserveFor(config));
 if(config.version>=4||playerFunded(config))return prizeCost(n,config.rounds);
 if(config.version===3)return neutralCost(n,config.rounds);
 return isOpening(config)?openingCost(n,config.rounds):cost(n,config.rounds);
}
export function boardFor(config){
 const n=config.humans+config.npcs;
 if(!isOpening(config))return layout(n);
 if(!Number.isInteger(config.seed)||config.seed<0||config.seed>0xffffffff)throw Error('Missing layout seed');
 const adaptive=ruleset(config)===ADAPTIVE;
 if(adaptive&&config.topologyHash&&config.topologyHash!==topologyCatalog.topologies.find(t=>t.n===n)?.hash)throw Error('Topology revision differs');
 let m=openingLayout(n,random(config.seed),config.version>=3,adaptive);
 if(config.capitals){
  const homes=capitalOrder(config).map(i=>m.homes[i]);
  const owners=new Map(homes.map((cell,seat)=>[cell,seat]));
  m={...m,homes,initial:m.cells.map((_,i)=>owners.get(i)??n)};
 }
 if(config.version>=9){
  return {...m,initialReserve:reserveFor(config),rulesetId:ruleset(config),retreatRequired:true,strictRetreat:true,linkedSupply:true,hangarDefense:true,hangarAbsorb:true,winnerTakesFull:true,noDrawRefund:true};
 }
 return config.version>=5?{...m,retreatRequired:true}:m;
}
// A neutral that has changed hands may retain an arbitrary garrison.
export function neutralLimit(m,frames,step,i){
 if(!m.independent||frames[step].owners[i]!==m.n)return null;
 let cap=2;
 for(let k=0;k<=step;k++){
  const {owners,move}=frames[k];
  if(owners[i]!==m.n)return null;
  if(move?.kind===1&&move.target===i&&(move.result&3)===1)cap++;
 }
 return cap;
}
export function roundAt(slot,first,n,rounds){
 return Math.min(rounds,1+Math.floor((slot-first)/n));
}
export function random(seed){
 return n=>{
  seed=(seed+0x6d2b79f5)|0;
  let t=Math.imul(seed^(seed>>>15),1|seed);
  t=(t+Math.imul(t^(t>>>7),61|t))^t;
  return Math.floor(((t^(t>>>14))>>>0)/4294967296*n);
 }
}

export function seedPlan(m){
 const batches=[],count=Math.floor((m.cells.length-m.n)/2);
 for(let i=0;i<count;){
  const hasOpening=[0,1,2,3].some(offset=>m.opening?.pairs.has(i+offset));
  const size=i===0?1:Math.min(count-i,m.independent?2:hasOpening?3:4);
  batches.push({offset:i,size});i+=size;
 }
 return batches;
}
