import * as e from './ethers.mjs';
import {maps} from './maps.mjs';
import {economyFor,prizeCost,openingReserve,isOpening} from './openings.mjs';
import {layout,colors} from './rules.mjs';
const jury=location.pathname==='/jury',role=jury?'jury':'player',root=document.getElementById('root');
document.title='cipheX · '+(jury?'Jury':'Ranked');
for(const [rel,href] of [['stylesheet','/directory.css'],['manifest','/'+role+'.webmanifest']]){
 const link=document.createElement('link');link.rel=rel;link.href=href;document.head.append(link)
}
navigator.serviceWorker?.register('/sw.js').catch(()=>{});
let code=jury?null:new URLSearchParams(location.hash.slice(1)).get('invite');
const short=a=>a?a.slice(0,6)+'…'+a.slice(-4):'';
const cash=v=>v.toLocaleString('en-US');
let login=jury?'':sessionStorage.getItem('ranked.lobby'),data,selected,mode='home',active=false,timer;
let size=4,humans=1,rounds=30,visibility='private',mm;
const $=id=>document.getElementById(id);
function msg(s){
 const toast=$('toast');toast.classList.toggle('ok',/^(Link copied|Invitation|Review the match|Confirm access)/.test(s));toast.textContent=s;toast.hidden=!s;clearTimeout(timer);
 if(s)timer=setTimeout(()=>toast.hidden=true,6500)
}
$('toast').onclick=()=>msg('');
const button=(key,title,c='',off=false)=>'<button data-op="'+key+'" class="'+c+'" '+(off?'disabled':'')+'>'+title+'</button>';
const playerMix=(humans,npcs)=>humans+' human '+(humans===1?'player':'players')+' · '+npcs+' '+(npcs===1?'NPC':'NPCs');
const abbrev=(c)=>playerMix(c.humans,c.npcs)+' · '+c.rounds+' rounds';
const badge=x=>'<span class="badge">'+x+'</span>';
const link=(id,text,c='')=>'<a class="open '+c+'" href="/'+role+'?match='+encodeURIComponent(id)+'">'+text+' ↗</a>';
const pic=m=>{
 const p=m.cells.map(([q,r])=>[Math.sqrt(3)*(q+r/2),1.5*r]);
 const x=p.map(([x])=>x),y=p.map(([,y])=>y),a=Math.min(...x),b=Math.min(...y);
 return '<svg class="preview" aria-label="'+m.name+'" viewBox="'+[a-1.1,b-1.1,Math.max(...x)-a+2.2,Math.max(...y)-b+2.2].join(' ')+'">'+p.map(([x,y],i)=>{
  const k=m.homes.indexOf(i),c=colors[k]||'#5e86a7';
  return '<g transform="translate('+x+' '+y+')"><polygon points="0,-.93 .81,-.465 .81,.465 0,.93 -.81,.465 -.81,-.465" stroke="'+c+'" stroke-width=".045" fill="'+c+'" fill-opacity="'+(k<0?.13:.5)+'"/>'+(k<0?'':'<text text-anchor="middle" fill="#fff" y=".23" font-size=".65">P'+(k+1)+'</text>')+'</g>'
 }).join('')+'</svg>'
};
async function request(op,other={}){
 const res=await fetch('/api',{method:'POST',headers:{'X-Ranked':'1','Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({op,login,code,...other})});
 const body=await res.json();if(!res.ok||body.error)throw Error(body.error||'Access denied. Check the signature and refresh the list.');return body
}
function wallet(){
 const w=window.ethereum;mm=w?.providers?.find(x=>x.isMetaMask)||w;
 if(!mm?.isMetaMask)throw Error('Use the Chrome profile with MetaMask.');
 return mm;
}
const sign=(msg,address)=>wallet().request({method:'personal_sign',params:[e.hexlify(e.toUtf8Bytes(msg)),address]});
async function identify(){
 const w=wallet(),[a]=await w.request({method:'eth_requestAccounts'}),address=e.getAddress(a);
 const {key,message}=await request('challenge',{address});
 const r=await request('identify',{key,address,signature:await sign(message,address)});
 if((await w.request({method:'eth_accounts'}))[0]?.toLowerCase()!==address.toLowerCase())throw Error('The wallet account changed.');
 login=r.login;sessionStorage.setItem('ranked.lobby',login);
}
function header(){
 return '<header><div class="brand"><svg viewBox="0 0 42 46" width="32" fill="none" stroke="#77f1d4" stroke-width="2.7"><path d="M21 2 39 13v20L21 44 3 33V13Z M12 14v18m18-18v18M12 23h18"/></svg>cipheX</div>'+badge(jury?'JURY':'RANKED')+'<span class="network">● Sepolia</span>'+
 (mode!=='home'?button('home','← Home'):'')+(jury?'<a href="/player">Player ↗</a>':data.actor?button('logout',short(data.actor)+' · Sign out'):button('connect','Connect MetaMask'))+'</header>';
}
function roomTile(r){
 const c=r.config,m=layout(c.humans+c.npcs);
 return '<div class="tile">'+pic(m)+'<div><div class="tag">'+(r.invitation>=0?'Invitation':r.host?'Organizer':r.member?'Joined':'Public')+'</div><h3>'+m.name+' · '+r.id.slice(-5)+'</h3><small>'+abbrev(c)+'</small><p>'+r.seats.filter(s=>s.address).length+' / '+c.humans+' seats accepted</p></div>'+button('open:'+r.id,'Lobby →')+'</div>'
}
function gameTile(t){
 const c=t.config,m=layout(c.humans+c.npcs),me=t.users.indexOf(data.actor),done=t.stage==='complete';
 const finalizing=!done&&t.winner!==undefined;
 const status=finalizing?(t.names[t.winner]?t.names[t.winner]+' wins · Finalizing':'No winner · Finalizing'):
  t.pause||(done?'Replay available':t.stage==='input'?(me===t.turn?'Your turn':t.names[t.turn]+' to move'):t.turn===null?'Preparing the match':'Processing move');
 return '<section class="liveTile">'+pic(m)+'<div><div class="tag">'+status+'</div><h2>'+m.name+' <small>#'+t.id.slice(-5)+'</small></h2><small>'+abbrev(c)+'</small><p>'+t.users.map((a,i)=>t.names[i]).join(' · ')+'</p><div class="sub">'+(t.round?'Round '+t.round+ ' of '+c.rounds+' · ':'')+cash(economyFor(c).stake)+' cZAMAMock</div></div>'+
 link(t.id,done||finalizing?'View results':jury||!c.humans||data.actor&&me<0?'Watch':'Continue match','cta')+'</section>'
}
function quickPlay(games){
 if(data.actor&&data.canHost===false)return '';
 const pending=data.rooms.find(r=>r.host&&r.config.humans===1&&r.config.npcs===3&&r.config.rounds===30&&isOpening(r.config));
 if(games.some(t=>t.users.includes(data.actor)&&t.stage!=='complete'&&isOpening(t.config)))return '<h2>Your matches</h2>';
 const cta=pending?button('open:'+pending.id,'Back to lobby','cta'):button('quick','Play on Crux →','cta');
 return '<section class="solo">'+pic(layout(4))+'<div><div class="tag">Quick start · Crux</div><h2>You versus three NPCs</h2><p>Collect six XKey fragments and four X fragments to decode X. Complete the three pieces of the Safe Retreat Code to win and protect your troops. Each newly found XKey duplicate fills one missing piece.</p><div class="sub">49 systems · 30 rounds · 10 troops in your capital + 20 in reserve</div></div><div>'+cta+'<small>Sponsored test stake and gas</small></div></section>';
}
function dashboard(){
 const invited=data.rooms.filter(x=>x.invitation>=0);
 const games=data.games.slice().sort((a,b)=>Number(a.stage==='complete')-Number(b.stage==='complete')||Number(b.users.includes(data.actor))-Number(a.users.includes(data.actor)));
 const groups=[['Invitations',invited],['My lobbies',data.rooms.filter(r=>r.member)],['Public lobbies',data.rooms.filter(r=>!r.member&&r.invitation<0)]];
 return '<div class="spread"><div><div class="tag">ZAMA · '+data.free+' match slots available</div><h1>'+(jury?'Spectator':'Ranked matches')+'</h1></div>'+(jury?'':button('new','＋ New match','cta',Boolean(data.actor&&data.canHost===false)))+'</div>'+
 (data.preview&&!jury?'<p class="muted">Public preview. Watch matches or accept an invitation with MetaMask. Sponsored starts are available to the organizers.</p>':'')+
 (code&&!invited.length&&!jury?'<p class="muted">Connect the invited wallet. The invite may have been used or revoked.</p>':'')+
 (!jury&&invited.length?'<h2>Invitations</h2>'+invited.map(roomTile).join(''):'')+
 (jury?'':quickPlay(games))+'<div class="games">'+games.map(gameTile).join('')+'</div>'+
 (jury?'<p>During play, the spectator sees public state. Replay from any player view after settlement.</p>':
 groups.slice(1).map(([name,list])=>'<h2>'+name+'</h2>'+(list.length?list.map(roomTile).join(''):'<p class="muted">No open lobbies.</p>')).join('')+
 '<p class="muted">Lobby sign-in verifies your wallet. Authorize your game session separately after joining a match. The test sponsor covers the stakes and gas.</p><a href="/jury" target="_blank">Open spectator view ↗</a>')
}
function creator(){
 const m=layout(size),fee=prizeCost(size,rounds);
 const opts=(k,a,value)=>'<div class="options">'+a.map(([v,t])=>button(k+':'+v,t,value===v?'chosen':'')).join('')+'</div>';
 return '<div class="spread"><h1>New match</h1>'+badge('RANKED')+'</div><div class="atlas">'+maps.map(a=>button('map:'+a.n,pic(a)+'<b>'+a.name+'</b><small>'+a.n+' seats</small>',size===a.n?'chosen':'')).join('')+'</div>'+
 '<div class="create"><section><div class="tag">Match setup</div><h2>'+playerMix(humans,size-humans)+'</h2>'+
 opts('humans',Array.from({length:size+1},(_,i)=>[i,String(i)]),humans)+
 '<p>'+(humans?'Take the first seat and invite the other players.':'Set up an NPC-only match and watch as a spectator.')+'</p><h3>Rounds</h3>'+opts('rounds',[5,15,30,50].map(x=>[x,String(x)]),rounds)+
 (rounds===5?'<p class="red">For a full game, choose 30 rounds to give players time to uncover the secret.</p>':'')+
 (humans>1?'<h3>Access</h3>'+opts('visibility',[['private','Invite only'],['public','Public']],visibility):'')+
 '</section><section><div class="tag">'+m.cells.length+' systems · '+size+' seats</div><h2>'+m.name+'</h2><p>Capital 10 · Reserve '+openingReserve(rounds)+' · Neutrals start with 0–2 troops</p><p>A repelled attack adds one troop to the target. Systems that revert to neutral on elimination keep their troops.</p>'+
 '<h2>'+cash(fee.prizePool)+' <small>cZAMAMock prize pool</small></h2>'+
 '<p>Per sponsored seat · '+cash(fee.territory)+' troops and reserve · '+cash(fee.prize)+' prize contribution · '+cash(fee.fee)+' game fee.</p>'+
 '<p>The sponsor covers '+cash(fee.stake)+' cZAMAMock and gas. Connect MetaMask to register your payout address on Sepolia.</p>'+
 button('create',data.actor?'Create lobby':'Connect and create lobby','cta')+'</section></div>'
}

function roomPanel(r){
 const c=r.config,m=layout(c.humans+c.npcs),economy=economyFor(c),stake=economy.stake,missing=r.seats.filter(s=>!s.address).length;
 const enough=data.free>0&&BigInt(data.share)>0n&&stake+data.held<=data.treasury;
 const seats=Array.from({length:m.n},(_,i)=>{
  const s=r.seats[i];
  let title='NPC',action='';
  if(s){
   title=s.address?(s.mine?'You · ':'')+short(s.address):s.reserved?'Reserved '+short(s.invite):'Open seat';
   if(r.host&&!s.address)action='<div class="invite">'+button('copy:'+i,'Copy invitation')+
      '<input aria-label="Address for P'+(i+1)+'" id="addr'+i+'" autocomplete="off" placeholder="0x… optional" value="'+(s.invite||'')+'">'+
      button('reserve:'+i,'Reserve')+button('clear:'+i,'Generate new link')+'</div>';
   else if(s.eligible)action=button('join:'+i,data.actor?'Accept seat':'Connect and join','cta');
   else if(s.mine&&!r.host)action=button('leave:'+i,'Leave lobby');
  }
  return '<div class="seat"><b style="color:'+colors[i]+'">P'+(i+1)+' · '+title+'</b>'+action+'</div>'
 }).join('');
 const status=missing?'Waiting for '+missing+' more '+(missing===1?'player.':'players.'):!enough?'The sponsor has no match slots available.':r.host?'Ready to start on Sepolia.':'Waiting for the organizer to start.';
 return '<div class="tag">Lobby · '+(c.visibility==='private'?'Private':'Public')+' · '+r.id.slice(-5)+'</div><h1>'+m.name+'</h1><div class="create lobby"><section><h2>'+abbrev(c)+'</h2>'+seats+
 (r.host&&missing?'<small>Share each link with one player. Reserve the seat by wallet address to restrict who can use the link. Generating a new link clears the reservation and revokes the old invite.</small>':'')+
 '</section><section>'+pic(m)+'<h2>'+status+'</h2><p>'+cash(stake)+' cZAMAMock · total sponsored stake</p>'+
 (economy.prizePool?'<p><b>'+cash(economy.prizePool)+' cZAMAMock prize pool.</b> Paid in full to a human winner. If an NPC wins or the match ends without a winner, the prize contribution returns to the sponsor. Safe Retreat Code payouts go to the registered MetaMask wallets.</p>':'')+
 (r.host?'<p>Starting authorizes up to 0.00099 SepETH from the sponsor. The match will appear in the jury view.</p>'+(isOpening(c)&&!data.ready?'<p class="green">The first match also deploys the shared contracts required for this version within the same budget. You can follow each confirmation.</p>':'')+'<div class="options">'+button('start','Sign match start','cta',!r.ready||!enough)+button('cancel','Cancel lobby','red')+'</div>':'')+'</section></div>';
}
let previous='',version=0,verifySession=!!login;
function render(){
 const room=data.rooms.find(r=>r.id===selected);
 if(mode==='room'&&!room){selected=null;mode='home'}
 root.innerHTML=header()+(mode==='new'?creator():mode==='room'?roomPanel(room):dashboard());
}
async function refresh(force=false){
 const v=++version;
 const info=await request('list');
 if(verifySession&&info.actor){
  let account;
  try{[account]=await wallet().request({method:'eth_accounts'})}catch{}
  verifySession=false;
  if(account?.toLowerCase()!==info.actor.toLowerCase()){reset();return refresh(true)}
 }
 if(v!==version||!force&&(active||document.activeElement?.tagName==='INPUT'))return;
 if(mode==='room'&&info.games.some(t=>t.id===selected)){
  location.assign('/'+role+'?match='+encodeURIComponent(selected));return;
 }
 const signature=JSON.stringify(info);
 if(!force&&signature===previous)return;
 if(login&&!info.actor){login='';sessionStorage.removeItem('ranked.lobby')}
 data=info;previous=signature;render();
}
function reset(){
 login='';sessionStorage.removeItem('ranked.lobby');mode='home';selected=null;
}
function listen(){
 const w=window.ethereum?.providers?.find(x=>x.isMetaMask)||window.ethereum;
 w?.on?.('accountsChanged',accounts=>{
  if(!login||accounts[0]?.toLowerCase()===data?.actor?.toLowerCase())return;
  const old=login;reset();void request('logout',{login:old}).catch(()=>{});void refresh(true).catch(()=>{});
 });
}
if(!jury)listen();
async function action(key){
 const [op,v]=key.split(':'),i=Number(v);
 if(op==='home'){mode='home';selected=null;history.replaceState(null,'','/'+role);code=null}
 else if(op==='new')mode='new';
 else if(op==='map'){size=i;humans=Math.min(size,humans)}
 else if(op==='humans')humans=i;
 else if(op==='rounds')rounds=i;
 else if(op==='visibility')visibility=v;
 else if(op==='open'){selected=v;mode='room'}
 else {
  const r=data.rooms.find(r=>r.id===selected);
  if(op==='copy'){
   const url=location.origin+'/player#invite='+r.seats[i].code;
   try{await navigator.clipboard.writeText(url);msg('Link copied. Open it in the invitee’s Chrome profile on this computer.')}
   catch{window.prompt('Copy invitation',url)}
   return;
  }
  if(op==='logout'){const old=login;reset();await request('logout',{login:old})}
  else{
   if(!data.actor){msg('Confirm lobby access in MetaMask.');await identify();msg('')}
   const q={id:r?.id,revision:r?.revision,seat:i};
   if(op==='create'||op==='quick'){
    if(op==='quick'){size=4;humans=1;rounds=30;visibility='private'}
    const config={humans,npcs:size-humans,rounds,visibility:humans>1?visibility:'private'};
    selected=(await request('room',{config})).id;mode='room';
   }else if(op==='reserve'||op==='clear'){
    const address=op==='clear'?'':$('addr'+i).value.trim();
    if(op==='reserve'&&(!e.isAddress(address)||address===e.ZeroAddress))throw Error('Enter a valid Ethereum address.');
    await request('reserve',{...q,address});msg(address?'Invitation sent to the lobby.':'New invitation created. The previous link has expired.');
   }else if(['join','cancel','leave'].includes(op)){
    await request(op,q);
    if(op!=='join'){selected=null;mode='home'}
    if(code){history.replaceState(null,'','/player');code=null}
   }else if(op==='start'){
    const w=wallet();
    const [current]=await w.request({method:'eth_requestAccounts'});
    if(e.getAddress(current)!==data.actor)throw Error('Connect the organizer’s wallet.');
    if(Number(await w.request({method:'eth_chainId'}))!==11155111)await w.request({method:'wallet_switchEthereumChain',params:[{chainId:'0xaa36a7'}]});
    const {key,message,gas}=await request('quote',q);
    msg('Review the match and budget in MetaMask.');
    const signature=await sign(message,data.actor);
    msg('Starting the match. You can authorize your session once the game accounts are ready.');
    const {id}=await request('start',{...q,key,gas,signature});
    location.assign('/player?match='+encodeURIComponent(id));return;
   }
  }
  await refresh(true);return;
 }
 render();
}
root.addEventListener('click',async ev=>{
 const b=ev.target.closest('button[data-op]');if(!b||active||b.disabled)return;
 active=true;version++;b.disabled=true;
 try{await action(b.dataset.op)}
 catch(err){msg(err.code===4001?'Signature declined.':err.message);await refresh(true).catch(()=>{})}
 finally{active=false;b.disabled=false}
});
async function poll(){
 if(active)return;
 try{await refresh()}
 catch{msg('Lobby unavailable. Retrying…')}
}
void poll();setInterval(poll,5000);
