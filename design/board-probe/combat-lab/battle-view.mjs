import {colors} from '../../../ranked/public/rules.mjs';
import {definitions} from '../../../ranked/public/presentation/assets.mjs';
import {shipBody} from './ships.mjs';
import {makeVault,cubicAt,defenceMarker} from '../material-lab/vault.mjs';
import {starDefs,starMarkup} from '../material-lab/stars.mjs';
const point=p=>`${p.x},${p.y}`,clamp=n=>Math.max(0,Math.min(1,n));
const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
const angle=(a,b)=>Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;
export const project=({x,y})=>({x:500+x*132,y:325+y*132*.72});
const image=(name,x,y,w)=>`<image href="../material-lab/assets/${name}.png" x="${x}" y="${y}" width="${w}" height="${w}"/>`;
function vaultFor(cell,scene){const vertices=new Map(scene.map.vertices.map(v=>[v.key,v]));return makeVault(cell.keys.map(k=>project(vertices.get(k))),cell.keys.flatMap((k,i)=>scene.turrets.some(v=>v.key===k)?[i]:[]),project(cell),63.36);}
export function shieldMarkup(c,scene,uid,ghost=false){const vault=vaultFor(c,scene),color=colors[c.owner];
 return `<g data-shield="${c.id}" ${ghost?'data-ghost-shield':''}>${vault.panels.map((f,i)=>`<path data-membrane="${c.id},${i}" d="${f.path}" fill="${color}" fill-opacity=".12"/><path d="${f.grid}" fill="none" stroke="${color}" stroke-width=".45" opacity=".22"/>`).join('')}${vault.ribs.map(r=>`<path d="${r.path}" fill="none" stroke="${color}" stroke-width="6" opacity=".07"/><path d="${r.path}" fill="none" stroke="${color}" stroke-width="2.3"/><path d="${r.path}" fill="none" stroke="#e4fff5" stroke-width=".65" opacity=".8"/>`).join('')}</g>`;
}
// Only public geometry enters choreography. Strengths never change sprite count,
// spacing, shot cadence, speed or hit intensity.
export function combatPlan(view){
 const scene=view.previousScene??view.scene,c=project(scene.cells[view.target]),vault=vaultFor(scene.cells[view.target],scene),sources=view.command?.sources??[];
 const hitSites=vault.panels.map((panel,index)=>{const a=vault.ribs.find(r=>r.index===panel.corners[0]),b=vault.ribs.find(r=>r.index===panel.corners[1]);return {point:mix(cubicAt(a.points,.48),cubicAt(b.points,.48),.5),path:panel.path,panel:index};});
 if(!hitSites.length)for(const r of vault.ribs)hitSites.push({point:cubicAt(r.points,.55),path:null,panel:-1});
 return {center:c,lanes:sources.map((id,i)=>{const from=project(scene.cells[id]);from.y-=12;return {id,from,to:{x:c.x,y:c.y-12},hit:hitSites.length?hitSites[i%hitSites.length]:null};}),guns:scene.turrets.filter(v=>v.owner===view.defender&&v.cells.includes(view.target)).map(v=>({key:v.key,...project(v)}))};
}
export function motionFrame(plan,t,clock,stage,result){
 const draft=stage==='draft',contact=!draft&&t>=3&&stage!=='resolved',end=stage==='resolved'?clamp((t-7)/2):0;
 const arrive=draft?.08:clamp(t/3),lanes=plan.lanes.map((lane,i)=>{
  const a=Math.atan2(lane.to.y-lane.from.y,lane.to.x-lane.from.x),normal={x:-Math.sin(a),y:Math.cos(a)};
  let progress=draft?.24:.52*arrive;if(stage==='resolved')progress=result==='win'?.52+.37*end:.52*(1-end);
  const base=mix(lane.from,lane.to,progress),weave=contact?Math.sin(clock*1.6+i*1.8)*6:0;
  const attackers=[0,1,2].map(j=>({x:base.x+normal.x*((j-1)*15+weave)-Math.cos(a)*Math.abs(j-1)*13,y:base.y+normal.y*((j-1)*15+weave)-Math.sin(a)*Math.abs(j-1)*13}));
  const intercept=mix(lane.to,lane.from,.22+(contact?.025*Math.sin(clock*1.5+i):0));
  const defenders=[-1,1].map((s,j)=>({x:intercept.x+normal.x*(s*12+Math.sin(clock*1.1+i+j)*4),y:intercept.y+normal.y*(s*12+Math.sin(clock*1.1+i+j)*4)}));
  const shot=(clock*.7+i*.23)%1,bomb=(clock*.36+i*.31)%1,bombStart=attackers[1],bombEnd=lane.hit?.point??defenders[0],control={x:(bombStart.x+bombEnd.x)/2,y:Math.min(bombStart.y,bombEnd.y)-38};
  const flight=clamp(bomb/.78),bombPoint=mix(mix(bombStart,control,flight),mix(control,bombEnd,flight),flight);
  return {...lane,attackers,defenders,attackAngle:angle(attackers[1],defenders[0])+(result==='loss'?180*end:0),defenceAngle:angle(defenders[0],attackers[1]),shot,bomb,bombStart,bombEnd,control,bombPoint,hitStrength:contact&&bomb>.78?Math.sin((bomb-.78)/.22*Math.PI):0};
 });
 return {lanes,contact,draft,end,shipOpacity:draft?.62:1-end};
}
function privateLabel(text,width=59){return `<rect x="${-width/2}" y="-11" width="${width}" height="22" rx="7" fill="#07141b" stroke="currentColor" stroke-opacity=".7"/><text y="4" fill="currentColor" text-anchor="middle" font-size="12" font-weight="600">${text}</text>`;}
export function sceneMarkup(view,{uid,types,starMode='natural',focus=false,effectsOnly=false}){
 const {scene}=view,plan=combatPlan(view),tiles=[],stars=[],shields=[],labels=[],vertices=new Map(scene.map.vertices.map(v=>[v.key,v]));
 for(const c of effectsOnly?[]:scene.cells){const p=project(c),col=colors[c.owner],corners=c.keys.map(k=>project(vertices.get(k))),inset=f=>corners.map(v=>point(mix(p,v,f))).join(' ');
  tiles.push(`<g data-cell="${c.id}" opacity="${c.id===view.target?1:.64}"><polygon points="${corners.map(v=>`${v.x},${v.y+12}`).join(' ')}" fill="url(#${uid}-side)" stroke="#587484"/><polygon points="${corners.map(point).join(' ')}" fill="url(#${uid}-metal)" stroke="#b6cfd8" stroke-width="1.2"/><polygon points="${inset(.975)}" fill="url(#${uid}-tile)" stroke="#263e4d" stroke-width="2"/><polygon points="${inset(.947)}" fill="none" stroke="${col}" stroke-opacity="${c.id===view.target?.8:.35}"/></g>`);
  stars.push(`<g ${c.id===view.target?'data-target-star':''}>${starMarkup({uid,type:types[c.owner],player:c.owner,x:p.x,y:p.y,size:c.id===view.target?103:89,mode:starMode})}</g>`);
  shields.push(shieldMarkup(c,scene,uid));labels.push(defenceMarker(p,c.defence,63.36,col));
 }
 const guns=scene.turrets.filter(v=>!effectsOnly||plan.guns.some(g=>g.key===v.key)).map(v=>{const p=project(v),active=plan.guns.some(g=>g.key===v.key)&&view.stage!=='draft';return `<g data-turret="${v.key}" transform="translate(${p.x},${p.y}) scale(.8)">${image('turret-base',-41,-82*555/1280,82)}<g ${active?`data-gun-aim="${v.key}"`:''}><g ${active?`data-gun-recoil="${v.key}"`:''}>${image('turret-head',-72*405/1280,-72*845/1280,72)}${active?`<g data-turret-flash="${v.key}"><ellipse cx="39.5" cy="-13" rx="8" ry="2.5" fill="${colors[v.owner]}"/><ellipse cx="39.5" cy="-6" rx="7" ry="2.5" fill="#effff7"/></g>`:''}</g></g><ellipse cy="2" rx="17" ry="6" fill="none" stroke="${colors[v.owner]}" opacity=".75"/></g>`;}).join('');
 const clipDefs=plan.lanes.map((l,i)=>l.hit?.path?`<clipPath id="${uid}-hit-${i}"><path d="${l.hit.path}"/></clipPath>`:'').join('');
 const battle=plan.lanes.map((l,i)=>`<g data-route="${i}"><path data-course="${i}" d="M${point(l.from)}L${point(mix(l.from,l.to,.85))}" stroke="${colors[view.actor]}" stroke-opacity=".25" stroke-dasharray="3 7" fill="none"/>${[0,1,2].map(j=>`<g data-attacker="${i},${j}">${shipBody('attacker',colors[view.actor])}</g>`).join('')}${view.stage!=='draft'?[0,1].map(j=>`<g data-defender="${i},${j}">${shipBody('interceptor',colors[view.defender])}</g>`).join(''):''}<path data-attack-beam="${i}" stroke="${colors[view.actor]}" stroke-width="1.7" fill="none"/><path data-defence-beam="${i}" stroke="${colors[view.defender]}" stroke-width="1.7" fill="none"/><path data-bomb-trail="${i}" fill="none" stroke="${colors[view.actor]}" stroke-width="1"/><g data-bomb="${i}"><circle r="3" fill="#fff4da"/><circle r="5" fill="none" stroke="${colors[view.actor]}" opacity=".5"/></g><g data-impact="${i}" ${l.hit?.path?`clip-path="url(#${uid}-hit-${i})"`:''}><circle data-impact-ring="${i}" cx="${l.hit?.point.x??0}" cy="${l.hit?.point.y??0}" r="8" fill="${colors[view.defender]}" fill-opacity=".16" stroke="#fff2bd" stroke-width="1.8"/><path d="M${(l.hit?.point.x??0)-8},${l.hit?.point.y??0}h16m-8,-8v16" stroke="#fff8cf" stroke-width="1.3"/></g>${l.hit?.path?`<path data-hit-panel="${i}" d="${l.hit.path}" fill="${colors[view.defender]}" fill-opacity="0"/>`:''}<circle data-ship-hit="${i}" r="7" fill="none" stroke="#fff0c1" stroke-width="1.5"/></g>`).join('');
 const gunBeams=view.stage==='draft'?'':plan.guns.map(g=>`<path data-gun-beam="${g.key}" stroke="${colors[view.defender]}" stroke-width="1.3" fill="none"/>`).join('');
 const fleetLabels=view.role==='attacker'&&view.command?view.command.sources.map((id,i)=>`<g data-fleet-value="${i}" style="color:${colors[view.actor]}">${privateLabel(`F${id} · ${view.numbers.parts.find(p=>p[0]===id)[1]}`)}</g>`).join(''):'';
 const defenceValue=view.role==='defender'?`<g data-defender-value transform="translate(500,373)" style="color:${colors[view.defender]}">${privateLabel(`FLOTĂ · ${view.numbers.defenderAttack}`,86)}</g>`:'';
 const ghostStar=view.previousScene?`<g data-ghost-star>${starMarkup({uid,type:types[view.defender],player:view.defender,x:500,y:325,size:103,mode:starMode})}</g>`:'';
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${focus?'260 155 480 350':'85 15 830 640'}" role="img" aria-label="Luptă: ${view.role}; cifre proprii și apărare publică">${definitions(uid)}${starDefs(uid)}<defs>${clipDefs}</defs>${tiles.join('')}${stars.join('')}${ghostStar}${shields.join('')}${view.previousScene?shieldMarkup(view.previousScene.cells[view.target],view.previousScene,uid,true):''}${guns}<g data-combat>${battle}${gunBeams}</g><g data-labels>${labels.join('')}${fleetLabels}${defenceValue}</g></svg>`;
}
export class CombatView{
 constructor(host,uid){this.host=host;this.uid=uid;this.key='';}
 mount(view,settings){this.view=view;this.plan=combatPlan(view);const key=JSON.stringify([view,settings]);if(key===this.key)return;this.key=key;this.host.innerHTML=sceneMarkup(view,{uid:this.uid,...settings});const all=s=>[...this.host.querySelectorAll(s)];this.nodes={};
  for(const name of ['attacker','defender','course','attack-beam','defence-beam','bomb','bomb-trail','impact','impact-ring','hit-panel','ship-hit','fleet-value','gun-aim','gun-recoil','turret-flash','gun-beam','sun','pulsar','target-star','ghost-star','ghost-shield'])this.nodes[name]=all(`[data-${name}]`);
  this.nodes.shield=all(`[data-shield="${view.target}"]:not([data-ghost-shield])`);
 }
 draw(t,clock=t){const v=this.view,n=this.nodes,f=motionFrame(this.plan,t,clock,v.stage,v.result),opacity=(nodes,value)=>nodes.forEach(el=>el.setAttribute('opacity',value));
  opacity(n['target-star'],v.result==='win'?f.end:1);opacity(n['ghost-star'],1-f.end);opacity(n['ghost-shield'],1-f.end);opacity(n.shield,v.result==='win'?.3+.7*f.end:1);
  n.attacker.forEach(el=>{const [i,j]=el.dataset.attacker.split(',').map(Number),l=f.lanes[i],p=l.attackers[j];el.setAttribute('transform',`translate(${point(p)}) rotate(${l.attackAngle}) scale(.68)`);el.setAttribute('opacity',f.shipOpacity);el.querySelector('[data-ship-engine]').setAttribute('opacity',.65+.25*Math.sin(clock*5+i+j));el.querySelector('[data-ship-muzzle]').setAttribute('opacity',f.contact&&j===1&&l.shot<.14?1:0);});
  n.defender.forEach(el=>{const [i,j]=el.dataset.defender.split(',').map(Number),l=f.lanes[i],p=l.defenders[j];el.setAttribute('transform',`translate(${point(p)}) rotate(${l.defenceAngle+(j?.15:-.15)*Math.sin(clock+i)*180/Math.PI}) scale(.66)`);el.setAttribute('opacity',Math.min(1,t/2)*(1-f.end));el.querySelector('[data-ship-engine]').setAttribute('opacity',.65+.25*Math.sin(clock*5+i+j));el.querySelector('[data-ship-muzzle]').setAttribute('opacity',f.contact&&j===1&&(l.shot+.45)%1<.14?1:0);});
  n.course.forEach(el=>el.setAttribute('opacity',f.draft?.8:v.stage==='resolved'?0:.3));
  const drawBeam=(el,a,b,p,visible)=>{const start=mix(a,b,p),end=mix(a,b,Math.min(1,p+.22));el.setAttribute('d',`M${point(start)}L${point(end)}`);el.setAttribute('opacity',visible?.9:0);};
  f.lanes.forEach((l,i)=>{
   drawBeam(n['attack-beam'][i],l.attackers[1],l.defenders[0],l.shot,f.contact);
   drawBeam(n['defence-beam'][i],l.defenders[1],l.attackers[0],(l.shot+.45)%1,f.contact);
   n.bomb[i].setAttribute('transform',`translate(${point(l.bombPoint)})`);n.bomb[i].setAttribute('opacity',f.contact&&!!l.hit&&l.bomb<.8?1:0);
   n['bomb-trail'][i].setAttribute('d',`M${point(l.bombStart)}Q${point(l.control)} ${point(l.bombEnd)}`);n['bomb-trail'][i].setAttribute('opacity',f.contact&&l.hit?.15:0);
   n.impact[i].setAttribute('opacity',l.hit?l.hitStrength:0);n['impact-ring'][i].setAttribute('r',7+l.hitStrength*19);
   const panel=n['hit-panel'].find(el=>Number(el.dataset.hitPanel)===i);if(panel)panel.setAttribute('fill-opacity',l.hitStrength*.27);
   n['ship-hit'][i].setAttribute('cx',l.defenders[0].x);n['ship-hit'][i].setAttribute('cy',l.defenders[0].y);n['ship-hit'][i].setAttribute('opacity',f.contact&&l.shot>.85?(1-l.shot)*5:0);
   const label=n['fleet-value'][i];if(label){const p=f.draft?mix(l.from,l.to,.25):mix(l.from,l.to,.37);label.setAttribute('transform',`translate(${p.x},${p.y+26})`);}
  });
  this.plan.guns.forEach((g,i)=>{const l=f.lanes[i%f.lanes.length];if(!l)return;const a=angle(g,l.attackers[1]),rad=a*Math.PI/180,fire=f.contact&&(clock*.9+i*.2)%1>.68;
   n['gun-aim'].find(el=>el.dataset.gunAim===g.key)?.setAttribute('transform',`rotate(${a})`);n['gun-recoil'].find(el=>el.dataset.gunRecoil===g.key)?.setAttribute('transform',`translate(${fire?-2.4:0},0)`);n['turret-flash'].find(el=>el.dataset.turretFlash===g.key)?.setAttribute('opacity',fire?1:0);
   const beam=n['gun-beam'].find(el=>el.dataset.gunBeam===g.key);if(beam)drawBeam(beam,{x:g.x+.8*(39*Math.cos(rad)+10*Math.sin(rad)),y:g.y+.8*(39*Math.sin(rad)-10*Math.cos(rad))},l.attackers[1],(clock*.9+i*.2)%1,fire);
  });
  n.sun.forEach((el,i)=>el.setAttribute('opacity',.97+.03*Math.sin(clock*.8+i)));n.pulsar.forEach(el=>{el.setAttribute('transform',`rotate(${25+Math.sin(clock*.6)*22})`);el.setAttribute('opacity',.4+.2*Math.sin(clock*.9));});
 }
}
