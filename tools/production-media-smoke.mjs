import {chromium} from '../artifacts/release-candidate/browser-tools/node_modules/playwright/index.mjs';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome',headless:true});
const result={videos:[],errors:[],muted:true};
try{
 const page=await browser.newPage();
 page.on('pageerror',e=>result.errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')result.errors.push(m.text());});
 await page.goto('https://ciphex-v7.duckdns.org/',{waitUntil:'networkidle'});
 const videos=page.locator('video');assert.equal(await videos.count(),5);
 for(let i=0;i<5;i++){
  const video=videos.nth(i);
  await video.evaluate(async v=>{v.muted=true;await v.play();});
  await page.waitForFunction(i=>document.querySelectorAll('video')[i].currentTime>.25,i);
  await video.evaluate(v=>{v.pause();v.currentTime=v.duration/2;for(const track of v.textTracks)track.mode='showing';});
  await page.waitForFunction(i=>{
   const v=document.querySelectorAll('video')[i];
   return !v.seeking&&v.readyState>=2&&Math.abs(v.currentTime-v.duration/2)<.5&&v.textTracks[0]?.cues?.length>0;
  },i);
  const data=await video.evaluate(v=>({src:new URL(v.currentSrc).pathname,duration:v.duration,
   seekTime:v.currentTime,captions:v.textTracks[0].cues.length,error:v.error?.code??null}));
  assert.equal(data.error,null);result.videos.push(data);
 }
 assert.equal(result.errors.length,0);result.status='PASS';
}catch(error){result.status='FAIL';result.failure=error.message;process.exitCode=1;}
finally{await writeFile('artifacts/release-candidate/production-browser/media.json',JSON.stringify(result,null,2));await browser.close();}
console.log(JSON.stringify(result));
