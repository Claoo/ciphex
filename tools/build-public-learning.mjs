// Reproducible public learning/media packaging. Does not deploy or contact a service.
import {readFile,writeFile,mkdir,copyFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const local=path.join(root,'design/local-app'),out=path.join(root,'ranked/public/learning');
await mkdir(path.join(out,'studies'),{recursive:true});
for(const name of ['learning.mjs','learning-content.mjs','study-model.mjs','learning.css']){
 let source=await readFile(path.join(local,name),'utf8');
 source=source.replaceAll("'./board.mjs'","'../presentation/board.mjs'")
  .replaceAll("'./fragments.mjs'","'../presentation/fragments.mjs'")
  .replaceAll("'./fragment-overlay.mjs'","'../presentation/fragment-overlay.mjs'")
  .replaceAll("'../../ranked/public/rules.mjs'","'../rules.mjs'")
  .replace("fetch('./studies/'+file)","fetch(new URL('./studies/'+file,import.meta.url))")
  .replaceAll('href="./index.html"','href="/matches"').replaceAll('Open local Matches','Open Matches')
  .replace('In the current local test app, Create lobby uses test funds and fills the other seats with NPCs. Invitation and wallet flows in the online client are separate; they are not simulated by this lesson.',
   'In the online app, choose eligible wallet, browser guest and NPC seats, then review the funding and invitation settings. This training is separate: it uses a recorded simulation and never connects a wallet or spends tokens.')
  .replace('The final online menu will separate your active matches from lobbies you can join.','Your matches and open lobbies have distinct status labels; an open guest seat can be played through its public link.');
 await writeFile(path.join(out,name),source);
}
const studies=[];
for(const name of (await readdir(path.join(local,'studies'))).filter(n=>n.endsWith('.json')).sort()){
 const bytes=await readFile(path.join(local,'studies',name));
 await writeFile(path.join(out,'studies',name),bytes);
 studies.push({file:name,sha256:createHash('sha256').update(bytes).digest('hex')});
}
await writeFile(path.join(out,'studies','package.json'),JSON.stringify({schema:1,source:'local-clear-synthetic-v9',onChain:false,files:studies},null,2)+'\n');

const videoSource=path.join(root,'videos/series-v9/output/transparent-v3');
const videoTarget=path.join(root,'ranked/public/tutorials/transparent-v3');
await mkdir(videoTarget,{recursive:true});
const catalog=JSON.parse(await readFile(path.join(videoSource,'catalog.json'),'utf8'));
const manifest=JSON.parse(await readFile(path.join(videoSource,'manifest.json'),'utf8'));
if(catalog.length!==5||manifest.edition!=='transparent-v3'||manifest.introSeconds!==5.5||!manifest.transparentLogo)throw Error('Unexpected approved video edition');
const hashes=[];
const clock=seconds=>{const ms=Math.round(seconds*1000),s=Math.floor(ms/1000);return `${String(Math.floor(s/3600)).padStart(2,'0')}:${String(Math.floor(s/60)%60).padStart(2,'0')}:${String(s%60).padStart(2,'0')}.${String(ms%1000).padStart(3,'0')}`;};
for(const film of catalog){
 if(!/^[a-z0-9-]+$/.test(film.id)||film.chapters[0]?.start!==0||film.chapters[1]?.start!==5.5)throw Error('Unexpected film/intro timing');
 for(const suffix of ['.mp4','.vtt','.srt','-poster.jpg','-transcript.txt','-timeline.json']){
  const name=film.id+suffix,bytes=await readFile(path.join(videoSource,name));
  await copyFile(path.join(videoSource,name),path.join(videoTarget,name));
  hashes.push({file:name,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
 }
 const chapters='WEBVTT\n\n'+film.chapters.map((chapter,i)=>{
  const end=film.chapters[i+1]?.start??film.duration;if(end<=chapter.start)throw Error('Invalid chapter timing');
  return `${i+1}\n${clock(chapter.start)} --> ${clock(end)}\n${chapter.title}\n`;
 }).join('\n');
 await writeFile(path.join(videoTarget,film.id+'-chapters.vtt'),chapters);
}
await writeFile(path.join(videoTarget,'catalog.json'),JSON.stringify(catalog,null,2)+'\n');
await writeFile(path.join(videoTarget,'manifest.json'),JSON.stringify({...manifest,source:'approved-local-video-export',footage:'Local FHE mock examples and explanatory invitation/checkout diagrams; not new online UI recordings.',packagedFiles:hashes},null,2)+'\n');
const descriptions={
 '01-trailer':['Confidential strategy for two to eight players: expand, connect and complete the puzzle. Visual examples use the local renderer and FHE mock footage.',['Connected territory and combined attacks','Three exact fragment families: U, K and X','Capital, hangar and protected supply links']],
 '02-start-and-invite':['A v9 guide to match modes, funding, participants, invitation links and replay. Checkout and invitation sequences are explanatory diagrams; available modes depend on the deployed ruleset.',['Configure seats and match length','Understand funding and invitation links','Return to a match and watch its replay']],
 '03-opening':['Build connected routes, compare attack against defence and preserve options for the next turn. Examples are local simulations and local FHE mock replays.',['Expand from the capital','Check the strict attack comparison','Leave room for transfer and reinforcement']],
 '04-midgame':['Read supply links, combine sources and protect the capital with its reserve. Examples explain local recorded positions, not hidden information available to a live opponent.',['Cut or restore capital links','Coordinate neighbouring fleets','Use the external hangar']],
 '05-endgame':['Complete the connected objective, understand inheritance and review Safe Retreat before settlement. This v9 explanation does not execute payments or guarantee a payout.',['Finish the exact U/K/X collection','Separate inheritance from discovery','Check protection and confirmed results']],
};
const publicCatalog=catalog.map((film,i)=>{const [summary,points]=descriptions[film.id],base='/tutorials/transparent-v3/'+film.id,seconds=Math.ceil(film.duration);return {
 id:film.id,title:film.title,duration:Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'),durationSeconds:film.duration,
 badge:i===0?'OFFICIAL TRAILER · v9':'VIDEO GUIDE · v9',episode:'EP '+String(i).padStart(2,'0'),audience:i===1?'Modes & invitations':i>1?'Strategy':'Overview',summary,
 highlights:points,chapters:points,chapterMarkers:film.chapters,videoUrl:base+'.mp4',posterUrl:base+'-poster.jpg',captionsUrl:base+'.vtt',chaptersUrl:base+'-chapters.vtt',transcriptUrl:base+'-transcript.txt',subtitlesUrl:base+'.srt',
 actionHref:i===1?'/create':i>1?'/how-to-play#studies':'/how-to-play',actionLabel:i===1?'Create lobby →':i>1?'Study annotated NPC games →':'Start basic training →',youtubeId:'',edition:'transparent-v3',footage:'local/FHE mock and explanatory diagrams',
};});
await writeFile(path.join(root,'ranked/public/tutorials.mjs'),'// Generated by tools/build-public-learning.mjs from approved transparent-v3 exports.\nconst catalog = '+JSON.stringify(publicCatalog,null,2)+';\nexport const featuredTrailer=catalog[0];\nexport const tutorials=catalog.slice(1);\nexport const mediaProvenance={edition:"transparent-v3",introSeconds:5.5,onChainFootage:false};\n');
console.log(`Packaged ${studies.length-1} synthetic studies and ${catalog.length} transparent-v3 films without changing originals.`);
