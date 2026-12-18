import {maps} from '../../../ranked/public/maps.mjs';
import {topology,deriveScene} from '../../../ranked/public/presentation/geometry.mjs';
import {project} from './battle-view.mjs';
import {layout} from '../../../ranked/public/rules.mjs';
// Real Triangulum map. Preserve every neighbor when calculating edge defence.
const source=maps.find(m=>m.name==='Triangulum'),origin=source.cells[source.homes[0]];
export const capitalMap={...topology(source.cells.map(([q,r])=>[q-origin[0],r-origin[1]])),homes:source.homes};
export const target=capitalMap.homes[0];
export const systemLabels=layout(source.n).labels;
export const capitalScene=deriveScene(capitalMap,{owners:source.cells.map((_,id)=>source.homes.includes(id)?source.homes.indexOf(id):3)});
const center=capitalMap.cells.map(project).reduce((a,p)=>({x:a.x+p.x/capitalMap.cells.length,y:a.y+p.y/capitalMap.cells.length}),{x:0,y:0});
export const placements=capitalMap.homes.map((id,player)=>{
 const p=project(capitalMap.cells[id]),dx=p.x-center.x,dy=p.y-center.y,len=Math.hypot(dx,dy),out={x:dx/len,y:dy/len};
 const h={x:p.x+out.x*260,y:p.y+out.y*260};
 return {id,player,p,out,capital:{x:p.x-100,y:p.y-70,width:115,height:115},hangar:{x:h.x-62.5,y:h.y-50,width:125,height:100}};
});
const vertices=capitalMap.vertices.map(project),extents=[...vertices,...placements.flatMap(({hangar:h})=>[{x:h.x,y:h.y},{x:h.x+h.width,y:h.y+h.height}])];
const left=Math.min(...extents.map(p=>p.x))-60,top=Math.min(...extents.map(p=>p.y))-100,right=Math.max(...extents.map(p=>p.x))+60,bottom=Math.max(...extents.map(p=>p.y))+65;
export const mapViewBox=`${left} ${top} ${right-left} ${bottom-top}`;
export const cornerViewBox='285 140 550 350';
