import {projection} from './geometry.mjs';
import {definitions,turretBody,shipBody,palette,manifest,escapeText} from './assets.mjs';
const pts=points=>points.map(p=>`${p.x},${p.y}`).join(' ');
const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});

export class BoardView {
 constructor(host,{uid='board',onSelect=()=>{},onVertex=()=>{}}={}){
  this.host=host;this.uid=uid;
  this.click=e=>{const cell=e.target.closest('[data-cell]'),vertex=e.target.closest('[data-vertex]');
   if(vertex)onVertex(vertex.dataset.vertex);else if(cell)onSelect(Number(cell.dataset.cell));};
  this.key=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();this.click(e);}};
  host.addEventListener('click',this.click);host.addEventListener('keydown',this.key);
 }
 mount(scene,{mode='board',selected=0,zoom=1,focus=false,names=[],vertex=null}={}){
  this.scene=scene;this.mode=mode;this.focus=focus;this.project=projection(mode);
  const p=this.project,uid=this.uid,board=mode==='board',target=scene.snapshot.order?.target??0;
  const byKey=new Map(scene.map.vertices.map(v=>[v.key,v]));
  const camera=focus?p(scene.cells[target]):{x:500,y:350};
  const width=focus?250:(board?780:800)/zoom,height=focus?190:(board?560:700)/zoom;
  const vbox=`${camera.x-width/2} ${camera.y-height/2} ${width} ${height}`;
  const highlight=vertex?scene.turrets.find(v=>v.key===vertex)?.cells??[]:[selected];
  const tiles=[...scene.cells].sort((a,b)=>a.y-b.y).map(c=>{
   const center=p(c),vertices=c.keys.map(k=>p(byKey.get(k))),inset=vertices.map(v=>mix(center,v,.965));
   const color=palette[c.owner%2], chosen=highlight.includes(c.id);
   const label=escapeText(names[c.id]??`S-${c.id}`);
   const bottom=inset.map(v=>({...v,y:v.y+manifest.assets['asset:cell'].extrusion}));
   const faces=board?inset.map((v,i)=>{const j=(i+1)%6;return `<polygon points="${pts([v,inset[j],bottom[j],bottom[i]])}" fill="url(#${uid}-side)" stroke="#344853" stroke-width=".6"/>`;}).join(''):'';
   const universe=board?`<ellipse cx="${center.x}" cy="${center.y+8}" rx="69" ry="30" fill="none" stroke="${color}" stroke-opacity=".18"/>
    <ellipse cx="${center.x}" cy="${center.y+8}" rx="47" ry="21" fill="none" stroke="${color}" stroke-opacity=".12"/>
    <circle cx="${center.x}" cy="${center.y-11}" r="44" fill="url(#${uid}-halo)"/>
    <circle cx="${center.x}" cy="${center.y-11}" r="${manifest.assets['asset:system'].starRadius}" fill="url(#${uid}-star)"/>
    <path d="M${center.x-10},${center.y-15}q9,-13 21,0" stroke="#ffebbc" fill="none" opacity=".7"/>
    <g data-planet="${c.id}"><circle r="5" fill="${color}"/><circle cx="-1.6" cy="-1.4" r="1.5" fill="#e4ffff" opacity=".8"/></g>`:'';
   return `<g data-cell="${c.id}" role="button" tabindex="0" aria-label="${label}, Defence ${c.defence}" aria-pressed="${c.id===selected}" style="cursor:pointer">${faces}
    <polygon points="${pts(inset)}" fill="${board?`url(#${uid}-tile)`:'#0d202b'}" stroke="${chosen?'#d7f6ec':color}" stroke-opacity="${chosen?1:.4}" stroke-width="${chosen?2:1}"/>
    <polygon points="${pts(vertices.map(v=>mix(center,v,.9)))}" fill="none" stroke="${color}" stroke-opacity=".07"/>
    ${universe}
    <g transform="translate(${center.x},${center.y+(board?35:0)})"><rect x="-18" y="-15" width="36" height="29" rx="7" fill="#07141b" stroke="${color}" stroke-opacity=".4"/>
    <text x="0" y="7" fill="${color}" font-size="23" font-weight="600" text-anchor="middle">${c.defence}</text></g>
   </g>`;
  }).join('');
  const boundary=scene.boundaries.map(e=>{const [a,b]=e.ends.map(k=>p(byKey.get(k)));return `<path d="M${a.x},${a.y}L${b.x},${b.y}" stroke="${manifest.assets['asset:boundary'].color}" stroke-width="${board?2.3:2}" opacity=".75"/>`;}).join('');
  const shields=board?scene.cells.filter(c=>c.defence>0).map(c=>{
   const center=p(c),color=palette[c.owner%2],opacity=.1+c.defence*.045+(c.id===target?.1:0);
   const wires=scene.turrets.filter(v=>v.cells.includes(c.id)).map(v=>{
    const node=p(v),end=mix(center,node,.6);end.y-=25;
    return `<path d="M${node.x},${node.y-8}L${end.x},${end.y}" stroke="${color}" stroke-width="1" opacity=".5"/><circle cx="${end.x}" cy="${end.y}" r="2" fill="${color}"/>`;
   }).join('');
   return `<g pointer-events="none" opacity="${opacity}">${wires}<path d="M${center.x-76},${center.y+5}Q${center.x-65},${center.y-80} ${center.x},${center.y-82}Q${center.x+65},${center.y-80} ${center.x+76},${center.y+5}Q${center.x},${center.y+39} ${center.x-76},${center.y+5}Z" fill="${color}" fill-opacity="${manifest.assets['asset:shield'].opacity}" stroke="${color}" stroke-width=".8"/>
    <path d="M${center.x-72},${center.y-14}Q${center.x},${center.y-47} ${center.x+72},${center.y-14}M${center.x-52},${center.y-57}Q${center.x},${center.y-32} ${center.x+52},${center.y-57}M${center.x},${center.y-82}Q${center.x-43},${center.y-30} ${center.x-38},${center.y+20}M${center.x},${center.y-82}Q${center.x+43},${center.y-30} ${center.x+38},${center.y+20}" fill="none" stroke="${color}" stroke-width=".7"/></g>`;
  }).join(''):'';
  const turrets=scene.turrets.map(v=>{const pos=p(v);const highlighted=v.cells.includes(target);
   return `<g data-vertex="${v.key}" role="button" tabindex="0" aria-label="Tun comun, ${v.cells.length} sisteme" transform="translate(${pos.x},${pos.y-3})" style="cursor:pointer">
    <title>Un singur tun · ${v.cells.length} sisteme · ${v.key}</title>
    <circle r="${board?17:8}" fill="transparent"/>
    ${board?`<g transform="scale(${manifest.assets['asset:turret'].scale})" data-turret="${v.id}" data-active="${highlighted}">${turretBody(uid,palette[v.owner%2])}</g>`:`<circle r="${highlighted?4:2.5}" fill="${palette[v.owner%2]}" opacity=".8"/>`}</g>`;
  }).join('');
  const order=scene.snapshot.order,live=order?.phase==='active',showRoutes=order&&order.phase!=='resolved';
  const routes=showRoutes?order.sources.map((id,i)=>{
   const from=p(scene.cells[id]),to=p(scene.cells[target]),start=mix(from,to,.22),end=mix(from,to,.72);
   const angle=Math.atan2(to.y-from.y,to.x-from.x)*180/Math.PI;
   return `<g pointer-events="none"><path d="M${start.x},${start.y-7}L${end.x},${end.y-7}" stroke="${palette[0]}" stroke-opacity="${live?.25:.65}" stroke-width="1.5" stroke-dasharray="5 7" marker-end="url(#${uid}-arrow)"/>
    ${board&&live?`${[0,1,2].map(j=>`<g data-attacker="${i},${j}"><g transform="rotate(${angle}) scale(.58)">${shipBody('attacker',palette[0])}</g></g>`).join('')}
    <g data-interceptor="${i}"><g transform="rotate(${angle+180}) scale(.58)">${shipBody('interceptor',palette[1])}</g></g>
    <path data-shot="${i}" stroke="${palette[0]}" stroke-width="2"/><path data-return-shot="${i}" stroke="${palette[1]}" stroke-width="1.7"/>
    <g data-impact="${i}"><circle r="13" fill="none" stroke="${palette[1]}" stroke-width="1.5"/><path d="M-9,0H9M0,-9V9" stroke="#e9fff0" stroke-width="1"/></g>`:''}</g>`;
  }).join(''):'';
  this.host.innerHTML=`<svg class="sector-svg" viewBox="${vbox}" aria-label="${focus?'Focus':'Sector de șapte sisteme'} · ${board?'Board animat':'Strategie 2D'}">${definitions(uid)}
   <ellipse cx="500" cy="${board?395:350}" rx="322" ry="${board?178:300}" fill="#000" opacity=".3"/>
   ${tiles}<g pointer-events="none">${boundary}${shields}</g>${turrets}${routes}
   <g data-result pointer-events="none"><circle fill="none" stroke-width="2"/><circle fill="none" stroke-width=".7"/></g>
   <g data-gunshots pointer-events="none">${scene.turrets.filter(v=>v.cells.includes(target)).map(v=>`<path data-gunshot="${v.id}" stroke="${palette[1]}" stroke-width="1.5" opacity="0"/>`).join('')}</g>
  </svg>`;
  this.attacking=live&&board;
  this.cache={planets:[...this.host.querySelectorAll('[data-planet]')],turrets:[...this.host.querySelectorAll('[data-turret]')],
    attackers:[...this.host.querySelectorAll('[data-attacker]')],interceptors:[...this.host.querySelectorAll('[data-interceptor]')],
    shots:[...this.host.querySelectorAll('[data-shot]')],returns:[...this.host.querySelectorAll('[data-return-shot]')],impacts:[...this.host.querySelectorAll('[data-impact]')],
    gunshots:[...this.host.querySelectorAll('[data-gunshot]')],result:this.host.querySelector('[data-result]')};
  this.cache.turrets.forEach(el=>{el.head=el.querySelector('[data-head]');el.barrel=el.querySelector('[data-barrel]');el.flash=el.querySelector('[data-flash]');});
 }
 draw(t,{battleStart=0,resultStart=-100,reduced=false}={}){
  if(this.mode!=='board')return;
  const p=this.project,scene=this.scene,order=scene.snapshot.order,to=p(scene.cells[order.target]),elapsed=t-battleStart;
  this.cache.planets.forEach(el=>{const id=Number(el.dataset.planet),c=p(scene.cells[id]),a=t*.12+id*1.7;el.setAttribute('transform',`translate(${c.x+Math.cos(a)*69},${c.y+8+Math.sin(a)*30})`);});
  const sources=order.sources.map(id=>p(scene.cells[id]));
  this.cache.turrets.forEach((el,i)=>{
   const vertex=scene.turrets.find(v=>v.id===el.dataset.turret),position=p(vertex);
   const aim=sources[Math.floor(elapsed/2+i)%sources.length]??to;
   const firing=this.attacking&&!reduced&&el.dataset.active==='true';
   const a=firing?Math.atan2(aim.y-position.y,aim.x-position.x)*180/Math.PI:(vertex.owner===0?180:0);
   const pulse=firing&&(elapsed*2+i)%1>.8;
   el.head.setAttribute('transform',`rotate(${a})`);el.barrel.setAttribute('transform',`translate(${pulse?-3:0},0)`);el.flash.setAttribute('opacity',pulse?1:0);
   const shot=this.cache.gunshots.find(s=>s.dataset.gunshot===vertex.id);
   if(shot){const end=mix(position,aim,.65);shot.setAttribute('d',`M${position.x},${position.y-8}L${end.x},${end.y-15}`);shot.setAttribute('opacity',pulse?.85:0);}
  });
  this.cache.attackers.forEach(el=>{const [i,j]=el.dataset.attacker.split(',').map(Number),u=(elapsed*.19+j*.16+i*.08)%1;
   const pos=mix(sources[i],to,.18+u*.49);el.setAttribute('transform',`translate(${pos.x},${pos.y-16+(j-1)*7})`);});
  this.cache.interceptors.forEach((el,i)=>{const pos=mix(to,sources[i],.27+.1*Math.sin(elapsed*1.1+i));el.setAttribute('transform',`translate(${pos.x},${pos.y-25})`);});
  this.cache.shots.forEach((el,i)=>{
   const u=(elapsed*1.7+i*.33)%1,a=mix(sources[i],to,.42+u*.35),b=mix(sources[i],to,.51+u*.35);
   el.setAttribute('d',`M${a.x},${a.y-19}L${b.x},${b.y-19}`);el.setAttribute('opacity',reduced?0:u<.8?1:0);
   const back=this.cache.returns[i],ra=mix(to,sources[i],.28+u*.3),rb=mix(to,sources[i],.36+u*.3);
   back.setAttribute('d',`M${ra.x},${ra.y-25}L${rb.x},${rb.y-25}`);back.setAttribute('opacity',reduced?0:u>.4?.8:0);
   const impact=this.cache.impacts[i],pos=mix(to,sources[i],.34),scale=.4+u*1.2;
   impact.setAttribute('transform',`translate(${pos.x},${pos.y-23}) scale(${scale})`);impact.setAttribute('opacity',reduced?0:u>.7?(1-u)*3:0);
  });
  const delta=t-resultStart,show=delta>=0&&delta<2.5&&!reduced;
  this.cache.result.setAttribute('opacity',show?Math.max(0,1-delta/2.5):0);
  this.cache.result.setAttribute('transform',`translate(${to.x},${to.y-10})`);
  [...this.cache.result.children].forEach((el,i)=>{const success=scene.snapshot.result==='success';el.setAttribute('r',Math.max(1,(success?40+delta*60:95-delta*30)+i*12));el.setAttribute('stroke',success?palette[0]:palette[1]);});
 }
 destroy(){this.host.removeEventListener('click',this.click);this.host.removeEventListener('keydown',this.key);this.host.replaceChildren();}
}
