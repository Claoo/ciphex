export const speeds=Object.freeze([.5,1,2,4,6,8,10]);
export class Replay {
 constructor(last=0){this.last=last;this.position=0;this.speed=1;this.playing=false;this.perspective=null;this.filters={names:true,units:true,neutralUnits:false,fragments:false,defence:true,paths:true};}
 get index(){return Math.floor(this.position+1e-8);}
 setSpeed(value){if(!speeds.includes(value))throw Error('Invalid replay speed');this.speed=value;}
 seek(value){if(!Number.isFinite(value))throw Error('Invalid replay position');this.position=Math.max(0,Math.min(this.last,value));}
 play(){if(this.position>=this.last)this.seek(0);this.playing=this.last>0;}
 pause(){this.playing=false;}
 advance(seconds){if(!Number.isFinite(seconds)||seconds<0)throw Error('Invalid elapsed time');if(this.playing){this.seek(this.position+seconds*this.speed/1.2);if(this.position>=this.last)this.pause();}return this.index;}
 setFilter(name,enabled){if(!(name in this.filters)||typeof enabled!=='boolean')throw Error('Invalid replay filter');this.filters[name]=enabled;}
 setPerspective(seat,n){if(!Number.isInteger(seat)||seat< -1||seat>n)throw Error('Invalid perspective');this.perspective=seat;}
}
// Input is already authorized by the server. No synthetic omniscient fields accepted.
export function projectReplay(game,map,index,{perspective=map.n,filters={}}={}){
 if(!Number.isInteger(index)||index<0||index>=game.frames.length)throw Error('Invalid frame');
 if(!Number.isInteger(perspective)||perspective< -1||perspective>map.n)throw Error('Invalid perspective');
 const frame=game.frames[index];
 const complete=game.complete===true;
 const view=complete?(perspective===map.n?frame.observer:frame.views?.[perspective]):perspective>=0&&perspective===game.seat?frame.private:null;
 const observer=complete&&perspective===map.n&&Boolean(frame.observer);
 const value=(v)=>Number.isSafeInteger(v)&&v>=0?v:null;
 const units=map.cells.map((_,j)=>filters.units===false||frame.owners[j]===map.n&&filters.neutralUnits!==true?null:value(view?.balances?.[j]));
 const fragments=map.cells.map((_,j)=>filters.fragments!==true?null:value(observer?view?.fragments?.[j]:view?.found?.[j]));
 const types=value(view?.types),split=mask=>mask==null?null:({U:(mask>>10)&7,K:mask&63,X:(mask>>6)&15});
 const prev=index?game.frames[index-1]:null;
 const prevView=complete?prev?.views?.[perspective]:perspective===game.seat?prev?.private:null;
 const before=value(prevView?.types),knownChange=before!=null&&types!=null;
 const gained=knownChange?(types&~before)&8191:null,lost=knownChange?(before&~types)&8191:null;
 const move=frame.move,victim=prev&&move?prev.owners[move.target]:null;
 const inheritance=move?.kind===1&&(move.result&2)&&victim>=0&&victim<map.n&&map.homes?.[victim]===move.target&&Boolean(prev.alive&(1<<victim));
 const linked=map.homes&&map.links?map.homes.map((_,seat)=>[...linkedSystems(map,frame.owners,seat)]):[];
 return {schema:1,context:{matchId:game.id??null,rulesetId:game.config?.rulesetId??null,index,perspective},
  owners:frame.owners.slice(),units,fragments,reserve:observer?null:value(view?.reserve),
  collectionMasks:split(types),collectionTypes:types,linked,
  capitals:map.homes?.map((cell,seat)=>({cell,seat,active:frame.owners[cell]===seat&&Boolean(frame.alive&(1<<seat))}))??[],
  capabilities:{neutralUnits:observer,fragments:Boolean(view&&(observer?view.fragments:view.found))},
  event:move?{id:(game.id??'replay')+':'+index,seat:move.seat,kind:move.kind,target:move.target,sources:[...(move.sources??[])],result:move.result,confirmed:true,
   collectionChange:knownChange?{gained:split(gained),lost:split(lost),cause:inheritance?'inheritance':move.kind===1&&(move.result&2)?'capture-or-connectivity':null}:null}:null};
}
import {linkedSystems} from './rules.mjs';
