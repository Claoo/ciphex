import {colors} from '../rules.mjs';
import {CombatView,combatPlan,motionFrame,project,shieldMarkup} from './combat/battle-view.mjs';
import {curvePoint} from './combat/hangar-motion.mjs';
import {shipBody} from './combat/ships.mjs';
const pt=p=>`${p.x},${p.y}`,clamp=t=>Math.max(0,Math.min(1,t));
const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
const angle=(a,b)=>Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;
export function idleFleetMarkup(model){return model.scene.cells.filter(c=>c.owner<model.source.n).map(c=>{const p=project(c);return `<g data-idle-fleet="${c.id}">${[0,1].map(i=>`<g transform="translate(${p.x+50+i*25},${p.y-36+i*15}) rotate(-25) scale(.5)">${shipBody('interceptor',colors[c.owner])}</g>`).join('')}</g>`;}).join('');}
// All counts and timings depend on public routes, never on private strengths.
export function operationPlan(model,move){
 if(!move||![1,2,3].includes(move.kind)||!model.map.cells[move.target]||!(move.seat>=0&&move.seat<model.source.n))return null;
 const actor=move.seat,target=move.target,defender=model.scene.cells[target].owner;
 const sources=(move.sources??[]).filter(id=>id>=0&&id<model.map.cells.length&&model.map.links[target].includes(id));
 const view={scene:model.scene,target,actor,defender,role:'observer',stage:'pending',result:null,command:{sources},numbers:null};
 const combat=move.kind===1?combatPlan(view):null,placement=model.placements.find(p=>p.player===(move.kind===1?defender:actor));
 const routes=[];
 if(move.kind===2)for(const id of sources){const from=project(model.map.cells[id]),to=project(model.map.cells[target]);for(let j=0;j<2;j++){const a={x:from.x,y:from.y-20+j*16},b={x:to.x,y:to.y-20+j*16};routes.push({lane:0,points:[a,mix(a,b,.33),mix(a,b,.67),b]});}}
 if(placement&&(move.kind===3||move.kind===1&&model.source.hangarDefense&&placement.id===target)){
  const {p,out,edge,hangar:h}=placement,side={x:-out.y,y:out.x},start={x:h.x+h.width/2,y:h.y+h.height/2};
  const lanes=move.kind===1?combat.lanes:[null];
  lanes.forEach((lane,i)=>{for(let j=0;j<2;j++){
   const a={x:start.x+side.x*(j-.5)*16,y:start.y+side.y*(j-.5)*16};
   if(lane){const shift=(i-(lanes.length-1)/2)*95+(j-.5)*35,b={x:p.x+out.x*(edge+70)+side.x*shift,y:p.y+out.y*(edge+70)+side.y*shift};
    routes.push({lane:i,external:true,plane:placement,points:[a,{x:a.x+out.x*25,y:a.y+out.y*25},{x:b.x+out.x*40,y:b.y+out.y*40},b]});
   }else{const to=project(model.map.cells[target]),b={x:to.x+(j-.5)*25,y:to.y-20};routes.push({lane:0,points:[a,{x:a.x-out.x*80,y:a.y-out.y*80},{x:b.x+out.x*110,y:b.y+out.y*110},b]});}
  }});
 }
 return {move,view,combat,routes};
}
export class WorldEffects{
 constructor(board){this.board=board;this.active=null;this.raf=null;this.serial=0;}
 attach(){
  const svg=this.board.host?.querySelector('svg');this.svg=svg;if(!svg||this.board.mode!=='board'){this.suspend();this.clear();return;}
  this.engines=[...svg.querySelectorAll('[data-idle-fleet] [data-ship-engine]')];this.suns=[...svg.querySelectorAll('[data-sun]')];this.pulsars=[...svg.querySelectorAll('[data-pulsar]')];
  if(this.active)this.mountActive();this.resume();
 }
 begin(model,move,{pending=false,duration=2800,id=null}={}){
  const plan=operationPlan(model,move);if(!plan||(!pending&&!(move.result&1)))return Promise.resolve();
  if(this.active&&this.active.id===id&&this.active.pending&&!pending){
   const state=this.active;state.pending=false;state.resolveOnly=performance.now()-state.start>=1500;state.start=performance.now();state.duration=state.resolveOnly?Math.min(duration,1100):duration;state.plan.move=move;state.plan.view.result=move.result&2?'win':'loss';return new Promise(resolve=>state.done=resolve);
  }
  this.clear();if(this.board.mode!=='board'||document.hidden||matchMedia('(prefers-reduced-motion:reduce)').matches)return Promise.resolve();
  const state={id:id??`fx-${++this.serial}`,plan,pending,start:performance.now(),duration,resolveOnly:false};
  this.active=state;this.mountActive();this.resume();return pending?Promise.resolve():new Promise(resolve=>state.done=resolve);
 }
 mountActive(){
  const a=this.active,svg=this.svg;if(!a||!svg)return;svg.querySelector('[data-world-action]')?.remove();
  const {plan}=a,uid=`world-motion-${++this.serial}`,host=document.createElement('div');a.uid=uid;
  const layer=document.createElementNS('http://www.w3.org/2000/svg','g');layer.setAttribute('data-world-action',a.id);layer.setAttribute('pointer-events','none');
  a.layer=layer;a.combat=null;
  if(plan.combat){
   const cv=new CombatView(host,uid);cv.mount(plan.view,{types:[0,1,2,3,4,5,6,7,6],effectsOnly:true});
   layer.innerHTML=shieldMarkup(plan.view.scene.cells[plan.view.target],plan.view.scene,uid);
   for(const node of [...host.querySelector('svg').childNodes])layer.append(node);
   layer.querySelectorAll('image[href^="../material-lab/"]').forEach(el=>el.setAttribute('href',el.getAttribute('href').replace('../material-lab/','/presentation/material/')));
   a.combat=cv;
   svg.querySelector(`[data-world-shield="${plan.view.target}"]`)?.setAttribute('visibility','hidden');
   for(const gun of plan.combat.guns)svg.querySelector(`[data-world-turret="${gun.key}"]`)?.setAttribute('visibility','hidden');
  }
  layer.insertAdjacentHTML('beforeend',plan.routes.map((r,i)=>`<g data-logistics-ship="${i}">${shipBody(plan.combat?'interceptor':'attacker',colors[plan.combat?plan.view.defender:plan.view.actor])}</g>${plan.combat?`<path data-hangar-beam="${i}" stroke="${colors[plan.view.defender]}" stroke-width="1.7" fill="none"/>`:''}`).join(''));
  for(const id of [plan.view.target,...plan.view.command.sources])svg.querySelector(`[data-idle-fleet="${id}"]`)?.setAttribute('visibility','hidden');
  svg.append(layer);a.ships=[...layer.querySelectorAll('[data-logistics-ship]')];a.beams=[...layer.querySelectorAll('[data-hangar-beam]')];
 }
 drawActive(now){
  const a=this.active;if(!a?.layer)return;const elapsed=(now-a.start)/1000,p=clamp(elapsed/(a.duration/1000));
  const t=a.pending?Math.min(elapsed*2,6.8):a.resolveOnly?7+2*p:9*p;
  const resolved=!a.pending&&t>=7,end=resolved?(t-7)/2:0,plan=a.plan;
  plan.view.stage=resolved?'resolved':'pending';plan.view.result=!a.pending?(plan.move.result&2?'win':'loss'):null;
  a.combat?.draw(t,now/1000);
  const battle=plan.combat?motionFrame(plan.combat,t,now/1000,plan.view.stage,plan.view.result):null;
  a.ships.forEach((el,i)=>{const route=plan.routes[i];let progress=clamp((t-.35-i*.1)/3.3);
   if(plan.combat)progress=resolved?1-end:progress;else progress=resolved?.87+.13*end:Math.min(.87,progress);
   const pos=curvePoint(route.points,progress),ahead=curvePoint(route.points,Math.min(1,progress+.01)),behind=curvePoint(route.points,Math.max(0,progress-.01));let heading=angle(behind,ahead);
   const contact=!!plan.combat&&!resolved&&t>=3.8,enemy=battle?.lanes[route.lane]?.attackers[i%3];
   if(contact&&enemy)heading=angle(pos,enemy);
   el.setAttribute('transform',`translate(${pt(pos)}) rotate(${heading+(resolved&&plan.combat?180:0)}) scale(.72)`);el.setAttribute('opacity',clamp(t*2)*(1-end));
   el.querySelector('[data-ship-engine]').setAttribute('opacity',.65+.25*Math.sin(now/200+i));
   const shot=(now/1100+i*.27)%1;el.querySelector('[data-ship-muzzle]').setAttribute('opacity',contact&&shot<.13?1:0);
   const beam=a.beams[i];if(beam&&enemy){beam.setAttribute('opacity',contact?1:0);beam.setAttribute('d',`M${pt(mix(pos,enemy,shot))}L${pt(mix(pos,enemy,Math.min(1,shot+.2)))}`);}
  });
  if(!a.pending&&p>=1)this.clear();
 }
 resume(){if(this.raf!=null||!this.svg||this.board.mode!=='board'||document.hidden)return;
  if(matchMedia('(prefers-reduced-motion:reduce)').matches)return;
  const tick=now=>{this.raf=null;if(document.hidden||!this.board.host)return;
   if(now-(this.last??0)>30){this.last=now;if(!this.light){this.engines?.forEach((el,i)=>el.setAttribute('opacity',.6+.2*Math.sin(now/650+i)));this.suns?.forEach((el,i)=>el.setAttribute('opacity',.97+.03*Math.sin(now/1300+i)));this.pulsars?.forEach((el,i)=>el.setAttribute('transform',`rotate(${25+Math.sin(now/1500+i)*22})`));}this.drawActive(now);}
   this.raf=requestAnimationFrame(tick);
  };this.raf=requestAnimationFrame(tick);
 }
 clear(){const a=this.active;this.active=null;a?.layer?.remove();this.svg?.querySelectorAll('[data-world-shield],[data-world-turret],[data-idle-fleet]').forEach(el=>el.removeAttribute('visibility'));a?.done?.();}
 suspend(){if(this.raf!=null)cancelAnimationFrame(this.raf);this.raf=null;}
 destroy(){this.suspend();this.clear();this.svg=null;}
}
