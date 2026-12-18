import {layout,colors} from './rules.mjs';
import {boardFor,economyFor,playerFunded} from './openings.mjs';
import {featuredTrailer,tutorials} from './tutorials.mjs';
import {updateLanding,seekChapter} from './learning/media-player.mjs';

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

function nativeVideo(film){
 return '<div class="tutorial-player"><video controls playsinline preload="metadata" poster="'+escapeHtml(film.posterUrl)+'" aria-label="'+escapeHtml(film.title)+'"><source src="'+escapeHtml(film.videoUrl)+'" type="video/mp4"><track kind="captions" src="'+escapeHtml(film.captionsUrl)+'" srclang="en" label="English" default><track kind="chapters" src="'+escapeHtml(film.chaptersUrl)+'" srclang="en" label="Chapters"><a href="'+escapeHtml(film.videoUrl)+'">Open video</a></video></div>';
}
function mediaDetails(film){
 const markers=(film.chapterMarkers??[]).map(c=>'<button type="button" data-media-time="'+Number(c.start)+'"><time>'+Math.floor(c.start/60)+':'+String(Math.floor(c.start%60)).padStart(2,'0')+'</time> '+escapeHtml(c.title)+'</button>').join('');
 return '<details class="media-chapters"><summary>Chapters &amp; transcript</summary><div>'+markers+'</div><p><a href="'+escapeHtml(film.transcriptUrl)+'">Read transcript</a> · <a href="'+escapeHtml(film.subtitlesUrl)+'" download>English subtitles</a></p></details>';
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
  return '<article class="replay-card" style="border-left:4px solid #ce9bfa;background:#241e34"><div class="tag">OPEN PLAY BY LINK · '+escapeHtml(openCount)+' SEAT'+(openCount===1?'':'S')+' FREE · NO WALLET</div><h3>'+escapeHtml(m.name)+' <small>#'+escapeHtml(g.id.slice(-5))+'</small></h3><p>'+escapeHtml(mix)+' · '+escapeHtml(g.config.rounds)+' rounds · '+econ.stake.toLocaleString('en-US')+' cZAMAMock</p><a class="btn-link cta" style="padding:9px 14px;min-height:38px;font-size:14px" href="/player?match='+encodeURIComponent(g.id)+'">Play now as Guest →</a></article>';
 });
 const roomCards=publicRooms.map(r=>{
  const m=boardFor(r.config),econ=economyFor(r.config);
  const modeLabel=playerFunded(r.config)?'Player-funded':'Sponsored';
  return '<article class="replay-card"><div class="tag">OPEN MULTIPLAYER · '+escapeHtml(r.openPublicSeats)+' SEAT'+(r.openPublicSeats===1?'':'S')+' FREE</div><h3>'+escapeHtml(m.name)+' <small>#'+escapeHtml(r.id.slice(-5))+'</small></h3><p>'+escapeHtml(modeLabel)+' · '+escapeHtml(r.config.rounds)+' rounds · '+econ.stake.toLocaleString('en-US')+' cZAMAMock</p><a class="open" href="/player">Join with MetaMask →</a></article>';
 });
 const cards=guestCards;
 const content=cards.length
  ?'<div class="replay-grid">'+cards.join('')+'</div>'
  :'<p class="muted">No open public seats right now. Connect a wallet in <a href="/player">Matches</a> to publish a <b>Public Play by Link</b> guest game or open a <b>Player-funded</b> multiplayer lobby.</p>';
 return '<section class="landing-panel"><div class="spread"><div><div class="tag">NO LOGIN REQUIRED TO BROWSE</div><h2>Play by link · no wallet needed</h2></div><a class="open" href="/player">Create Open Game ↗</a></div>'+content+'</section>';
}

