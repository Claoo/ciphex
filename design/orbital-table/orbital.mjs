// Reusable visual layer. It consumes public geometry + an authorised view only.
import {defence,borderSides,colors} from '../../ranked/public/rules.mjs';
export const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const point=([q,r])=>({x:Math.sqrt(3)*32*(q+r/2),y:48*r});
export const hex=(r=30,cy=0)=>Array.from({length:6},(_,i)=>`${Math.sin(i*Math.PI/3)*r},${-Math.cos(i*Math.PI/3)*r+cy}`).join(' ');
export const visualDefs=(id='o')=>`<defs>
 <radialGradient id="${id}-star"><stop stop-color="#fffbe8"/><stop offset=".3" stop-color="#ffe4a3"/><stop offset=".65" stop-color="#edb566"/><stop offset="1" stop-color="#bd7242"/></radialGradient>
 <radialGradient id="${id}-planet" cx="30%" cy="22%"><stop stop-color="#d4eded"/><stop offset=".3" stop-color="#598b9a"/><stop offset=".72" stop-color="#1c384c"/><stop offset="1" stop-color="#07131c"/></radialGradient>
 <radialGradient id="${id}-dome" cx="40%" cy="25%"><stop stop-color="#a5fff0" stop-opacity=".04"/><stop offset=".8" stop-color="#82e9e7" stop-opacity=".02"/><stop offset="1" stop-color="#8ff2e1" stop-opacity=".3"/></radialGradient>
 <linearGradient id="${id}-tile" x2=".5" y2="1"><stop stop-color="#263d4c"/><stop offset=".5" stop-color="#112634"/><stop offset="1" stop-color="#0a1724"/></linearGradient>
 <linearGradient id="${id}-tower"><stop stop-color="#324d5c"/><stop offset=".45" stop-color="#af9b72"/><stop offset=".5" stop-color="#e3cf9b"/><stop offset=".6" stop-color="#67706c"/><stop offset="1" stop-color="#253d4a"/></linearGradient>
 <filter id="${id}-glow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="1.7"/></filter>
 </defs>`;

export function solarSystem({id='o',seed=0,capital=false,shield=false,color='#83f5d6',detail=false}={}){
 const planets=Array.from({length:detail?4:2},(_,j)=>{const a=seed*.7+j*2.7,r=10+j*3.4;return `<circle cx="${Math.cos(a)*r}" cy="${Math.sin(a)*r*.39}" r="${j%2?1.8:2.5}" fill="url(#${id}-planet)" stroke="#769aa5" stroke-width=".25"/>`}).join('');
 const core=capital?`<ellipse cy="3" rx="14" ry="6" fill="#0c1a22" stroke="#bca16c" stroke-width=".8"/><ellipse cy="1" rx="10" ry="4.7" fill="url(#${id}-tower)" stroke="#c5ac78" stroke-width=".6"/><path d="M-12 4 -4 -1 0 -18 4 -1 12 4 2 7 -2 7Z" fill="url(#${id}-tower)" stroke="#dece9d" stroke-width=".45"/><path d="M0 -15 0 2M-8 3 -2 1M8 3 2 1" stroke="${color}" stroke-width="1"/><path d="M-12 4 -16 8 -5 5M12 4 16 8 5 5" fill="#b3a98b"/><circle cy="-18" r="1.5" fill="#ffde92"/>`:`<circle r="8" fill="#f2bd6d" opacity=".15" filter="url(#${id}-glow)"/><circle r="4.1" fill="url(#${id}-star)"/>`;
 const dome=shield?`<path d="M-20 1 A20 20 0 0 1 20 1 A20 8 0 0 1 -20 1Z" fill="url(#${id}-dome)" stroke="${color}" stroke-opacity=".55" stroke-width=".5"/><ellipse cy="1" rx="20" ry="7" fill="none" stroke="${color}" stroke-opacity=".4" stroke-width=".4"/><path d="M-19 -5 Q0 5 19 -5 M-15 -12 Q0 -3 15 -12 M0 -19 Q-11 -5 0 8 M0 -19 Q11 -5 0 8" fill="none" stroke="${color}" stroke-opacity=".24" stroke-width=".5"/>`:'';
 return `<g class="solar"><ellipse rx="12" ry="5" fill="none" stroke="#a4bbc8" stroke-opacity=".35" stroke-width=".4"/><ellipse rx="18" ry="7.8" fill="none" stroke="#b9a582" stroke-opacity=".35" stroke-width=".4"/>${planets}${core}${dome}</g>`;
}

