import {layout,colors} from './rules.mjs';
import {boardFor,economyFor,playerFunded} from './openings.mjs';

const root=document.getElementById('root');
document.title='cipheX · Confidential Strategy on Zama FHEVM';
for(const [rel,href] of [['stylesheet','/landing.css'],['manifest','/jury.webmanifest']]){
 const link=document.createElement('link');link.rel=rel;link.href=href;document.head.append(link);
}
navigator.serviceWorker?.register('/sw.js').catch(()=>{});

function hexPreview(n){
 const m=layout(n);
 const pts=m.cells.map(([q,r])=>[Math.sqrt(3)*(q+r/2),1.5*r]);
 const xs=pts.map(([x])=>x),ys=pts.map(([,y])=>y),a=Math.min(...xs),b=Math.min(...ys);
 return '<svg class="hero-map" aria-label="'+m.name+' hex board preview" viewBox="'+[a-1.1,b-1.1,Math.max(...xs)-a+2.2,Math.max(...ys)-b+2.2].join(' ')+'">'+
  pts.map(([x,y],i)=>{
   const k=m.homes.indexOf(i),c=colors[k]||'#5e86a7';
   return '<g transform="translate('+x+' '+y+')"><polygon points="0,-.93 .81,-.465 .81,.465 0,.93 -.81,.465 -.81,-.465" stroke="'+(k>=0?'#ffe174':c)+'" stroke-width="'+(k>=0?.09:.045)+'" fill="'+c+'" fill-opacity="'+(k<0?.15:.52)+'"/>'+
    (k<0?'':'<text text-anchor="middle" fill="#fff" y=".23" font-size=".62">P'+(k+1)+'</text>')+'</g>';
  }).join('')+'</svg>';
}

