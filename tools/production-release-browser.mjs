// Read-only production acceptance in an isolated Chrome profile. No wallet/commands.
import {chromium} from '../artifacts/release-candidate/browser-tools/node_modules/playwright/index.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const base='https://ciphex-v7.duckdns.org',out='artifacts/release-candidate/production-browser';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const result={base,readOnly:true,isolatedProfile:true,routes:[],games:[],errors:[],mobile:[]};
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 page.on('pageerror',e=>result.errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')result.errors.push({message:m.text(),url:m.location().url});});
 page.on('response',r=>{if(r.status()>=400)result.errors.push({http:r.status(),url:r.url()});});
 for(const route of ['/','/create','/matches','/archives','/how-to-play','/support.html']){
  const response=await page.goto(base+route,{waitUntil:'networkidle'});assert.equal(response.status(),200);
  result.routes.push({route,http:response.status(),title:await page.title()});
  if(route==='/'){
   const logos=await page.locator('img').evaluateAll(xs=>xs.map(x=>x.getAttribute('src')).filter(x=>x?.includes('logo')));
   assert(logos.some(x=>x.includes('transparent')));result.logos=logos;
  }
  await page.screenshot({path:out+'/'+(route==='/'?'home':route.slice(1).replace(/[^a-z]/g,'-'))+'.png',fullPage:true});
 }
 const api=async body=>page.evaluate(async body=>{
  const r=await fetch('/api',{method:'POST',headers:{'X-Ranked':'1','Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!r.ok)throw Error('Public API '+r.status);return r.json();
 },body);
 const listing=await api({op:'list',scope:'jury'});assert(Array.isArray(listing.games));
 result.publicGameCount=listing.games.length;
 let completed,active;
 for(const listed of listing.games){
  const game=await api({op:'view',id:listed.id});assert.equal(game.id,listed.id);assert(Array.isArray(game.frames));
  assert(!('keys' in game));assert.equal(game.canAct,false);
  if(!game.complete)for(const frame of game.frames)assert(!frame.private&&!frame.views&&!frame.observer,'Live public privacy');
  result.games.push({id:game.id,complete:game.complete,stage:game.stage,frames:game.frames.length,publicPrivacy:true});
  if(game.complete&&game.frames.length>1&&!completed)completed=game.id;
  if(!game.complete&&game.frames.length&&!active)active=game.id;
 }
 assert(result.games.length>0,'Expected existing matches');
 for(const [kind,id] of [['completed',completed],['active',active]].filter(([,id])=>id)){
  await page.goto(base+'/jury?match='+encodeURIComponent(id),{waitUntil:'networkidle'});
  if(kind==='completed'){
   await page.getByRole('button',{name:'Watch replay',exact:true}).click();
   await page.locator('#replay-range').waitFor();assert.equal(await page.locator('#replay-range').inputValue(),'0');
   await page.locator('#replay-speed').selectOption('10');await page.locator('[data-k="replay:play"]').click();
   await page.waitForFunction(()=>Number(document.querySelector('#replay-range').value)>0);
   await page.locator('[data-k="replay:play"]').click();
   result.replay={id,startsAtZero:true,speed:10,advanced:true};
  }
  await page.locator('[data-system]').first().waitFor();
  await page.screenshot({path:out+'/'+kind+'-match.png',fullPage:true});
 }
 await page.setViewportSize({width:390,height:844});
 for(const route of ['/','/how-to-play',...(active?['/jury?match='+active]:[])]){
  await page.goto(base+route,{waitUntil:'networkidle'});
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
  result.mobile.push({route,overflow});assert.equal(overflow,false);
  await page.screenshot({path:out+'/mobile-'+(route.includes('jury')?'game':route.includes('how')?'learning':'home')+'.png',fullPage:true});
 }
 result.status='PASS';assert.equal(result.errors.length,0);
}catch(error){result.status='FAIL';result.failure=error.message;process.exitCode=1;}
finally{await writeFile(out+'/acceptance.json',JSON.stringify(result,null,2));await browser.close();}
console.log(JSON.stringify(result));
