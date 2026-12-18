import {capitalScene as scene,target,placements,mapViewBox,cornerViewBox} from './capital-layout.mjs';
import {sceneMarkup} from './battle-view.mjs';
import {colors} from '../../../ranked/public/rules.mjs';
const assets=Object.fromEntries(['capital','hangar'].map(id=>[id,new URL(`../material-lab/assets/capital/${id}.png`,import.meta.url).href]));
let role='owner',mode='single';
function render(){const host=document.getElementById('capital-stage');
 const structures=placements.map(({id,player,p,capital:c,hangar:h,out})=>{
  const hx=h.x+h.width/2,hy=h.y+h.height/2,color=colors[player];
  return `<g data-capital-structures="${id}"><image data-capital-body="${id}" href="${assets.capital}" x="${c.x}" y="${c.y}" width="${c.width}" height="${c.height}"/><g transform="translate(${p.x-65},${p.y+45})"><circle r="7" fill="#12242b" stroke="#c5ac69" stroke-width=".6"/><path d="M0,-4L1,-1L4,-1L2,1L3,4L0,2L-3,4L-2,1L-4,-1L-1,-1Z" fill="#efd18d"/></g><g data-external-hangar="${id}"><path d="M${p.x+out.x*145},${p.y+out.y*145}L${hx-out.x*75},${hy-out.y*60}" stroke="${color}" stroke-width="1" stroke-dasharray="3 5" opacity=".55"/><image data-hangar-body href="${assets.hangar}" x="${h.x}" y="${h.y}" width="${h.width}" height="${h.height}"/><path d="M${hx-15},${hy+43}h30" stroke="${color}" stroke-width="1.5"/><text x="${hx}" y="${hy+64}" text-anchor="middle" fill="${color}" font-size="10">HANGAR · REZERVĂ</text></g></g>`;
 }).join('');
 host.innerHTML=sceneMarkup({scene,role:'observer',stage:'draft',target,actor:0,defender:0,command:null,numbers:null,result:null,previousScene:null},{uid:'capital-preview',types:[0,1,2,6,4,5,6,7]}).replace('<g data-target-star>',structures+'<g data-target-star>');
 const svg=host.querySelector('svg');svg.setAttribute('aria-label','Harta Triangulum: capitale în colțurile reale, hangare în afara hărții');svg.setAttribute('viewBox',mode==='single'?cornerViewBox:mapViewBox);
 const defence=scene.cells[target].defence;
 document.getElementById('capital-stats').innerHTML=role==='owner'?`<div class="stat-row"><span>Flotă în capitală</span><b>6</b></div><div class="stat-row"><span>Rezervă în hangar</span><b>18</b></div><div class="stat-row"><span>Scut public</span><b>${defence}</b></div><p class="label-note">Exemplu V9: apărare totală 6 + 18 + ${defence} = ${24+defence}. Date private ale proprietarului. Scutul include protecția marginii reale a hărții.</p>`:`<div class="stat-row"><span>Flotă în capitală</span><b>Privată</b></div><div class="stat-row"><span>Rezervă în hangar</span><b>Privată</b></div><div class="stat-row"><span>Scut public</span><b>${defence}</b></div><p class="label-note">Clădirile și cele trei deschideri arată identic. Nicio cantitate privată în această perspectivă.</p>`;
 document.querySelectorAll('[data-cap-role]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.capRole===role)));document.querySelectorAll('[data-cap-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.capView===mode)));
}
document.querySelectorAll('[data-cap-role]').forEach(b=>b.onclick=()=>{role=b.dataset.capRole;render();});document.querySelectorAll('[data-cap-view]').forEach(b=>b.onclick=()=>{mode=b.dataset.capView;render();});render();
Promise.all(Object.values(assets).map(src=>new Promise((resolve,reject)=>{const im=new Image();im.onload=resolve;im.onerror=reject;im.src=src;}))).then(()=>document.getElementById('status').textContent='Harta reală Triangulum · 3 capitale în colțuri · 3 hangare exterioare.').catch(()=>document.getElementById('status').textContent='O imagine nu s-a încărcat.');
