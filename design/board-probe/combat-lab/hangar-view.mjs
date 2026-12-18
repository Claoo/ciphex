import {CombatView,sceneMarkup,project} from './battle-view.mjs';
import {hangarPlan,hangarFrame} from './hangar-motion.mjs';
import {capitalStructures,hangarExit} from './capital-assets.mjs';
import {shipBody} from './ships.mjs';
import {colors} from '../../../ranked/public/rules.mjs';
import {systemLabels} from './capital-layout.mjs';
const pt=p=>`${p.x},${p.y}`,mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
const badge=(x,y,text,width=88)=>`<g transform="translate(${x},${y})"><rect x="${-width/2}" y="-12" width="${width}" height="24" rx="6" fill="#07141b" stroke="#57867a"/><text text-anchor="middle" y="4" font-size="11" fill="#c6f7e6">${text}</text></g>`;
export const hangarViewBox='150 100 700 480';
export function hangarOverlay(view,plan=hangarPlan(view)){
 const color=colors[0],reinforce=view.operation==='reinforce',exit=hangarExit();
 const routes=plan.routes.map((r,i)=>`<path data-hangar-route="${i}" d="M${pt(r.points[0])}C${pt(r.points[1])} ${pt(r.points[2])} ${pt(r.points[3])}" fill="none" stroke="${color}" stroke-width=".9" stroke-dasharray="3 7" opacity=".23"/><g data-hangar-ship="${i}">${shipBody(reinforce?'attacker':'interceptor',color)}</g>${reinforce?'':`<path data-hangar-fire="${i}" stroke="${color}" stroke-width="1.7" fill="none"/>`}`).join('');
 const launch=plan.routes.length?`<g data-hangar-launch><ellipse cx="${exit.x}" cy="${exit.y-3}" rx="17" ry="4" fill="${color}" fill-opacity=".2" stroke="${color}" stroke-width=".8"/></g>`:'';
 let privateLabels='';
 if(view.perspective==='owner'){
  const n=view.numbers,reserve=reinforce&&view.stage==='resolved'?n.reserveAfter:n.reserve;
  privateLabels+=badge(exit.x+10,exit.y+85,`R · ${reserve}`,68);
  if(reinforce){const to=project(view.scene.cells[view.target]);privateLabels+=badge(to.x,to.y+50,view.stage==='resolved'?`${n.after} / 10`:`${n.before} + ${n.amount} / 10`);if(view.command)privateLabels+=`<g data-hangar-amount>${badge(0,0,`+${n.amount}`,44)}</g>`;}
 }
 return `<g data-hangar-motion>${routes}${launch}</g><g data-hangar-private>${privateLabels}</g>`;
}
export class HangarRenderer{
 constructor(host,uid){this.host=host;this.uid=uid;this.combat=new CombatView(host,uid);}
 mount(view){this.view=view;this.plan=hangarPlan(view);const settings={types:[0,1,2,6,4,5,6,7],focus:false};
  if(view.operation==='defend'){
   // Remount because this wrapper adds scene nodes after the shared renderer.
   this.combat.key='';this.combat.mount(view,settings);
  }else this.host.innerHTML=sceneMarkup({...view,role:'observer',stage:'draft',command:null,numbers:null},{uid:this.uid,...settings});
  const svg=this.host.querySelector('svg');svg.setAttribute('viewBox',hangarViewBox);svg.setAttribute('aria-label',view.operation==='defend'?'Apărarea capitalei cu ieșire din hangarul exterior':'Reinforcement din hangarul exterior spre sistem conectat');
  svg.querySelector('[data-target-star]').insertAdjacentHTML('beforebegin',capitalStructures());
  svg.querySelector('[data-labels]').insertAdjacentHTML('beforebegin',hangarOverlay(view,this.plan));
   const local=svg.querySelector('[data-defender-value]');if(local){local.setAttribute('transform','translate(500,385)');local.querySelector('text').textContent=`◈ ${view.numbers.defenderAttack}`;}
   svg.querySelectorAll('[data-external-hangar] text').forEach(el=>el.textContent='H');
   svg.insertAdjacentHTML('beforeend',`<g data-system-names>${view.scene.cells.map(c=>{const p=project(c);return `<text x="${p.x}" y="${p.y+35}" fill="#bdced3" text-anchor="middle" font-size="9">${systemLabels[c.id]}</text>`;}).join('')}</g>`);
  this.ships=[...svg.querySelectorAll('[data-hangar-ship]')];this.beams=[...svg.querySelectorAll('[data-hangar-fire]')];this.launch=svg.querySelector('[data-hangar-launch]');this.amount=svg.querySelector('[data-hangar-amount]');
 }
 draw(t,clock){const v=this.view;if(v.operation==='defend')this.combat.draw(t,clock);const frames=hangarFrame(this.plan,t,clock,v.stage,v.result);
  this.ships.forEach((el,i)=>{const f=frames[i];el.setAttribute('transform',`translate(${pt(f.p)}) rotate(${f.heading}) scale(.72)`);el.setAttribute('opacity',f.opacity);el.querySelector('[data-ship-engine]').setAttribute('opacity',.65+.25*Math.sin(clock*5+i));el.querySelector('[data-ship-muzzle]').setAttribute('opacity',f.contact&&f.shot<.13?1:0);
   const beam=this.beams[i];if(beam){beam.setAttribute('opacity',f.contact?1:0);if(f.enemy){const a=mix(f.p,f.enemy,f.shot),b=mix(f.p,f.enemy,Math.min(1,f.shot+.2));beam.setAttribute('d',`M${pt(a)}L${pt(b)}`);}}
  });
  this.launch?.setAttribute('opacity',v.stage==='draft'?.2:v.stage==='resolved'?.15:.5+.25*Math.sin(clock*2));
  if(this.amount&&frames[0]){this.amount.setAttribute('transform',`translate(${frames[0].p.x},${frames[0].p.y-24})`);this.amount.setAttribute('opacity',v.stage==='resolved'?0:1);}
 }
}
