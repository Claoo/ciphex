import {colors} from '../../../ranked/public/rules.mjs';
import {definitions} from '../../../ranked/public/presentation/assets.mjs';
import {makeVault,defenceMarker} from '../material-lab/vault.mjs';
import {starDefs,starMarkup,starUrl} from '../material-lab/stars.mjs';
import {capitalAssets} from './capital-assets.mjs';
import {shipBody} from './ships.mjs';
import {project,shieldMarkup} from './battle-view.mjs';
import {types} from './overview-model.mjs';
const pt=p=>`${p.x},${p.y}`;
export function overviewMarkup(model,{uid='atlas',selected=model.selected,mode='board',starMode='natural',detail=false}={}){
 const {scene,placements,labels}=model,vertex=new Map(scene.map.vertices.map(v=>[v.key,v])),board=mode==='board';
 const tiles=[],stars=[],shields=[],marks=[];
 for(const c of scene.cells){const p=project(c),color=colors[c.owner],corners=c.keys.map(k=>project(vertex.get(k))),polygon=corners.map(pt).join(' '),home=scene.map.homes.includes(c.id),active=c.id===selected;
  tiles.push(`<g data-system="${c.id}" role="button" tabindex="0" aria-label="${labels[c.id]}${home?', capitală':''}"><title>${labels[c.id]} · ${c.owner===8?'Neutru':`Jucător ${c.owner+1}`} · scut ${c.defence}</title>${board?`<polygon points="${corners.map(v=>`${v.x},${v.y+12}`).join(' ')}" fill="url(#${uid}-side)" stroke="#344e60"/>`:''}<polygon points="${polygon}" fill="${board?`url(#${uid}-tile)`:'#0b1c28'}" stroke="${active?'#e1fff4':color}" stroke-width="${active?4:1.6}" stroke-opacity="${active?1:.5}"/><polygon points="${corners.map(v=>pt({x:p.x+(v.x-p.x)*.945,y:p.y+(v.y-p.y)*.945})).join(' ')}" fill="${color}" fill-opacity="${c.owner===8?.022:.07}" stroke="${board?'#516375':'none'}" stroke-opacity=".5"/></g>`);
  if(board){stars.push(c.owner===8?`<g transform="translate(${pt(p)})"><image href="${starUrl(6)}" x="-28" y="-28" width="56" height="56" opacity=".55"/></g>`:starMarkup({uid,type:types[c.owner],player:c.owner,x:p.x,y:p.y,size:home?99:83,mode:starMode}));
   const vault=makeVault(corners,c.keys.flatMap((k,i)=>scene.turrets.some(v=>v.key===k)?[i]:[]),p,63.36);
   shields.push(`<g class="vault" data-world-shield="${c.id}" opacity="${c.owner===8?.35:1}">${shieldMarkup(c,scene,uid)}</g>`);
  }else stars.push(`<circle cx="${p.x}" cy="${p.y}" r="${home?15:8}" fill="${color}" opacity="${c.owner===8?.45:1}"/>`);
  marks.push(`${defenceMarker(p,c.defence,63.36,color,1.6)}<g class="map-id"><rect x="${p.x-27}" y="${p.y+47}" width="54" height="27" rx="6" fill="#07151e" fill-opacity=".88"/><text x="${p.x}" y="${p.y+67}" text-anchor="middle" fill="${c.owner===8?'#b1c3ce':'#e5f5f6'}" font-size="20" font-weight="600" letter-spacing=".7">${labels[c.id]}</text></g>${home?`<text x="${p.x-39}" y="${p.y+67}" text-anchor="middle" fill="#e6c583" font-size="18">✦</text>`:''}`);
 }
 const guns=board?scene.turrets.map(v=>{const p=project(v),s=.8;return `<g data-world-turret="${v.key}" transform="translate(${pt(p)}) scale(${s})" opacity="${v.owner===8?.42:1}"><image href="../material-lab/assets/turret-base.png" x="-41" y="-35.55" width="82" height="82"/><image href="../material-lab/assets/turret-head.png" x="-22.78" y="-47.53" width="72" height="72"/><ellipse cy="2" rx="17" ry="6" fill="none" stroke="${colors[v.owner]}"/></g>`;}).join(''):'';
 const structures=placements.map(({id,player,p,capital:c,hangar:h,out,edge})=>{
  const hx=h.x+h.width/2,hy=h.y+h.height/2,color=colors[player],side={x:-out.y,y:out.x};
  const guard=detail&&id===selected&&board?[-1,1].map((sign,i)=>{const pos={x:p.x+out.x*(edge+65)+side.x*sign*78,y:p.y+out.y*(edge+65)+side.y*sign*78},angle=Math.atan2(-out.y,-out.x)*180/Math.PI;return `<g class="outer-guard" transform="translate(${pt(pos)}) rotate(${angle}) scale(.72)">${shipBody('interceptor',color)}</g>`;}).join(''):'';
  return `<g data-home="${id}">${board?`<image href="${capitalAssets.capital}" x="${c.x}" y="${c.y}" width="${c.width}" height="${c.height}"/>`:''}<path d="M${p.x+out.x*145},${p.y+out.y*145}L${hx},${hy}" stroke="${color}" stroke-dasharray="3 7" opacity=".35"/>${board?`<image href="${capitalAssets.hangar}" x="${h.x}" y="${h.y}" width="${h.width}" height="${h.height}"/>`:`<rect x="${hx-24}" y="${hy-16}" width="48" height="32" rx="6" fill="#112936" stroke="${color}"/>`}<text x="${hx}" y="${hy+65}" fill="${color}" font-size="${detail?13:21}" text-anchor="middle">H · ${player+1}</text>${guard}</g>`;
 }).join('');
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${model.bounds.join(' ')}" aria-label="Harta ${model.source.name}, ${model.source.n} jucători" role="group">${definitions(uid)}${starDefs(uid)}${tiles.join('')}<g pointer-events="none">${structures}${stars.join('')}${shields.join('')}${guns}${marks.join('')}</g></svg>`;
}
