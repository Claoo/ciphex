import {overviewModel} from './overview-model.mjs';
import {overviewMarkup} from './overview-view.mjs';
import {colors} from '../../../ranked/public/rules.mjs';
import {project} from './battle-view.mjs';
import {zoomAt,wheelZoom,mapCenter} from './overview-camera.mjs';
const $=id=>document.getElementById(id),glyphs=['□','◇','△','＋','×','⬡','Z','ϟ'];
let n=new URL(location.href).searchParams.get('players')==='8'?8:2,model=overviewModel(n),selected=model.selected,mode='board',starMode='natural',zoom=1,center=null;
let cameraFrame=null;
const reduced=matchMedia('(prefers-reduced-motion:reduce)');
function stopCamera(){if(cameraFrame!==null)cancelAnimationFrame(cameraFrame);cameraFrame=null;}
function focusSelected(){
 stopCamera();const from=center??mapCenter(model.bounds),fromZoom=zoom,to=project(model.scene.cells[selected]),toZoom=Math.max(zoom,n===8?3.5:2.2);
 if(reduced.matches){center=to;zoom=toZoom;updateViewport();return;}
 const started=performance.now();
 const tick=now=>{const progress=Math.min(1,(now-started)/280),ease=1-(1-progress)**3;center={x:from.x+(to.x-from.x)*ease,y:from.y+(to.y-from.y)*ease};zoom=fromZoom+(toZoom-fromZoom)*ease;updateViewport();cameraFrame=progress<1?requestAnimationFrame(tick):null;};
 cameraFrame=requestAnimationFrame(tick);
}
function render(){
 $('map-name').textContent=model.source.name;$('map-description').textContent=`${n} jucători · ${model.map.cells.length} sisteme · capitale în colțurile hărții`;
 $('board-count').textContent=`${model.source.name.toUpperCase()} / ${model.map.cells.length} SISTEME`;$('player-count').textContent=`/ ${n}`;
 $('roster').innerHTML=Array.from({length:n},(_,i)=>`<div class="player" style="--player:${colors[i]}"><span class="glyph">${glyphs[i]}</span><span class="${i===0?'you':''}">Jucător ${String(i+1).padStart(2,'0')}</span><small>${i===0?'TU':'●'}</small></div>`).join('');
 document.querySelectorAll('[data-map]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.map)===n)));document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
 $('star-mode').disabled=mode==='flat';$('board').innerHTML=overviewMarkup(model,{selected,mode,starMode});
 $('board').querySelectorAll('[data-system]').forEach(el=>{const select=()=>{selected=Number(el.dataset.system);render();focusSelected();};el.onclick=select;el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select();$('board').querySelector(`[data-system="${selected}"]`)?.focus({preventScroll:true});}};});
 updateViewport();renderDetail();
}
function updateViewport(){const [x,y,w,h]=model.bounds,p=center??{x:x+w/2,y:y+h/2};$('board').querySelector('svg').setAttribute('viewBox',`${p.x-w/zoom/2} ${p.y-h/zoom/2} ${w/zoom} ${h/zoom}`);$('zoom-label').textContent=`${Math.round(zoom*100)}%`;}
function renderDetail(){const c=model.scene.cells[selected],home=model.map.homes.includes(selected),own=c.owner===0,p=project(c),placement=model.placements.find(h=>h.id===selected);
 $('selected-name').textContent=model.labels[selected];$('selected-kind').textContent=home?'✦ Capitală':c.owner===8?'Neutru':own?'Sistem propriu':`Jucător ${c.owner+1}`;
 const markup=overviewMarkup(model,{uid:'detail',selected,mode,starMode,detail:true});$('focus-board').innerHTML=markup;
 const fc=placement?{x:p.x+placement.out.x*80,y:p.y+placement.out.y*50}:p;
 $('focus-board').querySelector('svg').setAttribute('viewBox',`${fc.x-290} ${fc.y-205} 580 410`);
 const row=(name,value,privateValue=false)=>`<div class="detail-line"><span>${name}</span><strong ${privateValue?'class="hidden-value"':''}>${value}</strong></div>`;
 $('details').innerHTML=row('Scut public',`<svg width="15" height="17" viewBox="0 0 15 17" aria-hidden="true"><path d="M7.5 1L14 3V8Q13 13 7.5 16Q2 13 1 8V3Z" fill="none" stroke="currentColor"/></svg> ${c.defence}`)+row('Flotă în sistem',own?6:'Privată',!own)+(home?row('Rezervă în hangar',own?18:'Privată',!own):'')+(home&&own?`<div class="defence-total"><span>Apărare totală<small>6 + 18 + ${c.defence} scut</small></span><b>${24+c.defence}</b></div>`:`<div class="defence-total"><span>${own?'Sistem propriu selectat':'Cantități ascunse acestei perspective'}</span></div>`);
 // The inspector is a visual crop, not another interactive map.
 $('focus-board').querySelectorAll('[data-system]').forEach(el=>{el.removeAttribute('tabindex');el.removeAttribute('role');});
}
document.querySelectorAll('[data-map]').forEach(b=>b.onclick=()=>{stopCamera();n=Number(b.dataset.map);model=overviewModel(n);selected=model.selected;zoom=1;center=null;history.replaceState(null,'',`?players=${n}`);render();});
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;render();});
$('star-mode').onchange=e=>{starMode=e.target.value;render();};
function applyZoom(next,anchor){stopCamera();({zoom,center}=zoomAt(model.bounds,zoom,center,next,anchor));updateViewport();}
$('zoom-in').onclick=()=>applyZoom(zoom*1.3);$('zoom-out').onclick=()=>applyZoom(zoom/1.3);$('fit').onclick=()=>{stopCamera();zoom=1;center=null;updateViewport();};
$('focus-selected').onclick=focusSelected;
$('board').addEventListener('wheel',e=>{
 if(e.ctrlKey||!e.deltaY)return;
 const svg=$('board').querySelector('svg'),matrix=svg.getScreenCTM();if(!matrix)return;
 e.preventDefault();const cursor=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
 applyZoom(wheelZoom(zoom,e.deltaY,e.deltaMode,$('board').clientHeight),cursor);
},{passive:false});
let drag=null,moved=false;
$('board').addEventListener('pointerdown',e=>{moved=false;if(e.button!==0||zoom===1)return;stopCamera();const rect=$('board').getBoundingClientRect(),[x,y,w,h]=model.bounds;drag={x:e.clientX,y:e.clientY,center:center??{x:x+w/2,y:y+h/2},scale:Math.max(w/zoom/rect.width,h/zoom/rect.height)};});
window.addEventListener('pointermove',e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>5)moved=true;if(moved){center={x:drag.center.x-dx*drag.scale,y:drag.center.y-dy*drag.scale};updateViewport();}});
window.addEventListener('pointerup',()=>{drag=null;});$('board').addEventListener('click',e=>{if(moved){e.stopImmediatePropagation();moved=false;}},true);
window.addEventListener('pointercancel',()=>{drag=null;moved=false;});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopCamera();});
reduced.addEventListener('change',()=>{if(reduced.matches)stopCamera();});
render();
