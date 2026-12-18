import {randomUUID,createHash} from 'node:crypto';
import {readFile,mkdir,writeFile,rename} from 'node:fs/promises';
import path from 'node:path';
const digest=x=>createHash('sha256').update(x).digest('hex');
const clean=(value,min,max,name)=>{if(typeof value!=='string'||value.trim().length<min||value.length>max)throw Error('Invalid '+name);return value.trim();};
export async function createSupportStore(file,{clock=Date.now}={}){
 let records=[];try{records=JSON.parse(await readFile(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
 let queue=Promise.resolve();const save=async()=>{await mkdir(path.dirname(file),{recursive:true});await writeFile(file+'.tmp',JSON.stringify(records,null,2));await rename(file+'.tmp',file);};
 const publicRecord=({tokenHash,...r})=>r;
 async function run(body,{actor=null,admin=false}={}){
  const token=typeof body.reporterToken==='string'&&/^[a-f0-9]{64}$/.test(body.reporterToken)?digest(body.reporterToken):null;
  const visible=r=>admin||actor&&r.actor?.toLowerCase()===actor.toLowerCase()||token&&r.tokenHash===token;
  if(body.op==='supportList')return {admin,reports:records.filter(visible).map(publicRecord).reverse()};
  if(body.op==='supportCreate'){
   if(!token)throw Error('A browser report key is required');
   const now=clock(),recent=records.filter(r=>now-r.createdAt<3600000);
   if(recent.length>=100||recent.filter(r=>r.tokenHash===token||actor&&r.actor===actor).length>=8)throw Error('Too many reports. Try again later.');
   if(!['bug','feature','stuck'].includes(body.kind))throw Error('Invalid report type');
   const title=clean(body.title,5,120,'title'),description=clean(body.description,10,6000,'description');
   const matchId=body.matchId?clean(body.matchId,1,100,'match ID'):null;
   if(matchId&&!/^[a-zA-Z0-9-]+$/.test(matchId))throw Error('Invalid match ID');
   if(body.kind==='stuck'&&!matchId)throw Error('Match ID is required for a stuck match');
   const existing=records.find(r=>r.tokenHash===token&&r.requestId===body.requestId&&body.requestId);if(existing)return {report:publicRecord(existing)};
   if(records.length>=10000)throw Error('Support queue is full');
   const r={id:randomUUID(),requestId:clean(body.requestId,8,100,'request ID'),kind:body.kind,title,description,matchId,actor,tokenHash:token,status:'open',createdAt:now,updatedAt:now,history:[]};records.push(r);try{await save();}catch(e){records.pop();throw e;}return {report:publicRecord(r)};
  }
  if(body.op==='supportUpdate'){
   if(!admin)throw Error('Operator access required');const r=records.find(r=>r.id===body.id);if(!r)throw Error('Report not found');
   if(!['open','triaged','in-progress','resolved','closed'].includes(body.status))throw Error('Invalid report status');
   const note=clean(body.note,3,2000,'operator note'),previous=structuredClone(r);
   r.status=body.status;r.updatedAt=clock();r.history.push({at:r.updatedAt,actor:actor??'local-operator',status:r.status,note});
   try{await save();}catch(e){Object.assign(r,previous);throw e;}return {report:publicRecord(r)};
  }
  throw Error('Unknown support operation');
 }
 return {api:(body,context)=>{const job=queue.then(()=>run(body,context));queue=job.catch(()=>{});return job;}};
}
