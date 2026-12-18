import {sceneMarkup,project} from './battle-view.mjs';
import {shipBody} from './ships.mjs';
import {colors} from '../../../ranked/public/rules.mjs';
const clamp=n=>Math.min(1,Math.max(0,n));
export function supplyPlan(view){
 if(!view.command)return [];
 const center=project(view.scene.cells[view.target]);
 return view.command.sources.map(id=>{const from=id===255?{x:center.x,y:75}:project(view.scene.cells[id]);
  const a=Math.atan2(center.y-from.y,center.x-from.x),stop={x:center.x-Math.cos(a)*44,y:center.y-Math.sin(a)*44};
  return {id,from,to:stop,angle:a*180/Math.PI};});
}
export function supplyMotion(plan,t,stage){
 const p=stage==='draft'?.12:stage==='pending'?Math.min(.8,t/4):.8+.2*clamp(t/1.5);
 return plan.map(l=>({...l,ships:[-1,1].map(side=>({x:l.from.x+(l.to.x-l.from.x)*p-Math.sin(l.angle*Math.PI/180)*side*9,y:l.from.y+(l.to.y-l.from.y)*p+Math.cos(l.angle*Math.PI/180)*side*9})),opacity:stage==='draft'?.55:stage==='resolved'?1-clamp(t/1.5):1}));
}
const label=(x,y,text)=>`<g transform="translate(${x},${y})"><rect x="-38" y="-12" width="76" height="23" rx="6" fill="#07141b" stroke="#45685f"/><text text-anchor="middle" y="4" font-size="11" fill="#b9f1dc">${text}</text></g>`;
export function supplyMarkup(view,{uid='supply',focus=false}={}){
 // Reuse public board, shields, stars and unique turrets; no combat command.
 const base=sceneMarkup({...view,role:'observer',stage:'draft',command:null,numbers:null},{uid,types:[0,1,2,3,4,5,6,7],focus});
 const plan=supplyPlan(view),col=colors[view.actor];
 const routes=plan.map((l,i)=>`<g data-supply-lane="${i}"><path d="M${l.from.x},${l.from.y}L${l.to.x},${l.to.y}" fill="none" stroke="${col}" stroke-width="1.3" stroke-dasharray="3 7" opacity=".55"/>${[0,1].map(j=>`<g data-supply-ship="${i},${j}">${shipBody('attacker',col)}</g>`).join('')}<ellipse data-dock="${i}" cx="${l.to.x}" cy="${l.to.y}" rx="12" ry="6" fill="none" stroke="${col}" stroke-width="1.5" opacity=".4"/></g>`).join('');
 const reserve=plan.some(l=>l.id===255)?`<g data-reserve-gate><ellipse cx="500" cy="75" rx="32" ry="10" fill="#142e38" stroke="${col}"/><path d="M482 75h36m-18-6v12" stroke="${col}"/><text x="500" y="52" fill="${col}" text-anchor="middle" font-size="11">REZERVĂ</text></g>`:'';
 const values=view.numbers?plan.map(l=>{const n=view.numbers.parts.find(([id])=>id===l.id)?.[1];return label(l.from.x+(l.to.x-l.from.x)*.36,l.from.y+(l.to.y-l.from.y)*.36+25,`${l.id===255?'R':'F'+l.id} · +${n}`);}).join('')+label(500,373,view.stage==='resolved'?`${view.numbers.after} / 10`:`${view.numbers.before} + ${view.numbers.total}`):'';
 return base.replace('Luptă: observer; cifre proprii și apărare publică',`Aprovizionare: ${view.role==='owner'?'autorul ordinului':'ceilalți jucători'}`).replace('</svg>',`<g data-supply-motion>${routes}${reserve}</g><g data-supply-numbers>${values}</g></svg>`);
}
export class SupplyRenderer{
 constructor(host,uid){this.host=host;this.uid=uid;}
 mount(view,focus=false){this.view=view;this.plan=supplyPlan(view);this.host.innerHTML=supplyMarkup(view,{uid:this.uid,focus});this.ships=[...this.host.querySelectorAll('[data-supply-ship]')];this.docks=[...this.host.querySelectorAll('[data-dock]')];}
 draw(t,clock){const frame=supplyMotion(this.plan,t,this.view.stage);this.ships.forEach(el=>{const [i,j]=el.dataset.supplyShip.split(',').map(Number),l=frame[i],p=l.ships[j];el.setAttribute('transform',`translate(${p.x},${p.y}) rotate(${l.angle}) scale(.72)`);el.setAttribute('opacity',l.opacity);el.querySelector('[data-ship-engine]').setAttribute('opacity',.65+.25*Math.sin(clock*4+i+j));});this.docks.forEach(el=>{el.setAttribute('opacity',this.view.stage==='draft'?.25:.45+.2*Math.sin(clock*2));});}
}
