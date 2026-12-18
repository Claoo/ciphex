import {maps} from '../../../ranked/public/maps.mjs';
import {layout} from '../../../ranked/public/rules.mjs';
import {topology,deriveScene} from '../../../ranked/public/presentation/geometry.mjs';
import {project} from './battle-view.mjs';
export const types=[0,1,2,3,4,5,6,7];
export function overviewModel(n){
 const source=maps.find(m=>m.n===n);if(![2,8].includes(n))throw Error('Unsupported preview map');
 const map={...topology(source.cells),homes:source.homes,n},labels=layout(n).labels;
 const distances=map.homes.map(home=>{const d=Array(map.cells.length).fill(Infinity),queue=[home];d[home]=0;for(const id of queue)for(const next of map.links[id])if(next>=0&&d[next]===Infinity){d[next]=d[id]+1;queue.push(next);}return d;});
 // Synthetic public territory only: not a real match or an omniscient replay.
 const owners=map.cells.map((c,id)=>{const near=distances.map(d=>d[id]),best=Math.min(...near);return best<=(n===2?2:1)&&near.filter(d=>d===best).length===1?near.indexOf(best):8;});
 map.homes.forEach((id,player)=>owners[id]=player);
 const scene=deriveScene(map,{owners}),vertices=map.vertices.map(project);
 const center=map.cells.map(project).reduce((a,p)=>({x:a.x+p.x/map.cells.length,y:a.y+p.y/map.cells.length}),{x:0,y:0});
 const placements=map.homes.map((id,player)=>{
  const p=project(map.cells[id]),length=Math.hypot(p.x-center.x,p.y-center.y),out={x:(p.x-center.x)/length,y:(p.y-center.y)/length};
  const edge=Math.max(...vertices.map(v=>(v.x-p.x)*out.x+(v.y-p.y)*out.y));
  const radius=Math.max(260,edge+Math.abs(out.x)*62.5+Math.abs(out.y)*50+45),h={x:p.x+out.x*radius,y:p.y+out.y*radius};
  return {id,player,p,out,edge,capital:{x:p.x-100,y:p.y-70,width:115,height:115},hangar:{x:h.x-62.5,y:h.y-50,width:125,height:100}};
 });
 const points=[...vertices,...placements.flatMap(({hangar:h})=>[{x:h.x-30,y:h.y-50},{x:h.x+h.width+30,y:h.y+h.height+50}])];
 const x=Math.min(...points.map(p=>p.x))-40,y=Math.min(...points.map(p=>p.y))-85,right=Math.max(...points.map(p=>p.x))+40,bottom=Math.max(...points.map(p=>p.y))+45;
 return {source,map,scene,labels,placements,bounds:[x,y,right-x,bottom-y],selected:source.homes[0]};
}
