import {colors} from '../../ranked/public/rules.mjs';
import {seatFinances} from '../../ranked/public/finance.mjs';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>v==null?'—':Number(v).toLocaleString('en-US',{maximumFractionDigits:4});
const actions=['Pass','Attack','Transfer','Reinforce','Withdraw'];
export const playerName=(dto,seat)=>dto.game.names?.[seat]??(seat===dto.playerSeat?'You':`NPC ${seat}`);
export function matchPanels(dto,index){
 const frame=dto.game.frames[index],live=dto.game.frames.at(-1),seat=dto.playerSeat;
 const raw=live.private??live.views?.[seat];
 const own=raw?{...raw,balances:Object.fromEntries(Object.entries(raw.balances??{}).filter(([id])=>live.owners[id]===seat))}:null;
 const money=seatFinances(dto.economy,own,Boolean(live.alive&(1<<seat)),{board:dto.map,owners:live.owners,seat});
 const metric=(label,value)=>`<div><b>${num(value)}</b><small>${label}</small></div>`;
 return `<details id="finance-details" class="card compact-finances"><summary>Finances <span>${num(money.withdrawable)} available</span></summary><section class="finance-grid" aria-label="My finances">${metric('Match funded',dto.economy.stake)}${metric('My position',money.position)}${metric('My seat P/L',money.profit)}${metric('Available to withdraw',money.withdrawable)}</section><p>Test tokens · creator-funded. Seat allocation: ${num(money.invested)}. Only your authorized units are included; match funding also covers NPCs and prizes.</p><small class="match-reference">Match ${esc(dto.id)}</small></details>`;
}
export function historyRows(dto){return dto.game.frames.flatMap((f,index)=>{const m=f.move;if(!m)return [];const outcome=m.kind===0?'Passed':m.kind===4?'Withdrew':!(m.result&1)?'Invalid':m.kind===1?(m.result&2?'Captured':'Repelled'):'Confirmed';
 return [`<button type="button" class="history-item" data-history-step="${index}" style="--player:${colors[m.seat]}"><span class="history-step">#${index}</span><b>P${m.seat+1}</b><span>${actions[m.kind]??'Move'}${m.kind>0&&m.kind<4?' → '+esc(dto.map.labels[m.target]):''}</span><small class="outcome ${outcome.toLowerCase()}">${outcome}</small></button>`];}).reverse().join('')||'<p class="muted">No moves yet.</p>';}