function escapeHtml(s){
 return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function openGamesSection(info){
 if(!info)return '';
 const openGuests=info.openGuests??[];
 const publicRooms=(info.rooms??[]).filter(r=>r.openPublicSeats>0);
 const guestCards=openGuests.map(g=>{
  const m=boardFor(g.config),econ=economyFor(g.config);
  const gCount=typeof g.config.guests==='number'?g.config.guests:(g.config.guest?1:0);
  const wCount=g.config.humans-gCount;
  const openCount=g.openGuestSeats?.length??1;
  const mix=[wCount>0?wCount+' wallet':'',gCount+' guest'+(gCount===1?'':'s'),g.config.npcs>0?g.config.npcs+' NPC'+(g.config.npcs===1?'':'s'):''].filter(Boolean).join(' · ');
  return '<article class="replay-card"><div class="tag">OPEN PLAY BY LINK · '+escapeHtml(openCount)+' SEAT'+(openCount===1?'':'S')+' FREE · NO WALLET</div><h3>'+escapeHtml(m.name)+' <small>#'+escapeHtml(g.id.slice(-5))+'</small></h3><p>'+escapeHtml(mix)+' · '+escapeHtml(g.config.rounds)+' rounds · '+econ.stake.toLocaleString('en-US')+' cZAMAMock</p><a class="btn-link cta" style="padding:9px 14px;min-height:38px;font-size:14px" href="/player?match='+encodeURIComponent(g.id)+'">Play now as Guest →</a></article>';
 });
 const roomCards=publicRooms.map(r=>{
  const m=boardFor(r.config),econ=economyFor(r.config);
  const modeLabel=playerFunded(r.config)?'Player-funded':'Sponsored';
  return '<article class="replay-card"><div class="tag">OPEN MULTIPLAYER · '+escapeHtml(r.openPublicSeats)+' SEAT'+(r.openPublicSeats===1?'':'S')+' FREE</div><h3>'+escapeHtml(m.name)+' <small>#'+escapeHtml(r.id.slice(-5))+'</small></h3><p>'+escapeHtml(modeLabel)+' · '+escapeHtml(r.config.rounds)+' rounds · '+econ.stake.toLocaleString('en-US')+' cZAMAMock</p><a class="open" href="/player">Join with MetaMask →</a></article>';
 });
 const cards=[...guestCards,...roomCards];
 const content=cards.length
  ?'<div class="replay-grid">'+cards.join('')+'</div>'
  :'<p class="muted">No open public seats right now. Connect a wallet in <a href="/player">Player</a> to publish a <b>Public Play by Link</b> guest game or open a <b>Player-funded</b> multiplayer lobby.</p>';
 return '<section class="landing-panel"><div class="spread"><div><div class="tag">NO LOGIN REQUIRED TO BROWSE</div><h2>Open Games · Join Now</h2></div><a class="open" href="/player">Create Open Game ↗</a></div>'+content+'</section>';
}

function liveMatchesSection(info){
 if(!info)return '<section class="landing-panel"><h2>Live Server Status</h2><p class="muted">Connecting to the Ranked Sepolia host…</p></section>';
 const v8=Boolean(info.v8Ready),version=v8?8:(info.rankedVersion??7);
 const done=info.games.filter(g=>g.stage==='complete');
 const active=info.games.filter(g=>g.stage!=='complete');
 const statusChips=[
  '<span class="chip">Ranked v'+escapeHtml(version)+'</span>',
  '<span class="chip '+(info.ready?'chip-ok':'')+'">'+(info.ready?(v8?'Sepolia v8 &amp; v7 Factories Ready':'Sepolia v7 Factory Ready'):'Awaiting First v'+escapeHtml(version)+' Contract Provisioning')+'</span>',
  '<span class="chip">'+escapeHtml(info.free)+' Match Slots Free</span>',
  v8?'<span class="chip chip-ok">1-Click Checkout &amp; Mixed Multiplayer Active</span>':
   info.creditChoice?'<span class="chip chip-ok">Encrypted Play by Link Credits Active</span>':''
 ].filter(Boolean).join('');

 const replayList=done.length
  ?'<div class="replay-grid">'+done.slice(0,8).map(g=>{
    const m=boardFor(g.config),econ=economyFor(g.config);
    const modeLabel=g.config.funding==='maker'?'Play by Link':playerFunded(g.config)?'Player-funded':'Sponsored';
    const winner=g.winner!==undefined&&g.names[g.winner]?g.names[g.winner]+' won':'Completed';
    return '<article class="replay-card"><div class="tag">v'+escapeHtml(g.config.version??version)+' · '+escapeHtml(modeLabel)+'</div><h3>'+escapeHtml(m.name)+' <small>#'+escapeHtml(g.id.slice(-5))+'</small></h3><p>'+escapeHtml(winner)+' · '+escapeHtml(g.config.rounds)+' rounds · '+econ.stake.toLocaleString('en-US')+' cZAMAMock</p><a class="open" href="/jury?match='+encodeURIComponent(g.id)+'">Watch Jury Replay ↗</a></article>';
   }).join('')+'</div>'
  :'<p class="muted">This is a clean Ranked v'+escapeHtml(version)+' deployment starting with an empty lobby. As soon as matches finish on this server, their wallet-free Jury replays appear automatically here and in <a href="/jury">Jury</a>.</p>';

 return openGamesSection(info)+'<section class="landing-panel"><div class="spread"><div><div class="tag">CLEAN RANKED V'+escapeHtml(version)+' INSTANCE · ETHEREUM SEPOLIA</div><h2>Live Server &amp; Completed Jury Replays</h2></div><a class="open" href="/jury">Open Jury Directory ↗</a></div>'+
  '<div class="chips">'+statusChips+(active.length?'<span class="chip">'+active.length+' Active Match'+(active.length===1?'':'es')+'</span>':'')+'</div>'+
  replayList+'</section>';
}

function render(info=null){
 const v8=Boolean(info?.v8Ready),version=v8?8:(info?.rankedVersion??7);
 root.innerHTML=`
 <header>
  <div class="brand"><svg viewBox="0 0 42 46" width="32" fill="none" stroke="#77f1d4" stroke-width="2.7"><path d="M21 2 39 13v20L21 44 3 33V13Z M12 14v18m18-18v18M12 23h18"/></svg>cipheX</div>
  <span class="badge">RANKED V${escapeHtml(version)}</span>
  <span class="network">● Sepolia</span>
  <nav class="top-nav">
   <a href="/jury">Jury</a>
   <a href="/player">Player</a>
   <a rel="noreferrer" target="_blank" href="https://github.com/Claoo/ciphex">GitHub ↗</a>
  </nav>
 </header>

 <section class="hero">
  <div class="hero-copy">
   <div class="tag">CONFIDENTIAL MULTIPLAYER STRATEGY · ZAMA FHEVM</div>
   <h1>Hidden garrisons, encrypted secrets, verifiable outcomes.</h1>
   <p class="lead">cipheX is a turn-based hex strategy game for 2–8 human or NPC players on Ethereum Sepolia. Territory ownership is public, while troop counts, XKey fragments, X fragments, and Safe Retreat Code progress stay encrypted on-chain with Zama FHEVM until settlement.</p>
   <div class="hero-actions">
    <a class="btn-link cta" href="/player">Play cipheX →</a>
    <a class="btn-link secondary" href="/jury">Watch Jury Replays</a>
    <a class="btn-link ghost" rel="noreferrer" target="_blank" href="https://github.com/Claoo/ciphex">Source on GitHub ↗</a>
   </div>
   <p class="sub">Inspecting completed matches in <b>Jury</b> requires no wallet connection. Playing a <b>Play by Link</b> guest seat also runs in the browser without MetaMask or SepETH.</p>
  </div>
  <div class="hero-visual">
   ${hexPreview(6)}
   <div class="sub">Orion 6-seat hex arena · 2 to 8 players across 7 maps</div>
  </div>
 </section>

 ${liveMatchesSection(info)}

 <section class="landing-grid">
  <article class="landing-card">
   <div class="tag">ENCRYPTED ON-CHAIN (FHEVM)</div>
   <h2>What stays confidential during play</h2>
   <ul class="feature-list">
    <li><b>Troop counts &amp; reserves:</b> Hidden garrisons and reinforcements are evaluated inside FHEVM without revealing strengths to opponents.</li>
    <li><b>XKey &amp; X fragments:</b> Players privately decrypt only fragments uncovered on systems they capture via per-seat reader ACLs.</li>
    <li><b>Safe Retreat Code:</b> Duplicate XKey fragments silently fill missing retreat pieces required for victory and troop protection.</li>
    <li><b>Confidential game credits:</b> Stakes and escrow use ERC-7984 <code>cZAMAMock</code> shielded tokens on Sepolia.</li>
   </ul>
  </article>
  <article class="landing-card">
   <div class="tag">PUBLIC &amp; VERIFIABLE (SEPOLIA)</div>
   <h2>What stays transparent</h2>
   <ul class="feature-list">
    <li><b>Board &amp; territory ownership:</b> Every player and spectator sees the hex map, capitals, ownership changes, and move routes.</li>
    <li><b>On-chain rule enforcement:</b> <code>${v8?'GameFactoryV8':'GameFactory'}</code>${v8?', <code>MatchCheckoutV8</code>,':''} and <code>RankArenaV7</code> enforce turn legality, capture rules, combat, and settlement on Sepolia.</li>
    <li><b>Post-settlement proof:</b> Winning publications verify Zama public decryption proofs on-chain before releasing payouts.</li>
    <li><b>Auditable Jury replays:</b> After settlement, anyone can switch between Observer and individual player perspectives without a wallet.</li>
   </ul>
  </article>
 </section>

 <section class="landing-panel">
  <div class="tag">RANKED V${escapeHtml(version)} GAME MODES</div>
  <h2>How FHEVM &amp; Ranked v${escapeHtml(version)} mechanics work</h2>
  <p>Claim systems to assemble 6 <b>XKey</b> fragments and 4 <b>X</b> fragments, decode <b>X</b>, and complete all 3 pieces of the <b>Safe Retreat Code</b> (earned from duplicate XKey captures) to win and protect eligible troops at settlement.</p>
  <div class="modes-grid">
   <div class="mode-box">
    <h3>Sponsored</h3>
    <p>Configured organizers launch human or NPC matches funded by the server sponsor treasury and gas reserve.</p>
   </div>
   <div class="mode-box">
    <h3>Player-funded</h3>
    <p>Each registered MetaMask player shields <code>ZAMAMock</code> to <code>cZAMAMock</code> 1:1 in Game Credits and deposits an exact encrypted entry.</p>
   </div>
   <div class="mode-box">
    <h3>Play by Link (Wallet-Free Guest)</h3>
    <p>${v8?'A Game Maker funds gas and stake in one Sepolia checkout transaction (<code>cZAMAMock</code> or <code>ZAMAMock</code>) for solo or mixed wallet + browser guest seats requiring no wallet.':'A Game Maker prepays SepETH gas and funds the arena in <code>cZAMAMock</code> or <code>ZAMAMock</code>, then shares a single-use browser link requiring no wallet.'}</p>
   </div>
  </div>
 </section>

 <footer class="landing-footer">
  <p><b>Notice:</b> This project is not audited, endorsed or operated by Zama. Use at your own risk.</p>
  <p>Built for the Zama Developer Competition · Ethereum Sepolia testnet · <a rel="noreferrer" target="_blank" href="https://github.com/Claoo/ciphex">github.com/Claoo/ciphex ↗</a></p>
 </footer>`;
}

render();

fetch('/api',{
 method:'POST',
 headers:{'X-Ranked':'1','Content-Type':'application/json'},
 cache:'no-store',
 body:JSON.stringify({op:'list',scope:'jury'})
}).then(r=>r.ok?r.json():null).then(info=>{
 if(info&&!info.error)render(info);
}).catch(()=>{});
