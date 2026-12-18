// Companion portal. Reuses the running local EVM without restarting its session.
import {createServer} from 'node:http';
import {readFile,realpath} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createSupportStore} from '../../ranked/support-store.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url)),port=8822,origin=`http://127.0.0.1:${port}`;
const store=await createSupportStore(path.join(root,'artifacts/local-portal/support.json'));
const backend=async body=>{const res=await fetch('http://127.0.0.1:8820/api/local-contracts',{method:'POST',headers:{'Content-Type':'application/json','X-Ciphex-Local':'1'},body:JSON.stringify(body)});const result=await res.json();if(!res.ok||!result.ok)throw Error(result.error??'Local EVM unavailable');return result.data;};
const types={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.mp4':'video/mp4','.woff2':'font/woff2'};
async function diagnose(id){const d=await backend({op:'view',id});return {id:d.id,stage:d.stage,revision:d.revision,turn:d.turn,canAct:d.canAct,busy:d.busy,error:d.error,canRetry:d.stage==='paid',reason:d.stage==='paid'?'Paid setup can be resumed through the existing idempotent start operation.':d.stage==='playing'?'Match is active. If it is your turn, play or withdraw.':'No automated recovery is approved for this state. Inspect the runtime log; do not replay arbitrary transactions.'};}
createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
 const send=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
 try{
  if(req.headers.host!==`127.0.0.1:${port}`||req.headers.origin&&req.headers.origin!==origin)return send(403,{error:'Loopback same-origin only'});
  const url=new URL(req.url,origin);
  if(req.method==='POST'&&['/api/local-contracts','/api/support'].includes(url.pathname)){
   if(req.headers['x-ciphex-local']!=='1'||!req.headers['content-type']?.startsWith('application/json'))return send(403,{error:'Local JSON client required'});
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>16000)throw Error('Request too large');}const body=JSON.parse(raw);
   if(url.pathname==='/api/local-contracts')return send(200,{ok:true,data:await backend(body)});
   if(body.op==='supportDiagnose')return send(200,await diagnose(body.matchId));
   if(body.op==='supportRetry'){const d=await diagnose(body.matchId);if(!d.canRetry)throw Error(d.reason);const reports=await store.api({op:'supportList'},{admin:true});if(!reports.reports.some(r=>r.id===body.id&&r.matchId===body.matchId))throw Error('Matching report required');await store.api({op:'supportUpdate',id:body.id,status:'in-progress',note:'Operator requested a retry of paid local setup.'},{admin:true});await backend({op:'start',id:body.matchId});return send(200,{message:'Setup retry completed. Inspect the current state before marking the report resolved.'});}
   return send(200,await store.api(body,{admin:true,actor:null}));
  }
  if(req.method!=='GET')return send(405,{error:'Method not allowed'});
  if(url.pathname==='/'){res.writeHead(302,{Location:'/design/local-app/index.html'});return res.end();}
  if(url.pathname==='/health')return send(200,{status:'ready',backend:'http://127.0.0.1:8820',operator:'local only'});
  let relative=decodeURIComponent(url.pathname).replace(/^\//,'');
  if(/^design\/local-app\/support\.(html|mjs|css)$/.test(relative))relative='ranked/public/'+path.basename(relative);
  const base=['design/local-app','design/board-probe','ranked/public'].find(x=>relative.startsWith(x+'/'));
  if(!base||!types[path.extname(relative)])return send(404,{error:'Not found'});
  const file=await realpath(path.resolve(root,relative)),boundary=await realpath(path.join(root,base));if(!file.startsWith(boundary+path.sep))return send(403,{error:'Outside public files'});
  const bytes=await readFile(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]});res.end(bytes);
 }catch(e){send(e.code==='ENOENT'?404:400,{error:String(e.message).slice(0,1000),ok:false});}
}).listen(port,'127.0.0.1',()=>console.log(`cipheX local portal: ${origin} · uses existing EVM 8820 · no reset`));
