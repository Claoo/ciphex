import {sector,initialSnapshot} from '../fixtures.mjs';
import {deriveScene} from '../../../ranked/public/presentation/geometry.mjs';
import {definitions,turretBody} from '../../../ranked/public/presentation/assets.mjs';
import {makeVault,defenceMarker} from './vault.mjs';
const $=id=>document.getElementById(id),point=p=>`${p.x},${p.y}`;
const media=matchMedia('(prefers-reduced-motion:reduce)');
let material='hybrid',sceneMode='single',level=2,exploded=false,animate=!media.matches,raf=null,elapsed=0,last=null,cache={};
const visible=new Map(['tiles','stars','bases','heads','shields','labels'].map(k=>[k,true]));
const textures={star:'./assets/star.png',base:'./assets/turret-base.png',head:'./assets/turret-head.png'};
const image=(src,x,y,w)=>`<image href="${src}" x="${x}" y="${y}" width="${w}" height="${w}"/>`;
const base=(size)=>image(textures.base,-size*.5,-size*555/1280,size);
const head=(size)=>image(textures.head,-size*405/1280,-size*845/1280,size);
const gun=(x,y,color,scale=1)=>`<g transform="translate(${x},${y}) scale(${scale})"><g data-layer="bases">${base(82)}</g><g data-layer="heads"><g class="sprite-head">${head(72)}</g><g class="muzzle" opacity="0"><ellipse cx="39.5" cy="-13" rx="8" ry="2.5" fill="#d5ffed"/><ellipse cx="39.5" cy="-6" rx="7" ry="2.5" fill="${color}"/></g></g></g>`;
function layer(name,body,offset=0){return `<g data-layer="${name}" transform="translate(0,${offset})">${body}</g>`;}
function frame(){
 const initial=initialSnapshot();
 if(sceneMode==='sector')return deriveScene(sector,initial);
 const enemies={0:6,1:4,2:3,3:2,4:1,6:0}[level];
 return deriveScene(sector,{...initial,owners:[1,...Array.from({length:6},(_,i)=>i<enemies?0:1)]});
}
function render(){
 const scene=frame(),cells=sceneMode==='sector'?scene.cells:[scene.cells[0]],all=sceneMode==='sector';
 const scale=all?132:205,project=v=>({x:500+v.x*scale,y:325+v.y*scale*.72});
 const vertices=new Map(sector.vertices.map(v=>[v.key,v]));
 const turrets=scene.turrets.filter(v=>all||v.cells.includes(0));
 const tiles=[],stars=[],shields=[],labels=[],guns=[];let ribs=0,panels=0;
 for(const c of cells){
  const p=project(c),color=c.owner?'#83e8d5':'#fba080',corners=c.keys.map(k=>project(vertices.get(k))),polygon=corners.map(point).join(' ');
  const inset=f=>corners.map(v=>point({x:p.x+(v.x-p.x)*f,y:p.y+(v.y-p.y)*f})).join(' ');
  tiles.push(`<g><polygon points="${corners.map(v=>`${v.x},${v.y+16}`).join(' ')}" fill="url(#lab-side)" stroke="#708c99" stroke-width="1"/><polygon points="${polygon}" fill="url(#lab-metal)" stroke="#c1d9e2" stroke-width="1.3"/><polygon points="${inset(.975)}" fill="url(#lab-tile)" stroke="#263e4d" stroke-width="2"/><polygon points="${inset(.955)}" fill="url(#brushed)" stroke="${color}" stroke-opacity=".35" stroke-width="1"/><polygon points="${inset(.91)}" fill="none" stroke="#7aa0ad" stroke-opacity=".1"/><path d="M${corners[2].x},${corners[2].y+8}L${corners[3].x},${corners[3].y+8}L${corners[4].x},${corners[4].y+8}" fill="none" stroke="${color}" stroke-width="2" opacity=".65"/></g>`);
  const starSize=all?106:145;
  stars.push(`<g><ellipse cx="${p.x}" cy="${p.y+5}" rx="${scale*.48}" ry="${scale*.16}" fill="none" stroke="#e9b65a" stroke-opacity=".25"/><ellipse cx="${p.x}" cy="${p.y+5}" rx="${scale*.34}" ry="${scale*.1}" fill="none" stroke="#e9b65a" stroke-opacity=".13"/><g class="sun">${material==='hybrid'?image(textures.star,p.x-starSize/2,p.y-starSize/2,starSize):`<circle cx="${p.x}" cy="${p.y}" r="${starSize*.29}" fill="url(#lab-star)"/>`}</g></g>`);
  const active=c.keys.flatMap((k,i)=>turrets.some(v=>v.key===k)?[i]:[]),vault=makeVault(corners,active,p,scale*.48);
  ribs+=vault.ribs.length;panels+=vault.panels.length;
  shields.push(`<g>${vault.panels.map(f=>`<path class="membrane" d="${f.path}" fill="${color}" fill-opacity=".12"/><path d="${f.grid}" fill="none" stroke="${color}" stroke-width=".45" opacity=".22"/>`).join('')}${vault.ribs.map(r=>`<path d="${r.path}" fill="none" stroke="${color}" stroke-width="6" opacity=".07"/><path d="${r.path}" fill="none" stroke="${color}" stroke-width="2.3"/><path d="${r.path}" fill="none" stroke="#e4fff5" stroke-width=".65" opacity=".8"/>`).join('')}${active.length?`<circle cx="${vault.apex.x}" cy="${vault.apex.y}" r="3.5" fill="#d4fff0"/>`:''}</g>`);
  labels.push(defenceMarker(p,c.defence,scale*.48,color,all?1:1.25));
 }
 for(const v of turrets){const p=project(v),color=v.owner?'#83e8d5':'#fba080';
  guns.push(material==='hybrid'?gun(p.x,p.y,color,all?.8:1.25):`<g data-layer="bases" transform="translate(${p.x},${p.y}) scale(${all?.8:1.25})">${turretBody('lab',color)}</g>`);
 }
 const split=exploded&&!all;
 $('stage').innerHTML=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${all?'85 30 830 620':'150 15 700 620'}" aria-label="${material==='hybrid'?'SVG cu imagini transparente':'SVG simplificat'} · ${all?'șapte sisteme':`Defence ${level}`}">${definitions('lab')}<defs><linearGradient id="lab-side" x2="0" y2="1"><stop stop-color="#455866"/><stop offset="1" stop-color="#091721"/></linearGradient><pattern id="brushed" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(-22)"><path d="M0 0H4" stroke="#a0c9d4" stroke-width=".5" opacity=".045"/></pattern></defs>
 ${layer('tiles',tiles.join(''),split?65:0)}${layer('stars',stars.join(''),split?-5:0)}${layer('shields',shields.join(''),split?-115:0)}${guns.join('')}${layer('labels',labels.join(''),split?65:0)}
 ${split?'<text x="210" y="78" fill="#79a59e" font-size="11" letter-spacing="1">PIESE SEPARATE · POZIȚII EXPLICATIVE</text>':''}</svg>`;
 if(split){$('stage').querySelectorAll('[data-layer="heads"]').forEach(el=>el.setAttribute('transform','translate(0,-65)'));}
 cache={heads:[...$('stage').querySelectorAll('.sprite-head')],suns:[...$('stage').querySelectorAll('.sun')],flashes:[...$('stage').querySelectorAll('.muzzle')],membranes:[...$('stage').querySelectorAll('.membrane')]};
 document.querySelectorAll('[data-material]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.material===material)));
 document.querySelectorAll('[data-scene]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.scene===sceneMode)));
 document.querySelectorAll('[data-defence]').forEach(b=>{b.disabled=all;b.setAttribute('aria-pressed',String(Number(b.dataset.defence)===level&&!all));});
 $('explode').disabled=all||material==='vector';$('explode').setAttribute('aria-pressed',String(split));
 $('counts').textContent=`${turrets.length} ${all?'tunuri unice':'noduri'} · ${ribs} arce · ${panels} ${panels===1?'panou':'panouri'}`;
 $('render-label').textContent=material==='hybrid'?'SVG + PNG · RANDAT ÎN BROWSER':'SVG SIMPLIFICAT · RANDAT ÎN BROWSER';
 setLayers();draw();schedule();
}
function setLayers(){for(const [name,on]of visible)$('stage').querySelectorAll(`[data-layer="${name}"]`).forEach(el=>el.style.display=on?'':'none');}
function draw(){
 const phase=(elapsed%3)/3,fire=phase>.72&&phase<.79;
 cache.heads.forEach(el=>el.setAttribute('transform',`translate(${fire?-2.4:0},0)`));
 cache.flashes.forEach(el=>el.setAttribute('opacity',fire?1:0));
 cache.suns.forEach((el,i)=>el.setAttribute('opacity',.94+.06*Math.sin(elapsed*.9+i)));
 cache.membranes.forEach((el,i)=>el.setAttribute('fill-opacity',.12+.015*Math.sin(elapsed*.8+i)));
}
function schedule(){
 if(raf!==null){cancelAnimationFrame(raf);raf=null;}
 $('motion').setAttribute('aria-pressed',String(animate));$('motion').textContent=animate?'Ⅱ Animații':'▷ Animații';
 if(!animate||document.hidden){last=null;return;}
 raf=requestAnimationFrame(now=>{if(last!==null)elapsed+=Math.min(.1,(now-last)/1000);last=now;draw();raf=null;schedule();});
}
document.querySelectorAll('[data-material]').forEach(b=>b.onclick=()=>{material=b.dataset.material;exploded=false;render();});
document.querySelectorAll('[data-scene]').forEach(b=>b.onclick=()=>{sceneMode=b.dataset.scene;exploded=false;render();});
document.querySelectorAll('[data-defence]').forEach(b=>b.onclick=()=>{level=Number(b.dataset.defence);render();});
$('explode').onclick=()=>{exploded=!exploded;render();};$('motion').onclick=()=>{animate=!animate;schedule();};
document.querySelectorAll('input[data-layer]').forEach(input=>input.onchange=()=>{visible.set(input.dataset.layer,input.checked);setLayers();});
document.addEventListener('visibilitychange',schedule);media.addEventListener('change',e=>{animate=!e.matches;schedule();});
window.addEventListener('pagehide',()=>{animate=false;if(raf!==null)cancelAnimationFrame(raf);},{once:true});
render();
Promise.all(Object.values(textures).map(src=>new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve({src,width:img.naturalWidth,height:img.naturalHeight});img.onerror=()=>reject(Error(src));img.src=src;}))).then(()=>{$('status').textContent='Cele trei imagini transparente sunt încărcate. Poți separa piesele și activa fiecare strat.';}).catch(()=>{$('status').textContent='Un activ nu s-a încărcat. Verifică serverul local și fișierele din assets.';});
