// Anonymous read-only inspection of the actual eight-seat staging match.
import {chromium} from '../artifacts/release-candidate/browser-tools/node_modules/playwright/index.mjs';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const base='http://127.0.0.1:18883',id='ranked-b41c2e8f9e281cbd2dda845f';
const out='artifacts/release-candidate/adaptive-browser';await mkdir(out,{recursive:true});
assert(process.argv.slice(2).every(a=>a==='--local-board'),'Only --local-board is supported');
const localBoard=process.argv.includes('--local-board')?await readFile(new URL('../ranked/public/presentation/board.mjs',import.meta.url),'utf8'):null;
const result={base,id,at:new Date().toISOString(),readOnly:true,isolatedBrowser:true,identityFixture:false,errors:[],blocked:[],screenshots:[],limitations:[]};
if(localBoard)result.localModuleOverride={path:'/presentation/board.mjs',sha256:createHash('sha256').update(localBoard).digest('hex'),scope:'Only this renderer module is local; all API data and other assets come from actual staging.'};
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const context=await browser.newContext({viewport:{width:1440,height:1000}});
 await context.route('**/*',route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin!==base||!['GET','HEAD','POST'].includes(req.method())||req.method()==='POST'&&(url.pathname!=='/api'||!['list','view'].includes(req.postDataJSON()?.op))){result.blocked.push({url:req.url(),method:req.method()});return route.abort('blockedbyclient');}
  if(localBoard&&req.method()==='GET'&&url.pathname==='/presentation/board.mjs')return route.fulfill({status:200,contentType:'text/javascript',body:localBoard});
  return route.continue();
 });
 const page=await context.newPage();
 await page.addInitScript(()=>{window.boardEvidence=[];window.addEventListener('ciphex:state',e=>{const s=e.detail.state,t=e.detail.topology;if(s)window.boardEvidence.push({index:s.context?.index,cells:t?.cells?.length,seats:t?.n,name:t?.name,units:s.units,fragments:s.fragments,reserve:s.reserve,collectionTypes:s.collectionTypes,canAct:e.detail.lifecycle?.canAct});});});
 page.on('pageerror',e=>result.errors.push(e.message));page.on('console',m=>{if(m.type()==='error')result.errors.push({message:m.text(),url:m.location().url});});page.on('response',r=>{if(r.status()>=400)result.errors.push({http:r.status(),url:r.url()});});
 const shot=async label=>{await page.evaluate(()=>Promise.all([...document.images].map(img=>img.decode().catch(()=>{}))));const path=out+'/'+id+'-'+label+(localBoard?'-local-board':'')+'.png';await page.screenshot({path,fullPage:true});result.screenshots.push(path);};
 const response=await page.goto(base+'/jury?match='+id,{waitUntil:'networkidle',timeout:120000});assert.equal(response.status(),200);
 const game=await page.evaluate(async id=>{const r=await fetch('/api',{method:'POST',headers:{'X-Ranked':'1','Content-Type':'application/json'},body:JSON.stringify({op:'view',id})});if(!r.ok)throw Error('View HTTP '+r.status);return r.json();},id);
 assert.equal(game.id,id);assert.equal(game.complete,false,'Match already complete; run the replay probe instead');assert.equal(game.seat,-1);assert.equal(game.canAct,false);assert.equal(game.config.rulesetId,'ranked-v9-adaptive-1');assert.equal(game.config.topologyId,'map:octans');assert.equal(game.config.humans+game.config.npcs,8);assert.equal(game.config.rounds,60);
 assert(!('keys'in game)&&!game.pendingOrder&&!game.settlement);
 for(const f of game.frames){assert.equal(f.owners.length,97);for(const field of ['private','views','observer','balances','fragments','types','reserve'])assert(!(field in f),'Hidden public frame field: '+field);if(f.move)for(const field of ['amount','parts','strength','units'])assert(!(field in f.move),'Hidden move field: '+field);}
 result.game={config:game.config,stage:game.stage,complete:false,frames:game.frames.length,publicSeat:game.seat,canAct:false,owners:97,publicFramePrivacy:true};
 await page.locator('[data-system]').first().waitFor();
 const board=await page.locator('[data-system]').evaluateAll(nodes=>({count:nodes.length,ids:nodes.map(n=>Number(n.dataset.system))}));
 assert.equal(board.count,97);assert.equal(new Set(board.ids).size,97);assert.deepEqual(board.ids.slice().sort((a,b)=>a-b),Array.from({length:97},(_,i)=>i));
 assert.equal(await page.locator('[data-home]').count(),8);assert.equal(await page.locator('[data-fleet-value]').count(),0,'Private fleet label on public board');
 result.board={systems:97,uniqueIds:true,capitals:8,privateFleetLabels:0};
 await shot('live-desktop');
 await page.locator('[data-system]').first().click();
 await page.waitForFunction(()=>parseInt(document.querySelector('[data-zoom-label]').textContent)>=345);
 const focused=parseInt(await page.locator('[data-zoom-label]').innerText());
 await page.locator('[data-system]').first().hover();await page.mouse.wheel(0,200);
 await page.waitForFunction(z=>parseInt(document.querySelector('[data-zoom-label]').textContent)<z,focused);
 const wheel=parseInt(await page.locator('[data-zoom-label]').innerText());
 await page.getByRole('button',{name:'Fit',exact:true}).click();assert.equal((await page.locator('[data-zoom-label]').innerText()).trim(),'100%');
 result.camera={focus:focused,wheel,fit:100};
 if(await page.locator('#history-range').count()){
  await page.locator('[data-k="hist:first"]').click();
  assert.equal(await page.locator('#history-range').inputValue(),'0');
  await page.locator('[data-k="hist:live"]').click();
  assert.equal(await page.locator('[data-k="hist:live"]').count(),0);result.history={inspectFirst:true,returnToLive:true};
 }
 const history=page.locator('.tactical-log');
 if(await history.count()&&await history.locator('button').count()){
  await history.evaluate(el=>{el.scrollTop=el.scrollHeight;});const before=await history.evaluate(el=>({top:el.scrollTop,height:el.clientHeight,scrollHeight:el.scrollHeight}));
  await history.locator('button').last().click();const after=await page.locator('.tactical-log').evaluate(el=>({top:el.scrollTop,height:el.clientHeight,scrollHeight:el.scrollHeight}));
  assert(Math.abs(before.top-after.top)<2);result.history={...result.history,before,after,scrollPreserved:true};
  if(await page.locator('[data-k="hist:live"]').count())await page.locator('[data-k="hist:live"]').click();
  if(before.scrollHeight<=before.height)result.limitations.push('Live history was not long enough to overflow; nonzero scroll persistence is covered by completed Gemini/Crux probes.');
 }else result.limitations.push('No completed move existed in live history during inspection.');
 const projections=await page.evaluate(()=>window.boardEvidence);assert(projections.length>0);
 for(const p of projections){assert.equal(p.cells,97);assert.equal(p.seats,8);assert(p.units.every(x=>x===null));assert(p.fragments.every(x=>x===null));assert.equal(p.reserve,null);assert.equal(p.collectionTypes,null);}
 result.projectionPrivacy={framesObserved:projections.length,allUnitsUnknown:true,allFragmentsUnknown:true,reserveUnknown:true,collectionUnknown:true};
 result.layouts=[];
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:width===390?844:1000});const layout=await page.evaluate(()=>({viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth}));assert.equal(layout.scrollWidth,layout.viewport);result.layouts.push(layout);if(width===390)await shot('live-mobile');
 }
 assert.equal(result.errors.length,0);assert.equal(result.blocked.length,0);result.status='PASS';
}catch(error){result.status='FAIL';result.failure=error.message;process.exitCode=1;}
finally{await writeFile(out+'/'+id+'-live'+(localBoard?'-local-board':'')+'.json',JSON.stringify(result,null,2));await browser.close();}
console.log(JSON.stringify(result));
