export const matchStates={turn:['Your turn','◆'],waiting:['Waiting for turn','◷'],won:['Won','★'],lost:['Lost','◇'],draw:['Draw','＝'],complete:['Finished','✓'],open:['Open lobby','＋'],paused:['Needs attention','!'],setup:['Preparing','…']};
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
export function mySeats(item,actor){return (item.users??[]).flatMap((address,i)=>same(address,actor)?[i]:[]);}
export function matchState(item,actor){
 const seats=mySeats(item,actor),done=item.stage==='complete';
 if(done){if(item.winner===undefined)return 'complete';if(item.winner===null||item.winner<0||item.winner>=(item.config?.humans??0)+(item.config?.npcs??0))return 'draw';return seats.length?(seats.includes(item.winner)?'won':'lost'):'complete';}
 if(item.pause||item.stage==='error')return 'paused';
 if(item.joinable)return 'open';
 if(['input','playing'].includes(item.stage))return seats.includes(item.turn)&&item.canAct!==false&&!item.busy?'turn':'waiting';
 if(item.stage==='settling'||item.winner!=null)return 'waiting';
 return 'setup';
}
export function preferenceKey(actor,network='ranked'){return 'ciphex.library.'+network+'.'+String(actor??'anonymous').toLowerCase();}
export function readPreferences(storage,actor,network){try{const x=JSON.parse(storage.getItem(preferenceKey(actor,network))??'{}');return {favorites:Array.isArray(x.favorites)?x.favorites.filter(v=>typeof v==='string'):[],archives:Array.isArray(x.archives)?x.archives.filter(v=>typeof v==='string'):[]};}catch{return {favorites:[],archives:[]};}}
export function togglePreference(storage,actor,network,field,id){if(!['favorites','archives'].includes(field))throw Error('Invalid preference');const x=readPreferences(storage,actor,network),s=new Set(x[field]);s.has(id)?s.delete(id):s.add(id);x[field]=[...s];storage.setItem(preferenceKey(actor,network),JSON.stringify(x));return x;}
export function filterMatches(items,actor,prefs,{query='',state='',map='',funding='',favorites=false,archived=false,winner='',participant=''}={}){
 const contains=(s,q)=>String(s??'').toLowerCase().includes(q.toLowerCase().trim());
 return items.filter(t=>{const s=matchState(t,actor),c=t.config??{},name=t.mapName??c.name??'';
  return prefs.archives.includes(t.id)===archived&&(!favorites||prefs.favorites.includes(t.id))&&(!state||s===state)&&(!map||name===map)&&(!funding||c.funding===funding)&&
   (!participant||[...(t.users??[]),...(t.names??[])].some(v=>contains(v,participant)))&&
   (!winner||t.stage==='complete'&&Number.isInteger(t.winner)&&[t.names?.[t.winner],t.users?.[t.winner],'P'+(t.winner+1)].filter(Boolean).some(v=>contains(v,winner)))&&
   query.trim().toLowerCase().split(/\s+/).every(q=>contains([t.id,t.match,name,...(t.users??[]),...(t.names??[]),c.rounds,c.seed,c.humans+c.npcs,c.funding,c.mode,c.rulesetId,matchStates[s][0]].join(' '),q));
 }).sort((a,b)=>Number(prefs.favorites.includes(b.id))-Number(prefs.favorites.includes(a.id))||Number(matchState(b,actor)==='turn')-Number(matchState(a,actor)==='turn')||(b.startedAt??b.since??0)-(a.startedAt??a.since??0));
}
export function personalSummary(items,actor){
 const own=items.filter(t=>mySeats(t,actor).length),settled=own.filter(t=>t.stage==='complete'&&Number.isFinite(t.personal?.invested)&&Number.isFinite(t.personal?.received));
 const invested=settled.reduce((s,t)=>s+t.personal.invested,0),received=settled.reduce((s,t)=>s+t.personal.received,0);
 return {matches:own.length,active:own.filter(t=>t.stage!=='complete').length,wins:own.filter(t=>matchState(t,actor)==='won').length,losses:own.filter(t=>matchState(t,actor)==='lost').length,draws:own.filter(t=>matchState(t,actor)==='draw').length,settled:settled.length,invested,received,profit:Math.round((received-invested)*1e6)/1e6};
}
export function localMatchSummary(dto,actor){
 const f=dto.game?.frames??[],n=dto.map?.n??dto.config.humans+dto.config.npcs,results=dto.results;
 return {...dto,game:undefined,projection:undefined,transactions:undefined,map:undefined,mapName:dto.map?.name,
  users:Array.from({length:n},(_,i)=>i===0?actor:null),names:Array.from({length:n},(_,i)=>i===0?'You':'NPC '+i),winner:results?.winner,
  startedAt:dto.startedAt??f[0]?.at??null,endedAt:dto.endedAt??(f.at(-1)?.ended?f.at(-1).at:null),
  personal:results&&{invested:results.playerInvested,received:results.playerReceived},alive:f.at(-1)?.alive};
}
export function displayDate(value){if(value==null||!Number.isFinite(new Date(value).getTime()))return 'Not recorded';return new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short'}).format(new Date(value));}
