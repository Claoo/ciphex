import {colors} from '../../../ranked/public/rules.mjs';
import {roles,fixture,viewFor,phaseAt,resultText,duration,lockOrder,defaultParts} from './model.mjs';
import {CombatView} from './battle-view.mjs';
import {starTypes,starUrl,starDefs,starMarkup} from '../material-lab/stars.mjs';
const $=id=>document.getElementById(id),media=matchMedia('(prefers-reduced-motion:reduce)');
let role='attacker',requestedResult='win',count=3,amounts=[...defaultParts],stage='draft',locked=null,t=0,clock=0,playing=false,raf=null,last=null,starMode='natural',focus=false,types=[0,1,2,3,4,5,6,7],views={},galleryBeams=[];
const main=new CombatView($('battle-stage'),'main'),minis=Object.fromEntries(roles.map(r=>[r,new CombatView($(`mini-${r}`),r)]));
const current=()=>locked??fixture(count,amounts,requestedResult);
function render(){const input=current();views=Object.fromEntries(roles.map(r=>[r,viewFor(input,r,stage)]));
 const settings={types,starMode};main.mount(views[role],{...settings,focus});for(const r of roles)minis[r].mount(views[r],settings);$('focus').setAttribute('aria-pressed',String(focus));
 document.querySelectorAll('[data-role]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.role===role)));
 document.querySelectorAll('[data-outcome]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.outcome===requestedResult));b.disabled=stage!=='draft';});
 $('sources').disabled=stage!=='draft';$('publish').disabled=stage!=='pending';$('play').disabled=stage==='draft';$('replay').disabled=stage==='draft';$('timeline').disabled=stage==='draft';
 document.querySelectorAll('[data-time]').forEach(b=>b.disabled=stage==='draft');
 const d=viewFor(input,'observer','draft').scene.cells[0].defence;
 $('legal-case').textContent=`${input.order.sources.length} flote · apărare ${d}`;
 $('fixture-warning').textContent=requestedResult==='win'&&input.result==='loss'&&!input.error?'Contribuțiile sunt prea mici pentru o victorie în acest set de test.':'';
 $('perspective-label').textContent={attacker:'CIFRELE ATACATORULUI',defender:'CIFRELE APĂRĂTORULUI',observer:'PERSPECTIVA OBSERVATORULUI'}[role];
 $('perspective-title').textContent=role==='attacker'?'Atacul tău rămâne vizibil.':role==='defender'?'Cunoști flota ta.':'Aceeași bătălie.';
 $('perspective-description').textContent=role==='attacker'?'Vezi contribuția fiecărei flote și totalul, inclusiv cât timp se calculează rezultatul. Puterea adversă rămâne necunoscută.':role==='defender'?'Vezi aceleași interceptări și bombardamente, cu cifra flotei tale. Contribuțiile atacatorului nu sunt afișate.':'Vezi toate navele, direcțiile și impacturile. Cifrele private ale ambelor tabere lipsesc.';
 $('view-result').textContent=resultText(views[role]);for(const r of roles)$(`result-${r}`).textContent=resultText(views[r]);
 renderOrder(input,d);draw();
}
function renderOrder(input,d){const box=$('order-panel');
 if(role==='attacker'){
  const draft=stage==='draft';
  box.innerHTML=`<p class="eyebrow">${draft?'ÎNAINTE DE CONFIRMARE':stage==='pending'?'ORDIN TRIMIS · ÎN CALCUL':'ORDIN ÎNCHEIAT'}</p><h2>${draft?'Pregătește atacul':'Atacul confirmat'}</h2><div class="order-total"><span>ATAC TOTAL</span><strong data-order-total>${input.order.amount}</strong><small>${input.order.sources.length} flote selectate</small></div><div class="fleet-rows">${input.eligible.map((id,i)=>{const sent=input.order.parts.find(p=>p[0]===id)?.[1]??0,available=input.balances[id];return `<div class="fleet-row"><div><b>F${id}</b><span>În sistem: ${available} · nealocat: <strong>${available-sent}</strong></span></div><div class="fleet-input"><input data-fleet-input="${id}" type="number" min="0" max="${available-1}" step="1" value="${sent}" aria-label="Atac trimis de flota F${id}" ${draft?'':'disabled'}><span>ATAC</span></div></div>`;}).join('')}</div><div class="target-summary"><span>Scutul țintei <b>♢ ${d}</b></span><span>Flota adversă <b>?</b></span></div><p class="order-note">${draft?'Traseele și cifrele de pe hartă se actualizează înainte de confirmare. Fiecare sursă păstrează minimum 1.':stage==='pending'?'Valorile confirmate sunt păstrate aici și pe flote până la publicarea rezultatului.':'Acestea sunt contribuțiile ordinului încheiat, nu noile solduri.'}</p>${input.error?`<p class="order-error">${input.error}</p>`:''}${draft?'<button id="confirm-order" class="confirm-button" '+(input.error?'disabled':'')+'>Confirmă atacul · '+input.order.amount+'</button>':'<div class="pending-note">'+(stage==='pending'?'◌ Se stabilește noul titular…':resultText(views.attacker))+'</div>'}<small class="local-only">Demonstrație locală · fără tranzacție reală</small>`;
  box.querySelectorAll('[data-fleet-input]').forEach(el=>el.oninput=()=>{const id=el.dataset.fleetInput;amounts[Number(id)-1]=Number(el.value);render();box.querySelector(`[data-fleet-input="${id}"]`)?.focus();});
  box.querySelector('#confirm-order')?.addEventListener('click',confirmOrder);
 }else if(role==='defender'){
  box.innerHTML=`<p class="eyebrow">APĂRAREA TA</p><h2>${stage==='draft'?'Sistem în așteptare':'Flota interceptează'}</h2><div class="order-total"><span>PUTEREA FLOTEI</span><strong>${input.defenderAttack}</strong><small>Cifră privată</small></div><div class="target-summary"><span>Scut public <b>♢ ${d}</b></span><span>Atacul advers <b>?</b></span></div><p class="order-note">${stage==='draft'?'Planul advers nu este încă trimis.':'Navele apărătoare întâmpină flotele pe culoarele atacului. Numărul navelor desenate nu dezvăluie puterea niciunei tabere.'}</p><div class="pending-note">${resultText(views.defender)}</div>`;
 }else box.innerHTML=`<p class="eyebrow">DATE PUBLICE</p><h2>Vezi confruntarea.</h2><div class="target-summary"><span>Scut public <b>♢ ${d}</b></span><span>Atac total <b>?</b></span><span>Flotă defensivă <b>?</b></span></div><p class="order-note">După trimiterea ordinului, animația navelor, tunurilor și scutului este identică. Puterile flotelor rămân private.</p><div class="pending-note">${resultText(views.observer)}</div>`;
}
function draw(){main.draw(t,clock);for(const r of roles)minis[r].draw(t,clock);$('timeline').value=t;$('clock').textContent=stage==='draft'?'Ordin netrimis':stage==='pending'?`${t<3?'Apropiere':'Așteptare rezultat'} · ${clock.toFixed(1)} s`:`${t.toFixed(1)} / ${duration} s`;$('phase').textContent=phaseAt(t,stage).toUpperCase();$('comparison-phase').textContent=phaseAt(t,stage);
 galleryBeams.forEach(el=>{el.setAttribute('transform',`rotate(${25+Math.sin(clock*.6)*22})`);el.setAttribute('opacity',.4+.2*Math.sin(clock*.9));});
}
function gallery(){document.querySelectorAll('[data-star-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.starMode===starMode)));
 $('star-mode-note').textContent=starMode==='identity'?'Culoare de echipă stilizată. Mărimi distincte și un simbol pe inel pentru fiecare jucător.':'Culori naturale aproximative. Pitice mici, stele medii, gigantă mare; culoarea și simbolul inelului identifică jucătorul.';
 $('star-gallery').innerHTML=types.map((type,player)=>{const s=starTypes[type],uid=`catalog-${player}`;return `<article class="star-card" style="--player:${colors[player]}"><span class="player-badge"><i></i>Jucător ${player+1}${player===0?' · atacator':player===1?' · apărător':''}</span><svg viewBox="0 0 240 210" role="img" aria-label="${s.name}, jucător ${player+1}">${starDefs(uid)}${starMarkup({uid,type,player,x:120,y:100,size:180,mode:starMode})}</svg><span class="format">${s.tag}</span><h3>${s.name}</h3><p>${s.note}</p></article>`;}).join('');galleryBeams=[...$('star-gallery').querySelectorAll('[data-pulsar]')];$('defender-star').value=types[1];
}
function confirmOrder(){const input=fixture(count,amounts,requestedResult);if(input.error)return;locked=lockOrder(input);stage='pending';t=0;clock=0;playing=!media.matches;last=null;render();schedule();}
function reset(){locked=null;stage='draft';t=0;clock=0;playing=false;last=null;render();schedule();}
function publish(){if(!locked)return;stage='resolved';t=7;playing=!media.matches;last=null;render();schedule();}
function setTime(next){if(!locked)return;const nextStage=next>=7?'resolved':'pending',changed=nextStage!==stage;stage=nextStage;t=Math.max(0,Math.min(duration,next));clock=t;if(changed)render();else draw();}
function schedule(){if(raf!==null)cancelAnimationFrame(raf);raf=null;$('play').textContent=playing?'Ⅱ Pauză':'▶ Rulează';$('play').setAttribute('aria-pressed',String(playing));
 if(!playing||document.hidden){last=null;return;}raf=requestAnimationFrame(now=>{const delta=last===null?0:Math.min(.1,(now-last)/1000);last=now;clock+=delta;t=stage==='pending'?Math.min(6.8,t+delta):Math.min(duration,t+delta);draw();if(stage==='resolved'&&t>=duration){playing=false;last=null;}raf=null;schedule();});
}
// Visibility changes never clear the confirmed private snapshot.
for(const b of document.querySelectorAll('[data-role]'))b.onclick=()=>{role=b.dataset.role;render();};
$('focus').onclick=()=>{focus=!focus;render();};
for(const b of document.querySelectorAll('[data-outcome]'))b.onclick=()=>{requestedResult=b.dataset.outcome;render();};
for(const b of document.querySelectorAll('[data-time]'))b.onclick=()=>{playing=false;setTime(Number(b.dataset.time));schedule();};
for(const b of document.querySelectorAll('[data-star-mode]'))b.onclick=()=>{starMode=b.dataset.starMode;gallery();render();};
$('sources').onchange=e=>{count=Number(e.target.value);render();};
$('defender-star').innerHTML=starTypes.map((s,i)=>`<option value="${i}">${s.name}</option>`).join('');
$('defender-star').onchange=e=>{const type=Number(e.target.value),other=types.indexOf(type);[types[1],types[other]]=[types[other],types[1]];gallery();render();};
$('timeline').oninput=e=>{playing=false;setTime(Number(e.target.value));schedule();};
$('play').onclick=()=>{if(stage==='draft')return;if(t>=duration)setTime(0);playing=!playing;last=null;schedule();};
$('replay').onclick=()=>{if(!locked)return;setTime(0);playing=!media.matches;last=null;schedule();};
$('new-order').onclick=reset;$('publish').onclick=publish;
$('preview-contact').onclick=()=>{if(!locked){role='attacker';confirmOrder();}playing=false;setTime(4.5);schedule();};
$('preview-result').onclick=()=>{if(!locked)confirmOrder();playing=false;setTime(7.6);schedule();};
document.addEventListener('visibilitychange',schedule);media.addEventListener('change',e=>{if(e.matches){playing=false;schedule();}});
window.addEventListener('pagehide',()=>{playing=false;if(raf!==null)cancelAnimationFrame(raf);},{once:true});
gallery();render();schedule();
Promise.all(starTypes.map((_,i)=>new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(i);image.onerror=()=>reject(i);image.src=starUrl(i);}))).then(()=>{$('asset-status').textContent='8 imagini încărcate · aceleași mișcări pentru toți · cifre private per perspectivă.';}).catch(()=>{$('asset-status').textContent='Biblioteca de stele nu este încă încărcată complet.';});
