import * as e from './ethers.mjs';
import {maps} from './maps.mjs';
import {boardFor,economyFor,fundingFor,prizeCost,openingReserve,isOpening,playerFunded} from './openings.mjs';
import {layout,colors} from './rules.mjs';
import {backingUnitsPerCreditUnit,creditAmount,creditUnits,creditWallet,visibleBacking,encryptedPaymentData} from './credits.mjs';
const jury=location.pathname==='/jury',role=jury?'jury':'player',root=document.getElementById('root');
document.title='cipheX · '+(jury?'Jury':'Ranked');
for(const [rel,href] of [['stylesheet','/directory.css'],['manifest','/'+role+'.webmanifest']]){
 const link=document.createElement('link');link.rel=rel;link.href=href;document.head.append(link)
}
navigator.serviceWorker?.register('/sw.js').catch(()=>{});
const initialRoute=new URLSearchParams(location.hash.slice(1));
const creditReturn=jury?null:initialRoute.get('credits');
let code=jury?null:initialRoute.get('invite');
const short=a=>a?a.slice(0,6)+'…'+a.slice(-4):'';
const cash=v=>v.toLocaleString('en-US');
let login=jury?'':sessionStorage.getItem('ranked.lobby'),data,selected,mode=creditReturn==null?'home':'credits',active=false,timer;
let size=4,humans=1,rounds=30,visibility='private',funding='sponsor',mm;
let guest=false;
let requestedCredits=initialRoute.get('amount')??'32.5',creditAccount='',creditNotice='',creditBacking=null;
const $=id=>document.getElementById(id);
function msg(s){
 const toast=$('toast');toast.classList.toggle('ok',/^(Link copied|Invitation|Review the match|Confirm access)/.test(s));toast.textContent=s;toast.hidden=!s;clearTimeout(timer);
 if(s)timer=setTimeout(()=>toast.hidden=true,6500)
}
$('toast').onclick=()=>msg('');
const button=(key,title,c='',off=false)=>'<button data-op="'+key+'" class="'+c+'" '+(off?'disabled':'')+'>'+title+'</button>';
const playerMix=(humans,npcs)=>humans+' human '+(humans===1?'player':'players')+' · '+npcs+' '+(npcs===1?'NPC':'NPCs');
const abbrev=(c)=>(c.version?'v'+c.version+' · ':'')+(c.guest?'1 browser guest · '+c.npcs+' NPC':playerMix(c.humans,c.npcs))+' · '+c.rounds+' rounds · '+(c.funding==='maker'?'Play by Link':playerFunded(c)?'Player-funded':'Sponsored');
const badge=x=>'<span class="badge">'+x+'</span>';
const link=(id,text,c='')=>'<a class="open '+c+'" href="/'+role+'?match='+encodeURIComponent(id)+'">'+text+' ↗</a>';
const pic=(m,positions)=>{
 const p=m.cells.map(([q,r])=>[Math.sqrt(3)*(q+r/2),1.5*r]);
 const x=p.map(([x])=>x),y=p.map(([,y])=>y),a=Math.min(...x),b=Math.min(...y);
 return '<svg class="preview" aria-label="'+m.name+(positions?' starting capitals':'')+'" viewBox="'+[a-1.1,b-1.1,Math.max(...x)-a+2.2,Math.max(...y)-b+2.2].join(' ')+'">'+p.map(([x,y],i)=>{
  const k=m.homes.indexOf(i),option=positions?.[k],c=colors[option?.seat??k]||'#5e86a7';
  const control=option?.key?' class="capital-option" role="button" tabindex="0" data-op="'+option.key+'" aria-label="'+option.action+'"':'';
  return '<g'+control+' transform="translate('+x+' '+y+')"><polygon points="0,-.93 .81,-.465 .81,.465 0,.93 -.81,.465 -.81,-.465" stroke="'+(option?.mine?'#ffe174':c)+'" stroke-width="'+(option?.mine ? .14 : .045)+'" fill="'+c+'" fill-opacity="'+(k<0?.13:.5)+'"/>'+(k<0?'':'<text text-anchor="middle" fill="#fff" y=".23" font-size=".65">'+(option?m.labels[i]:'P'+(k+1))+'</text>')+'</g>'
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
 (!jury&&data.actor?button('chooseWallet','Switch wallet'):'')+
 (!jury&&mode!=='credits'&&data.credits?button('credits','Game Credits'):'')+
 (mode!=='home'?button('home','← Home'):'')+(jury?'<a href="/player">Player ↗</a>':data.actor?button('logout',short(data.actor)+' · Sign out'):button('connect','Connect MetaMask')+button('chooseWallet','Choose wallet'))+'</header>';
}
const pendingKey=address=>'ciphex.creditPurchase.'+address.toLowerCase();
const shieldKey=address=>'ciphex.confirmedShield.'+address.toLowerCase();
function pendingCredit(){
 if(!creditAccount)return null;
 try{return JSON.parse(sessionStorage.getItem(pendingKey(creditAccount)))}catch{return null}
}
function confirmedShield(){
 if(!creditAccount)return null;
 try{
  const receipt=JSON.parse(localStorage.getItem(shieldKey(creditAccount)));
  if(e.isHexString(receipt?.hash,32)&&receipt.wrapper===data.credits.wrapper&&/^[1-9]\d{0,19}$/.test(receipt.units))return receipt;
 }catch{}
 return null;
}
function creditsPanel(){
 const back=creditReturn?link(creditReturn,'Return to match'):'';
 if(!data.credits)return '<section class="solo"><div><h1>Game Credits</h1><p>This server has no Sepolia credit wrapper configured.</p>'+back+'</div></section>';
 const tx=pendingCredit(),shield=confirmedShield();
 return '<div class="spread"><h1>Game Credits</h1>'+back+'</div>'+
  '<section class="create credits"><section><div class="tag">SEPOLIA · TEST TOKENS</div><h2>Shield ZAMAMock</h2>'+
  '<p>Claim test ZAMAMock if you need it, then use <b>Shield and get credits</b> to convert it to cZAMAMock at 1:1.</p>'+
  '<label for="credit-amount">Credits to get</label><input id="credit-amount" type="text" inputmode="decimal" maxlength="21" autocomplete="off">'+
  '<p id="credit-quote"></p><div class="options">'+
  (tx?button('check-credits','Check transaction','cta'):button('shield-credits','Shield and get credits','cta')+
   (data.credits.faucet?button('claim-credits','Claim test ZAMAMock'):'') )+
  '</div><p id="credit-notice" role="status"></p></section>'+
  '<section><h2>Your credits</h2>'+
  (creditAccount?'<p>Wallet '+short(e.getAddress(creditAccount))+'</p>':'<p>Connect MetaMask to view your test token balance.</p>')+
  (creditBacking!=null?'<p><b>'+e.formatEther(creditBacking)+' ZAMAMock</b> available to shield.</p>':'')+
  (shield?'<p>Last Shield confirmed in this browser: <b>'+creditAmount(BigInt(shield.units))+' cZAMAMock</b>.</p>':'')+
  '<p>Shield a larger amount once and use it across player-funded games. Your last conversion is not a live balance.</p>'+
  (data.creditChoice&&creditAccount?'<h3>Play by Link payment</h3>'+sourceOptions(creditAccount)+
    '<p>Saved for this wallet in this browser. You can change it before paying. SepETH still covers gas.</p>':'')+
  '<p>MetaMask may ask for an approval and a Shield transaction. SepETH pays the transaction gas.</p>'+
  (e.isHexString(tx?.hash,32)?'<a rel="noreferrer" target="_blank" href="https://sepolia.etherscan.io/tx/'+tx.hash+'">Pending transaction on Sepolia ↗</a>':
   shield?'<a rel="noreferrer" target="_blank" href="https://sepolia.etherscan.io/tx/'+shield.hash+'">Confirmed Shield on Sepolia ↗</a>':'')+
  '</section></section>';
}
function syncCreditQuote(){
 const quote=$('credit-quote');
 try{
  const amount=creditAmount(creditUnits(requestedCredits));
  quote.textContent=amount+' ZAMAMock → '+amount+' cZAMAMock';
  for(const button of root.querySelectorAll('[data-op="shield-credits"],[data-op="claim-credits"]'))button.disabled=false;
 }catch(err){
  quote.textContent=err.message;
  for(const button of root.querySelectorAll('[data-op="shield-credits"],[data-op="claim-credits"]'))button.disabled=true;
 }
}
function creditStatus(text){
 creditNotice=text;
 if($('credit-notice'))$('credit-notice').textContent=text;
}
async function updateCreditAccount(){
 creditBacking=null;
 try{
  const [account]=await wallet().request({method:'eth_accounts'});
  creditAccount=account?e.getAddress(account):'';
  if(!creditAccount||!data?.credits)return;
  const backing=await visibleBacking(e,wallet(),data.credits,creditAccount);
  if(account.toLowerCase()===creditAccount.toLowerCase())creditBacking=backing;
 }catch{}
}
async function creditAction(op){
 if(jury||!data.credits)return;
 creditStatus('Connecting to MetaMask… If the prompt takes a moment, open the MetaMask extension to check for it.');
 const checkout=await creditWallet(e,wallet(),data.credits);
 creditAccount=checkout.address;
 const prior=pendingCredit();
 const complete=(tx,result)=>{
  if(result==null){creditStatus('Awaiting confirmation on Sepolia.');return false}
  sessionStorage.removeItem(pendingKey(tx.address));
  if(!result)throw Error('The transfer was not confirmed as requested. Check the transaction in MetaMask.');
  const amount=creditAmount(BigInt(tx.units));
  if(tx.action==='shield'){
   try{localStorage.setItem(shieldKey(tx.address),JSON.stringify(tx))}catch{}
  }
  creditStatus(tx.action==='claim'?'Received '+amount+' ZAMAMock. Shield it when ready.':
   tx.action==='approve'?'Approval confirmed. Choose Shield to continue.':'Added '+amount+' cZAMAMock to your wallet.');
  return true;
 };
 if(prior){
  complete(prior,await checkout.check(prior));await updateCreditAccount();render();return;
 }
 if(op==='check-credits'){render();return}
 const units=creditUnits(requestedCredits),value=units*backingUnitsPerCreditUnit;
 async function send(action,message){
  creditStatus(message+' The request may take a moment to appear in MetaMask.');
  let tx;
  const result=await checkout.send(action,units,pending=>{
   tx=pending;
   sessionStorage.setItem(pendingKey(pending.address),JSON.stringify(pending));
   creditStatus('Confirming on Sepolia…');
  });
  return complete(tx,result);
 }
 if(op==='claim-credits'){
  if(!data.credits.faucet)throw Error('Test token claiming is available for the Zama mock pair.');
  if(units>1_000_000_000_000n)throw Error('Claim up to 1,000,000 test tokens per transaction.');
  await send('claim','Confirm your test ZAMAMock claim in MetaMask.');
 }else{
  if(await checkout.balance()<value)throw Error('Your ZAMAMock balance is too low. Claim or add test backing first.');
  if(await checkout.allowance()!==value&&!await send('approve','Approve this exact ZAMAMock amount in MetaMask.')){render();return}
  await send('shield','Confirm Shield in MetaMask.');
 }
 await updateCreditAccount();
 render();
}
function roomTile(r){
 const c=r.config,m=layout(c.humans+c.npcs);
 if(r.checkout)return '<div class="tile">'+pic(m)+'<div><h3>'+m.name+'</h3><p>'+
  (r.checkout.confirmed?'Gas prepaid · waiting for a slot':'Waiting for gas payment')+'</p></div>'+button('open:'+r.id,'Funding →')+'</div>';
 const count=r.openPublicSeats;
 const availability=!r.member&&r.invitation<0&&count>0?count+' public '+(count===1?'seat':'seats')+' open':
  r.seats.filter(s=>s.address).length+' / '+c.humans+' seats accepted';
 return '<div class="tile">'+pic(m)+'<div><div class="tag">'+(r.invitation>=0?'Invitation':r.host?'Organizer':r.member?'Joined':'Public')+'</div><h3>'+m.name+' · '+r.id.slice(-5)+'</h3><small>'+abbrev(c)+'</small><p>'+availability+'</p></div>'+button('open:'+r.id,'Lobby →')+'</div>'
}
const choiceKey=owner=>'ciphex.linkSource.'+owner.toLowerCase();
function fromCredits(owner,receiver){
 return receiver&&owner&&localStorage.getItem(choiceKey(owner))==='credits';
}
function sourceOptions(owner){
 const encrypted=fromCredits(owner,true);
 return '<div class="options sources" role="group" aria-label="Payment source">'+
  button('source:credits','cZAMAMock',encrypted?'chosen':'')+
  button('source:backing','ZAMAMock',encrypted?'':'chosen')+'</div>';
}
const pendingLink=id=>'ciphex.linkBacking.'+id;
function savedLink(t){
 const stored=localStorage.getItem(pendingLink(t.id));
 return e.isHexString(stored,32)&&stored!==t.makerPayment.rejected?stored:null;
}
function paymentPanel(t){
 const p=t.makerPayment,encrypted=fromCredits(data.actor,p.receiver),price=creditAmount(BigInt(p.amount)/backingUnitsPerCreditUnit);
 const verify='<details><summary>Already sent funding?</summary><input id="backing-'+t.id+'" aria-label="Funding transaction hash" placeholder="Transaction hash">'+button('recoverBacking:'+t.id,'Verify transaction')+'</details>';
 if(p.hash)return '<p role="status">Checking your payment on Sepolia. Wait for verification before paying again.</p>'+verify;
 if(savedLink(t))return '<p>Payment submitted</p>'+button('linkBacking:'+t.id,'Check game funding','cta')+verify;
 const error=p.error?.startsWith('Encrypted payment declined')?'Payment declined. Check your shielded credits.':
  p.error?'The previous transaction did not fund this arena.':'';
 return '<div class="link-payment"><div class="sub">Pay from '+short(data.actor)+'</div>'+
  (p.receiver?sourceOptions(data.actor):'')+
  '<p>'+(encrypted?'Use shielded credits. No new conversion.':'Convert ZAMAMock directly into the arena.')+'</p>'+
  (error?'<p role="status">'+error+'</p>':'')+
  button('linkBacking:'+t.id,'Pay '+price+(encrypted?' cZAMAMock':' ZAMAMock'),'cta')+verify+'</div>';
}

function visibleGames(){
 return data.games.filter(t=>jury||t.users.includes(data.actor)||t.hostedGuest);
}
function canArchive(t){
 return t.stage==='complete'||t.slotPaused===true;
}
function archiveKey(){
 return 'ranked.archive.'+data.actor.toLowerCase();
}
function archiveIds(){
 if(jury||!data.actor)return new Set();
 try{
  const saved=JSON.parse(localStorage.getItem(archiveKey()));
  return new Set(Array.isArray(saved)?saved.filter(id=>typeof id==='string'&&/^ranked-[a-z0-9-]+$/.test(id)):[]);
 }catch{return new Set()}
}
function inArchive(t,ids){
 return canArchive(t)&&ids.has(t.id);
}
function updateArchive(id,restore){
 const match=visibleGames().find(t=>t.id===id);
 if(jury||!data.actor||!match||!canArchive(match))throw Error('Only completed or paused matches can be archived.');
 const ids=archiveIds();
 if(restore)ids.delete(id);
 else ids.add(id);
 localStorage.setItem(archiveKey(),JSON.stringify([...ids]));
}
function gameTile(t,archived=false){
 const c=t.config,m=boardFor(c),me=t.users.indexOf(data.actor),done=t.stage==='complete';
 const finalizing=!done&&t.winner!==undefined;
 const status=finalizing?(t.names[t.winner]?t.names[t.winner]+' wins · Finalizing':'No winner · Finalizing'):
  t.pause||(done?'Replay available':t.stage==='maker backing'?'Waiting for maker payment':t.stage==='deposits'?'Waiting for deposits':t.stage==='input'?(me===t.turn?'Your turn':t.names[t.turn]+' to move'):t.turn===null?'Preparing the match':'Processing move');
 return '<section class="liveTile">'+pic(m)+'<div><div class="tag">'+status+'</div><h2>'+m.name+' <small>#'+t.id.slice(-5)+'</small></h2><small>'+abbrev(c)+'</small><p>'+t.users.map((a,i)=>t.names[i]).join(' · ')+'</p><div class="sub">'+(t.round?'Round '+t.round+ ' of '+c.rounds+' · ':'')+cash(economyFor(c).stake)+' cZAMAMock</div></div>'+
 '<div>'+link(t.id,done||finalizing?'View results':jury||c.guest||!c.humans||data.actor&&me<0?'Watch':'Continue match','cta')+
 (!jury&&data.actor&&canArchive(t)?(archived?button('restoreMatch:'+t.id,'Restore to matches'):
  button('archiveMatch:'+t.id,'Move to archive')):'')+
 (t.hostedGuest&&!done&&!finalizing?(t.guestClaimed?'<p>Guest joined</p>':t.guestReady?
  (t.config.visibility==='public'?'<p><small>Listed on Open Games board</small></p>':'')+button('guestLink:'+t.id,'Copy Play by Link','cta'):t.makerPayment?
  paymentPanel(t):
  '<p>Guest link available after setup confirms.</p>'):'')+'</div></section>'
}
function quickPlay(games){
 if(data.actor&&data.canHost===false)return '';
 const pending=data.rooms.find(r=>r.host&&!r.config.guest&&r.config.humans===1&&r.config.npcs===3&&r.config.rounds===30&&isOpening(r.config));
 if(games.some(t=>t.stage!=='complete'&&isOpening(t.config)))return '';
 const cta=pending?button('open:'+pending.id,'Back to lobby','cta'):button('quick','Play on Crux →','cta');
 return '<section class="solo">'+pic(layout(4))+'<div><div class="tag">Quick start · Crux</div><h2>You versus three NPCs</h2><p>Collect six XKey fragments and four X fragments to decode X. Complete the three pieces of the Safe Retreat Code to win and protect your troops. Each newly found XKey duplicate fills one missing piece.</p><div class="sub">49 systems · 30 rounds · 10 troops in your capital + 20 in reserve</div></div><div>'+cta+'<small>Sponsored test stake and gas</small></div></section>';
}
function dashboard(){
 const invited=data.rooms.filter(x=>x.invitation>=0);
 const ids=archiveIds(),visible=visibleGames();
 const archived=visible.filter(t=>inArchive(t,ids));
 const games=visible.filter(t=>!inArchive(t,ids));
 const open=games.filter(t=>t.stage!=='complete');
 const replays=games.filter(t=>t.stage==='complete');
 const groups=[['My lobbies',data.rooms.filter(r=>r.member)],['Public lobbies',data.rooms.filter(r=>!r.member&&r.invitation<0&&r.openPublicSeats>0)]];
 const tiles=matches=>'<div class="games">'+matches.map(t=>gameTile(t)).join('')+'</div>';
 const matchList=open.length?tiles(open):
  '<p class="muted">'+(jury?'No live matches.':data.actor?'No open matches.':'Connect MetaMask to see your matches.')+'</p>';
 const openGuests=jury?[]:(data.openGuests??[]);
 const openGuestSection=openGuests.length?'<h2>Open guest games · Play without a wallet</h2><div class="games">'+openGuests.map(t=>{
  const c=t.config,m=boardFor(c);
  return '<section class="liveTile">'+pic(m)+'<div><div class="tag">OPEN PLAY BY LINK · NO WALLET</div><h2>'+m.name+' <small>#'+t.id.slice(-5)+'</small></h2><small>'+abbrev(c)+'</small><p>Funded by Game Maker · First browser to click claims the seat.</p><div class="sub">'+cash(economyFor(c).stake)+' cZAMAMock · '+c.rounds+' rounds</div></div><div>'+link(t.id,'Play as Guest','cta')+'</div></section>';
 }).join('')+'</div>':'';
 return '<div class="spread"><div><div class="tag">ZAMA · '+data.free+' match slots available</div><h1>'+(jury?'Spectator':'Ranked matches')+'</h1></div>'+
 (jury?'':(data.actor?button('archiveView','Archive ('+archived.length+')'):'')+
  button('newLink','Create Play by Link','cta')+button('new','＋ New match'))+'</div>'+
 (code&&!invited.length&&!jury?'<p class="muted">Connect the invited wallet. The invite may have been used or revoked.</p>':'')+
 (!jury&&invited.length?'<h2>Invitations</h2>'+invited.map(roomTile).join(''):'')+
 openGuestSection+
 '<h2>'+(jury?'Live matches':'My matches')+'</h2>'+matchList+
 (jury?'':groups.map(([name,list])=>'<h2>'+name+'</h2>'+(list.length?list.map(roomTile).join(''):'<p class="muted">No open lobbies.</p>')).join('')+quickPlay(games))+
 (replays.length?'<h2>Replays</h2>'+tiles(replays):'')+
 (jury?'<p>During play, the spectator sees public state. Replay from any player view after settlement.</p>':
 '<a href="/jury" target="_blank">Open spectator view ↗</a>')
}
function archivePanel(){
 const ids=archiveIds(),games=visibleGames().filter(t=>inArchive(t,ids));
 return '<div class="spread"><h1>Archive</h1>'+button('home','Back to matches')+'</div>'+
  '<p class="muted">Hidden from your match list for this wallet in this browser.</p>'+
  (games.length?'<div class="games">'+games.map(t=>gameTile(t,true)).join('')+'</div>':
   '<p class="muted">No archived matches.</p>');
}
function creator(){
 const m=layout(size),fee=prizeCost(size,rounds),organizer=!data.actor||data.canHost;
 if(!organizer&&!guest&&funding==='sponsor')funding='players';
 if(!organizer&&humans===0)humans=1;
 const opts=(k,a,value)=>'<div class="options">'+a.map(([v,t])=>button(k+':'+v,t,value===v?'chosen':'')).join('')+'</div>';
 const humanRange=organizer?Array.from({length:size+1},(_,i)=>[i,String(i)]):Array.from({length:size},(_,i)=>[i+1,String(i+1)]);
 return '<div class="spread"><h1>New match</h1>'+badge('RANKED')+'</div><div class="atlas">'+maps.map(a=>button('map:'+a.n,pic(a)+'<b>'+a.name+'</b><small>'+a.n+' seats</small>',size===a.n?'chosen':'')).join('')+'</div>'+
 '<div class="create"><section><div class="tag">Match setup</div><h2>'+(guest?'1 browser guest · '+(size-1)+' NPC':playerMix(humans,size-humans))+'</h2>'+
 opts('humans',humanRange,humans)+
 (humans===1?'<h3>Who plays?</h3>'+opts('guest',[[0,'My wallet'],[1,'Guest by link']],Number(guest)):'')+
 '<p>'+(guest?'You fund the match. The first guest to claim the seat can play in their browser without MetaMask.':
  humans?'Choose your starting capital in the lobby and invite other players or open seats publicly.':'Set up an NPC-only match and watch as a spectator.')+'</p><h3>Rounds</h3>'+opts('rounds',[5,15,30,50].map(x=>[x,String(x)]),rounds)+
 (rounds===5?'<p class="red">For a full game, choose 30 rounds to give players time to uncover the secret.</p>':'')+
 (guest?'<h3>Listing</h3>'+opts('visibility',[['public','Public (Open Games board)'],['private','Private link']],visibility):
  humans>1?'<h3>Access</h3>'+opts('visibility',[['public','Public'],['private','Invite only']],visibility):'')+
 (humans&&!guest?'<h3>Funding</h3>'+opts('funding',organizer?[['sponsor','Sponsored'],['players','Player-funded']]:[['players','Player-funded']],funding):'')+
 '</section><section><div class="tag">'+m.cells.length+' systems · '+size+' seats</div><h2>'+m.name+'</h2><p>Capital 10 · Reserve '+openingReserve(rounds)+' · Neutrals start with 0–2 troops</p><p>A repelled attack adds one troop to the target. Systems that revert to neutral on elimination keep their troops.</p>'+
 '<h2>'+cash(fee.prizePool)+' <small>cZAMAMock prize pool</small></h2>'+
 '<p>Per '+(humans&&funding==='players'?'player-funded':'sponsored')+' seat · '+cash(fee.territory)+' troops and reserve · '+cash(fee.prize)+' prize contribution · '+cash(fee.fee)+' game fee.</p>'+
 '<p>'+(humans&&funding==='players'?'Each human deposits '+cash(fee.entry)+' cZAMAMock on Sepolia. The sponsor covers NPCs, neutral systems and move gas.':
 guest?'Pay '+cash(fee.stake)+(data.creditChoice?' from existing cZAMAMock or convert the same amount of ZAMAMock directly':' ZAMAMock')+'. Prepay gas in SepETH. The Game Treasury receives payouts and keeps unused prepayment.':
 'The sponsor covers '+cash(fee.stake)+' cZAMAMock and gas.')+(!guest?' Connect MetaMask to register your payout address on Sepolia.':'')+'</p>'+
 (guest&&data.creditChoice&&data.actor?'<h3>Pay from '+short(data.actor)+'</h3>'+sourceOptions(data.actor):'')+
 button('create',data.actor?'Create lobby':'Connect and create lobby','cta')+'</section></div>'
}

function roomPanel(r){
 if(r.checkout)return '<section class="info"><h2>Fund Play by Link</h2>'+
  '<p>'+e.formatEther(r.checkout.amount)+' SepETH for this match’s gas. Once the arena is created, pay with '+(data.creditChoice?'existing cZAMAMock or ':'')+'ZAMAMock.</p>'+
  (r.checkout.confirmed?'<p>Payment confirmed. Waiting for an available match slot.</p>':
   r.checkout.hash?'<p>Waiting for two Sepolia confirmations.</p>':
   '<p>'+(r.checkout.error?'The submitted transaction could not be verified.':'Review and confirm the exact Sepolia payment in your wallet.')+'</p>'+
   button('linkGas','Prepay gas','cta'))+
  (!r.checkout.confirmed?'<details><summary>Already sent payment?</summary><input id="gas-payment" aria-label="Gas payment transaction hash" placeholder="Transaction hash">'+button('recoverGas','Verify transaction')+'</details>':'')+'</section>';
 const c=r.config,m=layout(c.humans+c.npcs),economy=economyFor(c),stake=economy.stake,missing=r.seats.filter(s=>!s.address).length;
 const {perPlayer,sponsored}=fundingFor(c);
 const budget=data.budget?.id===r.id?data.budget:null;
 const enough=data.free>0&&(c.funding==='maker'||BigInt(data.share)>0n&&sponsored+data.held<=data.treasury)&&(!r.host||budget&&!budget.reason);
 const positions=r.positions.map(({seat,canMove,joinSeat},position)=>{
  const label=m.labels[m.homes[position]],mine=r.seats[seat]?.mine;
  const key=canMove?'position:'+position:joinSeat>=0?'join:'+position:'';
  return {seat,label,mine,key,action:(canMove?'Move to ':'Join at ')+label};
 });
 const seats=positions.map(({seat:i,label,key,action:choice})=>{
  const s=r.seats[i];
  let title='NPC',action=key?button(key,choice):'';
  if(s){
   title=c.guest?'Browser guest':s.address?(s.mine?'You · ':'')+short(s.address):s.reserved?'Reserved '+short(s.invite):'Open seat';
   if(r.host&&!s.address)action+='<div class="invite">'+button('copy:'+i,'Copy invitation')+
      '<input aria-label="Address for '+label+'" id="addr'+i+'" autocomplete="off" placeholder="0x… optional" value="'+(s.invite||'')+'">'+
      button('reserve:'+i,'Reserve')+button('clear:'+i,'Generate new link')+'</div>';
   else if(s.mine&&!r.host)action=button('leave:'+i,'Leave lobby');
  }
  return '<div class="seat"><b style="color:'+colors[i]+'">'+label+' · '+title+'</b>'+action+'</div>'
 }).join('');
 const status=missing?'Waiting for '+missing+' more '+(missing===1?'player.':'players.'):
  !r.host?'Waiting for the organizer to start.':budget?.reason||(!budget?'Checking the sponsor budget…':
  enough?'Ready to start on Sepolia.':'The sponsor has no match slots available.');
 return '<div class="tag">Lobby · '+(c.visibility==='private'?'Private':'Public')+' · '+r.id.slice(-5)+'</div><h1>'+m.name+'</h1><div class="create lobby"><section><h2>'+abbrev(c)+'</h2>'+seats+
 (r.host&&missing?'<small>Share each link with one player. Reserve the seat by wallet address to restrict who can use the link. Generating a new link clears the reservation and revokes the old invite.</small>':'')+
 '</section><section><h2>Starting capitals</h2>'+pic(m,positions)+(positions.some(p=>p.key)?'<p>Select an available capital on the map or in the list. The yellow outline marks your current capital.</p>':'')+'<h2>'+status+'</h2><p>'+cash(stake)+' cZAMAMock · total match backing</p>'+
 (perPlayer?'<p>'+cash(perPlayer)+' cZAMAMock from each human wallet. The lobby opens deposits after arena creation.</p>':'')+
 (c.guest?'<p>Copy Play by Link from My matches after the funding and setup are confirmed. The first guest who claims it gets the seat.</p>':
 economy.prizePool?'<p><b>'+cash(economy.prizePool)+' cZAMAMock prize pool.</b> Paid in full to a human winner. If an NPC wins or the match ends without a winner, '+(perPlayer?'each human gets back their own prize contribution.':'the prize contribution returns to the sponsor.')+' Safe Retreat Code payouts go to the registered MetaMask wallets.</p>':'')+
 (r.host?(budget?.required?'<p>Estimated match reserve: '+e.formatEther(budget.required)+' SepETH'+
  (c.funding==='maker'?'':' · Available: '+e.formatEther(budget.available)+' SepETH')+'.</p>':'')+
 '<div class="options">'+button('start',c.funding==='maker'?'Approve funding quote':'Sign match start','cta',!r.ready||!enough)+
 (budget?.reason==='The sponsor has insufficient test tokens.'?button('sponsor-address','Copy sponsor address'):'')+button('cancel','Cancel lobby','red')+'</div>':'')+'</section></div>';
}
let previous='',version=0,verifySession=!!login;
function render(){
 const room=data.rooms.find(r=>r.id===selected);
 if(mode==='room'&&!room){selected=null;mode='home'}
 root.innerHTML=header()+(mode==='new'?creator():mode==='room'?roomPanel(room):mode==='credits'?creditsPanel():mode==='archive'&&!jury&&data.actor?archivePanel():dashboard());
 if($('credit-amount')){
  $('credit-amount').value=requestedCredits;
  syncCreditQuote();
  creditStatus(creditNotice);
 }
}
async function refresh(force=false){
 const v=++version;
 const info=await request('list',{scope:role,room:mode==='room'?selected:undefined});
 if(verifySession&&info.actor){
  let account;
  try{[account]=await wallet().request({method:'eth_accounts'})}catch{}
  verifySession=false;
  if(account?.toLowerCase()!==info.actor.toLowerCase()){reset();return refresh(true)}
 }
 if(v!==version||!force&&(active||document.activeElement?.tagName==='INPUT'))return;
 if(mode==='room'&&info.games.some(t=>t.id===selected)){
  if(info.games.some(t=>t.id===selected&&t.config.funding==='maker')){mode='home';selected=null}
  else{location.assign('/'+role+'?match='+encodeURIComponent(selected));return}
 }
 const signature=JSON.stringify(info);
 if(!force&&signature===previous)return;
 if(login&&!info.actor){login='';sessionStorage.removeItem('ranked.lobby')}
 const initial=!data;
 data=info;previous=signature;
 if(mode==='credits'&&(initial||force))await updateCreditAccount();
 render();
}
function reset(){
 login='';sessionStorage.removeItem('ranked.lobby');mode='home';selected=null;
 if(data?.actor){data={...data,actor:null,games:[],rooms:[]};render()}
}
function listen(){
 const w=window.ethereum?.providers?.find(x=>x.isMetaMask)||window.ethereum;
 w?.on?.('accountsChanged',accounts=>{
  if(mode==='credits'){
   creditAccount=accounts[0]??'';creditBacking=null;creditNotice='';
   if(!active&&data)void updateCreditAccount().then(()=>{if(mode==='credits'&&!active)render()});
  }
  if(!login||accounts[0]?.toLowerCase()===data?.actor?.toLowerCase())return;
  const old=login;reset();void request('logout',{login:old}).catch(()=>{});void refresh(true).catch(()=>{});
 });
}
if(!jury)listen();
async function chooseWallet(){
 const w=wallet(),keepCredits=mode==='credits',old=login;
 try{await w.request({method:'wallet_requestPermissions',params:[{eth_accounts:{}}]})}
 catch(err){
  if(err.code!==-32601&&err.code!==4200)throw err;
  throw Error('Choose your account in MetaMask, then connect it here.');
 }
 const [selected]=await w.request({method:'eth_accounts'});
 if(!selected)throw Error('Choose an account in MetaMask.');
 if(!login||e.getAddress(selected)!==data.actor){
  if(old&&login===old){reset();await request('logout',{login:old}).catch(()=>{})}
  msg('Confirm lobby access for '+short(e.getAddress(selected))+' in MetaMask.');
  await identify();
 }
 if(keepCredits)mode='credits';
 await refresh(true);
 msg('Connected '+short(data.actor)+'. Existing seats stay with their registered wallets.');
}
async function checkMaker(mm,actor){
 const [current]=await mm.request({method:'eth_accounts'});
 if(!current||e.getAddress(current)!==actor||data.actor!==actor||
    Number(await mm.request({method:'eth_chainId'}))!==11155111)throw Error('The active wallet or network changed.');
}
async function paymentWallet(actor=data.actor){
 const mm=wallet(),[current]=await mm.request({method:'eth_requestAccounts'});
 if(!current||e.getAddress(current)!==actor)throw Error('Connect the Game Maker’s wallet.');
 if(Number(await mm.request({method:'eth_chainId'}))!==11155111)await mm.request({method:'wallet_switchEthereumChain',params:[{chainId:'0xaa36a7'}]});
 await checkMaker(mm,actor);
 return mm;
}
// Recover a confirmed payment even after browser storage was cleared.
async function priorFunding(rpc,t,actor){
 const p=t.makerPayment;
 if(!p.receiver)return null;
 const receiver=new e.Contract(p.receiver,['function lastBlock(address,address) view returns(uint256)',
  'event FundingChecked(address indexed arena,address indexed maker,bytes32 indexed room,bytes32 result)'],rpc);
 const block=Number(await receiver.lastBlock(t.match,actor));
 if(!block)return null;
 const events=await receiver.queryFilter(receiver.filters.FundingChecked(t.match,actor,e.id(t.id)),block,block);
 if(!events.length)throw Error('A previous payment is still syncing. Try again shortly.');
 const hash=events.at(-1).transactionHash;
 return hash===p.rejected?null:hash;
}
async function fundLinkBacking(id,recover){
 const t=data.games.find(row=>row.id===id&&row.makerPayment);
 if(!t)throw Error('The game is not waiting for funding.');
 const p=t.makerPayment,actor=data.actor,key=pendingLink(id);
 let hash=recover?$('backing-'+id).value.trim():p.hash||savedLink(t);
 if(recover&&!e.isHexString(hash,32))throw Error('Enter a valid Sepolia transaction hash.');
 if(!hash){
  const mm=await paymentWallet(actor),rpc=new e.BrowserProvider(mm);
  hash=await priorFunding(rpc,t,actor);
  if(!hash){
   const {token,wrapper,amount,receiver}=p;
   let call;
   if(fromCredits(actor,receiver)){
    msg('Encrypting the payment in your browser…');
    const {encryptEntry}=await import('./encrypt.js');
    const encrypted=await encryptEntry(BigInt(amount)/backingUnitsPerCreditUnit,wrapper,actor);
    call=encryptedPaymentData(e,receiver,id,t.match,encrypted);
   }else{
    const asset=new e.Interface(['function approve(address,uint256)','function allowance(address,address) view returns(uint256)']);
    const balance=await visibleBacking(e,mm,data.credits,actor);
    if(balance===null||balance<BigInt(amount))throw Error('Insufficient ZAMAMock. Choose cZAMAMock if you already shielded your credits.');
    const allowance=asset.decodeFunctionResult('allowance',await rpc.call({to:token,data:asset.encodeFunctionData('allowance',[actor,wrapper])}))[0];
    if(allowance<BigInt(amount)){
     await checkMaker(mm,actor);
     const approval=await mm.request({method:'eth_sendTransaction',params:[{from:actor,to:token,data:asset.encodeFunctionData('approve',[wrapper,amount])}]});
     const receipt=await rpc.waitForTransaction(approval,1,120000);
     if(receipt?.status!==1)throw Error('Wait for the ZAMAMock approval before funding the match.');
    }
    call=new e.Interface(['function wrap(address,uint256)']).encodeFunctionData('wrap',[t.match,amount]);
   }
   await checkMaker(mm,actor);
   if(savedLink(t))throw Error('A payment is already pending for this game.');
   hash=await mm.request({method:'eth_sendTransaction',params:[{from:actor,to:wrapper,data:call}]});
  }
 }
 if(!recover)localStorage.setItem(key,hash);
 try{
  const result=await request('fundGuest',{id,hash});
  if(result.ok)localStorage.removeItem(key);
  msg(result.ok?'Arena funding confirmed. Preparing Play by Link.':'Payment submitted. Waiting for confirmation and verification.');
 }catch(err){
  if(localStorage.getItem(key)===hash&&/revert|does not match|Encrypted payment declined/.test(err.message))localStorage.removeItem(key);
  throw err;
 }
 await refresh(true);
}

async function action(key){
 const [op,v]=key.split(':'),i=Number(v);
 if(op==='archiveView'&&!jury&&data.actor){mode='archive';render();return}
 if((op==='archiveMatch'||op==='restoreMatch')&&!jury){
  updateArchive(v,op==='restoreMatch');
  render();return;
 }
 if(op==='chooseWallet'&&!jury)return chooseWallet();
 if(op==='source'&&!jury){
  const address=mode==='credits'?creditAccount:data.actor;
  if(!address)throw Error('Connect a wallet to choose how you pay.');
  if(!['credits','backing'].includes(v))throw Error('Invalid source.');
  localStorage.setItem(choiceKey(address),v);render();return;
 }
 if(op==='home'){mode='home';selected=null;history.replaceState(null,'','/'+role);code=null}
 else if(op==='credits'&&!jury){mode='credits';await updateCreditAccount()}
 else if(['shield-credits','claim-credits','check-credits'].includes(op)){await creditAction(op);return}
 else if(op==='new'||op==='newLink'){
  mode='new';guest=op==='newLink';humans=1;
  visibility=guest?'public':'private';
  funding=guest?'maker':(data.actor&&!data.canHost?'players':'sponsor');
 }
 else if(op==='map'){size=i;humans=Math.min(size,humans);if(data.actor&&!data.canHost&&humans===0)humans=1}
 else if(op==='humans'){humans=i;if(humans!==1&&guest){guest=false;funding=data.actor&&!data.canHost?'players':'sponsor'}}
 else if(op==='guest'){guest=i===1;visibility=guest?'public':visibility;funding=guest?'maker':(data.actor&&!data.canHost?'players':'sponsor')}
 else if(op==='rounds')rounds=i;
 else if(op==='visibility')visibility=v;
 else if(op==='funding')funding=v;
 else if(op==='open'){selected=v;mode='room';return refresh(true)}
 else if(op==='linkBacking'||op==='recoverBacking')return fundLinkBacking(v,op==='recoverBacking');
 else if(op==='sponsor-address'&&data.budget?.id===selected&&e.isAddress(data.budget.sponsor)){
  try{await navigator.clipboard.writeText(data.budget.sponsor);msg('Sponsor address copied. Use test ZAMAMock on Sepolia.')}
  catch{window.prompt('Sponsor address for test ZAMAMock on Sepolia',data.budget.sponsor)}
  return;
 }
 else if(op==='guestLink'){
  const {link}=await request('guestLink',{id:v});
  const url=location.origin+'/player?match='+encodeURIComponent(v)+'#guest='+encodeURIComponent(link);
  try{await navigator.clipboard.writeText(url);msg('Link copied. Share it with one guest.')}
  catch{window.prompt('Copy the private guest link',url)}
  return;
 }
 else {
  const r=data.rooms.find(r=>r.id===selected);
  if((op==='linkGas'||op==='recoverGas')&&r?.checkout){
   const key='ciphex.linkGas.'+r.id;
   let hash=op==='recoverGas'?$('gas-payment').value.trim():r.checkout.error?null:localStorage.getItem(key);
   if(op==='recoverGas'&&!/^0x[0-9a-f]{64}$/i.test(hash))throw Error('Enter a valid Sepolia transaction hash.');
   if(!hash){
    const mm=await paymentWallet();
    hash=await mm.request({method:'eth_sendTransaction',params:[{from:data.actor,to:r.checkout.to,
     value:e.toQuantity(BigInt(r.checkout.amount)),data:r.checkout.data}]});
   }
   localStorage.setItem(key,hash);await request('linkGas',{id:r.id,hash});await refresh(true);return;
  }
  if(op==='copy'){
   const url=location.origin+'/player#invite='+r.seats[i].code;
   try{await navigator.clipboard.writeText(url);msg('Link copied. Open it in the invitee’s Chrome profile on this computer.')}
   catch{window.prompt('Copy invitation',url)}
   return;
  }
  if(op==='logout'){const old=login;reset();await request('logout',{login:old})}
  else{
   if(!data.actor){msg('Confirm lobby access in MetaMask.');await identify();data=await request('list',{scope:role});msg('')}
   const q={id:r?.id,revision:r?.revision,seat:i};
   if(op==='create'||op==='quick'){
    if(op==='quick'){size=4;humans=1;rounds=30;visibility='private';guest=false}
    const browserGuest=op!=='quick'&&guest;
    const count=browserGuest?1:humans;
    const nextFunding=browserGuest?'maker':(count&&op!=='quick'?(data.canHost?funding:'players'):'sponsor');
    const nextVisibility=browserGuest||count>1?visibility:'private';
    const config={humans:count,npcs:size-count,rounds,visibility:nextVisibility,funding:nextFunding,guest:Boolean(browserGuest)};
    selected=(await request('room',{config})).id;mode='room';
   }else if(op==='reserve'||op==='clear'){
    const address=op==='clear'?'':$('addr'+i).value.trim();
    if(op==='reserve'&&(!e.isAddress(address)||address===e.ZeroAddress))throw Error('Enter a valid Ethereum address.');
    await request('reserve',{...q,address});msg(address?'Invitation sent to the lobby.':'New invitation created. The previous link has expired.');
   }else if(op==='position'){
    await request(op,{...q,position:i});
   }else if(['join','cancel','leave'].includes(op)){
    await request(op,op==='join'?{...q,position:i,seat:r.positions[i].joinSeat}:q);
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
    msg(r.config.guest?'Starting the match. The guest link will be available in My matches.':'Starting the match. You can authorize your session once the game accounts are ready.');
    const {id,checkout}=await request('start',{...q,key,gas,signature});
    if(checkout){msg('Funding quote approved. Prepay the Sepolia gas to continue.');await refresh(true);return}
    if(r.config.guest){mode='home';selected=null;await refresh(true);return}
    location.assign('/player?match='+encodeURIComponent(id));return;
   }
  }
  await refresh(true);return;
 }
 render();
}
async function activate(b){
 if(!b||active||b.disabled)return;
 active=true;version++;if(b.tagName==='BUTTON')b.disabled=true;
 try{await action(b.dataset.op)}
 catch(err){
  const message=err.code===4001?'Signature declined.':err.shortMessage||err.message;
  if(mode==='credits')creditStatus(message);else msg(message);
  await refresh(true).catch(()=>{});
 }
 finally{active=false;if(b.tagName==='BUTTON')b.disabled=false}
}
root.addEventListener('click',ev=>{void activate(ev.target.closest('[data-op]'))});
root.addEventListener('keydown',ev=>{
 const b=ev.target.closest('[role="button"][data-op]');
 if(b&&(ev.key==='Enter'||ev.key===' ')){ev.preventDefault();void activate(b)}
});
root.addEventListener('input',ev=>{
 if(ev.target.id==='credit-amount'){requestedCredits=ev.target.value;syncCreditQuote()}
});
async function poll(){
 if(active)return;
 try{await refresh()}
 catch{msg('Lobby unavailable. Retrying…')}
}
void poll();setInterval(poll,5000);
