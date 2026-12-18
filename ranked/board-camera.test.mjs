import test from 'node:test';
import assert from 'node:assert/strict';
import {LocalBoard,graphicModel} from './public/presentation/board.mjs';
import {boardFor} from './public/openings.mjs';
import {selectMode} from './public/profiles.mjs';

test('97-system focus keeps a positive viewport for pre-start, equal-start, midpoint and end RAF timestamps',()=>{
 const keys=['performance','document','requestAnimationFrame','cancelAnimationFrame','matchMedia'];
 const saved=new Map(keys.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 const callbacks=new Map(),boxes=[];let serial=0;
 try{
  const globals={performance:{now:()=>1000},document:{querySelector:()=>({replaceChildren(){}})},matchMedia:()=>({matches:false}),
   requestAnimationFrame:fn=>{callbacks.set(++serial,fn);return serial;},cancelAnimationFrame:id=>callbacks.delete(id)};
  for(const [key,value]of Object.entries(globals))Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
  const source=boardFor({version:9,humans:8,npcs:0,seed:42,...selectMode(8,'campaign')}),board=new LocalBoard(()=>{});
  assert.equal(source.cells.length,97);board.source=source;board.model=graphicModel(source,source.initial);board.selected=source.homes[0];
  board.host={querySelector:()=>({setAttribute:(name,value)=>{assert.equal(name,'viewBox');boxes.push(value.split(' ').map(Number));}})};
  const frame=at=>{const [id,fn]=callbacks.entries().next().value;callbacks.delete(id);fn(at);const box=boxes.at(-1);assert(box.every(Number.isFinite));assert(box[2]>0&&box[3]>0,'Focus generated a non-positive SVG viewBox');assert(board.zoom>=1&&board.zoom<=3.5);};
  board.focus();frame(900);assert.equal(board.zoom,1);frame(1000);assert.equal(board.zoom,1);
  frame(1140);assert(board.zoom>1&&board.zoom<3.5);frame(1280);assert.equal(board.zoom,3.5);assert.equal(callbacks.size,0);
  board.fit();board.focus();frame(2000);assert.equal(board.zoom,3.5);assert.equal(callbacks.size,0);
  board.scale(2.75);assert.equal(board.zoom,2.75);board.fit();assert.equal(board.zoom,1);assert(boxes.every(box=>box[2]>0&&box[3]>0));
 }finally{for(const key of keys){const descriptor=saved.get(key);if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}}
});
