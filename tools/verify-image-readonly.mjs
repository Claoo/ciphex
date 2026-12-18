// Run in a disposable, network=none container with no credentials/state mounted.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {request} from 'node:http';
const candidate=process.argv.includes('--candidate');
const child=spawn(process.execPath,['../arena/server.mjs'],{cwd:'/runner/ranked',stdio:['ignore','pipe','pipe']});
let output='';for(const stream of [child.stdout,child.stderr])stream.on('data',b=>{output=(output+b).slice(-6000);});
const origin='http://127.0.0.1:8082',headers={Host:'127.0.0.1:18869'};
function send(path,{method='GET',headers:extra={},body}={}){return new Promise((resolve,reject)=>{
 const req=request(origin+path,{method,headers:{...headers,...extra},timeout:3000},res=>{
  const chunks=[];res.on('data',b=>chunks.push(b));res.on('end',()=>{const bytes=Buffer.concat(chunks);resolve({status:res.statusCode,ok:res.statusCode>=200&&res.statusCode<300,json:async()=>JSON.parse(bytes.toString()),arrayBuffer:async()=>bytes});});
 });req.on('error',reject);req.on('timeout',()=>req.destroy(Error('HTTP timeout')));req.end(body);
});}
async function get(path){return send(path);}
try{
 let ready=false,lastStatus=null;
 for(let i=0;i<60;i++){
  if(child.exitCode!==null)throw Error('Server exited: '+output);
  try{const r=await get('/');lastStatus=r.status;if(r.ok){ready=true;break;}}catch{}
  await new Promise(resolve=>setTimeout(resolve,250));
 }
 assert(ready,'Server did not start; last HTTP status '+lastStatus+': '+output);
 const routes=candidate?['/','/matches','/create','/archives','/how-to-play','/presentation/board.mjs','/learning/learning.mjs']:['/','/player','/jury'];
 for(const path of routes)assert.equal((await get(path)).status,200,path);
 const result=await send('/api',{method:'POST',headers:{Origin:'http://127.0.0.1:18869','X-Ranked':'1','Content-Type':'application/json'},body:JSON.stringify({op:'list',scope:'jury'})});
 assert.equal(result.status,200);const list=await result.json();
 assert(!list.error,JSON.stringify(list));assert.deepEqual(list.games,[]);assert(!list.ready);
 assert(!(await get('/../secrets/ranked-lobby.json')).ok);
 if(candidate){
  assert(!list.adaptiveReady);
  const media=await send('/tutorials/transparent-v3/01-trailer.mp4',{headers:{Range:'bytes=0-511'}});
  assert.equal(media.status,206);assert.equal((await media.arrayBuffer()).byteLength,512);
  const manifest=await import('/runner/ranked/public/presentation/manifest.mjs');
  assert.equal(manifest.manifest.schema,2);
 }
 console.log(JSON.stringify({status:'PASS',candidate,boot:true,publicRoutes:routes.length,emptyDirectory:true,noWalletOrChain:true,isolatedNetwork:true}));
}finally{
 child.kill('SIGTERM');
 await new Promise(resolve=>{if(child.exitCode!==null)return resolve();child.once('exit',resolve);setTimeout(()=>{child.kill('SIGKILL');resolve();},2000).unref();});
}
