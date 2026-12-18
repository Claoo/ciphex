import {fragmentSvg,bitCount} from './fragments.mjs';
const familyInfo={U:['Safe Retreat',3],K:['XKey',6],X:['X',4]};
export class FragmentOverlay{
 constructor(){this.queue=[];this.seen=new Set();this.timer=null;this.current=null;this.serial=0;}
 enqueue(events,{key,speed=1}={}){for(const event of events){const id=`${key}:${event.index??''}:${event.seat??''}:${event.family}:${event.kind??'gain'}:${event.gained}:${event.lost??0}`;if(this.seen.has(id))continue;this.seen.add(id);this.queue.push({...event,duration:Math.max(300,2800/speed),speed});}if(!this.current)this.next();}
 attach(){const host=document.getElementById('fragment-overlay');if(!host)return;host.hidden=!this.current;if(!this.current)return;
  const e=this.current,[name,total]=familyInfo[e.family],reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
  host.classList.toggle('loss-event',e.kind==='loss');
  host.style.setProperty('--insert-time',`${Math.max(.15,1.7/e.speed)}s`);
  host.innerHTML=`<div class="fragment-orbit" aria-hidden="true"></div><button class="fragment-close" aria-label="Dismiss fragment animation">×</button><div class="fragment-art">${fragmentSvg(e.family,e.mask,{uid:`discovery-${++this.serial}`,gained:e.gained,lost:e.lost??0,animate:!reduced})}</div><div class="fragment-caption"><span class="eyebrow">${e.kind==='loss'?'Fragment unavailable':'Collection updated'}</span><strong>${name}</strong><span>${e.family} · ${e.kind==='loss'?`${bitCount(e.before)} → `:''}${bitCount(e.mask)} / ${total} pieces${e.seat==null?'':` · P${e.seat+1}`}</span></div>`;
  host.querySelector('button').onclick=()=>this.next();
 }
 next(){clearTimeout(this.timer);this.current=this.queue.shift()??null;this.attach();if(this.current)this.timer=setTimeout(()=>this.next(),this.current.duration);}
 clear(){clearTimeout(this.timer);this.timer=null;this.queue=[];this.current=null;this.seen.clear();this.attach();}
}
