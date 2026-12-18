import {linkedSystems,colors} from '../rules.mjs';
import {project} from './combat/battle-view.mjs';
export function capitalBoundaries(source,owners,map){
 return Array.from({length:source.n},(_,seat)=>{
  const linked=linkedSystems(source,owners,seat);
  const edges=map.edges.flatMap(edge=>{
   const members=edge.cells.filter(id=>linked.has(id));
   if(members.length!==1)return [];
   const cell=map.cells[members[0]],i=cell.keys.findIndex((key,j)=>edge.ends.includes(key)&&edge.ends.includes(cell.keys[(j+1)%6]));
   return [{...edge,cell:cell.id,from:cell.keys[i],to:cell.keys[(i+1)%6]}];
  });
  return {seat,edges};
 });
}
export function capitalOutlineMarkup(model,owners){
 const vertices=new Map(model.map.vertices.map(v=>[v.key,project(v)]));
 return `<g data-capital-outlines pointer-events="none" fill="none" stroke-linejoin="round">${capitalBoundaries(model.source,owners,model.map).map(({seat,edges})=>{
  // Directed loops keep the territory to their left, including the borders of holes.
  const remaining=new Map(edges.map(e=>[e.from,e])),loops=[];
  while(remaining.size){const first=remaining.values().next().value,points=[];let edge=first;
   do{points.push(vertices.get(edge.from));remaining.delete(edge.from);edge=remaining.get(edge.to);}while(edge&&edge.from!==first.from);
   loops.push(points);
  }
  const d=loops.map(points=>{
   const normals=points.map((p,i)=>{const q=points[(i+1)%points.length],dx=q.x-p.x,dy=q.y-p.y,length=Math.hypot(dx,dy);return {x:-dy/length,y:dx/length};});
   // Inset into the owned territory so adjacent players retain separate colored rims,
   // and the selected cell's white edge remains visible.
   return points.map((p,i)=>{const a=normals[(i+points.length-1)%points.length],b=normals[i],offset=4/(1+a.x*b.x+a.y*b.y);return `${i?'L':'M'}${p.x+(a.x+b.x)*offset},${p.y+(a.y+b.y)*offset}`;}).join('')+'Z';
  }).join('');
  return d?`<path data-capital-outline="${seat}" d="${d}" stroke="${colors[seat]}" stroke-width="5.5" stroke-opacity=".95"/>`:'';
 }).join('')}</g>`;
}
export function disconnectedSystems(map,owners){
 if(!map.linkedSupply)return new Set();
 const linked=Array.from({length:map.n},(_,seat)=>linkedSystems(map,owners,seat));
 return new Set(owners.flatMap((owner,id)=>owner>=0&&owner<map.n&&!linked[owner].has(id)?[id]:[]));
}
export function noLinkMarkers(model,disconnected){return [...disconnected].map(id=>{
 const p=project(model.map.cells[id]);
 return `<g data-no-link="${id}" transform="translate(${p.x},${p.y+88})" role="img" aria-label="${model.labels[id]}: No link to capital"><title>No link to capital · Reinforcement and fragment contribution unavailable</title><rect x="-19" y="-11" width="38" height="22" rx="6" fill="#291e15" stroke="#e7af65" stroke-opacity=".8"/><path d="M-3,-5L-7,-5Q-13,-5 -13,0Q-13,5 -7,5H-3M3,-5H7Q13,-5 13,0Q13,5 7,5H3M-4,2L4,-2M-3,-9L3,9" fill="none" stroke="#f2bf75" stroke-width="1.7" stroke-linecap="round"/></g>`;
}).join('');}
