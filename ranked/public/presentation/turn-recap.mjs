import {colors} from '../rules.mjs';
import {project} from './combat/battle-view.mjs';

const actions=['Pass','Attack','Transfer','Reinforce','Withdraw'];
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// Only public orders are copied. Fleet quantities and fragment types never enter the recap.
export function recentActivity(frames,seat,map,end=frames.length-1){
 end=Math.max(0,Math.min(end,frames.length-1));
 let start=end;
 while(start>0&&frames[start]?.move?.seat!==seat)start--;
 return frames.slice(start+1,end+1).flatMap((frame,offset)=>{
  const m=frame.move;if(!m||m.seat===seat)return [];
  const validCell=id=>Number.isInteger(id)&&id>=0&&id<map.cells.length;
  const target=[1,2,3].includes(m.kind)&&validCell(m.target)?m.target:null;
  return [{index:start+offset+1,seat:m.seat,kind:m.kind,target,
   sources:target==null?[]:[...new Set((m.sources??[]).filter(validCell))],
   result:m.result}];
 });
}

export class TurnRecapGate{
 constructor(){this.key=null;this.lastShown=-Infinity;}
 ready({id,index,canAct,live,visible,busy},force=false,now=Date.now()){
  if(!live||!visible||busy||!canAct)return false;
  const key=`${id}:${index}`;
  if(this.key===key&&(!force||now-this.lastShown<500))return false;
  this.key=key;this.lastShown=now;return true;
 }
 reset(){this.key=null;this.lastShown=-Infinity;}
}

export function activityMarkup(model,events){
 const vertices=new Map(model.map.vertices.map(v=>[v.key,project(v)]));
 const cells=new Map();
 for(const event of events){
  for(const id of event.sources)if(!cells.has(id))cells.set(id,{...event,targetCell:false});
  if(event.target!=null)cells.set(event.target,{...event,targetCell:true});
 }
 return `<g data-turn-highlights pointer-events="none">${[...cells].map(([id,e])=>{
  const c=model.map.cells[id],p=project(c),color=colors[e.seat];
  const points=c.keys.map(k=>{const v=vertices.get(k);return `${p.x+(v.x-p.x)*.91},${p.y+(v.y-p.y)*.91}`;}).join(' ');
  return `<polygon data-recent-system="${id}" points="${points}" fill="${color}" fill-opacity="${e.targetCell?.14:.05}" stroke="${color}" stroke-width="4" ${e.targetCell?'':'stroke-dasharray="8 7"'}/>`;
 }).join('')}</g>`;
}

export function recapMarkup(events,map){
 return `<div class="turn-recap-title"><strong>Since your last turn</strong><button id="dismiss-recap" aria-label="Dismiss recent moves">×</button></div><div class="turn-recap-items">${events.length?events.map(e=>{
  const sources=e.sources.map(id=>map.labels[id]).join(' + ');
  const route=e.target==null?'':`${sources?`${sources} → `:e.kind===3?'Hangar → ':''}${map.labels[e.target]}`;
  const outcome=e.kind===1?((e.result&1)?(e.result&2?'Captured':'Repelled'):'Invalid'):'';
  return `<span style="--player:${colors[e.seat]}"><b>#${e.index} · P${e.seat+1}</b> ${actions[e.kind]??'Move'} ${esc(route)}${outcome?` · ${outcome}`:''}</span>`;
 }).join(''):'<span>No other player has moved since your last turn.</span>'}</div>`;
}
