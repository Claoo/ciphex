import {hangarFixture,lockHangar,hangarView} from './hangar-model.mjs';
import {HangarRenderer} from './hangar-view.mjs';
import {systemLabels} from './capital-layout.mjs';
import {capitalAssets} from './capital-assets.mjs';
import {shipAssets} from './ships.mjs';
const $=id=>document.getElementById(id),reduced=matchMedia('(prefers-reduced-motion:reduce)');
let operation='reinforce',role='owner',amount=4,stage='draft',locked=null,t=0,clock=0,playing=false,raf=null,last=null;
const renderer=new HangarRenderer($('hangar-stage'),'hangar-demo'),current=()=>locked??hangarFixture(operation,{amount});
const line=(label,value)=>`<div class="value-line"><span>${label}</span><b>${value}</b></div>`;
function render(){const input=current(),view=hangarView(input,role,stage);renderer.mount(view);
 document.querySelectorAll('[data-operation]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.operation===operation)));
 document.querySelectorAll('[data-hangar-role]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.hangarRole===role));b.hidden=operation==='reinforce'&&b.dataset.hangarRole==='attacker';});
 $('hangar-publish').disabled=stage!=='pending';$('hangar-timeline').disabled=stage==='draft';$('hangar-timeline').min=stage==='resolved'?7:0;$('hangar-timeline').max=stage==='resolved'?10:6.8;
 $('hangar-contact-frame').textContent=operation==='reinforce'?'Vezi sosirea':'Vezi apărarea în acțiune';
 for(const id of ['hangar-launch-frame','hangar-contact-frame','hangar-play'])$(id).disabled=!!input.error;
 document.querySelectorAll('[data-hangar-time]').forEach(b=>b.disabled=!!input.error);
 renderPanel(input,view);draw();
}
function renderPanel(input,v){const n=v.numbers,box=$('hangar-panel'),draft=stage==='draft',resolved=stage==='resolved',reinforce=operation==='reinforce';
 if(reinforce&&role==='owner'){
  const dst=systemLabels[v.target],reserve=resolved?n.reserveAfter:n.reserve;
  box.innerHTML=`<p class="eyebrow">${draft?'ORDIN NETRIMIS':resolved?'REINFORCEMENT CONFIRMAT':'ORDIN TRIMIS · ÎN CALCUL'}</p><h2>Din hangar spre ${dst}</h2><div class="order-total"><span>${resolved?'FLOTĂ ACTUALIZATĂ':'PREVIZIUNE DESTINAȚIE'}</span><strong>${n.after} / 10</strong><small>${n.before} existente + ${n.amount} trimise</small></div>${line('Rezervă în hangar',reserve)}${draft?`<div class="value-line"><label for="hangar-amount">Cantitate trimisă</label><input id="hangar-amount" type="number" min="1" max="${Math.min(n.reserve,10-n.before)}" step="1" value="${amount}"></div>`:line('Cantitate confirmată',n.amount)}${line('Legătură cu capitala','Activă')}${!resolved?line('Rezervă după confirmare',n.reserveAfter):''}<p class="order-note">${draft?'Traseul pornește din deschiderile hangarului exterior. Sistemul de destinație este propriu și legat de capitală.':resolved?'Cantitatea a fost adăugată destinației și scăzută din rezervă.':'Navele așteaptă integrarea. Soldurile rămân cele de dinainte până la publicarea rezultatului.'}</p>${input.error?`<p class="order-error" role="alert">${input.error}</p>`:''}${draft?`<button id="hangar-confirm" class="confirm-button" ${input.error?'disabled':''}>Confirmă reinforcement-ul · ${n.amount}</button>`:`<div class="pending-note">${resolved?'Integrare confirmată':'◌ Se confirmă operația…'}</div>`}`;
  box.querySelector('#hangar-amount')?.addEventListener('input',e=>{amount=Number(e.target.value);render();box.querySelector('#hangar-amount')?.focus();});box.querySelector('#hangar-confirm')?.addEventListener('click',()=>start());
 }else if(!reinforce&&role==='owner'){
  box.innerHTML=`<p class="eyebrow">PROPRIETARUL CAPITALEI</p><h2>Flota și rezerva apără.</h2><div class="order-total"><span>APĂRARE LA CONFRUNTARE</span><strong>${n.totalDefence}</strong><small>${n.initialGarrison} în capitală + ${n.reserve} rezervă + ${input.defence} scut</small></div>${line('Flotă în capitală',n.defenderAttack)}${line('Rezervă în hangar',n.reserve)}${line('Scut public',input.defence)}${line('Atac advers','Privat')}<p class="order-note">${draft?'Ordinul advers nu este încă public.':resolved?'Capitala a rezistat. Rezerva rămâne neschimbată; regula V9 adaugă 1 flotei din sistem la respingerea unui atac valid.':'Navele din hangar se alătură flotei locale pe cele două culoare. Scutul primește lovituri, iar tunurile răspund.'}</p><div class="pending-note">${draft?'În așteptare':resolved?'Capitala a fost apărată':'◌ Confruntare în calcul…'}</div><p class="hangar-fixture">Ieșirea navelor este reprezentarea bonusului defensiv al rezervei. Nu este un ordin Reinforcement și nu consumă rezerva.</p>`;
 }else if(!reinforce&&role==='attacker'){
  box.innerHTML=`<p class="eyebrow">PERSPECTIVA ATACATORULUI</p><h2>Atac asupra capitalei</h2><div class="order-total"><span>ATAC TOTAL</span><strong>${n.total}</strong><small>${n.parts.length} surse adiacente</small></div>${n.parts.map(([id,value])=>line(systemLabels[id],value)).join('')}${line('Scut public',input.defence)}${line('Flota capitalei','Privată')}${line('Rezerva adversă','Privată')}<p class="order-note">Aceeași ieșire din hangar și aceeași luptă. Numai contribuțiile tale sunt afișate.</p><div class="pending-note">${draft?'Ordin netrimis':resolved?'Atacul a fost respins':'◌ Rezultatul nu este publicat'}</div>`;
 }else box.innerHTML=`<p class="eyebrow">PERSPECTIVA OBSERVATORULUI</p><h2>${reinforce?'Sosire din hangar':'Apărarea capitalei'}</h2><p class="order-note">${draft?'Planul și traseele netrimise nu sunt publice.':reinforce?'Vezi plecarea din hangarul exterior și sosirea în sistemul conectat.':'Vezi flotele atacatoare, apărarea locală, ieșirea din hangar și impacturile în scut.'}</p>${line('Cantități și rezervă','Private')}<div class="pending-note">${draft?'Ordin netrimis':resolved?(reinforce?'Operație confirmată':'Capitala a fost apărată'):'Rezultatul nu este încă publicat'}</div><p class="hangar-fixture">Navele sunt simboluri ale operației. Numărul lor nu reprezintă puterea reală.</p>`;
 box.insertAdjacentHTML('beforeend','<small class="local-only">Date de test · fără tranzacții reale</small>');
}
function start(play=!reduced.matches){const input=current();if(input.error)return;locked=lockHangar(input);stage='pending';t=0;clock=0;playing=play;last=null;render();schedule();}
function frame(time){if(stage==='draft')start(false);if(current().error)return;stage='pending';t=time;clock=time;playing=false;render();schedule();}
function reset(){locked=null;stage='draft';t=0;clock=0;playing=false;last=null;render();schedule();}
function draw(){renderer.draw(t,clock);$('hangar-timeline').value=t;$('hangar-clock').textContent=stage==='draft'?'':`${t.toFixed(1)} s`;
 $('hangar-phase').textContent=stage==='draft'?'ORDIN NETRIMIS':stage==='resolved'?'REZULTAT CONFIRMAT':t<1?'IEȘIRE DIN HANGAR':t<3.8?'DEPLASARE':operation==='defend'?'INTERCEPTARE':'AȘTEPTARE CONFIRMARE';
 $('hangar-status').textContent=stage==='draft'?'Previzualizare · ordin netrimis':stage==='resolved'?(operation==='defend'?'Capitala a rezistat':'Reinforcement integrat'):operation==='defend'?'Flota locală + hangar + scut · calcul în curs':'Rezerva și destinația așteaptă confirmarea';
}
function schedule(){if(raf!==null)cancelAnimationFrame(raf);raf=null;$('hangar-play').textContent=playing?'Ⅱ Pauză':'▶ Rulează demonstrația';if(!playing||document.hidden){last=null;return;}raf=requestAnimationFrame(now=>{const dt=last===null?0:Math.min(.1,(now-last)/1000);last=now;t=Math.min(stage==='resolved'?10:6.8,t+dt);clock+=dt;draw();if(stage==='resolved'&&t>=10)playing=false;raf=null;schedule();});}
document.querySelectorAll('[data-operation]').forEach(b=>b.onclick=()=>{operation=b.dataset.operation;role='owner';reset();if(operation==='defend')frame(4.8);});
document.querySelectorAll('[data-hangar-role]').forEach(b=>b.onclick=()=>{role=b.dataset.hangarRole;render();});
$('hangar-reset').onclick=()=>{reset();start();};$('hangar-launch-frame').onclick=()=>frame(1.3);$('hangar-contact-frame').onclick=()=>frame(4.8);
$('hangar-play').onclick=()=>{if(stage==='draft')start();else{playing=!playing;last=null;schedule();}};
$('hangar-publish').onclick=()=>{if(stage!=='pending')return;stage='resolved';t=7;playing=!reduced.matches;last=null;render();schedule();};
document.querySelectorAll('[data-hangar-time]').forEach(b=>b.onclick=()=>frame(Number(b.dataset.hangarTime)));
$('hangar-timeline').oninput=e=>{t=Number(e.target.value);clock=t;playing=false;draw();schedule();};
document.addEventListener('visibilitychange',schedule);reduced.addEventListener('change',()=>{if(reduced.matches){playing=false;schedule();}});
Promise.all([...Object.values(capitalAssets),...Object.values(shipAssets)].map(src=>new Promise((resolve,reject)=>{const im=new Image();im.onload=resolve;im.onerror=reject;im.src=src;}))).then(()=>$('hangar-assets').textContent='Capitala, hangarul și navele detaliate sunt încărcate.').catch(()=>$('hangar-assets').textContent='Un activ nu s-a încărcat.');
render();
