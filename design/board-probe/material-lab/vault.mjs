// Curved shield patches. Geometry only; independent of SVG and image assets.
const lerp=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
const point=p=>`${p.x},${p.y}`;
export function cubicAt(points,t){
 const a=lerp(points[0],points[1],t),b=lerp(points[1],points[2],t),c=lerp(points[2],points[3],t);
 return lerp(lerp(a,b,t),lerp(b,c,t),t);
}
export function ribPath(points){return `M${point(points[0])}C${point(points[1])} ${point(points[2])} ${point(points[3])}`;}
export function defenceMarker(center,defence,height,color,scale=1){return `<g data-defence-value="${defence}" aria-label="Apărare ${defence}" transform="translate(${center.x},${center.y-height-6}) scale(${scale})"><rect x="-22" y="-13" width="44" height="25" rx="8" fill="#07141b" stroke="${color}" stroke-opacity=".65"/><path d="M-15,-7L-9,-9L-3,-7V-1Q-3,4 -9,7Q-15,4 -15,-1Z" fill="none" stroke="${color}" stroke-width="1.3"/><text x="8" y="5" text-anchor="middle" fill="${color}" font-size="16" font-weight="600">${defence}</text></g>`;}
export function makeVault(corners,active,center,height){
 const apex={x:center.x,y:center.y-height};
 const curves=corners.map(p=>[p,{x:p.x,y:p.y-height*.7},
  {x:center.x+(p.x-center.x)*.55,y:center.y+(p.y-center.y)*.55-height},apex]);
 const ribs=active.map(index=>({index,points:curves[index],path:ribPath(curves[index])}));
 const panels=[];
 for(let i=0;i<6;i++){
  const j=(i+1)%6;if(!active.includes(i)||!active.includes(j))continue;
  const a=curves[i],b=curves[j];
  const path=`M${point(a[0])}L${point(b[0])}C${point(b[1])} ${point(b[2])} ${point(apex)}C${point(a[2])} ${point(a[1])} ${point(a[0])}Z`;
  const grid=[];
  for(let n=1;n<9;n++){
   const t=n/9;grid.push(`M${point(cubicAt(a,t))}L${point(cubicAt(b,t))}`);
   grid.push(ribPath(a.map((p,k)=>lerp(p,b[k],t))));
  }
  panels.push({corners:[i,j],path,grid:grid.join(' ')});
 }
 return {apex,ribs,panels};
}
