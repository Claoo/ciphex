import {escapeText} from './assets.mjs';
import {starUrl} from './material/stars.mjs';
export function lifecyclePhase(game){
 if(!game||game.complete||game.cancelled)return null;
 if(game.finish||game.frames?.at(-1)?.ended)return 'settlement';
 if(!game.frames?.length)return 'setup';
 return null;
}
// Decorative loop, never a simulation of an unconfirmed map or outcome.
export function lifecycleMarkup(game,status,{skipped=false}={}){
 const phase=lifecyclePhase(game);if(!phase||skipped)return '';
 return `<section class="match-lifecycle ${game.pause?'paused':''}" data-lifecycle="${phase}" aria-label="${phase==='setup'?'Match preparation':'Match settlement'}"><div class="lifecycle-scene" aria-hidden="true"><svg viewBox="0 0 480 210"><defs><radialGradient id="lifecycle-glow"><stop stop-color="#73edcb" stop-opacity=".2"/><stop offset="1" stop-color="#73edcb" stop-opacity="0"/></radialGradient></defs><ellipse cx="240" cy="105" rx="200" ry="100" fill="url(#lifecycle-glow)"/><g class="lifecycle-orbit">${[0,1,2].map(i=>`<ellipse cx="240" cy="105" rx="${80+i*35}" ry="${22+i*12}" transform="rotate(${i*60} 240 105)" fill="none" stroke="${i===1?'#e7c37a':'#73edcb'}" stroke-opacity=".4" stroke-dasharray="5 13"/>`).join('')}</g><image href="${starUrl(0)}" x="190" y="55" width="100" height="100"/></svg></div><div class="lifecycle-copy"><strong>${phase==='setup'?'Preparing your sector':'Finalizing the match'}</strong><span role="status">${escapeText(status)}</span><button data-k="skip-lifecycle">Skip animation</button></div></section>`;
}
