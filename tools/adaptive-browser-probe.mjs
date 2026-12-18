// Isolated, read-only browser acceptance. Staging by default; --live is explicit.
// No wallet, injected identities, mock readiness, quotes, signatures or transactions.
import {chromium} from '../artifacts/release-candidate/browser-tools/node_modules/playwright/index.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const args=process.argv.slice(2);
assert(args.every(a=>a==='--live'||/^--match=ranked-[0-9a-f]{24}$/.test(a)),'Only --live and --match=<ranked-id> are supported');
assert(args.filter(a=>a==='--live').length<=1&&args.filter(a=>a.startsWith('--match=')).length<=1,'Duplicate arguments');
const live=args.includes('--live');
const base=live?'https://ciphex-v7.duckdns.org':'http://127.0.0.1:18883';
const allowedOrigins=new Set([base]);
const out='artifacts/release-candidate/'+(live?'adaptive-browser-live':'adaptive-browser');
const matchId=process.argv.find(a=>a.startsWith('--match='))?.slice(8);
if(matchId)assert(/^ranked-[0-9a-f]{24}$/.test(matchId));
await mkdir(out,{recursive:true});
const result={base,target:live?'production':'isolated-staging',allowedOrigins:[...allowedOrigins],at:new Date().toISOString(),isolatedBrowser:true,readOnly:true,identityFixture:false,profiles:[],routes:[],screenshots:[],errors:[],blocked:[],limitations:['Anonymous UI verification only; wallet and real payment are not exercised by this probe.']};
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const context=await browser.newContext({viewport:{width:1440,height:1000}});
 await context.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(!allowedOrigins.has(url.origin)){result.blocked.push({url:req.url(),method:req.method()});return route.abort('blockedbyclient');}
  if(req.method()==='POST'){
   const data=req.postDataJSON();
   if(url.pathname!=='/api'||!['list','view','supportList'].includes(data?.op)){
    result.blocked.push({url:req.url(),method:req.method(),op:data?.op});return route.abort('blockedbyclient');
   }
  }else if(!['GET','HEAD'].includes(req.method()))throw Error('Unexpected non-read-only request');
  return route.continue();
 });
 const page=await context.newPage();
 await page.addInitScript(()=>{window.replayEvidence=[];window.addEventListener('ciphex:replay',e=>window.replayEvidence.push({index:e.detail.context?.index,perspective:e.detail.context?.perspective,filters:e.detail.filters,clock:e.detail.clock,traversal:e.detail.traversal,eventIds:(e.detail.events??[]).map(x=>x.id)}));});
 page.on('pageerror',e=>result.errors.push({type:'page',message:e.message}));
 page.on('console',m=>{if(m.type()==='error')result.errors.push({type:'console',message:m.text(),url:m.location().url});});
 page.on('response',r=>{if(r.status()>=400)result.errors.push({type:'http',status:r.status(),url:r.url()});});
 const screenshot=async name=>{const path=out+'/'+name+'.png';await page.evaluate(()=>Promise.all([...document.images].map(img=>img.decode().catch(()=>{}))));await page.screenshot({path,fullPage:true});result.screenshots.push(path);};
 const dimensions=()=>page.evaluate(()=>({viewport:innerWidth,width:document.documentElement.scrollWidth,overflow:document.documentElement.scrollWidth>innerWidth}));
 const visit=async(route,name)=>{
  const response=await page.goto(base+route,{waitUntil:'networkidle',timeout:120000});assert.equal(response.status(),200);
  await page.waitForFunction(()=>document.querySelector('main')?.textContent.length>50||document.querySelector('#root')?.textContent.length>50);
  const layout=await dimensions();result.routes.push({route,title:await page.title(),http:response.status(),...layout});
  await screenshot(name);assert.equal(layout.overflow,false,'Horizontal overflow: '+route+' at '+layout.viewport);
 };
 if(matchId){
  result.matchId=matchId;
  await visit('/jury?match='+matchId,matchId+'-results');
  const game=await page.evaluate(async id=>{const r=await fetch('/api',{method:'POST',headers:{'X-Ranked':'1','Content-Type':'application/json'},body:JSON.stringify({op:'view',id})});if(!r.ok)throw Error('View HTTP '+r.status);return r.json();},matchId);
  assert.equal(game.id,matchId);assert.equal(game.complete,true);assert.equal(game.config.rulesetId,'ranked-v9-adaptive-1');assert.equal(game.canAct,false);
  result.match={id:game.id,config:game.config,stage:game.stage,frames:game.frames.length,complete:true,canAct:false};
  await page.locator('[data-k="game"]').click();
  await page.locator('#replay-range').waitFor();assert.equal(await page.locator('#replay-range').inputValue(),'0');
  await page.locator('[data-system]').first().click();
  await page.waitForFunction(expected=>parseInt(document.querySelector('[data-zoom-label]').textContent)===expected,game.config.humans+game.config.npcs>=6?350:220);
  const focusZoom=parseInt(await page.locator('[data-zoom-label]').innerText());
  await page.locator('[data-system]').first().hover();await page.mouse.wheel(0,200);
  await page.waitForFunction(z=>parseInt(document.querySelector('[data-zoom-label]').textContent)<z,focusZoom);
  const wheelZoom=parseInt(await page.locator('[data-zoom-label]').innerText());
  await page.getByRole('button',{name:'Fit',exact:true}).click();
  assert.equal((await page.locator('[data-zoom-label]').innerText()).trim(),'100%');
  result.camera={focusZoom,wheelZoom,fitZoom:100};
  await screenshot(matchId+'-replay-start');
  const history=page.locator('.tactical-log');
  await history.evaluate(el=>{el.scrollTop=el.scrollHeight;});
  const before=await history.evaluate(el=>({top:el.scrollTop,height:el.clientHeight,scrollHeight:el.scrollHeight}));
  await history.locator('button').last().click();
  const after=await page.locator('.tactical-log').evaluate(el=>({top:el.scrollTop,height:el.clientHeight,scrollHeight:el.scrollHeight}));
  assert(Math.abs(before.top-after.top)<2,'History selection lost its scroll position');
  result.history={before,after,scrollable:before.scrollHeight>before.height,retained:true};
  if(!result.history.scrollable)result.limitations.push('This short match has no overflowing history; nonzero scroll preservation requires a longer match.');
  await page.locator('[data-k="replay:first"]').click();assert.equal(await page.locator('#replay-range').inputValue(),'0');
  await page.locator('#replay-speed').selectOption('10');
  const marker=await page.evaluate(()=>window.replayEvidence.length);
  await page.locator('[data-k="replay:play"]').click();
  await page.waitForFunction(()=>Number(document.querySelector('#replay-range').value)>0);
  // A 29-move replay lasts only 3.48 seconds at10x. Dispatch the real UI
  // changes in one browser task so locator retry waits cannot consume playback.
  result.playbackDiagnostic=await page.evaluate(()=>{
   const snapshot=()=>({index:Number(document.querySelector('#replay-range').value),last:Number(document.querySelector('#replay-range').max),button:document.querySelector('[data-k="replay:play"]').innerText,event:window.replayEvidence.at(-1)});
   const before=snapshot(),pov=document.querySelector('#pov'),oldPerspective=pov.value,newPerspective=oldPerspective==='0'?'1':'0';
   pov.value=newPerspective;pov.dispatchEvent(new Event('change',{bubbles:true}));
   const afterPerspective=snapshot(),filter=document.querySelector('[data-replay-filter="fragments"]'),oldFilter=filter.checked;
   filter.click();const afterFilter=snapshot();
   return {before,afterPerspective,afterFilter,oldPerspective,newPerspective,renderedPerspective:document.querySelector('#pov').value,oldFilter,newFilter:document.querySelector('[data-replay-filter="fragments"]').checked};
  });
  const changed=result.playbackDiagnostic;
  for(const sample of [changed.before,changed.afterPerspective,changed.afterFilter]){assert(sample.index<sample.last,'UI changes occurred after natural completion');assert.equal(sample.button,'Pause');assert.equal(sample.event.clock.playing,true);assert.equal(sample.event.clock.speed,10);}
  assert.notEqual(changed.oldPerspective,changed.newPerspective);assert.equal(changed.renderedPerspective,changed.newPerspective);assert.equal(changed.afterPerspective.event.perspective,Number(changed.newPerspective));
  assert.notEqual(changed.oldFilter,changed.newFilter);assert.equal(changed.afterFilter.event.filters.fragments,changed.newFilter);
  assert.equal(changed.before.index,changed.afterPerspective.index);assert.equal(changed.before.index,changed.afterFilter.index);
  const changedAt=changed.afterFilter.index;
  await page.waitForFunction(()=>{const e=document.querySelector('#replay-range');return e.value===e.max;});
  const finalIndex=Number(await page.locator('#replay-range').inputValue());assert.equal(finalIndex,game.frames.length-1);
  const events=await page.evaluate(n=>window.replayEvidence.slice(n),marker);
  const traversed=events.filter(e=>e.traversal?.reason==='play').flatMap(e=>Array.from({length:e.traversal.to-e.traversal.from+1},(_,i)=>e.traversal.from+i));
  assert.deepEqual([...new Set(traversed)].sort((a,b)=>a-b),Array.from({length:finalIndex},(_,i)=>i+1),'Replay skipped a traversed frame');
  result.replay={start:0,last:finalIndex,speed:10,filtersAndPerspectiveDuringPlay:true,changedAt,traversed,events};
  await screenshot(matchId+'-replay-end');
  await page.setViewportSize({width:390,height:844});
  const mobile=await dimensions();assert.equal(mobile.overflow,false);result.matchMobile=mobile;
  await screenshot(matchId+'-replay-mobile');
 }else{
 await visit('/create','create-desktop');
 const listing=await page.evaluate(async()=>{
  const r=await fetch('/api',{method:'POST',headers:{'X-Ranked':'1','Content-Type':'application/json'},body:JSON.stringify({op:'list',scope:'jury'})});
  if(!r.ok)throw Error('Public API '+r.status);return r.json();
 });
 assert.equal(listing.actor,null);assert.equal(listing.adaptiveReady,true);assert.equal(listing.rulesetId,'ranked-v9-adaptive-1');assert.equal(listing.capacity.limit,10);
 assert.equal(listing.adaptiveDeployment.profiles.length,21);
 result.deployment=listing.adaptiveDeployment;result.capacity=listing.capacity;result.free=listing.free;
 for(let seats=2;seats<=8;seats++){
  const expectedRounds=seats<=3?[20,30,45]:seats<=5?[25,35,50]:[25,40,60];
  await page.locator('[data-op="map:'+seats+'"]').click();
  for(const [index,mode]of ['blitz','standard','campaign'].entries()){
   const control=page.locator('[data-op="matchMode:'+mode+'"]');
   assert.equal((await control.innerText()).trim(),mode+' · '+expectedRounds[index]);await control.click();
   const reserve=[15,20,25][index]+(seats>=6?5:0),entry=(45+reserve)/2;
   const text=await page.locator('body').innerText();
   assert(text.includes('Capital 10 · Fleet Reserve '+reserve+' ·'),'Wrong displayed reserve');
   const profile=listing.adaptiveDeployment.profiles.find(p=>p.seats===seats&&p.mode===mode);
   assert.equal(profile.rounds,expectedRounds[index]);assert.equal(profile.reserve,reserve);assert.equal(profile.entryMicros,entry*1e6);
   // The anonymous page shows sponsored funding by default. Switch to split entry
   // without signing in to read the actual per-wallet amount rendered by the UI.
   await page.locator('[data-op="funding:players"]').click();
   const paidText=await page.locator('body').innerText();
   assert(paidText.includes('Each wallet player deposits '+entry+' cZAMAMock'),'Wrong displayed adaptive entry');
   const layout=await dimensions();assert.equal(layout.overflow,false);
   result.profiles.push({seats,mode,rounds:expectedRounds[index],reserve,entry,menu:true,reserveRendered:true,entryRendered:true,...layout});
   if([2,4,8].includes(seats))await screenshot('create-'+seats+'-'+mode);
  }
 }
 for(const [route,name]of [['/','home-desktop'],['/matches','matches-desktop'],['/archives','archives-desktop'],['/how-to-play','how-to-play-desktop'],['/support.html','support-desktop']])await visit(route,name);
 await page.setViewportSize({width:390,height:844});
 for(const [route,name]of [['/','home-mobile'],['/create','create-mobile'],['/matches','matches-mobile'],['/how-to-play','how-to-play-mobile'],['/support.html','support-mobile']])await visit(route,name);
 }
 result.status='PASS';assert.equal(result.errors.length,0,'Browser errors');assert.equal(result.blocked.length,0,'Unexpected requests');
}catch(error){result.status='FAIL';result.failure=error.message;process.exitCode=1;}
finally{await writeFile(out+'/'+(matchId?matchId+'-replay':'acceptance')+'.json',JSON.stringify(result,null,2));await browser.close();}
console.log(JSON.stringify(result));
