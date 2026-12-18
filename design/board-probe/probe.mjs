import {createPresentation} from '../../ranked/public/presentation/controller.mjs';
import {fragmentMarkup,manifest,escapeText} from '../../ranked/public/presentation/assets.mjs';
import {sector,names,initialSnapshot,resolveFixture} from './fixtures.mjs';
const $=id=>document.getElementById(id);
let snapshot=initialSnapshot(),resetId=1;
function announce(message){$('announcement').textContent=message;}
function renderState(state){
 const {scene,selected,vertex,mode,zoom,paused,reduced}=state;
 const target=scene.cells[0],phase=snapshot.order.phase;
 $('target-defence').textContent=target.defence;$('target-nodes').textContent=`${target.nodes.length} noduri active`;
 $('scene-mode').textContent=mode==='board'?'PROIECȚIE 2.5D':'VEDERE TACTICĂ';
 $('scene-status').textContent=phase==='active'?'ATAC ÎN CURS':phase==='resolved'?'REZULTAT SIMULAT':'SECTOR NEXUS';
 $('order-phase').textContent=phase==='draft'?'PREGĂTIT':phase==='active'?'ÎN DESFĂȘURARE':snapshot.result==='success'?'CUCERIT':'RESPINS';
 document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
 $('zoom-label').textContent=`${Math.round(zoom*100)}%`;
 $('attack').disabled=phase!=='draft';$('success').disabled=$('failure').disabled=phase!=='active';
 $('pause').setAttribute('aria-pressed',String(paused));$('pause').textContent=paused?'▷ Continuă':'Ⅱ Pauză';$('reduced').checked=reduced;
 const count=[0,1,2].filter(i=>snapshot.uMask&(1<<i)).length;
 $('u-count').textContent=`${count} / 3`;$('u-preview').innerHTML=fragmentMarkup('collection',snapshot.uMask);
 $('fragment').disabled=snapshot.uMask===7;
 const gun=vertex?scene.turrets.find(v=>v.key===vertex):null,c=scene.cells[selected];
 $('inspection').innerHTML=gun?`<h2>Un tun. ${gun.cells.length} sisteme.</h2><p class="small-copy">Instanță unică în nodul ${escapeText(gun.key)}. Fiecare sistem de mai jos primește o contribuție Defence.</p><div class="node-tags">${gun.cells.map(id=>`<span>${names[id]}</span>`).join('')}</div>`:
 `<h2>${names[c.id]} <span class="def-value">${c.defence}</span></h2><p class="small-copy">${c.nodes.length} noduri eligibile · ${c.owner===0?'forțe atacatoare':'forțe apărătoare'}</p><div class="node-tags">${c.nodes.map(id=>`<span>${escapeText(id.replace('turret@',''))}</span>`).join('')||'<span>Fără scut</span>'}</div>`;
}
const presentation=createPresentation({host:$('board'),focusHost:$('focus-board'),fragmentHost:$('fragment-panel'),map:sector,names,onChange:renderState});
presentation.update(snapshot);
document.querySelectorAll('[data-mode]').forEach(button=>button.onclick=()=>{presentation.setMode(button.dataset.mode);announce('Modul vizual a fost schimbat. Selecția și comanda sunt păstrate.');});
$('attack').onclick=()=>{snapshot={...snapshot,order:{...snapshot.order,phase:'active'}};presentation.update(snapshot);announce('Atac simulat din Vega, Aster și Talos. Alege rezultatul fixture-ului când dorești.');};
for(const [id,result] of [['success','success'],['failure','failure']])$(id).onclick=()=>{snapshot=resolveFixture(snapshot,result);presentation.update(snapshot);announce(result==='success'?'Fixture confirmat: Nexus a fost cucerit. Proprietatea și Defence sunt deja actualizate.':'Fixture confirmat: atac respins. Apărarea păstrează Nexus.');};
$('focus').onclick=()=>presentation.openFocus();$('close-focus').onclick=()=>presentation.closeFocus();
$('pause').onclick=()=>presentation.togglePause();$('reduced').onchange=e=>presentation.setReduced(e.target.checked);
$('zoom-in').onclick=()=>presentation.setZoom(presentation.getState().zoom+.15);$('zoom-out').onclick=()=>presentation.setZoom(presentation.getState().zoom-.15);
$('fragment').onclick=()=>{snapshot={...snapshot,uMask:7};presentation.update(snapshot);announce('Fixture: ultima piesă U este integrată. Progresul confirmat este 3/3.');};
$('swap').onclick=()=>{const before=snapshot.uMask===3?3:6,after=before===3?6:3;if(snapshot.uMask!==before){snapshot={...snapshot,uMask:before};presentation.update(snapshot);}snapshot={...snapshot,uMask:after};presentation.update(snapshot);announce(`Fixture: U ${before.toString(2).padStart(3,'0')} → ${after.toString(2).padStart(3,'0')}. Două piese, identități diferite.`);};
$('reset').onclick=()=>{snapshot={...initialSnapshot(),context:`lab:sector:${++resetId}`};presentation.update(snapshot);announce('Sector resetat. Trei surse de atac, Nexus Defence 2, U 2/3.');};
$('catalog-status').textContent=`CDTD POV / L2 · ${manifest.validation.records} FIȘE · ${manifest.validation.relations} RELAȚII VALIDATE`;
window.addEventListener('pagehide',()=>presentation.destroy(),{once:true});
