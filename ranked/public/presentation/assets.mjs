import {manifest} from './manifest.mjs';
export {manifest};
export const palette=['#fa9d7d','#76e4d3'];
export const escapeText=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function definitions(uid){return `<defs>
 <radialGradient id="${uid}-star"><stop stop-color="#fffde0"/><stop offset=".25" stop-color="#ffe3a2"/><stop offset=".7" stop-color="#ffb34e"/><stop offset="1" stop-color="#e87b37"/></radialGradient>
 <radialGradient id="${uid}-halo"><stop stop-color="#edb25d" stop-opacity=".25"/><stop offset="1" stop-color="#f3aa40" stop-opacity="0"/></radialGradient>
 <linearGradient id="${uid}-metal" x2=".4" y2="1"><stop stop-color="#9baeb9"/><stop offset=".35" stop-color="#2e4856"/><stop offset=".8" stop-color="#122532"/><stop offset="1" stop-color="#78929f"/></linearGradient>
 <linearGradient id="${uid}-tile" x2=".6" y2="1"><stop stop-color="#112a37"/><stop offset="1" stop-color="#07151f"/></linearGradient>
 <linearGradient id="${uid}-side" x2="0" y2="1"><stop stop-color="#314450"/><stop offset="1" stop-color="#061018"/></linearGradient>
 <linearGradient id="${uid}-piece" x2=".8" y2="1"><stop stop-color="#b6fff1"/><stop offset=".18" stop-color="#52cbb5"/><stop offset=".65" stop-color="#116d66"/><stop offset="1" stop-color="#061f2c"/></linearGradient>
 <marker id="${uid}-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 1L9 5L0 9" fill="none" stroke="#fa9d7d" stroke-width="1.5"/></marker>
 </defs>`;}
export function turretBody(uid,color){
 const a=manifest.assets['asset:turret'];
 return `<g data-part="part:turret/base"><ellipse cy="4" rx="20" ry="10" fill="#020b12" opacity=".8"/><path d="M-17,-2V5Q0,20 17,5V-2" fill="url(#${uid}-metal)" stroke="#76919c" stroke-width=".6"/><ellipse cy="-2" rx="17" ry="9" fill="#1c343e" stroke="${color}" stroke-width="1.3"/><ellipse cy="-2" rx="11" ry="5.5" fill="#0b1c28" stroke="${color}" opacity=".65"/></g>
 <g data-head data-part="part:turret/head"><path d="${a.headPath}" fill="url(#${uid}-metal)" stroke="#a0bcc6" stroke-width=".65"/>
 <path d="M-8,-8L1,-12L9,-9L0,-5Z" fill="${color}"/>
 <g data-barrel data-part="part:turret/barrel"><path d="${a.barrelPath}" fill="#182d3a" stroke="#87a8b7" stroke-width="1.1"/><path d="M26,-11V-7M24,-3V1" stroke="${color}" stroke-width="2"/>
 <g data-flash data-part="part:turret/emitter" opacity="0"><path d="M31,-13L45,-9L32,-5L38,-1L29,3" fill="${color}"/><ellipse cx="34" cy="-7" rx="9" ry="4" fill="#effff7"/></g></g></g>`;
}
export function shipBody(kind,color){const a=manifest.assets[`asset:${kind}`];
 return `<path d="M-16,-3L-32,0L-16,3" fill="${color}" opacity=".6"/><path d="${a.path}" fill="#243f4b" stroke="${color}" stroke-width="1"/><path d="M14,0L-7,-3L-7,3Z" fill="#a9c8d0"/><path d="M0,-2L7,0L0,2" fill="${color}"/>`;}
export function fragmentMarkup(uid,mask){
 const a=manifest.assets['asset:fragment/U'];
 return `<svg viewBox="0 0 180 155" aria-label="U ${[0,1,2].filter(i=>mask&(1<<i)).length} din 3 piese">${definitions(uid)}
 <path d="M25,17H58L64,26V96Q90,114 116,96V26L122,17H155L159,27V96L145,118L117,141H63L35,118L21,96V27Z" fill="#07141d" stroke="#79919b" stroke-width="2"/>
 ${a.paths.map((path,i)=>`<path d="${path}" fill="#020c13" stroke="#2c4652" stroke-width="1.5"/><g data-piece="${i}" opacity="${mask&(1<<i)?1:0}"><path d="${path}" fill="url(#${uid}-piece)" stroke="#b9ffec" stroke-width="1.1"/><path d="${i===0?'M38,35L49,27M37,48V87L46,98':i===1?'M66,118Q90,130 114,118M78,125H103':'M132,27L143,35M141,48V87L132,98'}" fill="none" stroke="#b7ffea" stroke-width="2"/></g>`).join('')}
 <path d="M81,141H99" stroke="#a0ffe9" stroke-width="2"/></svg>`;
}
