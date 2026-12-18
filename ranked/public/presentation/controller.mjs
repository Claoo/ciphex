import {deriveScene,fragmentChange} from './geometry.mjs';
import {BoardView} from './board-view.mjs';
import {Timeline} from './timeline.mjs';
import {fragmentMarkup} from './assets.mjs';

export function createPresentation({host,focusHost,fragmentHost,map,names=[],onChange=()=>{}}){
 const clock=new Timeline();
 let mode='board',selected=0,zoom=1,focused=false,vertex=null,snapshot=null,scene=null;
 let raf=null,destroyed=false,battleStart=0,resultStart=-100,fragment=null;
 const media=matchMedia('(prefers-reduced-motion: reduce)');
 let reduced=media.matches;
 const select=id=>{selected=id;vertex=null;refresh();};
 const inspect=key=>{vertex=key;refresh();};
 const board=new BoardView(host,{uid:'main',onSelect:select,onVertex:inspect});
 const focus=new BoardView(focusHost,{uid:'focus',onSelect:select,onVertex:inspect});
 const samples=[];
 function details(){return {mode,selected,zoom,focused,vertex,scene,paused:clock.paused,reduced,
   metrics:{samples:samples.length,drawMs:samples.length?samples.reduce((a,b)=>a+b,0)/samples.length:0}};}
 function refresh(){
  if(!scene||destroyed)return;
  board.mount(scene,{mode,selected,zoom,names,vertex});
  focusHost.closest('[data-focus-panel]').hidden=!focused;
  if(focused)focus.mount(scene,{mode,selected,names,vertex,focus:true});
  else focusHost.replaceChildren();
  draw();schedule();onChange(details());
 }
 function draw(){
  const started=performance.now(),time=clock.time;
  const options={battleStart,resultStart,reduced};
  board.draw(time,options);if(focused)focus.draw(time,options);
  if(fragment){
   const age=time-fragment.start;
   if(age>3.2){fragment=null;fragmentHost.hidden=true;}
   else {
    const progress=Math.min(1,Math.max(0,(age-.45)/1.7)),ease=1-Math.pow(1-progress,3);
    fragmentHost.querySelectorAll('[data-piece]').forEach(el=>{
     const bit=1<<Number(el.dataset.piece);
     if(fragment.gained&bit){el.setAttribute('opacity',Math.min(1,age*3));el.setAttribute('transform',`translate(${(1-ease)*65},${(1-ease)*-14})`);}
    });
    fragmentHost.querySelector('[data-fragment-phase]').textContent=age<.45?'Fragment identificat':progress<1?'Aliniere în locaș':'Piesă integrată';
   }
  }
  samples.push(performance.now()-started);if(samples.length>120)samples.shift();
 }
 function schedule(){
  if(raf!==null){cancelAnimationFrame(raf);raf=null;}
  if(!destroyed&&mode==='board'&&!reduced&&!clock.paused&&!document.hidden){
   raf=requestAnimationFrame(()=>{raf=null;draw();schedule();});
  }
 }
 function visibility(){schedule();}
 document.addEventListener('visibilitychange',visibility);
 function motionChange(e){reduced=e.matches;fragment=null;fragmentHost.hidden=true;refresh();}
 media.addEventListener('change',motionChange);
 return {
  update(next){
   if(destroyed)return;
   const previous=snapshot,contextChanged=previous&&previous.context!==next.context;
   if(contextChanged){focused=false;fragment=null;fragmentHost.hidden=true;fragmentHost.replaceChildren();vertex=null;selected=0;resultStart=-100;}
   if(next.order.phase==='active'&&(previous?.order.phase!=='active'||previous?.order.id!==next.order.id||contextChanged))battleStart=clock.time;
   if(next.result&&next.result!==previous?.result)resultStart=clock.time;
   snapshot=structuredClone(next);scene=deriveScene(map,snapshot);
   if(previous&&!contextChanged&&previous.uMask!==next.uMask){
    const change=fragmentChange(previous.uMask,next.uMask);
    fragment=null;fragmentHost.hidden=true;
    if(change.gained&&mode==='board'&&!reduced){
     fragment={...change,start:clock.time};fragmentHost.hidden=false;
     fragmentHost.innerHTML=`<div class="fragment-art">${fragmentMarkup('discovery',next.uMask)}</div><div><span class="eyebrow">U · SAFE RETREAT</span><h3 data-fragment-phase>Fragment identificat</h3><p>Sloturi actualizate · ${[0,1,2].filter(i=>next.uMask&(1<<i)).length}/3 piese</p></div><button class="icon-button" data-skip aria-label="Închide animația fragmentului">×</button>`;
     fragmentHost.querySelector('[data-skip]').onclick=()=>{fragment=null;fragmentHost.hidden=true;};
    }
   }
   refresh();
  },
  setMode(next){if(!['strategy','board'].includes(next)||mode===next)return;mode=next;fragment=null;fragmentHost.hidden=true;if(mode==='strategy')focused=false;refresh();},
  setZoom(value){zoom=Math.max(.75,Math.min(1.7,value));refresh();},
  select,
  openFocus(){focused=true;refresh();},
  closeFocus(){focused=false;refresh();},
  togglePause(){clock.paused?clock.resume():clock.pause();refresh();},
  setReduced(value){reduced=Boolean(value);fragment=null;fragmentHost.hidden=true;refresh();},
  getState:details,
  destroy(){destroyed=true;if(raf!==null)cancelAnimationFrame(raf);board.destroy();focus.destroy();fragmentHost.replaceChildren();document.removeEventListener('visibilitychange',visibility);media.removeEventListener('change',motionChange);}
 };
}