export function renderCell(m,owners,view,i,selected){
 const o=owners[i],c=o===m.n?'#6a8a9e':colors[o],p=point(m.cells[i]),d=defence(m,owners,i),capital=m.homes.includes(i);
 // Never infer an enemy's balance from decorative assets or particle counts.
 const known=view?.balances?.[i];
 const rocks=borderSides(m,i).map(side=>{const a=side*Math.PI/3;return `<g transform="rotate(${side*60})"><path d="M-17 -30 Q0 -36 17 -30" fill="none" stroke="#978b71" stroke-width=".55" opacity=".6"/>${[-12,-5,4,12].map((x,j)=>`<path d="M${x} -33 l2 -2 2 1 -1 3 -3 0Z" fill="${j%2?'#8d8a7b':'#4c5c65'}" stroke="#c6bda0" stroke-width=".3"/>`).join('')}</g>`}).join('');
 const pips=Array.from({length:6},(_,j)=>`<path d="M${(j-2.5)*3.3} 25 l1 -1 1 1 -1 1Z" fill="${j<d?c:'#243b4a'}"/>`).join('');
 return `<g class="cell ${i===selected?'selected':''}" data-cell="${i}" tabindex="0" role="button" aria-pressed="${i===selected}" aria-label="Sistem ${esc(m.labels[i])}, ${o===m.n?'neutru':'P'+(o+1)}, Defence ${d}${capital?', capitală':''}" transform="translate(${p.x} ${p.y})" style="--c:${c}"><polygon class="hex-floor" points="${hex(30,4)}"/><polygon class="hex-face" points="${hex()}" fill="url(#o-tile)" stroke="${c}"/><polygon points="${hex(27.5)}" fill="${c}" fill-opacity="${o===m.n?.025:.12}" stroke="${c}" stroke-width=".3" stroke-opacity=".45"/>${rocks}<g transform="translate(0 -3)">${solarSystem({seed:i,capital,shield:d>0&&o<m.n,color:c})}</g><text class="cell-owner" x="-17" y="-16">${o<m.n?'P'+(o+1):''}</text><text class="cell-label ${capital?'capital-label':''}" y="15">${capital?'★ ':''}${esc(m.labels[i])}</text><text class="cell-atk" y="21">${known==null?'◇ ENCRYPTED':'ATK '+esc(known)}</text>${pips}<path class="zoom-detail" d="M-21 -10 v10 M21 -10 v10" stroke="${c}" stroke-opacity=".5" stroke-width=".4"/></g>`;
}

export function ship(x,y,angle=0,color='#83f5d6',scale=1){return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})"><path d="M-13 0 -23 -2 -32 0 -23 2Z" fill="${color}" opacity=".35"/><path d="M15 0 -8 -7 -5 -2 -13 -3 -12 3 -5 2 -8 7Z" fill="#7a9da7" stroke="#dbedea" stroke-width=".6"/><path d="M12 0 -8 0 M-9 -4 -12 -4 M-9 4 -12 4" stroke="${color}" stroke-width="1.5"/><path d="M1 -2 7 0 1 2 -2 0Z" fill="#dcfff4"/></g>`}

