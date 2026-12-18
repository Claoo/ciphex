import test from 'node:test';
import assert from 'node:assert/strict';
import {maps} from '../../../ranked/public/maps.mjs';
import {project} from './battle-view.mjs';
import {capitalMap,placements,capitalScene} from './capital-layout.mjs';
test('Capitals use real homes and complete boundary topology',()=>{
 const source=maps.find(m=>m.name==='Triangulum');assert.deepEqual(capitalMap.homes,source.homes);assert.equal(capitalMap.cells.length,source.cells.length);
 for(const {id} of placements){assert.equal(capitalMap.links[id].filter(i=>i>=0).length,2);assert.equal(capitalScene.cells[id].defence,3);}
});
test('Hangar rectangles are fully beyond the board boundary in their outward direction',()=>{
 for(const {p,out,hangar:h} of placements){
  const dot=v=>(v.x-p.x)*out.x+(v.y-p.y)*out.y;
  const boardLimit=Math.max(...capitalMap.vertices.map(project).map(dot));
  const hangarLimit=Math.min(...[{x:h.x,y:h.y},{x:h.x+h.width,y:h.y},{x:h.x,y:h.y+h.height},{x:h.x+h.width,y:h.y+h.height}].map(dot));
  assert.ok(hangarLimit>boardLimit+10,'Hangar must be outside all hexes with a visible gap');
 }
});
