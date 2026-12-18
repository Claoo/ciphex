// Isolated UI fixture: public summaries only; no wallet authentication or orders.
import {chromium} from '../artifacts/release-candidate/browser-tools/node_modules/playwright/index.mjs';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const base='https://ciphex-v7.duckdns.org',patched=process.argv.includes('--patched'),live=process.argv.includes('--live');
const label=live?'live':patched?'fixed':'before';
const out='artifacts/release-candidate/match-layout';await mkdir(out,{recursive:true});
const listing=await(await fetch(base+'/api',{method:'POST',headers:{Origin:base,'X-Ranked':'1','Content-Type':'application/json'},body:JSON.stringify({op:'list',scope:'jury'})})).json();
const active=listing.games.find(g=>g.stage==='input');assert(active);
const actor=active.users[0];
const fixture={...listing,actor,canHost:false,rooms:[],openGuests:[],games:[active,{...active,id:'ranked-layout-waiting',turn:1}]};
const browser=await chromium.launch({channel:'chrome',headless:true}),results=[],errors=[];
try{
 const page=await browser.newPage({serviceWorkers:'block'});
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api',route=>{const body=route.request().postDataJSON();assert.equal(body.op,'list');return route.fulfill({json:fixture});});
 if(patched)await page.route('**/directory.css',async route=>route.fulfill({contentType:'text/css',body:await readFile('ranked/public/directory.css','utf8')}));
 for(const width of [2896,1440,1024,768,390]){
  await page.setViewportSize({width,height:1000});await page.goto(base+'/matches',{waitUntil:'networkidle'});
  await page.locator('.liveTile').first().waitFor();
  const cards=await page.locator('.liveTile').evaluateAll(nodes=>nodes.map(el=>{
   const detail=el.children[1],actions=el.lastElementChild;
   return {width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,
    detailWidth:detail.getBoundingClientRect().width,titleHeight:detail.querySelector('h2').getBoundingClientRect().height,
    actionsInside:actions.getBoundingClientRect().right<=el.getBoundingClientRect().right+1};
  }));
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
  results.push({width,cards,overflow});
  await page.screenshot({path:out+'/'+label+'-'+width+'.png',fullPage:true});
  if(patched||live){assert(!overflow);for(const card of cards){assert(card.detailWidth>=120);assert(card.titleHeight<80);assert(card.height<650);assert(card.actionsInside);}}
 }
 assert.equal(errors.length,0);
}finally{await browser.close();await writeFile(out+'/'+label+'.json',JSON.stringify({fixture:true,patched,live,results,errors},null,2));}
console.log(JSON.stringify({fixture:true,patched,live,results,errors}));
