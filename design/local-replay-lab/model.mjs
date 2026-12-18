// Deterministic clear-state v9 laboratory. No wallet, RPC or cryptographic execution.
import assert from 'node:assert/strict';
import {boardFor,random} from '../../ranked/public/openings.mjs';
import {defence,linkedSystems,validate} from '../../ranked/public/rules.mjs';
import {generate} from '../../ranked/simulate.mjs';
import {tactical,observe} from '../../ranked/tactics.mjs';
import {ADAPTIVE,modeRounds,reserveFor} from '../../ranked/public/profiles.mjs';

export const choices=modeRounds;
export const initialReserve=(n,t,profile)=>reserveFor({version:9,humans:n,npcs:0,rounds:t,...(profile!=='legacy'&&{rulesetId:ADAPTIVE})});
const puzzleMask=0x03ffffffffffffffn,full=8191;
export const types=packed=>Number((packed>>48n)&8191n);
function pack(mask,key,sealed){
 let v=BigInt(mask)<<48n;
 for(let i=0;i<6;i++)if(mask&(1<<i))v|=BigInt(key&(15<<(4*i)));
 for(let i=0;i<4;i++)if(mask&(1<<(6+i)))v|=BigInt(sealed&(63<<(6*i)))<<24n;
 return v;
}
export function createState({seats=4,rounds=35,seed=42,profile='adaptive',first=0,capitals}={}){
 assert(Number.isInteger(seats)&&seats>=2&&seats<=8,'Invalid seats');
 assert(Number.isInteger(rounds)&&rounds>=1&&rounds<=60,'Invalid rounds');
 assert(Number.isInteger(seed)&&seed>=0&&seed<=0xffffffff,'Invalid seed');
 assert(['legacy','adaptive'].includes(profile),'Invalid profile');
 assert(Number.isInteger(first)&&first>=0&&first<seats,'Invalid first seat');
 const m=boardFor({version:9,humans:seats,npcs:0,rounds,seed,...(capitals&&{capitals}),...(profile==='adaptive'&&{rulesetId:ADAPTIVE})});
 m.initialReserve=initialReserve(seats,rounds,profile);
 const b=generate(m,(seed^0x5a5a5a)>>>0),rng=random((seed^0x741cad)>>>0);
 const key=rng(16777216),secret=rng(16777216),sealed=key^secret;
 const s={m,config:{seats,rounds,seed,profile,first,reserve:m.initialReserve,...(capitals&&{capitals})},owners:m.initial.slice(),troops:b.troops.slice(),
  reserves:Array(seats).fill(m.initialReserve),packed:b.pieces.map(mask=>pack(mask,key,sealed)),secret,
  found:Array.from({length:seats},()=>({})),known:Array(seats).fill(0n),alive:(1<<seats)-1,
  memories:Array.from({length:seats},()=>({_initReserve:m.initialReserve})),slot:first,limit:first+seats*rounds,winner:-1,ended:false,
  forfeited:0,withdrawn:0,counts:{attack:0,capture:0,repel:0,transfer:0,reinforce:0,pass:0,withdraw:0,reserveSpent:0,reserveAbsorbed:0,reserveWithdrawn:0,reserveForfeited:0},frames:[]};
 s.initialUnits=s.troops.reduce((a,b)=>a+b,0)+s.reserves.reduce((a,b)=>a+b,0);
 s.frames.push(snapshot(s,null));return s;
}
function syncKnown(s){
 for(let seat=0;seat<s.m.n;seat++)s.known[seat]=(s.alive&(1<<seat))?[...linkedSystems(s.m,s.owners,seat)].reduce((v,i)=>v|s.packed[i],0n):0n;
}
function privateView(s,seat){return {balances:Object.fromEntries(s.owners.flatMap((o,i)=>o===seat?[[i,s.troops[i]]]:[])),
 reserve:s.reserves[seat],found:{...s.found[seat]},types:types(s.known[seat])};}
function snapshot(s,move){return {index:s.frames.length,slot:s.slot,round:Math.min(s.config.rounds,1+Math.floor((s.slot-s.config.first)/s.m.n)),
 owners:s.owners.slice(),troops:s.troops.slice(),reserves:s.reserves.slice(),fragments:s.packed.map(types),
 known:s.known.map(types),linked:s.m.homes.map((_,seat)=>[...linkedSystems(s.m,s.owners,seat)]),
 views:s.m.homes.map((_,seat)=>privateView(s,seat)),alive:s.alive,winner:s.winner,ended:s.ended,move,
 forfeited:s.forfeited,withdrawn:s.withdrawn};}
