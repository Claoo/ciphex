import test from 'node:test';
import assert from 'node:assert/strict';
import {zoomAt,wheelZoom,mapCenter} from './overview-camera.mjs';
const bounds=[-300,-100,2000,1100];
test('Wheel zoom keeps the world point under the cursor fixed, also after panning',()=>{
 const center={x:320,y:880},anchor={x:490,y:530};
 const next=zoomAt(bounds,2,center,3.2,anchor);
 for(const axis of ['x','y'])assert.ok(Math.abs((anchor[axis]-center[axis])*2-(anchor[axis]-next.center[axis])*next.zoom)<1e-8);
 const back=zoomAt(bounds,next.zoom,next.center,2,anchor);assert.ok(Math.abs(back.center.x-center.x)<1e-8);assert.ok(Math.abs(back.center.y-center.y)<1e-8);
});
test('Wheel normalizes delta units, clamps zoom, and fit restores the entire map',()=>{
 assert.equal(wheelZoom(2,3,1,600),wheelZoom(2,48,0,600));
 assert.equal(wheelZoom(2,1,2,600),wheelZoom(2,600,0,600));
 assert.equal(wheelZoom(4,-100,0,600),4);assert.equal(wheelZoom(1,100,0,600),1);
 assert.deepEqual(zoomAt(bounds,3,{x:900,y:700},.2,{x:999,y:888}),{zoom:1,center:null});
 assert.deepEqual(zoomAt(bounds,1,null,2).center,mapCenter(bounds));
});
