import {placements} from './capital-layout.mjs';
import {colors} from '../../../ranked/public/rules.mjs';
export const capitalAssets=Object.fromEntries(['capital','hangar'].map(id=>[id,new URL(`../material-lab/assets/capital/${id}.png`,import.meta.url).href]));
export function capitalStructures(){return placements.map(({id,player,p,capital:c,hangar:h,out})=>{
 const hx=h.x+h.width/2,hy=h.y+h.height/2,color=colors[player];
 return `<g data-capital-structures="${id}"><image data-capital-body="${id}" href="${capitalAssets.capital}" x="${c.x}" y="${c.y}" width="${c.width}" height="${c.height}"/><g transform="translate(${p.x-65},${p.y+45})"><circle r="7" fill="#12242b" stroke="#c5ac69" stroke-width=".6"/><path d="M0,-4L1,-1L4,-1L2,1L3,4L0,2L-3,4L-2,1L-4,-1L-1,-1Z" fill="#efd18d"/></g><g data-external-hangar="${id}"><path d="M${p.x+out.x*145},${p.y+out.y*145}L${hx-out.x*75},${hy-out.y*60}" stroke="${color}" stroke-width="1" stroke-dasharray="3 5" opacity=".4"/><image data-hangar-body href="${capitalAssets.hangar}" x="${h.x}" y="${h.y}" width="${h.width}" height="${h.height}"/><path d="M${hx-15},${hy+43}h30" stroke="${color}" stroke-width="1.5"/><text x="${hx}" y="${hy+64}" text-anchor="middle" fill="${color}" font-size="10">HANGAR · REZERVĂ</text></g></g>`;
 }).join('');}
// Anchor on the open front bays of the actual sprite, outside the board.
export function hangarExit(player=0){const h=placements.find(p=>p.player===player).hangar;return {x:h.x+h.width*.42,y:h.y+h.height*.65};}
