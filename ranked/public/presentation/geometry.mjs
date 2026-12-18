import {dirs, defence} from '../rules.mjs';

const corners = [[0,-2],[1,-1],[1,1],[0,2],[-1,1],[-1,-1]];
export function topology(coordinates) {
  const ids = new Map(coordinates.map((p,i)=>[p.join(','),i]));
  const vertices = new Map(), edges = new Map();
  const cells = coordinates.map(([q,r],id)=>{
    const keys = corners.map(([dx,dy])=>{
      const X=2*q+r+dx, Y=3*r+dy, key=`${X},${Y}`;
      if(!vertices.has(key))vertices.set(key,{key,x:Math.sqrt(3)/2*X,y:Y/2,cells:[]});
      vertices.get(key).cells.push(id);
      return key;
    });
    keys.forEach((key,i)=>{
      const ends=[key,keys[(i+1)%6]].sort(), edgeKey=ends.join('|');
      if(!edges.has(edgeKey))edges.set(edgeKey,{key:edgeKey,ends,cells:[]});
      edges.get(edgeKey).cells.push(id);
    });
    return {id,q,r,x:Math.sqrt(3)*(q+r/2),y:1.5*r,keys};
  });
  const links=coordinates.map(([q,r])=>dirs.map(([dq,dr])=>ids.get(`${q+dq},${r+dr}`)??-1));
  return {cells,links,vertices:[...vertices.values()],edges:[...edges.values()]};
}

export function deriveScene(map, snapshot) {
  if(snapshot.owners.length!==map.cells.length)throw Error('Owner count differs from map');
  const turrets=map.vertices.filter(v=>v.cells.every(id=>snapshot.owners[id]===snapshot.owners[v.cells[0]]))
    .map(v=>({...v,id:`turret@${v.key}`,assetId:'asset:turret',owner:snapshot.owners[v.cells[0]]}));
  const cells=map.cells.map(c=>({...c,owner:snapshot.owners[c.id],defence:defence(map,snapshot.owners,c.id),
    nodes:turrets.filter(v=>v.cells.includes(c.id)).map(v=>v.id)}));
  return {cells,turrets,boundaries:map.edges.filter(e=>e.cells.length===1),map,snapshot};
}

export function projection(mode) {
  const scale=117, squeeze=mode==='board'?.66:1;
  return ({x,y},height=0)=>({x:500+x*scale,y:350+y*scale*squeeze-height});
}

export function fragmentChange(before,after,width=3) {
  const mask=(1<<width)-1;
  return {gained:(~before&after)&mask,lost:(before&~after)&mask};
}
