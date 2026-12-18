import {LocalBoard} from './board.mjs';
import {FragmentOverlay} from './fragment-overlay.mjs';
import {replayFragmentEvents} from './replay-effects.mjs';
import {recentActivity,recapMarkup,TurnRecapGate} from './turn-recap.mjs';
import {projectReplay} from '../replay.mjs';

// Transitions are built exclusively from the same authorized DTO used by the UI.
// All traversed frames are retained, even when 10× playback skips a paint.
export function presentationTransitions(game,map,from,to,options){
 if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<=from||to>=game.frames.length)return [];
 return Array.from({length:to-from},(_,offset)=>{
  const index=from+offset+1,before=projectReplay(game,map,index-1,options),after=projectReplay(game,map,index,options);
  return {index,before,after,move:after.event,fragments:replayFragmentEvents(game,map,index-1,index,options.perspective,options.filters)};
 });
}

export class RankedView{
 constructor(onSelect){
  this.board=new LocalBoard(onSelect);this.fragments=new FragmentOverlay();this.gate=new TurnRecapGate();
  this.generation=0;this.queue=[];this.running=false;this.context=null;this.lastLive=-1;
  this.board.onInteraction=()=>this.dismissRecap();
 }
 mount(host){if(this.board.host!==host)this.board.mount(host);}
 cancel(){this.generation++;this.queue=[];this.running=false;this.board.fx.clear();this.fragments.clear();this.pendingKey=null;}
 setMode(mode){if(this.board.mode===mode)return;this.cancel();this.dismissRecap();this.board.mode=mode;}
 render({host,game,map,index,perspective,filters,selected,mode='board',starMode='natural',light=false,live,canAct,busy,pending,draft}){
  const context=`${game.id}:${perspective}:${game.complete===true}`;
  const changed=this.context!==context;
  if(changed){this.cancel();this.dismissRecap();this.context=context;this.lastLive=-1;this.gate.reset();}
  this.mount(host);this.game=game;this.map=map;this.index=index;this.options={perspective,filters};this.live=live;
  this.canAct=canAct;this.busy=busy;this.setMode(mode);this.board.starMode=starMode;
  this.board.fx.light=light;this.board.selected=selected>=0?selected:map.homes[0];this.board.filters={...this.board.filters,...filters};
  const projection=projectReplay(game,map,index,this.options);
  this.board.update(map,projection);this.fragments.attach();
  if(!live&&!game.complete){this.cancel();this.lastLive=-1;}
  if(live){
   if(this.lastLive>=0&&index>this.lastLive)this.enqueue(presentationTransitions(game,map,this.lastLive,index,this.options),1);
   this.lastLive=index;
   if(pending&&!this.running&&mode==='board'){const key=`${game.id}:${index+1}`;
    if(this.pendingKey!==key){this.pendingKey=key;void this.board.play(pending,projection,{pending:true,id:key});}
   }else if(!pending&&!this.running&&this.pendingKey){this.board.fx.clear();this.pendingKey=null;}
  }
  if(draft?.parts?.length)this.board.preview(draft.parts,draft.target);
  this.maybeRecap();return projection;
 }
 replay(from,to,speed){if(this.game?.complete)this.enqueue(presentationTransitions(this.game,this.map,from,to,this.options),speed);}
 enqueue(transitions,speed){
  if(this.board.mode!=='board')return;
  for(const t of transitions){this.fragments.enqueue(t.fragments,{key:`${this.game.id}:${t.index}`,speed});if(t.move&&this.options.filters.paths!==false)this.queue.push({...t,speed});}
  void this.drain();
 }
 async drain(){if(this.running||!this.queue.length)return;this.running=true;const generation=this.generation;
  while(this.queue.length&&generation===this.generation){const t=this.queue.shift();await this.board.play(t.move,t.before,{id:`${this.game.id}:${t.index}`,duration:Math.max(120,1000/t.speed)});}
  if(generation===this.generation){this.running=false;this.pendingKey=null;}
 }
 seek(){this.cancel();this.dismissRecap();this.lastLive=-1;}
 maybeRecap(force=false){if(!this.game||!this.gate.ready({id:this.game.id,index:this.index,canAct:this.canAct,live:this.live,visible:!document.hidden,busy:this.busy},force))return;this.showRecap();}
 showRecap(){if(!this.game)return;this.dismissRecap();const events=recentActivity(this.game.frames,this.game.seat,this.map,this.index);
  this.board.showActivity(events);const host=document.getElementById('ranked-recap');if(host){host.innerHTML=recapMarkup(events,this.map);host.hidden=false;host.querySelector('button').onclick=()=>this.dismissRecap();}
  this.recapTimer=setTimeout(()=>this.dismissRecap(),6000);
 }
 dismissRecap(){clearTimeout(this.recapTimer);this.board.clearActivity();const host=document.getElementById('ranked-recap');if(host)host.hidden=true;}
 suspend(){this.board.fx.suspend();this.board.stop();this.cancel();this.dismissRecap();}
}