// On-demand effect player: one rAF, bounded duration, no server or wallet access.
export class OrbitalEffects{
 constructor(layer){this.layer=layer;this.raf=0;this.pausedAt=0;this.reduced=false;this.frames=0;this.visibility=()=>{if(document.hidden){this.pausedAt=performance.now();cancelAnimationFrame(this.raf);this.raf=0}else if(this.job){this.start+=performance.now()-this.pausedAt;this.raf=requestAnimationFrame(t=>this.tick(t))}};document.addEventListener('visibilitychange',this.visibility)}
 stop(){clearTimeout(this.timer);cancelAnimationFrame(this.raf);this.raf=0;this.job=null;this.layer.innerHTML=''}
 play(kind,target,sources=[],done=()=>{}){this.stop();this.job={kind,target,sources,done};this.start=performance.now();this.last=0;this.duration=['capture','repel','fragment'].includes(kind)?2400:4400;if(this.reduced){this.layer.innerHTML=this.frame(.55);this.timer=setTimeout(()=>{if(this.job){this.stop();done()}},700);return}this.raf=requestAnimationFrame(t=>this.tick(t))}
 tick(t){if(!this.job)return;if(t-this.last<33){this.raf=requestAnimationFrame(t=>this.tick(t));return}this.last=t;this.frames++;const u=Math.min(1,(t-this.start)/this.duration);this.layer.innerHTML=this.frame(u);if(u<1)this.raf=requestAnimationFrame(t=>this.tick(t));else{const done=this.job.done;this.stop();done()}}
 frame(u){const {kind,target:p,sources}=this.job;const c=kind==='repel'?'#f3c477':kind==='fragment'?'#d7c0ff':kind==='transfer'?'#8dcdff':'#83f5d6';let s='';
  if(kind==='attack'||kind==='transfer'){
   sources.forEach((a,j)=>{const dx=p.x-a.x,dy=p.y-a.y,len=Math.hypot(dx,dy)||1;const b={x:(a.x+p.x)/2-dy*.27,y:(a.y+p.y)/2+dx*.27};s+=`<path d="M${a.x} ${a.y} Q${b.x} ${b.y} ${p.x} ${p.y}" fill="none" stroke="${c}" stroke-width=".7" stroke-dasharray="3 4" opacity=".6"/>`;for(let k=0;k<2;k++){const v=Math.min(.87,Math.max(0,u*1.3-k*.12)),x=(1-v)**2*a.x+2*(1-v)*v*b.x+v*v*p.x,y=(1-v)**2*a.y+2*(1-v)*v*b.y+v*v*p.y,ang=Math.atan2(2*(1-v)*(b.y-a.y)+2*v*(p.y-b.y),2*(1-v)*(b.x-a.x)+2*v*(p.x-b.x))*180/Math.PI;s+=ship(x,y,ang,c,.5);if(kind==='attack'&&u>.55)s+=`<path d="M${x} ${y} L${p.x} ${p.y}" stroke="${c}" stroke-width="${.4+Math.sin(u*60+j)*.3}" opacity=".7"/>`}});
   s+=`<g transform="translate(${p.x} ${p.y})"><ellipse rx="24" ry="19" fill="none" stroke="${c}" stroke-width="1" stroke-dasharray="4 5" transform="rotate(${u*160})"/><path d="M-3 -34 v-4 a3 3 0 0 1 6 0 v4 M-5 -34 h10 v8 h-10Z" fill="#102734" stroke="#e9d295" stroke-width=".8"/></g>`;
  }else if(kind==='reinforce'){
   for(let j=0;j<3;j++){const v=(u*2+j*.24)%1,x=p.x+(j-1)*11,y=p.y-95+v*95;s+=`<path d="M${x} ${y-30} V${y}" stroke="${c}" opacity="${(1-v)*.7}" stroke-width="2"/><path d="M${x} ${y-5} l3 5 -3 5 -3 -5Z" fill="#d5fff2"/>`}s+=`<ellipse cx="${p.x}" cy="${p.y}" rx="${12+u*24}" ry="${5+u*12}" fill="none" stroke="${c}" opacity="${1-u*.7}"/>`;
  }else if(kind==='fragment'){
   const y=p.y-10-Math.sin(u*Math.PI)*28;s+=`<g transform="translate(${p.x} ${y})"><ellipse cy="28" rx="${10+u*18}" ry="7" fill="none" stroke="${c}" opacity="${1-u}"/><path d="M0 -13 8 0 0 14 -8 0Z" fill="${c}" stroke="#fff" stroke-width=".8"/><path d="M0 -13 0 14 M-8 0 8 0" stroke="#fff" stroke-width=".5"/></g>`;
  }else{
   const r=16+u*68;s+=`<ellipse cx="${p.x}" cy="${p.y}" rx="${r}" ry="${r*.65}" fill="none" stroke="${c}" stroke-width="${2*(1-u)+.2}" opacity="${1-u}"/>`;
   if(kind==='repel')s+=`<g transform="translate(${p.x} ${p.y})"><polygon points="${hex(25+Math.sin(u*Math.PI)*3)}" fill="#edc780" fill-opacity="${(1-u)*.13}" stroke="${c}" stroke-width="${(1-u)*3}"/></g>`;
   for(let j=0;j<18;j++){const a=j*Math.PI/9,x=p.x+Math.cos(a)*(20+u*65),y=p.y+Math.sin(a)*(15+u*45);s+=`<path d="M${x} ${y} l${Math.cos(a)*5} ${Math.sin(a)*5}" stroke="${c}" stroke-width="${j%3?1:2}" opacity="${1-u}"/>`}
  }return s;
 }
 dispose(){clearTimeout(this.timer);this.stop();document.removeEventListener('visibilitychange',this.visibility)}
}