function liveMatchesSection(info){
 if(!info)return '<section class="landing-panel"><h2>Live Server Status</h2><p class="muted">Connecting to the Ranked Sepolia host…</p></section>';
 const v9=Boolean(info.v9Ready),v8=Boolean(info.v8Ready||v9),version=v9?9:v8?8:(info.rankedVersion??7);
 const done=info.games.filter(g=>g.stage==='complete');
 const active=info.games.filter(g=>g.stage!=='complete');
 const statusChips=[
  '<span class="chip">Ranked v'+escapeHtml(version)+'</span>',
  '<span class="chip '+(info.ready?'chip-ok':'')+'">'+(info.ready?(v9?'Sepolia v9 Factory Ready':v8?'Sepolia v8 Factory Ready':'Sepolia v7 Factory Ready'):'Awaiting First v'+escapeHtml(version)+' Contract Provisioning')+'</span>',
  '<span class="chip">'+escapeHtml(info.free)+' Match Slots Free</span>',
  v9?'<span class="chip chip-ok">Ranked v9 · Linked Supply, Hangar Defence &amp; Full Prize Pool</span>':'',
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
  :'<p class="muted">No completed replay is available here yet. Finished matches appear automatically here and in <a href="/jury">Jury</a>, without a wallet connection.</p>';

 return '<section class="landing-panel"><div class="spread"><div><div class="tag">RANKED V'+escapeHtml(version)+' · ETHEREUM SEPOLIA</div><h2>Live Server &amp; Completed Jury Replays</h2></div><a class="open" href="/jury">Open Jury Directory ↗</a></div>'+
  '<div class="chips">'+statusChips+(active.length?'<span class="chip">'+active.length+' Active Match'+(active.length===1?'':'es')+'</span>':'')+'</div>'+
  replayList+'</section>';
}

function tutorialsSection(info){
 const ft=featuredTrailer;
 const ftYt=/^[A-Za-z0-9_-]{11}$/.test(ft.youtubeId)?ft.youtubeId:'';
 const ftMedia=ftYt
  ?'<div class="tutorial-video" data-yt="'+escapeHtml(ftYt)+'" role="button" tabindex="0" aria-label="Play '+escapeHtml(ft.title)+' on YouTube"><img loading="lazy" alt="'+escapeHtml(ft.title)+'" src="https://i.ytimg.com/vi/'+escapeHtml(ftYt)+'/maxresdefault.jpg"><span class="play-pill">▶ Watch Trailer · '+escapeHtml(ft.duration)+'</span></div>'
  :nativeVideo(ft);
 const ftBullets='<ul class="tutorial-chapters">'+ft.highlights.map(h=>'<li>'+escapeHtml(h)+'</li>').join('')+'</ul>';
 const ftYtLink=ftYt?'<a class="open" rel="noreferrer" target="_blank" href="https://youtu.be/'+escapeHtml(ftYt)+'">Watch on YouTube ↗</a>':'';
 const trailerCard='<article class="trailer-featured">'+ftMedia+'<div class="tutorial-body"><div class="tag">'+escapeHtml(ft.badge)+' · '+escapeHtml(ft.duration)+'</div><h3>'+escapeHtml(ft.title)+'</h3><p>'+escapeHtml(ft.summary)+'</p>'+ftBullets+mediaDetails(ft)+'<div class="tutorial-actions">'+ftYtLink+'<a class="btn-link cta" style="padding:9px 16px;min-height:38px;font-size:14px" href="/how-to-play">How to play →</a><a class="open" href="/matches">Find a match</a></div></div></article>';
 const cards=tutorials.map(t=>{
  const safeId=/^[A-Za-z0-9_-]{11}$/.test(t.youtubeId)?t.youtubeId:'';
  const media=safeId
   ?'<div class="tutorial-video" data-yt="'+escapeHtml(safeId)+'" role="button" tabindex="0" aria-label="Play '+escapeHtml(t.title)+' on YouTube"><img loading="lazy" alt="'+escapeHtml(t.title)+'" src="https://i.ytimg.com/vi/'+escapeHtml(safeId)+'/hqdefault.jpg"><span class="play-pill">▶ Watch · '+escapeHtml(t.duration)+'</span></div>'
   :nativeVideo(t);
  const chapters='<ul class="tutorial-chapters">'+t.chapters.map(c=>'<li>'+escapeHtml(c)+'</li>').join('')+'</ul>';
  const ytLink=safeId?'<a class="open" rel="noreferrer" target="_blank" href="https://youtu.be/'+escapeHtml(safeId)+'">Watch on YouTube ↗</a>':'';
  return '<article class="tutorial-card">'+media+'<div class="tutorial-body"><div class="tag">'+escapeHtml(t.episode)+' · '+escapeHtml(t.audience)+' · '+escapeHtml(t.duration)+'</div><h3>'+escapeHtml(t.title)+'</h3><p>'+escapeHtml(t.summary)+'</p>'+chapters+mediaDetails(t)+'<div class="tutorial-actions">'+ytLink+'<a class="open" href="'+escapeHtml(t.actionHref)+'">'+escapeHtml(t.actionLabel)+'</a></div></div></article>';
 }).join('');
 return '<section id="tutorials" class="landing-panel"><div class="spread"><div><div class="tag">TRAILER &amp; VIDEO GUIDES</div><h2>Watch cipheX in Action</h2></div><a class="open" href="/how-to-play">How to play →</a></div>'+trailerCard+'<div data-open-games>'+openGamesSection(info)+'</div><p class="media-provenance">These guides cover v9. Footage uses local FHE mock examples and explanatory checkout/invitation diagrams; it is not a new recording of the online interface. Available modes depend on the deployed ruleset. Historical matches keep their original rules.</p><div class="tutorial-grid">'+cards+'</div></section>';
}

function render(info=null){
 const v9=Boolean(info?.v9Ready),v8=Boolean(info?.v8Ready||v9),version=v9?9:v8?8:(info?.rankedVersion??7);
 updateLanding(root,`
 <header>
  <a class="site-brand" href="/" aria-label="cipheX home"><img src="/ciphex-logo-relic-transparent-v2.png" width="1983" height="793" alt="cipheX"></a>
  <span class="badge">RANKED V${escapeHtml(version)}</span>
  <span class="network">● Sepolia</span>
  <nav class="top-nav">
   <a href="/create">Create lobby</a>
   <a href="/matches">Matches</a>
   <a href="/how-to-play">How to play</a>
   <a href="#tutorials">Videos</a>
   <a rel="noreferrer" target="_blank" href="https://github.com/Claoo/ciphex">GitHub ↗</a>
  </nav>
 </header>

 <section class="hero">
  <div class="hero-copy">
   <div class="tag">CONFIDENTIAL MULTIPLAYER STRATEGY · ZAMA FHEVM</div>
   <h1>Hidden garrisons, encrypted secrets, verifiable outcomes.</h1>
   <p class="lead">cipheX is a turn-based hex strategy game for 2–8 human or NPC players on Ethereum Sepolia. Territory ownership is public, while Attack strengths, Fleet Reserves, XKey fragments, X fragments, and Safe Retreat Code progress stay encrypted on-chain with Zama FHEVM until settlement.</p>
   <div class="hero-actions">
    <a class="btn-link cta" href="/create">Create lobby →</a>
    <a class="btn-link secondary" href="/how-to-play">How to play</a>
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

 ${tutorialsSection(info)}

 ${liveMatchesSection(info)}

 <section class="landing-grid">
  <article class="landing-card">
   <div class="tag">ENCRYPTED ON-CHAIN (FHEVM)</div>
   <h2>What stays confidential during play</h2>
   <ul class="feature-list">
    <li><b>Attack &amp; Fleet Reserves:</b> Hidden Attack strengths and Fleet Reserves are evaluated inside FHEVM without revealing numbers to opponents.</li>
    <li><b>XKey &amp; X fragments:</b> Players privately decrypt only fragments uncovered on systems they capture via per-seat reader ACLs.</li>
    <li><b>Safe Retreat Code:</b> ${v9?'Strict physical <code>U1–U3</code> retreat pieces hidden on the map (and active only while linked to your Capital) are required for victory and Attack protection.':'Physical Safe Retreat pieces hidden on the map (or duplicate XKey pieces in earlier rules) unlock victory and Attack protection.'}</li>
    <li><b>Confidential game credits:</b> Stakes and escrow use ERC-7984 <code>cZAMAMock</code> shielded tokens on Sepolia.</li>
   </ul>
  </article>
  <article class="landing-card">
   <div class="tag">PUBLIC &amp; VERIFIABLE (SEPOLIA)</div>
   <h2>What stays transparent</h2>
   <ul class="feature-list">
    <li><b>Board &amp; territory ownership:</b> Every player and spectator sees the hex map, capitals, supply links, ownership changes, and move routes.</li>
    <li><b>On-chain rule enforcement:</b> The deployed match factory, checkout and game contracts enforce turn legality, capture rules, Defence shields, combat, and settlement on Sepolia.</li>
    <li><b>Post-settlement proof:</b> Winning publications verify Zama public decryption proofs on-chain before releasing payouts.</li>
    <li><b>Auditable Jury replays:</b> After settlement, anyone can switch between Observer and individual player perspectives without a wallet.</li>
   </ul>
  </article>
 </section>

 <section class="landing-panel">
  <div class="tag">RANKED V${escapeHtml(version)} GAME MODES</div>
  <h2>How FHEVM &amp; Ranked v${escapeHtml(version)} mechanics work</h2>
  <p>${v9
   ?'Claim systems connected by an unbroken <b>Link to Capital</b> to assemble 6 <b>XKey</b>, 4 <b>X</b>, and 3 strict physical <b>Safe Retreat (U1–U3)</b> pieces. Capitals defend with <b>Capital Attack + Fleet Reserve (Hangar Defence)</b>, and the Winner Takes Full Prize Pool plus Unclaimed &amp; Neutral Loot.'
   :'Claim systems to assemble 6 <b>XKey</b> fragments and 4 <b>X</b> fragments, decode <b>X</b>, and complete all 3 pieces of the <b>Safe Retreat Code</b> to win and protect eligible Attack at settlement.'}</p>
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

 <footer class="landing-footer"><p><a href="/matches">Matches</a> · <a href="/archives">Archives</a> · <a href="/how-to-play">How to play</a> · <a href="/support.html">Bugs &amp; Features</a></p>
  <p><b>Notice:</b> This project is not audited, endorsed or operated by Zama. Use at your own risk.</p>
  <p>Built for the Zama Developer Competition · Ethereum Sepolia testnet · <a rel="noreferrer" target="_blank" href="https://github.com/Claoo/ciphex">github.com/Claoo/ciphex ↗</a></p>
 </footer>`);
}

render();

root.addEventListener('click',ev=>{
 const chapter=ev.target.closest('[data-media-time]');
 if(chapter){ev.preventDefault();seekChapter(chapter.closest('article')?.querySelector('video'),Number(chapter.dataset.mediaTime));return;}
 const box=ev.target.closest('.tutorial-video[data-yt]');
 if(!box)return;
 const id=box.dataset.yt;
 if(!/^[A-Za-z0-9_-]{11}$/.test(id))return;
 box.innerHTML='<iframe src="https://www.youtube-nocookie.com/embed/'+id+'?autoplay=1&rel=0" title="cipheX tutorial video" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>';
 box.removeAttribute('data-yt');
});
root.addEventListener('keydown',ev=>{
 if((ev.key==='Enter'||ev.key===' ')&&ev.target.closest('.tutorial-video[data-yt]')){
  ev.preventDefault();ev.target.closest('.tutorial-video[data-yt]').click();
 }
});

fetch('/api',{
 method:'POST',
 headers:{'X-Ranked':'1','Content-Type':'application/json'},
 cache:'no-store',
 body:JSON.stringify({op:'list',scope:'jury'})
}).then(r=>r.ok?r.json():null).then(info=>{
 if(info&&!info.error)render(info);
}).catch(()=>{});
