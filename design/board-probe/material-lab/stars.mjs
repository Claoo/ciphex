import {colors} from '../../../ranked/public/rules.mjs';
export const starTypes=[
 {id:'solar-g',name:'Stea solară',tag:'G · secvență principală',note:'Granulație fină, pete și o margine caldă. Albul solar este stilizat ușor auriu.'},
 {id:'orange-k',name:'Pitică portocalie',tag:'K · secvență principală',note:'Fotosferă mai rece, portocalie; halou compact.'},
 {id:'red-m',name:'Pitică roșie',tag:'M · secvență principală',note:'Disc mic, roșu-portocaliu; pete și o protuberanță discretă.'},
 {id:'white-a',name:'Stea albă',tag:'A · secvență principală',note:'Disc alb, luminos, cu o suprafață vizual mai uniformă.'},
 {id:'be-disc',name:'Stea Be cu disc',tag:'Be · disc de gaz',note:'Nucleu alb-albastru cu disc ecuatorial de gaz; luminozitate accentuată pentru lizibilitate.'},
 {id:'red-giant',name:'Gigantă roșie',tag:'Stea evoluată',note:'Disc mare și celule de convecție ample; atmosferă difuză.'},
 {id:'white-dwarf',name:'Pitică albă',tag:'Rămășiță stelară',note:'Nucleu compact alb-albastru; fără disc de acreție inventat.'},
 {id:'pulsar',name:'Pulsar',tag:'Stea neutronică',note:'Nucleu mic; fasciculele sunt o schemă a emisiei, animate lent pentru lizibilitate.'}
];
export const starUrl=type=>new URL(`./assets/stars/${starTypes[type].id}.png`,import.meta.url).href;
// Illustration scales normalize the disks; they are not physical size ratios.
export const starScale=[.8,.72,.69,.74,.9,1,.63,.7];
export function starDefs(uid){return `<defs>${colors.slice(0,8).map((color,i)=>{
 const rgb=[1,3,5].map(n=>parseInt(color.slice(n,n+2),16)/255);
 // Map luminance to team hue while preserving alpha; ordinary native SVG filter.
 const values=rgb.map(c=>`${.2126*c} ${.7152*c} ${.0722*c} 0 0`).join(' ');
 return `<filter id="${uid}-tint-${i}" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${values} 0 0 0 1 0"/></filter><radialGradient id="${uid}-aura-${i}"><stop stop-color="${color}" stop-opacity=".22"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`;
 }).join('')}</defs>`;}
export function starMarkup({uid,type,player,x,y,size,mode='natural'}){
 const orbitSize=size;size*=starScale[type];
 const c=colors[player],url=starUrl(type),core=`<image href="${url}" x="${-size/2}" y="${-size/2}" width="${size}" height="${size}"/>`;
 const rays=type===7?`<g data-pulsar opacity=".55"><path d="M-2,-7L-12,-${size*.46}Q0,-${size*.5} 12,-${size*.46}L2,-7M-2,7L-12,${size*.46}Q0,${size*.5} 12,${size*.46}L2,7" fill="${mode==='identity'?c:'#b8dcff'}" opacity=".25"/><path d="M0,-8V-${size*.44}M0,8V${size*.44}" stroke="${mode==='identity'?c:'#e4eeff'}" stroke-width="1.2"/></g>`:'';
 const marker=['M-3 -3H3V3H-3Z','M0 -4L4 0L0 4L-4 0Z','M0 -4L4 3H-4Z','M-4 0H4M0 -4V4','M-3 -3L3 3M3 -3L-3 3','M-4 -2L0 -4L4 -2V2L0 4L-4 2Z','M-4 -3H4L-4 3H4','M-4 0L-1 -4L1 4L4 0'][player];
 return `<g class="stellar" data-star-type="${starTypes[type].id}" data-player="${player}" transform="translate(${x},${y})"><circle r="${size*.52}" fill="url(#${uid}-aura-${player})"/><ellipse cy="${orbitSize*.27}" rx="${orbitSize*.39}" ry="${orbitSize*.115}" fill="none" stroke="${c}" stroke-width="1.6" opacity=".85"/><g data-player-mark transform="translate(${orbitSize*.39},${orbitSize*.27})"><circle r="6" fill="#07141b"/><path d="${marker}" fill="none" stroke="${c}" stroke-width="1.4"/></g>${rays}<g data-sun>${mode==='identity'?`<g filter="url(#${uid}-tint-${player})">${core}</g><g opacity=".22">${core}</g>`:core}</g></g>`;
}