export function cinemaScene(outro=false){
 const color=outro?'#edc780':'#83f5d6';
 const stars=Array.from({length:100},(_,i)=>`<circle cx="${(i*137.7)%1000}" cy="${(i*79.9)%450}" r="${i%7===0?1:.5}" fill="#b9dbe5" opacity="${.2+i%4*.15}"/>`).join('');
 const tiles=Array.from({length:31},(_,i)=>{const a=i*2.4,r=60+Math.sqrt(i)*40,x=500+Math.cos(a)*r*1.6,y=240+Math.sin(a)*r*.55;return `<g transform="translate(${x} ${y}) scale(1.05 .55)"><polygon points="${hex()}" fill="#132c3b" stroke="${color}" stroke-opacity=".25" stroke-width=".8"/></g>`}).join('');
 return `<svg viewBox="0 0 1000 460" aria-label="${outro?'Secvență de încheiere':'Sosirea flotei în constelație'}">${visualDefs('cin')}<g>${stars}</g><g class="cinema-core">${tiles}<ellipse cx="500" cy="240" rx="310" ry="125" fill="none" stroke="${color}" stroke-width=".5" opacity=".4"/><ellipse cx="500" cy="240" rx="270" ry="105" fill="none" stroke="${color}" stroke-width="1" stroke-dasharray="5 18" opacity=".6"/><g transform="translate(500 240) scale(6.6)">${solarSystem({id:'cin',capital:true,shield:true,color,detail:true})}</g></g><g class="cinema-halo"><ellipse cx="500" cy="240" rx="190" ry="70" fill="none" stroke="${color}" stroke-width="1" opacity=".4"/></g><g class="orbit-spin"><circle cx="730" cy="240" r="4" fill="${color}"/><circle cx="270" cy="240" r="2" fill="#dfffea"/></g><g class="cinema-ships">${[[220,190,20,2.1],[165,255,-8,2.8],[750,125,155,1.3],[800,270,190,1.8],[310,100,30,1.1],[720,340,210,1.5]].map(([x,y,a,z])=>ship(x,y,a,color,z)).join('')}</g>${outro?`<g transform="translate(500 120)"><path d="M0 -30 20 0 0 30 -20 0Z" fill="#f1d599" stroke="#fff2bd"/><path d="M0 -30 0 30 M-20 0 20 0" stroke="#7c653e"/></g>`:''}</svg>`;
}
