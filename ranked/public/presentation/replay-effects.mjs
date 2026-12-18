import {projectReplay} from '../replay.mjs';
import {collectionEvents} from './fragments.mjs';
export function replayFragmentEvents(game,map,from,to,perspective,filters){
 if(!filters.fragments)return [];
 const events=[];
 for(let index=from+1;index<=to;index++){
  // An authorized observer can follow the acting player's collection. Public
  // viewers still receive no private masks; no zero is inferred from unknown.
  if(perspective===map.n&&game.complete!==true)continue;
  const seats=perspective===map.n?Array.from({length:map.n},(_,i)=>i):[perspective];
  for(const seat of seats){
   if(!Number.isInteger(seat))continue;
   const before=projectReplay(game,map,index-1,{perspective:seat,filters});
   const after=projectReplay(game,map,index,{perspective:seat,filters});
   for(const event of collectionEvents(before.collectionMasks,after.collectionMasks))events.push({...event,index,seat});
  }
 }
 return events;
}
