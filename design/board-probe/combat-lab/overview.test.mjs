import test from 'node:test';
import assert from 'node:assert/strict';
import {overviewModel} from './overview-model.mjs';
import {project} from './battle-view.mjs';
import {defence} from '../../../ranked/public/rules.mjs';
test('Both overview maps preserve all real systems, homes and defence calculations',()=>{
 for(const [n,count] of [[2,25],[8,97]]){const m=overviewModel(n);assert.equal(m.map.cells.length,count);assert.deepEqual(m.map.homes,m.source.homes);assert.equal(m.placements.length,n);
  for(const c of m.scene.cells)assert.equal(c.defence,defence(m.map,m.scene.snapshot.owners,c.id));
  m.map.homes.forEach((id,player)=>assert.equal(m.scene.cells[id].owner,player));
 }
});
test('Every hangar and exterior guard position clears the complete real board',()=>{
 for(const n of [2,8])for(const entry of overviewModel(n).placements){const {p,out,edge,hangar:h}=entry,dot=v=>(v.x-p.x)*out.x+(v.y-p.y)*out.y;
  for(const v of [{x:h.x,y:h.y},{x:h.x+h.width,y:h.y},{x:h.x,y:h.y+h.height},{x:h.x+h.width,y:h.y+h.height}])assert.ok(dot(v)>=edge+40);
  for(const sign of [-1,1]){const v={x:p.x+out.x*(edge+65)-out.y*sign*78,y:p.y+out.y*(edge+65)+out.x*sign*78};assert.ok(dot(v)>edge+60);}
  const m=overviewModel(n);assert.ok(Math.max(...m.map.vertices.map(project).map(dot))<=edge+.001);
 }
});
