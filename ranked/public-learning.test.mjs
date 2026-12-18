import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolveEntry} from './public/app.mjs';
import {featuredTrailer,tutorials,mediaProvenance} from './public/tutorials.mjs';
import {trainingView,analyseMove} from './public/learning/study-model.mjs';
import {validate} from './public/rules.mjs';
import {updateLanding,seekChapter} from './public/learning/media-player.mjs';
const read=async p=>readFile(new URL(p,import.meta.url));
const json=async p=>JSON.parse(await read(p));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

test('Public entry routes preserve match, invite, credits and guest deep links',()=>{
 for(const path of ['/','/index.html'])assert.equal(resolveEntry(path),'landing');
 for(const path of ['/how-to-play','/how-to-play.html#study=orion'])assert.equal(resolveEntry(path),'learning');
 for(const path of ['/matches','/create','/archives','/player','/jury','/#invite=abc','/#credits=123','/#guest=key'])assert.equal(resolveEntry(path),'directory');
 for(const path of ['/?match=ranked-test','/player?match=ranked-test#guest=key','/jury?match=ranked-test','/matches?match=ranked-test'])assert.equal(resolveEntry(path),'game');
});

test('All seven public studies preserve their verified source frames and actor privacy',async()=>{
 const index=await json('./public/learning/studies/index.json');assert.deepEqual(index.records.map(r=>r.seats),[2,3,4,5,6,7,8]);
 let moves=0;
 for(const record of index.records){
  const packaged=await read('./public/learning/studies/'+record.file),original=await read('../design/local-app/studies/'+record.file);
  assert.equal(digest(packaged),digest(original));const study=JSON.parse(packaged);
  assert.equal(study.provenance.onChain,false);assert.equal(study.frames[0].move,null);assert.equal(study.frames.at(-1).ended,true);
  for(let i=1;i<study.frames.length;i++){
   const before=study.frames[i-1],move=study.frames[i].move,order=study.decisions[i-1].order;
   assert.equal(validate(study.map,before.owners,move.seat,before.views[move.seat],order).amount,move.amount);
   const view=trainingView(study,i-1,move.seat);before.owners.forEach((owner,j)=>assert.equal(view.units[j],owner===move.seat?before.troops[j]:null));
   assert.ok(analyseMove(study,i).reason);moves++;
  }
 }
 assert.equal(moves,949);
});

test('Public films and captions are byte-identical to approved transparent-v3 with one intro and bounded chapters',async()=>{
 assert.deepEqual(mediaProvenance,{edition:'transparent-v3',introSeconds:5.5,onChainFootage:false});
 const films=[featuredTrailer,...tutorials],manifest=await json('./public/tutorials/transparent-v3/manifest.json');assert.equal(films.length,5);
 for(const entry of manifest.packagedFiles){
  const bytes=await read('./public/tutorials/transparent-v3/'+entry.file);
  assert.equal(digest(bytes),entry.sha256);assert.equal(bytes.length,entry.bytes);
  assert.equal(digest(bytes),digest(await read('../videos/series-v9/output/transparent-v3/'+entry.file)));
 }
 for(const film of films){
  assert.equal(film.chapterMarkers[0].start,0);assert.equal(film.chapterMarkers[1].start,5.5);
  assert.equal(film.chapterMarkers.filter(c=>c.title.startsWith('INTRO')).length,1);
  film.chapterMarkers.forEach((c,i)=>{assert.ok(c.start<film.durationSeconds);if(i)assert.ok(c.start>film.chapterMarkers[i-1].start);});
  const caption=(await read('./public'+film.captionsUrl)).toString();assert.match(caption,/^WEBVTT/);assert.match(caption,/00:00:05\.850 -->/);
  const chapters=(await read('./public'+film.chaptersUrl)).toString();assert.match(chapters,/00:00:00\.000 --> 00:00:05\.500/);
  assert.equal((chapters.match(/-->/g)??[]).length,film.chapterMarkers.length);
 }
});

test('Learning runtime uses public modules and module-relative studies, without a wallet or local service',async()=>{
 for(const name of (await readdir(new URL('./public/learning/',import.meta.url))).filter(n=>n.endsWith('.mjs'))){
  const code=(await read('./public/learning/'+name)).toString();
  assert.doesNotMatch(code,/from\s+['"][^'"]*(?:design\/|local-app\/)/);assert.doesNotMatch(code,/127\.0\.0\.1|localhost|api\/local-contracts|window\.ethereum/);
 }
 const learning=(await read('./public/learning/learning.mjs')).toString();
 assert.match(learning,/new URL\('\.\/studies\/'.*import\.meta\.url\)/);
 assert.match(learning,/\.\.\/presentation\/board\.mjs/);
 const html=(await read('./public/how-to-play.html')).toString();
 assert.match(html,/TRAINING · NO WALLET · NO GAS/);assert.match(html,/\/presentation\/board.css/);
});

test('Late server response keeps the media subtree connected and preserves playback and chapter state',()=>{
 const video={currentTime:29.25,paused:false,textTracks:[{mode:'showing'}]},details={open:true};
 const node=(id='')=>({id,replaceWith(other){this.parent.children[this.parent.children.indexOf(this)]=other;other.parent=this.parent;},querySelector(){return null;}});
 const media=node('tutorials');media.video=video;media.details=details;
 media.replaceWith=()=>assert.fail('The playing media subtree must never be disconnected');
 const oldOpen=node(),newOpen=node();let open=oldOpen;
 oldOpen.replaceWith=value=>{open=value;};media.querySelector=selector=>selector==='[data-open-games]'?open:null;
 const incomingMedia=node('tutorials');incomingMedia.querySelector=()=>newOpen;
 const next=[node('new-header'),incomingMedia,node('new-server-info')];
 const root={children:[node('old-header'),media,node('old-server-info')],querySelector:()=>media,ownerDocument:{createElement:()=>({content:{children:next}})}};
 for(const child of root.children)child.parent=root;
 Object.defineProperty(root,'innerHTML',{set:()=>assert.fail('Late status must not replace root HTML')});
 updateLanding(root,'new server status');
 assert.equal(root.children[1],media);assert.equal(root.children[0],next[0]);assert.equal(root.children[2],next[2]);
 assert.equal(open,newOpen);assert.equal(media.video,video);assert.equal(video.currentTime,29.25);assert.equal(video.paused,false);
 assert.equal(video.textTracks[0].mode,'showing');assert.equal(details.open,true);
});

test('Chapter seeks preserve paused/playing state and the latest delayed selection wins',()=>{
 class Video extends EventTarget{readyState=1;duration=59;currentTime=0;paused=true;play(){assert.fail('A chapter must not autoplay');}pause(){assert.fail('A chapter must not pause');}load(){assert.fail('A chapter must not reload the video');}focus(){assert.fail('A chapter must not move focus into native video controls');}}
 const video=new Video();seekChapter(video,29.25);assert.equal(video.currentTime,29.25);assert.equal(video.paused,true);
 video.paused=false;seekChapter(video,15);assert.equal(video.currentTime,15);assert.equal(video.paused,false);
 video.readyState=0;seekChapter(video,8);seekChapter(video,41);assert.equal(video.currentTime,15);
 video.readyState=1;video.dispatchEvent(new Event('loadedmetadata'));assert.equal(video.currentTime,41);assert.equal(video.paused,false);
 seekChapter(video,90);assert.equal(video.currentTime,59);
 seekChapter(video,NaN);seekChapter(video,-1);assert.equal(video.currentTime,59);
});
