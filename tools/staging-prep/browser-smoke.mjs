// Isolated headless Chrome profile; reads the actual staging image via IAP.
import {chromium} from '../../artifacts/release-candidate/browser-tools/node_modules/playwright/index.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const out='artifacts/release-candidate/staging-browser';await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push({message:m.text(),url:m.location().url});});
 page.on('response',r=>{if(r.status()>=400)errors.push({http:r.status(),url:r.url()});});
 const response=await page.goto('http://127.0.0.1:18883/',{waitUntil:'networkidle'});
 await page.screenshot({path:out+'/home.png',fullPage:true});
 const info={status:response.status(),title:await page.title(),text:await page.locator('body').innerText(),links:await page.locator('a').evaluateAll(as=>as.map(a=>({text:a.textContent.trim(),href:a.getAttribute('href')}))),errors};
 await writeFile(out+'/initial.json',JSON.stringify(info,null,2));
 const results=[{route:'/',http:response.status()}];
 for(const route of ['/create','/matches','/archives','/how-to-play','/support.html','/jury?match=ranked-9e1e02713e5d163357cef165']){
  const r=await page.goto('http://127.0.0.1:18883'+route,{waitUntil:'networkidle'});assert.equal(r.status(),200);
  const key=route.replace(/[^a-z]/g,'-').slice(0,40);
  const text=await page.locator('body').innerText();
  await writeFile(out+'/'+key+'.txt',text);await page.screenshot({path:out+'/'+key+'.png',fullPage:true});
  results.push({route,http:r.status(),title:await page.title(),bodyLength:text.length,svg:await page.locator('svg').count()});
 }
 await page.setViewportSize({width:390,height:844});
 for(const route of ['/','/how-to-play','/jury?match=ranked-9e1e02713e5d163357cef165']){
  await page.goto('http://127.0.0.1:18883'+route,{waitUntil:'networkidle'});
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
  results.push({route,mobile:true,overflow});
  await page.screenshot({path:out+'/mobile-'+(route.includes('jury')?'game':route.includes('how')?'learning':'home')+'.png',fullPage:true});
 }
 const result={results,errors,isolatedBrowser:true,metamaskNotTested:true};
 await writeFile(out+'/smoke.json',JSON.stringify(result,null,2));
 console.log(JSON.stringify(result));assert.equal(errors.length,0);
}finally{await browser.close();}