export function applyOrder(s,seat,raw){
 assert(!s.ended&&(s.alive&(1<<seat)),'Inactive match/seat');
 assert.equal(seat,s.slot%s.m.n,'Wrong turn');
 const view=privateView(s,seat),order=validate(s.m,s.owners,seat,view,raw);
 const before=s.owners.slice(),beforeAlive=s.alive,knownBefore=s.known.map(types);
 const {kind,target,parts,amount}=order;let result=0;
 if(kind===0)s.counts.pass++;
 else if(kind===4){
  const unlocked=(types(s.known[seat])&7168)===7168,linked=linkedSystems(s.m,s.owners,seat);
  if(unlocked){s.withdrawn+=s.reserves[seat];for(const i of linked){s.withdrawn+=s.troops[i];s.troops[i]=0;}}
  else s.forfeited+=s.reserves[seat];
  s.counts[unlocked?'reserveWithdrawn':'reserveForfeited']+=s.reserves[seat];
  s.reserves[seat]=0;s.owners=s.owners.map(o=>o===seat?s.m.n:o);s.alive&=~(1<<seat);s.counts.withdraw++;
 }else if(kind===2||kind===3){
  if(kind===3){s.reserves[seat]-=amount;s.counts.reinforce++;s.counts.reserveSpent+=amount;}
  else{for(const [src,a]of parts)s.troops[src]-=a;s.counts.transfer++;}
  s.troops[target]+=amount;result=1;
 }else{
  s.counts.attack++;const victim=s.owners[target];
  const capital=victim<s.m.n&&s.m.homes[victim]===target&&(s.alive&(1<<victim));
  const win=amount>s.troops[target]+(capital?s.reserves[victim]:0)+defence(s.m,s.owners,target);
  result=win?3:1;
  if(win){
   for(const [src,a]of parts){s.troops[src]-=a;s.troops[target]+=a;}
   if(capital){
    s.packed[target]|=s.known[victim]&puzzleMask;
    s.troops[target]+=s.reserves[victim];s.counts.reserveAbsorbed+=s.reserves[victim];s.reserves[victim]=0;s.alive&=~(1<<victim);
    s.owners=s.owners.map(o=>o===victim?s.m.n:o);
   }
   s.owners[target]=seat;s.counts.capture++;
  }else{s.troops[parts[0][0]]--;s.troops[target]++;s.counts.repel++;}
 }
 syncKnown(s);
 for(let p=0;p<s.m.n;p++)for(const i of linkedSystems(s.m,s.owners,p))s.found[p][i]=types(s.packed[i]);
 if(kind===1&&(result&2)){
  const p=s.known[seat],answer=Number((p&0xffffffn)^((p>>24n)&0xffffffn));
  if(types(p)===full&&answer===s.secret){s.winner=seat;s.ended=true;result|=4;}
 }
 const move={seat,round:1+Math.floor((s.slot-s.config.first)/s.m.n),kind,target:kind===0||kind===4?null:target,sources:parts.map(p=>p[0]),amount,result,
  gained:(~knownBefore[seat]&types(s.known[seat]))&full,lost:(knownBefore[seat]&~types(s.known[seat]))&full};
 for(let p=0;p<s.m.n;p++)observe(s.memories[p],s.m,before,p,{...move,target:target??0},p===seat?amount:undefined,{alive:s.alive,beforeAlive,owners:s.owners});
 const sum=s.troops.reduce((a,b)=>a+b,0)+s.reserves.reduce((a,b)=>a+b,0)+s.forfeited+s.withdrawn;
 assert.equal(sum,s.initialUnits,'Unit conservation');
 assert(s.troops.every(x=>Number.isSafeInteger(x)&&x>=0),'Negative units');
 if(!s.alive)s.ended=true;
 else{
  do{s.slot++;}while(s.slot<s.limit&&!(s.alive&(1<<(s.slot%s.m.n))));
  if(s.slot>=s.limit)s.ended=true;
 }
 s.frames.push(snapshot(s,move));return move;
}
export function simulate(options={}){
 const s=createState(options),r=s.config.reserve;
 const economy={rate:.5,prize:15,fee:2.5,territory:(10+r)*.5,entry:(10+r)*.5+17.5,prizePool:s.m.n*15};
 while(!s.ended){
  const seat=s.slot%s.m.n,remaining=s.config.rounds-Math.floor((s.slot-s.config.first)/s.m.n);
  const {order}=tactical(s.m,s.owners,seat,privateView(s,seat),s.memories[seat],remaining,{economy});
  applyOrder(s,seat,order);
 }
 return {schema:1,source:'local-clear-synthetic-v9',config:s.config,map:{name:s.m.name,n:s.m.n,cells:s.m.cells,homes:s.m.homes,labels:s.m.labels,links:s.m.links},
  frames:s.frames,summary:{moves:s.frames.length-1,winner:s.winner,initialUnits:s.initialUnits,counts:s.counts},
  limitations:['Clear synthetic simulation; no FHE encryption, KMS, RPC or token settlement.','Adaptive balance remains an experimental profile.']};
}
