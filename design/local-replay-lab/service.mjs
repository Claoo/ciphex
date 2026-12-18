// In-memory local backend for integration. All payments and games are synthetic.
import {randomUUID} from 'node:crypto';
import {createRoom,present,update} from '../../ranked/rooms.mjs';
import {ADAPTIVE,validateProfile} from '../../ranked/public/profiles.mjs';
import {economyFor} from '../../ranked/public/openings.mjs';
import {topologyCatalog} from '../../ranked/public/topology-catalog.mjs';
import {backendCatalog} from '../../ranked/backend-catalog.mjs';
import {simulate} from './model.mjs';
import {reconstructObserver} from '../../ranked/replay-archive.mjs';
import {projectReplay} from '../../ranked/public/replay.mjs';
export function createLocalService(){
 const quotes=new Map(),rooms=new Map(),games=new Map();
 return async function api(body){
  const actor=body.actor??'local-player';
  if(body.op==='catalog')return {source:'local-synthetic',catalog:topologyCatalog,business:backendCatalog};
  if(body.op==='creationQuote'){
   validateProfile({...body.config,version:9});
   const room=createRoom(actor,body.config,'local-sponsor',{version:9,rulesetId:ADAPTIVE}),key=randomUUID();
   const quote={key,id:room.id,actor,config:room.config,economy:economyFor(room.config),expires:Date.now()+300000,gasWei:'0',synthetic:true};
   quotes.set(key,{room,quote});return quote;
  }
  if(body.op==='room'){
   const entry=quotes.get(body.key);if(!entry||entry.quote.actor!==actor||entry.quote.expires<=Date.now())throw Error('Quote expired or actor differs');
   rooms.set(entry.room.id,entry.room);return {id:entry.room.id,synthetic:true};
  }
  const room=rooms.get(body.id);if(!room)throw Error('Unknown local lobby');
  if(body.op==='viewLobby')return present(room,actor,body.code);
  if(body.op==='join'){update(room,actor,{...body,revision:body.revision});return present(room,actor);}
  if(body.op==='launch'){
   if(room.maker!==actor)throw Error('Only local creator can launch');
   if(games.has(room.id))return {id:room.id,synthetic:true};
   update(room,actor,{op:'start',revision:room.revision});
   const c=room.config,r=simulate({seats:c.humans+c.npcs,rounds:c.rounds,seed:c.seed,capitals:c.capitals,profile:c.rulesetId===ADAPTIVE?'adaptive':'legacy'}),last=r.frames.at(-1);
   const observers=reconstructObserver(r.map,r.frames,{balances:last.troops,fragments:last.fragments});
   const frames=r.frames.map((f,i)=>({step:i,slot:f.slot,owners:f.owners,alive:f.alive,ended:f.ended,winner:f.winner,move:f.move?{seat:f.move.seat,kind:f.move.kind,target:f.move.target,sources:f.move.sources,result:f.move.result}:null,views:f.views,observer:observers[i]}));
   games.set(room.id,{game:{id:room.id,config:c,complete:true,frames},map:r.map});return {id:room.id,moves:frames.length-1,synthetic:true};
  }
  if(body.op==='replay'){
   const r=games.get(room.id);if(!r)throw Error('Local game not yet generated');
   return {synthetic:true,map:r.map,...projectReplay(r.game,r.map,body.index??0,{perspective:body.perspective??r.map.n,filters:body.filters??{}})};
  }
  if(body.op==='replayData'){
   const r=games.get(room.id);if(!r)throw Error('Local game not yet generated');
   return {synthetic:true,...r};
  }
  throw Error('Unknown local operation');
 };
}
