import {topology,deriveScene} from './geometry.mjs';
import {overviewMarkup} from './combat/overview-view.mjs';
import {project} from './combat/battle-view.mjs';
import {mapCenter,zoomAt,wheelZoom} from './combat/overview-camera.mjs';
import {WorldEffects,idleFleetMarkup} from './world-effects.mjs';
import {disconnectedSystems,noLinkMarkers,capitalOutlineMarkup} from './link-status.mjs';
import {activityMarkup} from './turn-recap.mjs';
export function graphicModel(source,owners){
 const map={...topology(source.cells),homes:source.homes,n:source.n},scene=deriveScene(map,{owners:owners.map(v=>v===source.n?8:v)}),vertices=map.vertices.map(project);
 const center=map.cells.map(project).reduce((a,p)=>({x:a.x+p.x/map.cells.length,y:a.y+p.y/map.cells.length}),{x:0,y:0});
 const placements=map.homes.flatMap((id,player)=>{if(owners[id]!==player)return [];const p=project(map.cells[id]),length=Math.hypot(p.x-center.x,p.y-center.y),out={x:(p.x-center.x)/length,y:(p.y-center.y)/length},edge=Math.max(...vertices.map(v=>(v.x-p.x)*out.x+(v.y-p.y)*out.y));
  const radius=Math.max(260,edge+Math.abs(out.x)*62.5+Math.abs(out.y)*50+45),h={x:p.x+out.x*radius,y:p.y+out.y*radius};
  return [{id,player,p,out,edge,capital:{x:p.x-100,y:p.y-70,width:115,height:115},hangar:{x:h.x-62.5,y:h.y-50,width:125,height:100}}];});
 const ext=[...vertices,...placements.flatMap(({hangar:h})=>[{x:h.x-30,y:h.y-50},{x:h.x+h.width+30,y:h.y+h.height+50}])];
 const x=Math.min(...ext.map(v=>v.x))-40,y=Math.min(...ext.map(v=>v.y))-85,right=Math.max(...ext.map(v=>v.x))+40,bottom=Math.max(...ext.map(v=>v.y))+45;
 return {source,map,scene,placements,labels:source.labels,bounds:[x,y,right-x,bottom-y],selected:source.homes[0]};
}
export class LocalBoard{
 constructor(onSelect){this.onSelect=onSelect;this.zoom=1;this.center=null;this.selected=null;this.mode='board';this.starMode='natural';this.filters={names:true,units:true,defence:true,fragments:true};this.raf=null;this.drag=null;this.fx=new WorldEffects(this);}
 mount(host){this.host=host;host.onwheel=e=>{if(e.ctrlKey||!e.deltaY||!this.model)return;this.onInteraction?.();const svg=host.querySelector('svg'),m=svg?.getScreenCTM();if(!m)return;e.preventDefault();this.scale(wheelZoom(this.zoom,e.deltaY,e.deltaMode,host.clientHeight),new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse()));};
  host.onpointerdown=e=>{this.moved=false;if(e.button!==0)return;this.onInteraction?.();if(this.zoom===1)return;this.stop();const rect=host.getBoundingClientRect(),b=this.model.bounds;this.drag={id:e.pointerId,x:e.clientX,y:e.clientY,center:this.center??mapCenter(b),scale:Math.max(b[2]/this.zoom/rect.width,b[3]/this.zoom/rect.height)};};
  host.onpointermove=e=>{const d=this.drag;if(!d)return;const dx=e.clientX-d.x,dy=e.clientY-d.y;if(Math.hypot(dx,dy)>5){this.moved=true;host.setPointerCapture(e.pointerId);this.center={x:d.center.x-dx*d.scale,y:d.center.y-dy*d.scale};this.viewport();}};
  host.onpointerup=host.onpointercancel=()=>{this.drag=null;};host.onclick=e=>{if(this.moved){this.moved=false;return;}const cell=e.target.closest('[data-system]');if(cell){this.selected=Number(cell.dataset.system);this.onSelect(this.selected);this.focus();}};
  host.onkeydown=e=>{const cell=e.target.closest('[data-system]');if(cell&&['Enter',' '].includes(e.key)){e.preventDefault();this.onInteraction?.();this.selected=Number(cell.dataset.system);this.onSelect(this.selected);this.focus();host.querySelector(`[data-system="${this.selected}"]`)?.focus({preventScroll:true});}};
 }
 update(source,view){this.source=source;this.view=view;this.model=graphicModel(source,view.owners);if(this.selected==null||this.selected>=source.cells.length)this.selected=source.homes[0];this.draw();}
 draw(){if(!this.host||!this.model)return;let markup=overviewMarkup(this.model,{selected:this.selected,mode:this.mode,starMode:this.starMode,uid:'local-board',detail:true}).replaceAll('href="../material-lab/','href="/presentation/material/').replaceAll('capitală','capital').replaceAll('Neutru','Neutral').replaceAll('Jucător','Player').replaceAll('scut','shield').replaceAll('Apărare','Defence').replaceAll('Harta','Map').replaceAll('jucători','players');this.host.innerHTML=markup;
  const svg=this.host.querySelector('svg'),disconnected=disconnectedSystems(this.source,this.view.owners);
  [...svg.querySelectorAll('[data-system]')].at(-1)?.insertAdjacentHTML('afterend',capitalOutlineMarkup(this.model,this.view.owners));
  if(this.activity)svg.querySelector('[data-capital-outlines]').insertAdjacentHTML('afterend',activityMarkup(this.model,this.activity));
  if(!this.filters.names)svg.querySelectorAll('.map-id').forEach(el=>el.remove());if(!this.filters.defence)svg.querySelectorAll('[data-defence-value]').forEach(el=>el.remove());
  const values=this.model.map.cells.map(c=>{const p=project(c),v=this.view.units?.[c.id],f=this.view.fragments?.[c.id];let text='';if(this.filters.units&&v!=null)text+=`<g data-fleet-value="${v}" aria-label="Fleet ${v}" transform="translate(${p.x+74},${p.y+13})"><rect x="-37" y="-18" width="74" height="35" rx="7" fill="#07151e" fill-opacity=".9" stroke="#7fa79c" stroke-opacity=".45"/><text x="-21" y="9" font-size="28" fill="#a2e8d2" text-anchor="middle">◈</text><text x="13" y="9" font-size="26" font-weight="600" fill="#e2fff0" text-anchor="middle">${v}</text></g>`;if(this.filters.fragments&&f!=null&&f>0){const tags=[f&63?'K':'',(f>>6)&15?'X':'',(f>>10)&7?'U':''].filter(Boolean).join(' ');text+=`<text x="${p.x-60}" y="${p.y+5}" font-size="17" fill="${disconnected.has(c.id)?'#c99960':'#c7bbf0'}" text-anchor="middle" ${disconnected.has(c.id)?'text-decoration="line-through"':''}>${tags}</text>`;}return text;}).join('');
  svg.insertAdjacentHTML('beforeend',`${this.mode==='board'?`<g pointer-events="none">${idleFleetMarkup(this.model)}</g>`:''}<g pointer-events="none">${values}${noLinkMarkers(this.model,disconnected)}</g>`);this.viewport();this.fx.attach();
 }
 preview(parts,target){const svg=this.host?.querySelector('svg');svg?.querySelector('[data-draft]')?.remove();if(!svg||!parts?.length||target==null)return;const t=project(this.model.map.cells[target]);
  const routes=parts.filter(([id])=>id!==255).map(([id,value])=>{const p=project(this.model.map.cells[id]);return `<path d="M${p.x},${p.y}L${t.x},${t.y}" stroke="#d5ffe8" stroke-width="2" stroke-dasharray="5 8"/><text x="${p.x}" y="${p.y-25}" fill="#ddfff1" font-size="20" text-anchor="middle">+${value}</text>`;}).join('');
  // The command panel owns the total. Keep the fleet routes unobstructed.
  svg.insertAdjacentHTML('beforeend',`<g data-draft pointer-events="none">${routes}</g>`);
 }
 viewport(){if(!this.host||!this.model)return;const [x,y,w,h]=this.model.bounds,p=this.center??mapCenter(this.model.bounds);this.host.querySelector('svg')?.setAttribute('viewBox',`${p.x-w/this.zoom/2} ${p.y-h/this.zoom/2} ${w/this.zoom} ${h/this.zoom}`);document.querySelector('[data-zoom-label]')?.replaceChildren(`${Math.round(this.zoom*100)}%`);}
 stop(){if(this.raf!=null)cancelAnimationFrame(this.raf);this.raf=null;}
 scale(next,anchor){this.stop();({zoom:this.zoom,center:this.center}=zoomAt(this.model.bounds,this.zoom,this.center,next,anchor));this.viewport();}
 fit(){this.stop();this.zoom=1;this.center=null;this.viewport();}
 focus(){if(this.selected==null)return;this.stop();const from=this.center??mapCenter(this.model.bounds),to=project(this.model.map.cells[this.selected]),a=this.zoom,b=Math.max(a,this.source.n>=6?3.5:2.2);if(matchMedia('(prefers-reduced-motion:reduce)').matches){this.center=to;this.zoom=b;this.viewport();return;}const start=performance.now();const tick=now=>{const t=Math.max(0,Math.min(1,(now-start)/280)),ease=1-(1-t)**3;this.center={x:from.x+(to.x-from.x)*ease,y:from.y+(to.y-from.y)*ease};this.zoom=a+(b-a)*ease;this.viewport();this.raf=t<1?requestAnimationFrame(tick):null;};this.raf=requestAnimationFrame(tick);}
 play(move,beforeView,options={}){return this.fx.begin(graphicModel(this.source,beforeView.owners),move,options);}
 showActivity(events){this.clearActivity();this.activity=events;this.activityCamera={zoom:this.zoom,center:this.center?{...this.center}:null};this.fit();this.draw();}
 clearActivity(restore=true){this.activity=null;this.host?.querySelector('[data-turn-highlights]')?.remove();if(this.activityCamera&&restore){this.zoom=this.activityCamera.zoom;this.center=this.activityCamera.center;this.viewport();}this.activityCamera=null;}
 destroy(){this.clearActivity();this.fx.destroy();this.stop();this.drag=null;this.host=null;}
}
