import {defence,linkedSystems} from '../../ranked/public/rules.mjs';
import {splitMasks} from './fragments.mjs';
export const kindNames=['Pass','Attack','Transfer','Reinforce','Withdraw'];
export function pieces(mask){return [['U',10,3],['K',0,6],['X',6,4]].flatMap(([name,shift,n])=>Array.from({length:n},(_,i)=>(mask&(1<<(shift+i)))?name+(i+1):null).filter(Boolean));}
// This adapter is intentionally restricted to labelled, fully synthetic training data.
// It must never be used to authorize a live match or to augment a server DTO.
export function trainingView(study,index,seat,{hindsight=false}={}){
 if(study.source!=='local-clear-synthetic-v9')throw Error('Synthetic training data required');
 const f=study.frames[index],v=f.views[seat];
 return {owners:f.owners.slice(),units:f.owners.map((_,i)=>hindsight?f.troops[i]:(v.balances[i]??null)),
  fragments:f.owners.map((_,i)=>hindsight?f.fragments[i]:(v.found[i]??null)),reserve:v.reserve,collectionMasks:splitMasks(v.types)};
}
export function analyseMove(study,index){
 if(index<1||index>=study.frames.length)throw Error('Invalid study move');
 const before=study.frames[index-1],after=study.frames[index],m=after.move,seat=m.seat,map=study.map,t=m.target;
 const order=study.decisions?.[index-1],own=before.views[seat],hasTarget=Number.isInteger(t),d=hasTarget?defence(map,before.owners,t):null;
 const gained=after.known[seat]&~before.known[seat],lost=before.known[seat]&~after.known[seat];
 const linkChanges=Array.from({length:map.n},(_,p)=>{const a=linkedSystems(map,before.owners,p),b=linkedSystems(map,after.owners,p);return {seat:p,lost:[...a].filter(i=>after.owners[i]===p&&!b.has(i)),restored:[...b].filter(i=>before.owners[i]===p&&!a.has(i))};}).filter(x=>x.lost.length||x.restored.length);
 const capital=m.kind===1&&map.homes[before.owners[t]]===t&&Boolean(before.alive&(1<<before.owners[t]));
 const notes=[],risk=[],outcome=[];
 if(m.kind===1){
  notes.push(`${m.sources.length} adjacent source${m.sources.length===1?'':'s'} commit ${m.amount} units against public defence ${d}. Each source keeps at least one unit.`);
  risk.push(`The target's fleet${capital?' and remaining hangar reserve':''} is hidden. A strong-looking attack is not a guaranteed capture.`);
  if(m.sources.length>1)risk.push('Combining fleets increases attack strength, but weakens several source systems at once. Check the route back to the capital.');
  else risk.push('Check whether reinforcement or support from another adjacent system is worth delaying this attack. This is a trade-off, not a proven better move.');
  if(m.result&2)outcome.push(`Captured ${map.labels[t]}. The committed fleet joins the units already there${capital?' and absorbs the defeated capital’s reserve':''}.`);
  else outcome.push('Repelled: one unit from the first source in the canonical neighbour order moves to the defender. The rest of the committed fleet stays at its sources.');
 }else if(m.kind===2){
  notes.push(`Move ${m.amount} units into friendly ${map.labels[t]}, from ${m.sources.length} adjacent source${m.sources.length===1?'':'s'}. The destination finishes with ${after.troops[t]} units (transfer cap: 10).`);
  risk.push('Redistribution costs a turn and leaves source systems weaker. It creates no new units or territory.');
 }else if(m.kind===3){
  notes.push(`Use ${m.amount} reserve units on linked ${map.labels[t]}. Reserve: ${own.reserve} → ${after.reserves[seat]}; destination: ${before.troops[t]} → ${after.troops[t]}.`);
  risk.push('Reinforcement strengthens this position but removes the same units from the hangar that helps defend the capital.');
 }else if(m.kind===4){
  const protectedUnits=own.reserve+[...linkedSystems(map,before.owners,seat)].reduce((sum,i)=>sum+before.troops[i],0),safe=(own.types&7168)===7168;
  notes.push(safe?`U is complete. Safe Retreat protects a total of ${protectedUnits} units: the linked fleets plus the reserve.`:'U is incomplete. Withdrawal does not protect the remaining position.');
  risk.push('Withdrawal is an exit, not a pass. Disconnected units do not receive Safe Retreat protection. The simulator does not settle tokens.');
 }else{notes.push('No fleet or territory changes through this pass.');risk.push('Passing saves reserves but gives rivals another turn to expand or reconnect.');}
 if(gained)outcome.push(`Active collection gains ${pieces(gained).join(', ')}.`);
 if(lost)outcome.push(`Active collection loses ${pieces(lost).join(', ')}. These pieces no longer contribute; this does not imply destruction.`);
 for(const change of linkChanges){if(change.lost.length)outcome.push(`P${change.seat+1} loses the capital link to ${change.lost.map(i=>map.labels[i]).join(', ')}.`);if(change.restored.length)outcome.push(`P${change.seat+1} reconnects ${change.restored.map(i=>map.labels[i]).join(', ')}.`);}
 if(capital&&(m.result&2))outcome.push('The defender is eliminated. Its other systems become neutral; K/X knowledge is inherited at the captured capital, not U.');
 if(m.result&4)outcome.push(`P${seat+1} completes the required U/K/X collection and solves the secret: match won.`);
 if(after.ended&&after.winner<0)outcome.push(after.alive?'The round limit is reached without a puzzle winner.':'No active players remain; there is no puzzle winner.');
 const totalDef=hasTarget?before.troops[t]+d+(capital?before.reserves[before.owners[t]]:0):null;
 return {index,seat,title:`${kindNames[m.kind]}${hasTarget?' → '+map.labels[t]:''}`,phase:index<=map.n*3?'Opening':index>study.frames.length*.7?'Endgame':'Midgame',
  reason:order?.reason??'No policy explanation was recorded.',notes,risk,outcome,gained,lost,linkChanges,
  hindsight:m.kind===1?`Post-match reveal: ${m.amount} attack ${m.amount>totalDef?'>':'≤'} ${totalDef} total resistance (${before.troops[t]} fleet + ${d} defence${capital?' + '+before.reserves[before.owners[t]]+' hangar':''}). Equality is repelled.`:null};
}
export function keyMoments(study){
 const points=new Map([[1,'Opening'],[Math.max(1,Math.floor((study.frames.length-1)/2)),'Midgame'],[study.frames.length-1,'Finish']]);
 const first=(label,test)=>{const f=study.frames.find((f,i)=>i>0&&test(f,i));if(f)points.set(f.index,label);};
 first('Combined attack',f=>f.move.kind===1&&f.move.sources.length>1);
 first('Repelled attack',f=>f.move.kind===1&&!(f.move.result&2));
 first('Resupply',f=>[2,3].includes(f.move.kind));
 first('Safe Retreat ready',f=>f.known.some(x=>(x&7168)===7168));
 first('A broken link',(_,i)=>analyseMove(study,i).linkChanges.some(x=>x.lost.length));
 first('Withdrawal',f=>f.move.kind===4);
 return [...points].sort((a,b)=>a[0]-b[0]).map(([index,label])=>({index,label}));
}
