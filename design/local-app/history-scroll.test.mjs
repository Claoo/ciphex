import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Exercise the real legacy render function: replacing root.innerHTML recreates
// the history list at scrollTop=0, as in the browser regression.
const source=readFileSync(new URL('../../ranked/public/game.mjs',import.meta.url),'utf8');
const render=source.slice(source.indexOf('function render(){'),source.indexOf("window.addEventListener('ciphex:intent'"));
for(const complete of [false,true])test(`Legacy ${complete?'replay':'live history'} retains scroll and keyboard focus after render`,()=>{
 let list,focusOptions;
 const key='hist:jump:41',oldButton={getAttribute:()=>key};
 list={scrollTop:840,scrollLeft:0,contains:el=>el===oldButton};
 const newButton={getAttribute:()=>key,focus:opts=>focusOptions=opts};
 const root={querySelector:s=>s==='.tactical-log'?list:null,
  set innerHTML(_){list={scrollTop:0,scrollLeft:0,querySelectorAll:()=>[newButton]};},append(){}};
 const ctx={root,document:{activeElement:oldButton},mapDrag:null,g:{complete,frames:[{}],seat:0,stage:'input'},m:{},screen:'game',
  $:()=>null,txOpen:false,presentationHost:{remove(){}},rankedView:{suspend(){}},home:()=>'',resultsScreen:()=>'',gameScreen:()=>'',clocks(){},restoreMapScroll(){},fx:{syncOrder(){}},
  replayState:{index:0,position:0,speed:1,playing:false,filters:{}},inspectStep:-1,as:0,sel:0,projectReplay:()=>({}),
  window:{dispatchEvent(){}},CustomEvent:class {constructor(type,options){this.type=type;this.detail=options.detail;}}};
 vm.runInNewContext(render+'\nrender();',ctx);
 assert.equal(list.scrollTop,840);assert.equal(list.scrollLeft,0);assert.equal(focusOptions?.preventScroll,true);
});
