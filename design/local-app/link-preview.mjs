import {api} from './api.mjs';
import {LocalBoard} from './board.mjs';
import {projectReplay} from '../../ranked/public/replay.mjs';
import {project} from '../board-probe/combat-lab/battle-view.mjs';
import {collectionMarkup,collectionEvents,bitCount} from './fragments.mjs';
import {FragmentOverlay} from './fragment-overlay.mjs';
const root=document.getElementById('link-preview'),overlay=new FragmentOverlay(),boards=[];
const matchId='6c9fe873-558b-4ad9-a2ee-8899d031a33e',index=19,seat=0;
try{
 const dto=await api('view',{id:matchId});
 if(!dto.game.complete)throw Error('This comparison requires the archived, authorized replay.');
 const opts={perspective:seat,filters:{units:true,fragments:true}},before=projectReplay(dto.game,dto.map,index-1,opts),after=projectReplay(dto.game,dto.map,index,opts);
 const target=dto.map.labels.indexOf('D3'),losses=collectionEvents(before.collectionMasks,after.collectionMasks).filter(e=>e.kind==='loss');
 const pieces=e=>Array.from({length:6},(_,i)=>e.lost&(1<<i)?`${e.family}${i+1}`:null).filter(Boolean).join(', ');
 root.innerHTML=`<div class="comparison-heading"><div><span class="eyebrow">Gemini · Player 1 · Recorded move 19</span><h1>A cut link. An incomplete collection.</h1><p>C3 is captured. D3 stays yours, but loses its route to the capital.</p></div><a href="/design/local-app/index.html#game=${matchId}">Open full replay ↗</a></div><div class="comparison-grid"><section><div class="comparison-caption"><b>BEFORE · MOVE 18</b><span>Connected to capital</span></div><div class="map-stage"><div id="before-map" class="map-board"></div></div>${collectionMarkup(before.collectionMasks).replaceAll('id="collection-', 'id="before-collection-').replaceAll('url(#collection-', 'url(#before-collection-')}</section><section><div class="comparison-caption"><b>AFTER · MOVE 19</b><span class="disconnected">D3 · NO LINK</span></div><div class="map-stage"><div id="after-map" class="map-board"></div><section id="fragment-overlay" class="fragment-overlay" aria-label="Fragment collection update" aria-live="polite" hidden></section></div>${collectionMarkup(after.collectionMasks)}</section></div><div class="preview-actions"><button id="loss-all" class="primary">Replay fragment loss</button>${losses.map(e=>`<button data-loss="${e.family}">Show ${e.family} loss</button>`).join('')}<button id="comparison-reset">Reset map view</button></div><div class="link-details"><section class="card"><h2>No link to capital</h2><p>The amber broken-chain symbol marks D3. The system still belongs to Player 1; its local fleet and shield remain active.</p><p>Reinforcement is unavailable. Fragments in disconnected systems do not count toward the active collection until reconnected.</p></section><section class="card"><h2>Fragments no longer available</h2><div class="loss-summary">${losses.map(e=>`<span><b>${pieces(e)}</b><br>${bitCount(e.before)} → ${bitCount(e.mask)} active pieces</span>`).join('')}</div><p>The departing pieces fade out; their exact slots stay empty. This indicates loss of contribution, not destruction of the fragments.</p></section></div><p class="reference-note">Actual archived contract-backed frames, not a fictional rule scenario. The collection change can include both captured territory and disconnected systems. Fragment windows stay the same size when you zoom the map.</p>`;
 const init=(id,view)=>{const board=new LocalBoard(()=>board.draw());board.mount(document.getElementById(id));board.update(dto.map,view);board.selected=target;board.zoom=2.7;board.center=project(board.model.map.cells[target]);board.center.y-=48;board.draw();boards.push(board);};
 init('before-map',before);init('after-map',after);
 const show=events=>{overlay.clear();overlay.enqueue(events,{key:'recorded-loss',speed:.8});};
 document.getElementById('loss-all').onclick=()=>show(losses);
 root.querySelectorAll('[data-loss]').forEach(b=>b.onclick=()=>show(losses.filter(e=>e.family===b.dataset.loss)));
 document.getElementById('comparison-reset').onclick=()=>boards.forEach(b=>{b.zoom=2.7;b.center={...project(b.model.map.cells[target])};b.center.y-=48;b.viewport();});
 show(losses);
 document.addEventListener('visibilitychange',()=>boards.forEach(b=>document.hidden?b.fx.suspend():b.fx.resume()));
}catch(error){root.textContent=`Unable to open the recorded comparison: ${error.message}`;}
