// Lab-only detailed sprites. Game values never determine sprite count or timing.
export const shipAssets={attacker:new URL('../material-lab/assets/ships/frigate.png',import.meta.url).href,interceptor:new URL('../material-lab/assets/ships/interceptor.png',import.meta.url).href};
export function shipBody(kind,color){
 const url=shipAssets[kind]??shipAssets.attacker;
 return `<g data-ship-engine><path d="M-19,-7Q-36,-5 -19,-3M-19,3Q-36,5 -19,7" fill="${color}" opacity=".55"/><path d="M-19,-6L-27,-5L-19,-4M-19,4L-27,5L-19,6" fill="#efffff" opacity=".85"/></g><image data-ship-hull href="${url}" x="-28" y="-28" width="56" height="56"/><path data-ship-livery d="M-11,-9L-4,-9M-11,9L-4,9" stroke="${color}" stroke-width=".65" stroke-linecap="round" opacity=".8"/><g data-ship-muzzle opacity="0"><ellipse cx="22" cy="-4" rx="6" ry="1.7" fill="${color}"/><ellipse cx="22" cy="4" rx="5" ry="1.3" fill="#f5ffff"/></g>`;
}
