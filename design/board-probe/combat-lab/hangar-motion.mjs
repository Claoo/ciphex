import {project,combatPlan,motionFrame} from './battle-view.mjs';
import {hangarExit} from './capital-assets.mjs';
import {placements,capitalMap} from './capital-layout.mjs';
const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}),clamp=t=>Math.max(0,Math.min(1,t));
export function curvePoint([a,b,c,d],t){return mix(mix(mix(a,b,t),mix(b,c,t),t),mix(mix(b,c,t),mix(c,d,t),t),t);}
export function hangarPlan(view){
 if(!view.command)return {operation:view.operation,routes:[],combat:null};
 const launch=hangarExit(),combat=view.operation==='defend'?combatPlan(view):null;
 const endpoints=combat?combat.lanes.map(l=>mix(l.to,l.from,.31)):[project(view.scene.cells[view.target])];
 const routes=endpoints.flatMap((end,i)=>[0,1].map(j=>{
  const start={x:launch.x+(j-.5)*16,y:launch.y+(j-.5)*4};
  if(combat){
   // Keep the entire sortie outside the board, including launch and return.
   // A cubic remains in the convex hull of its control points.
   const {p,out}=placements[0],side={x:-out.y,y:out.x};
   const edge=Math.max(...capitalMap.vertices.map(project).map(v=>(v.x-p.x)*out.x+(v.y-p.y)*out.y));
   const offset=(i-(endpoints.length-1)/2)*125+(j-.5)*46;
   const finish={x:p.x+out.x*(edge+65)+side.x*offset,y:p.y+out.y*(edge+65)+side.y*offset};
   return {lane:i,ship:j,points:[start,{x:start.x+out.x*25,y:start.y+out.y*25},{x:finish.x+out.x*48,y:finish.y+out.y*48},finish]};
  }
  const finish={x:end.x+(j-.5)*16,y:end.y+(i%2?18:-20)+(j-.5)*14};
  return {lane:i,ship:j,points:[start,{x:start.x-65,y:start.y+60},{x:finish.x+130,y:finish.y-110},finish]};
 }));
 return {operation:view.operation,routes,combat};
}
export function hangarFrame(plan,t,clock,stage,result){
 const reinforcing=plan.operation==='reinforce',resolved=stage==='resolved',end=resolved?clamp((t-7)/2.5):0;
 const contact=!reinforcing&&stage==='pending'&&t>=3.8;
 const battle=plan.combat?motionFrame(plan.combat,t,clock,stage,result):null;
 return plan.routes.map((r,i)=>{
  let progress=stage==='draft'?0:clamp((t-.35-i*.16)/3.3);
  if(reinforcing&&!resolved)progress=Math.min(.87,progress);
  if(resolved)progress=reinforcing?.87+.13*end:1-end;
  const p=curvePoint(r.points,progress),ahead=curvePoint(r.points,Math.min(1,progress+.01)),behind=curvePoint(r.points,Math.max(0,progress-.01));
  let heading=Math.atan2(ahead.y-behind.y,ahead.x-behind.x)*180/Math.PI;
  const enemy=battle?.lanes[r.lane]?.attackers[r.ship];
  if(contact){p.x+=Math.sin(clock*1.5+i)*4;p.y+=Math.cos(clock*1.2+i)*3;heading=Math.atan2(enemy.y-p.y,enemy.x-p.x)*180/Math.PI;}
  if(resolved&&!reinforcing)heading+=180;
  const visible=stage==='draft'?0:resolved?1-end:clamp((t-.25-i*.16)*4);
  return {...r,p,heading,opacity:visible,contact,enemy,shot:(clock*.85+i*.27)%1,progress};
 });
}
