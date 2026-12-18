import {layout,defence,linkedSystems,colors} from '../../ranked/public/rules.mjs';
import {point,visualDefs,solarSystem,renderCell,OrbitalEffects,cinemaScene,esc} from './orbital.mjs';
const $=id=>document.getElementById(id);
const state={n:8,map:null,owners:[],view:{balances:{}},selected:0,target:0,sources:[],zoom:1,pan:{x:0,y:0},command:'attack',pieces:[1,3,1],kind:'',version:9};
const reducedQuery=matchMedia('(prefers-reduced-motion: reduce)');
let reduced=reducedQuery.matches,table=innerWidth>=760,cardTimer,cinemaTimers=[],cinemaPhase='',cinemaReady=false,lastFocus=null;
const keyColors=['#edc780','#83f5d6','#bda0ff'],keyNames=['Safe Retreat','XKey','X'],keyMax=[3,6,4];
$('map-select').innerHTML=Array.from({length:7},(_,i)=>{const m=layout(i+2);return `<option value="${i+2}" ${i===6?'selected':''}>${m.name}</option>`}).join('');
$('board').innerHTML='<g id="scene"><g id="tiles"></g><g id="effects" pointer-events="none"></g></g>';
const fx=new OrbitalEffects($('effects'));

function renderKeys(){
 $('keyhud').innerHTML=keyNames.map((name,i)=>`<div class="key" style="--key:${keyColors[i]}"><div class="key-label"><span>${name}</span><b>${state.pieces[i]} / ${keyMax[i]}</b></div><div class="segments">${Array.from({length:keyMax[i]},(_,j)=>`<i id="piece-${i}-${j}" class="${j<state.pieces[i]?'on':''}"></i>`).join('')}</div></div>`).join('');
}
function makeFixture(n){
 fx.stop();clearTimeout(command.phase1);clearTimeout(command.phase2);document.querySelectorAll('.flying-fragment').forEach(el=>{el.getAnimations().forEach(a=>a.cancel());el.remove()});state.n=n;state.map=layout(n);const m=state.map;
 // Deterministic illustrative midgame, not a reconstruction of a real match.
 state.owners=m.initial.slice();
 m.homes.forEach((home,seat)=>{for(const next of m.links[home].filter(x=>x>=0).slice(0,2)){if(!m.homes.includes(next)&&state.owners[next]===n)state.owners[next]=seat}});
 const target=state.owners.findIndex((owner,i)=>owner!==0&&!m.homes.includes(i)&&m.links[i].some(j=>j>=0&&state.owners[j]===0));
 state.target=target;state.selected=target;state.sources=m.links[target].filter(j=>j>=0&&state.owners[j]===0).slice(0,2);
 // A second public source for the multi-source animation, connected to the first.
 if(state.sources.length<2){const next=m.links[target].find(j=>j>=0&&!m.homes.includes(j)&&j!==state.sources[0]&&m.links[j].includes(state.sources[0]));if(next!==undefined){state.owners[next]=0;state.sources.push(next)}}
 state.view={balances:{},reserve:20};state.owners.forEach((owner,i)=>{if(owner===0)state.view.balances[i]=m.homes.includes(i)?10:8+(i%4)});
 state.zoom=1;state.pan={x:0,y:0};state.kind='';
 $('map-name').textContent=m.name;$('system-count').textContent=m.cells.length+' SYSTEMS';$('board').setAttribute('aria-label','Harta '+m.name);
 const ps=m.cells.map(point),xs=ps.map(p=>p.x),ys=ps.map(p=>p.y);
 const x=Math.min(...xs)-47,y=Math.min(...ys)-48,w=Math.max(...xs)-x+47,h=Math.max(...ys)-y+48;state.bounds={x,y,w,h};
 $('board').setAttribute('viewBox',`${x} ${y} ${w} ${h}`);
 // Keep the effect node alive while replacing static cells.
 $('tiles').innerHTML=visualDefs()+m.cells.map((_,i)=>renderCell(m,state.owners,state.view,i,state.selected)).join('');
 updateTransform();updateSelection();setPipeline(-1);showCard(null);renderKeys();
}
function drawCells(){const m=state.map;$('tiles').innerHTML=visualDefs()+m.cells.map((_,i)=>renderCell(m,state.owners,state.view,i,state.selected)).join('')}
function setTable(value){table=value;$('board-wrap').classList.toggle('table',table);$('flat').setAttribute('aria-pressed',String(!table));$('table').setAttribute('aria-pressed',String(table))}
function updateTransform(){const b=state.bounds,cx=b.x+b.w/2,cy=b.y+b.h/2;$('scene').setAttribute('transform',`translate(${cx+state.pan.x} ${cy+state.pan.y}) scale(${state.zoom}) translate(${-cx} ${-cy})`);$('board').classList.toggle('zoomed',state.zoom>1.3);$('zoom-reset').textContent=Math.round(state.zoom*100)+'%';$('zoom-in').disabled=state.zoom>=3.2;$('zoom-out').disabled=state.zoom<=1}
function zoomTo(value,focus=true){state.zoom=Math.max(1,Math.min(3.2,value));if(state.zoom===1)state.pan={x:0,y:0};else if(focus){const p=point(state.map.cells[state.selected]),b=state.bounds;state.pan={x:(b.x+b.w/2-p.x)*state.zoom,y:(b.y+b.h/2-p.y)*state.zoom}}updateTransform()}
function updateSelection(){
 const m=state.map,i=state.selected,o=state.owners[i],c=o===m.n?'#8aa5b7':colors[o],d=defence(m,state.owners,i),capital=m.homes.includes(i),known=state.view.balances[i];
 $('tiles').querySelectorAll('[data-cell]').forEach(el=>{const selected=Number(el.dataset.cell)===i;el.classList.toggle('selected',selected);el.setAttribute('aria-pressed',String(selected))});
 $('selected-name').textContent=m.labels[i];$('owner-tag').textContent=o===m.n?'NEUTRAL':o===0?'YOUR FLEET':'PLAYER '+(o+1);$('owner-tag').style.color=c;$('owner-tag').style.borderColor=c+'77';
 $('system-portrait').innerHTML=`<svg viewBox="-45 -30 90 55" aria-label="${capital?'Capitală orbitală':'Sistem solar'}">${visualDefs('portrait')}<g transform="scale(1.7)">${solarSystem({id:'portrait',seed:i,capital,shield:d>0,color:c,detail:true})}</g></svg>`;
 const linked=o<m.n?linkedSystems(m,state.owners,o).has(i):false;
 $('system-info').innerHTML=`<div class="intel-row"><span>Defence</span><strong>${d} / 6</strong></div><div class="shield-meter">${Array.from({length:6},(_,j)=>`<i class="${j<d?'on':''}" style="${j<d?'background:'+c:''}"></i>`).join('')}</div><div class="intel-row"><span>Attack power</span><strong>${known==null?'◇ Encrypted':known}</strong></div><div class="intel-note">${capital?'★ Capital · '+(o===0?'Fleet Reserve 20':'Reserve encrypted'):o===m.n?'Unclaimed system':linked?'Connected to capital':'No Link · fragments inactive'}<br>Ownership & Defence are public.</div>`;
 updateCommand();
}
function updateCommand(){
 const {map:m,command:k}=state;
 $('order-detail').innerHTML=k==='attack'?`<b>Multi-source approach</b><div>${state.sources.map(i=>m.labels[i]).join(' + ')} → ${m.labels[state.target]}</div><div class="power"><span>Attack power · demo</span><strong>17 <small style="font-size:8px;display:inline">ATK</small></strong></div>`:k==='transfer'?`<b>Secure fleet transport</b><div>${m.labels[state.sources[0]]} → ${m.labels[state.sources[1]??m.homes[0]]}</div><div class="power"><span>Attack power · demo</span><strong>5</strong></div>`:`<b>Orbital reinforcement</b><div>Fleet Reserve → ${m.labels[m.homes[0]]}</div><div class="power"><span>Attack power · demo</span><strong>8</strong></div>`;
 $('send-order').textContent='↗ Preview '+k;
 document.querySelectorAll('[data-command]').forEach(el=>el.classList.toggle('active',el.dataset.command===k));
}
function setPipeline(step,label='SYSTEMS STANDBY'){[...$('pipeline').children].forEach((el,i)=>el.classList.toggle('active',i<=step));$('order-label').textContent=label}
function showCard(type,title='',subtitle=''){
 clearTimeout(cardTimer);const el=$('event-card');el.hidden=!type;if(!type)return;
 el.style.setProperty('--event-color',type==='repel'?'#edc780':type==='fragment'?'#bda0ff':'#83f5d6');el.innerHTML=`<span>${type==='pending'?'AWAITING CONFIRMATION':type==='fragment'?'AUTHORISED DISCOVERY':'CONFIRMED · DEMO'}</span><b>${esc(title)}</b><small>${esc(subtitle)}</small>`;
 if(type!=='pending')cardTimer=setTimeout(()=>{el.hidden=true},3800);
}
function log(title,detail){const li=document.createElement('li');li.innerHTML=`<span>DEMO</span><div>${esc(title)}<small>${esc(detail)}</small></div>`;$('log').prepend(li);while($('log').children.length>6)$('log').lastElementChild.remove()}
function command(){
 const {map:m,command:kind}=state;state.kind=kind;showCard(null);
 const target=kind==='attack'?state.target:kind==='transfer'?(state.sources[1]??m.homes[0]):m.homes[0];state.selected=target;updateSelection();zoomTo(Math.max(state.zoom,1.8));
 setPipeline(0,'ORDER PREVIEW');fx.play(kind,point(m.cells[target]),[point(m.cells[state.sources[0]]),...(kind==='attack'?state.sources.slice(1).map(i=>point(m.cells[i])):[])],()=>{
  if(kind==='attack'){setPipeline(2,'AWAITING RESULT');showCard('pending','Order remains encrypted','Alege „Cucerire” sau „Atac respins” mai jos.')}else{setPipeline(3,'ORDER CONFIRMED');showCard('capture',kind==='transfer'?'Transfer complete':'Reinforcement arrived','Confirmare simulată · aspect final identic.');log(kind+' confirmed','Demonstration only')}
 });
 clearTimeout(command.phase1);clearTimeout(command.phase2);command.phase1=setTimeout(()=>{if(fx.job)setPipeline(1,'SEPOLIA · DEMO')},1400);command.phase2=setTimeout(()=>{if(fx.job)setPipeline(2,'RESOLVING · DEMO')},2800);
}
function outcome(kind){
 clearTimeout(command.phase1);clearTimeout(command.phase2);const i=state.target,m=state.map;state.selected=i;zoomTo(Math.max(1.8,state.zoom));
 if(kind==='capture'){state.owners[i]=0;state.view.balances[i]=17;drawCells();showCard(kind,'System secured',m.labels[i]+' · ownership confirmed');log('System '+m.labels[i]+' captured','Public ownership changes only after confirmation.')}
 else {state.owners[i]=m.n;delete state.view.balances[i];drawCells();showCard(kind,'Defence held',m.labels[i]+' · attack repelled');log('Attack repelled at '+m.labels[i],'Shield holds. No capture is shown.')}
 updateSelection();setPipeline(3,'RESULT CONFIRMED');fx.play(kind,point(m.cells[i]));
}
function fragment(){
 const k=Number($('fragment-kind').value),slot=state.pieces[k];if(slot>=keyMax[k]){state.pieces[k]=0;renderKeys();return fragment()}
 const i=state.target;state.selected=i;updateSelection();zoomTo(Math.max(1.8,state.zoom));
 showCard('fragment',keyNames[k]+' recovered',`+1 fragment · ${slot+1}/${keyMax[k]} · private view only`);
 fx.play('fragment',point(state.map.cells[i]),[],()=>{
  const tile=$('tiles').querySelector(`[data-cell="${i}"] .hex-face`),target=$(`piece-${k}-${slot}`),a=tile.getBoundingClientRect(),b=target.getBoundingClientRect();
  if(reduced){state.pieces[k]++;renderKeys();return}
  const gem=document.createElement('div');gem.className='flying-fragment';gem.style.setProperty('--key',keyColors[k]);gem.style.left='0';gem.style.top='0';document.body.append(gem);
  const ax=a.left+a.width/2-9,ay=a.top+a.height/2-28,bx=b.left+b.width/2-9,by=b.top+b.height/2-14;
  const anim=gem.animate([{transform:`translate(${ax}px,${ay}px) scale(1.3)`,opacity:1},{transform:`translate(${ax+(bx-ax)*.3}px,${Math.min(ay,by)-70}px) scale(1.1)`,opacity:1,offset:.55},{transform:`translate(${bx}px,${by}px) scale(.3)`,opacity:.7}],{duration:900,easing:'cubic-bezier(.4,0,.2,1)'});
  anim.onfinish=()=>{gem.remove();state.pieces[k]=Math.min(keyMax[k],state.pieces[k]+1);renderKeys();$(`piece-${k}-${slot}`)?.classList.add('slot-flash')};
 });log(keyNames[k]+' fragment','Only an authorised positive delta triggers this animation.');
}
function setReduced(v){reduced=v;fx.reduced=v;document.body.classList.toggle('reduced',v);$('motion').textContent=v?'Motion: Reduced':'Motion: Full';$('motion').setAttribute('aria-pressed',String(v));if(v)fx.stop()}
function closeCinema(){cinemaTimers.forEach(clearTimeout);cinemaTimers=[];$('cinematic').close();$('cinema-art').innerHTML='';cinemaPhase='';lastFocus?.focus()}
function openCinema(mode){
 fx.stop();lastFocus=document.activeElement;cinemaPhase=mode;cinemaReady=false;
 const outro=mode==='outro';$('cinematic').querySelector('.cinema-shell').classList.toggle('outro',outro);$('cinema-art').innerHTML=cinemaScene(outro);
 $('cinema-kicker').textContent=outro?'MATCH RESOLUTION':'MATCH INITIALISATION';$('cinema-ready').textContent=outro?'Simulează: statistici disponibile':'Simulează: joc pregătit';$('cinema-ready').disabled=false;
 $('cinema-status').textContent=outro?'Confirming final state…':'Creating the arena…';$('cinema-chapter').textContent=outro?'01 / THE SIGNAL':'01 / THE ARRIVAL';$('cinema-title').textContent=outro?'The last move echoes.':'A galaxy of possibilities.';
 $('cinema-description').textContent=outro?'The constellation settles. Your record is being assembled.':'Your fleet is entering the constellation.';
 $('cinema-help').textContent=outro?'Rezultatul și plățile nu sunt inventate în timpul așteptării.':'Secvența continuă până când pregătirea este confirmată.';
 $('cinematic').showModal();
 cinemaTimers.push(setTimeout(()=>{if(!cinemaReady){$('cinema-chapter').textContent=outro?'02 / THE ARCHIVE':'02 / THE VEIL';$('cinema-title').textContent=outro?'Every move leaves a trace.':'Your strength stays yours.';$('cinema-description').textContent=outro?'Preparing the authorised replay and final statistics.':'The board is public. Your fleet remains encrypted.';$('cinema-status').textContent=outro?'Preparing statistics and replay…':'Generating encrypted systems…'}},3600));
 cinemaTimers.push(setTimeout(()=>{if(!cinemaReady){$('cinema-chapter').textContent=outro?'03 / AWAITING THE RECORD':'03 / AWAITING YOUR COMMAND';$('cinema-title').textContent=outro?'The record is taking shape.':'The fleet is standing by.';$('cinema-description').textContent=outro?'Stay for the reveal, or return to the board.':'Your command begins when the arena is ready.';$('cinema-status').textContent=outro?'Waiting for confirmed statistics…':'Waiting for the arena to open…'}},8500));
}
$('cinema-ready').onclick=()=>{
 if(cinemaReady){closeCinema();return}cinemaReady=true;cinemaTimers.forEach(clearTimeout);cinemaTimers=[];
 if(cinemaPhase==='intro'){$('cinema-title').textContent='Your constellation awaits.';$('cinema-status').textContent='Arena ready · simulated';$('cinema-description').textContent='Take command of your fleet.';$('cinema-ready').textContent='Enter the constellation';$('cinema-help').textContent='În joc, trecerea se poate face automat după confirmare.'}
 else {$('cinema-title').textContent='The record is complete.';$('cinema-status').textContent='Statistics available · illustrative fixture';$('cinema-description').innerHTML=`<span class="stats-preview"><span><b>${state.n}</b>Players</span><span><b>${state.map.cells.length}</b>Systems · ${esc(state.map.name)}</span><span><b>30</b>Rounds configured</span></span>`;$('cinema-ready').textContent='Înapoi la demonstrație';$('cinema-help').textContent='În producție: afișează finalStandings / seatFinances, cu starea plăților separată.'}
};
$('close-cinema').onclick=closeCinema;$('cinematic').addEventListener('cancel',e=>{e.preventDefault();closeCinema()});
$('map-select').onchange=e=>makeFixture(Number(e.target.value));$('flat').onclick=()=>setTable(false);$('table').onclick=()=>setTable(true);$('motion').onclick=()=>setReduced(!reduced);
$('zoom-in').onclick=()=>zoomTo(state.zoom+.55);$('zoom-out').onclick=()=>zoomTo(state.zoom-.55);$('zoom-reset').onclick=()=>zoomTo(1);
document.querySelectorAll('[data-command]').forEach(el=>el.onclick=()=>{state.command=el.dataset.command;updateCommand()});$('send-order').onclick=command;
document.querySelectorAll('[data-scene]').forEach(el=>el.onclick=()=>{const s=el.dataset.scene;if(s==='capture'||s==='repel')outcome(s);else if(s==='fragment')fragment();else openCinema(s)});
$('reset-demo').onclick=()=>{state.pieces=[1,3,1];makeFixture(state.n)};
$('pass').onclick=()=>{log('Pass · preview','Turn transition uses a short HUD acknowledgement.');showCard('capture','Command passed','Preview only · no game action sent.')};$('withdraw').onclick=()=>{showCard('pending','Withdrawal review','În joc: păstrează confirmarea și calculul autorizat existente.');log('Withdrawal review','Prototype does not request or submit a transaction.')};
let drag=null,suppressClick=false;
$('viewport').addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,pan:{...state.pan},moved:false};});
$('viewport').addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>5){drag.moved=true;$('viewport').setPointerCapture(e.pointerId)}if(drag.moved){const rect=$('board').getBoundingClientRect(),ratio=Math.max(state.bounds.w/rect.width,state.bounds.h/rect.height);state.pan={x:drag.pan.x+dx*ratio,y:drag.pan.y+dy*ratio};updateTransform()}});
function finishDrag(){if(drag?.moved){suppressClick=true;setTimeout(()=>suppressClick=false,100)}drag=null}
$('viewport').addEventListener('pointerup',finishDrag);$('viewport').addEventListener('pointercancel',finishDrag);
$('board').addEventListener('click',e=>{if(suppressClick)return;const el=e.target.closest('[data-cell]');if(!el)return;state.selected=Number(el.dataset.cell);updateSelection()});
$('board').addEventListener('dblclick',e=>{if(e.target.closest('[data-cell]'))zoomTo(state.zoom===1?2.3:1)});
$('board').addEventListener('keydown',e=>{const el=e.target.closest('[data-cell]');if(!el)return;if(e.key==='Enter'||e.key===' '){e.preventDefault();state.selected=Number(el.dataset.cell);updateSelection();zoomTo(state.zoom===1?2.3:1)}});
document.addEventListener('visibilitychange',()=>document.body.classList.toggle('paused',document.hidden));
reducedQuery.addEventListener('change',e=>setReduced(e.matches));
setReduced(reduced);setTable(table);makeFixture(8);
