const families={U:{count:3,color:'#73edcb',name:'Safe Retreat',paths:[
 'M35 21H53L59 28V97L50 113L34 99L29 91V28Z',
 'M51 116L62 102Q90 119 118 102L129 116L113 134H67Z',
 'M127 21H145L151 28V91L146 99L130 113L121 97V28Z']},
 K:{count:6,color:'#bda0ff',name:'XKey'},X:{count:4,color:'#ffd073',name:'X'}};
const polar=(r,a)=>`${90+Math.cos(a)*r},${78+Math.sin(a)*r}`;
families.K.paths=Array.from({length:6},(_,i)=>{const a=-Math.PI/2+i*Math.PI/3,b=a+Math.PI/3;return `M${polar(57,a+.025)}L${polar(57,b-.025)}L${polar(34,b-.045)}L${polar(34,a+.045)}Z`;});
families.X.paths=Array.from({length:4},(_,i)=>{const a=Math.PI/4+i*Math.PI/2;return `M${polar(17,a-.27)}L${polar(61,a-.16)}L${polar(68,a)}L${polar(61,a+.16)}L${polar(17,a+.27)}Z`;});
export const bitCount=value=>value==null?null:value.toString(2).replaceAll('0','').length;
export function splitMasks(types){return types==null?null:{U:(types>>>10)&7,K:types&63,X:(types>>>6)&15};}
export function changes(before,after){if(!before||!after)return null;return Object.fromEntries(Object.keys(families).map(k=>[k,{gained:after[k]&~before[k],lost:before[k]&~after[k]}]));}
export function fragmentSvg(family,mask,{uid='fragment',gained=0,lost=0,animate=false}={}){
 const f=families[family];if(!f)throw Error('Unknown fragment family');
 const known=Number.isInteger(mask),count=known?bitCount(mask):null;
 return `<svg viewBox="0 0 180 156" role="img" aria-label="${family}: ${known?`${count} of ${f.count}`:'unknown'}" class="fragment-svg ${animate?'inserting':''} ${lost?'losing':''}" style="--fragment:${f.color}"><defs><linearGradient id="${uid}-${family}" x2=".8" y2="1"><stop stop-color="#e4f6f7"/><stop offset=".22" stop-color="${f.color}"/><stop offset="1" stop-color="#112a37"/></linearGradient></defs>${f.paths.map((path,i)=>{const present=known&&(mask&(1<<i)),fresh=gained&(1<<i);return `<g class="piece ${present?'present':''} ${fresh?`new-piece motion-${family}`:''}" data-piece="${family}${i+1}" style="--i:${i}"><path d="${path}" fill="${present?`url(#${uid}-${family})`:'#08151e'}" stroke="${present?f.color:'#385264'}" stroke-width="${present?1.8:1}" ${present?'':'stroke-dasharray="3 3"'}/><path d="${path}" fill="none" stroke="${f.color}" opacity="${present?.35:.05}" stroke-width="5"/></g>${lost&(1<<i)?`<g class="lost-piece loss-${family}" data-lost-piece="${family}${i+1}"><path d="${path}" fill="url(#${uid}-${family})" stroke="#ffc18d" stroke-width="2"/></g>`:''}`;}).join('')}${known?'':`<text x="90" y="87" text-anchor="middle" fill="#88a0b0" font-size="24">?</text>`}</svg>`;
}
export function collectionMarkup(masks){return `<div class="collection">${Object.entries(families).map(([k,f])=>`<div class="collection-family" style="--fragment:${f.color}">${fragmentSvg(k,masks?.[k]??null,{uid:'collection'})}<div><b>${k} <span>${masks?.[k]==null?'?':bitCount(masks[k])}/${f.count}</span></b><small>${f.name}</small></div></div>`).join('')}</div>`;}
export function fragmentEvents(before,after){const delta=changes(before,after);if(!delta)return [];return Object.keys(families).filter(k=>delta[k].gained).map(family=>({family,mask:after[family],gained:delta[family].gained}));}
export function fragmentEvent(before,after){return fragmentEvents(before,after)[0]??null;}
// Every authorized transition is retained, including a piece gained then lost
// between two displayed frames. Hydration and seeking never call this helper.
export function traversedFragments(from,to,projectionAt){const events=[];for(let i=from+1;i<=to;i++)for(const event of fragmentEvents(projectionAt(i-1)?.collectionMasks,projectionAt(i)?.collectionMasks))events.push({...event,index:i});return events;}

export function collectionEvents(before,after){const delta=changes(before,after);if(!delta)return [];
 const lost=Object.keys(families).filter(k=>delta[k].lost).map(family=>({kind:'loss',family,mask:after[family],before:before[family],lost:delta[family].lost,gained:0}));
 return [...lost,...fragmentEvents(before,after)];
}
