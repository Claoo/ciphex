// Isolated visual comparison of the frozen release and current local renderer.
// Synthetic board only: no API, wallet, signature, match mutation or cloud calls.
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {chromium} from '../artifacts/release-candidate/browser-tools/node_modules/playwright/index.mjs';
const root=resolve('ranked/public'),out=resolve('artifacts/release-candidate/board-label-audit');
await mkdir(out,{recursive:true});
const frozen=await readFile('artifacts/release-candidate/camera-final/board.mjs');
assert.equal(createHash('sha256').update(frozen).digest('hex'),'041e1d49fe81c78ee29d53443e9716adf0124d39526adf1d06230ac3236c2d1d');
const html=`<!doctype html><meta charset="utf-8"><title>Local renderer comparison</title><style>body{margin:0;background:#08131c;color:#bce9de;font:16px sans-serif}h1{font-size:18px;margin:18px}#board{height:850px;width:100%}svg{width:100%;height:100%}</style><h1>Local visual check · synthetic board · no transaction</h1><main id="board"></main><script type="module">
import {LocalBoard} from '/presentation/board.mjs';import {boardFor} from '/openings.mjs';import {selectMode} from '/profiles.mjs';
const map=boardFor({version:9,humans:1,npcs:1,seed:42,...selectMode(2,'blitz')});
const source=map.homes[0],target=map.links[source].find(id=>id>=0),owners=[...map.initial];owners[target]=1;
const units=owners.map((owner,id)=>id===source?10:owner===0?2:null),view={owners,units,fragments:owners.map(()=>null)};
const board=new LocalBoard(()=>{});window.board=board;board.mount(document.querySelector('#board'));board.update(map,view);board.selected=target;board.zoom=3;board.center=board.model.map.cells[target];
const {project}=await import('/presentation/combat/battle-view.mjs');board.center=project(board.model.map.cells[target]);board.viewport();
board.preview([[source,9]],target);await board.play({seat:0,kind:1,target,sources:[source],result:1},view,{pending:true,id:'synthetic'});
board.fx.suspend();board.fx.drawActive(board.fx.active.start+2500);window.ready=true;
</script>`;
let before=true;
const server=createServer(async(req,res)=>{try{
 const name=new URL(req.url,'http://local').pathname;
 if(name==='/'){res.setHeader('Content-Type','text/html');return res.end(html);}
 const file=resolve(root,'.'+name);if(!file.startsWith(root+sep)){res.writeHead(403);return res.end();}
 const bytes=before&&name==='/presentation/board.mjs'?frozen:await readFile(file);
 res.setHeader('Content-Type',name.endsWith('.mjs')?'text/javascript':name.endsWith('.png')?'image/png':'application/octet-stream');res.end(bytes);
 }catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({channel:'chrome',headless:true}),evidence={synthetic:true,errors:[],checks:[]};
try{
 const context=await browser.newContext({viewport:{width:1200,height:920}});
 await context.route('**/*',route=>new URL(route.request().url()).origin===base&&route.request().method()==='GET'?route.continue():route.abort());
 const page=await context.newPage();page.on('pageerror',e=>evidence.errors.push(e.message));
 for(const variant of ['before','after']){
  before=variant==='before';await page.goto(base);await page.waitForFunction(()=>window.ready);
  await page.evaluate(()=>Promise.all([...document.querySelectorAll('image')].map(el=>new Promise(resolve=>{const img=new Image();img.onload=img.onerror=resolve;img.src=el.getAttribute('href');}))));
  const check=await page.evaluate(()=>({badge:document.querySelectorAll('[data-draft-total]').length,ships:document.querySelectorAll('[data-world-action] [data-ship-hull]').length,route:document.querySelectorAll('[data-draft] path').length,source:document.querySelector('[data-draft]')?.textContent.trim(),shield:document.querySelectorAll('[data-world-shield]').length}));
  assert.equal(check.badge,before?1:0);assert(check.ships>0);assert(check.shield>0);assert.equal(check.route,1);assert.equal(check.source,before?'+9∑ 9':'+9');
  evidence.checks.push({variant,...check});await page.screenshot({path:out+'/'+variant+'.png'});
 }
 assert.deepEqual(evidence.errors,[]);
 await writeFile(out+'/evidence.json',JSON.stringify({...evidence,at:new Date().toISOString()},null,2));console.log(JSON.stringify(evidence));
}finally{await browser.close();await new Promise(r=>server.close(r));}
