import {matchStates,matchState,readPreferences,togglePreference,filterMatches,personalSummary,displayDate} from './match-library.mjs';
import * as e from './ethers.mjs';
import {maps} from './maps.mjs';
import {boardFor,economyFor,fundingFor,prizeCost,openingReserve,isOpening,playerFunded} from './openings.mjs';
import {layout,colors} from './rules.mjs';
import {backingUnitsPerCreditUnit,creditAmount,creditUnits,creditWallet,visibleBacking,encryptedPaymentData} from './credits.mjs';
import {ADAPTIVE,selectMode,publicModes,reserveFor} from './profiles.mjs';
import {CheckoutFlow} from './checkout-flow.mjs';
import {authorizeEntry,entryKey,entryConfig} from './entry-flow.mjs';
const jury=location.pathname==='/jury',role=jury?'jury':'player',root=document.getElementById('root');
document.title='cipheX · '+(jury?'Jury':'Ranked');
for(const [rel,href] of [['stylesheet','/directory.css'],['stylesheet','/match-library.css'],['manifest','/'+role+'.webmanifest']]){
 const link=document.createElement('link');link.rel=rel;link.href=href;document.head.append(link)
}
navigator.serviceWorker?.register('/sw.js').catch(()=>{});
const initialRoute=new URLSearchParams(location.hash.slice(1));
const creditReturn=jury?null:initialRoute.get('credits');
let code=jury?null:initialRoute.get('invite');
const short=a=>a?a.slice(0,6)+'…'+a.slice(-4):'';
const cash=v=>v.toLocaleString('en-US');
const routeMode=()=>location.pathname==='/create'?'new':location.pathname==='/archives'?'archive':'home';
let login=jury?'':sessionStorage.getItem('ranked.lobby'),data,selected,mode=creditReturn==null?routeMode():'credits',active=false,timer;
let size=4,humans=1,guests=0,rounds=30,visibility='private',funding='sponsor',mm;
let checkoutState=null;
let chosenMode='standard',creationQuote=null,quoteEpoch=0,autoLaunch=null;
const adaptiveReady=()=>data?.adaptiveReady===true;
function creatorConfig(){
 const nextFunding=guests>0?(data.canHost&&funding==='sponsor'?'sponsor':'maker'):
  humans?(data.canHost?funding:(funding==='maker'&&(data.v8Ready||data.v9Ready)?'maker':'players')):'sponsor';
 return {humans,npcs:size-humans,rounds,visibility:guests>0||humans>1?visibility:'private',funding:nextFunding,
  guest:guests>0,...(guests>1||guests>0&&humans>1?{guests}:{}),...(adaptiveReady()?selectMode(size,chosenMode):{})};
}
async function updateCreationQuote(){
 if(mode!=='new'||!data?.actor)return;
 const epoch=++quoteEpoch;creationQuote=null;render();
 try{
  const config=creatorConfig(),q=await request('creationQuote',{config});
  if(epoch!==quoteEpoch||mode!=='new')return;
  creationQuote={...q,config:JSON.stringify(config),actor:data.actor};render();
 }catch(err){if(epoch===quoteEpoch)msg(err.message);}
}
async function continueCreatedLobby(){
 const intent=autoLaunch;
 if(!intent||active||document.hidden||mode!=='room'||selected!==intent.id)return;
 const room=data.rooms.find(r=>r.id===intent.id);
 if(!room||!room.host||data.actor!==intent.actor||Date.now()>=intent.expires){autoLaunch=null;render();return;}
 if(!room.ready||data.budget?.id!==room.id||data.budget.reason)return;
 if(JSON.stringify(settingsForIntent(room.config))!==intent.config){autoLaunch=null;msg('Lobby settings changed. Review the new cost before launch.');return;}
 autoLaunch=null;active=true;
 try{
  if(room.config.funding==='maker')await runCheckoutV8(room,false,intent);
  else{if(BigInt(data.budget.required)>BigInt(intent.gasWei))throw Error('Gas quote changed. Review the new cost.');await action('start',intent);}
 }catch(err){msg(err.code===4001?'Signature declined.':err.message);}
 finally{active=false;render();}
}
const settingsForIntent=c=>({humans:c.humans,npcs:c.npcs,rounds:c.rounds,visibility:c.visibility,funding:c.funding,guest:!!c.guest,guests:c.guests??(c.guest?1:0),rulesetId:c.rulesetId??null,capitals:c.capitals??null});
const safeHtml=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let libraryFilters={query:'',participant:'',winner:'',state:'',favorites:false};
let requestedCredits=initialRoute.get('amount')??'32.5',creditAccount='',creditNotice='',creditBacking=null;
const $=id=>document.getElementById(id);
function msg(s){
 const toast=$('toast');toast.classList.toggle('ok',/^(Link copied|Invitation|Review the match|Confirm access|Checkout submitted|One-time approval)/.test(s));toast.textContent=s;toast.hidden=!s;clearTimeout(timer);
 if(s)timer=setTimeout(()=>toast.hidden=true,6500)
}
$('toast').onclick=()=>msg('');
const button=(key,title,c='',off=false)=>'<button data-op="'+key+'" class="'+c+'" '+(off?'disabled':'')+'>'+title+'</button>';
const playerMix=(humans,npcs)=>humans+' human '+(humans===1?'player':'players')+' · '+npcs+' '+(npcs===1?'NPC':'NPCs');
const guestCountOf=c=>typeof c.guests==='number'?c.guests:(c.guest?1:0);
const seatSummary=c=>{
 const g=guestCountOf(c),w=c.humans-g,parts=[];
 if(w>0)parts.push(w+' wallet '+(w===1?'player':'players'));
 if(g>0)parts.push(g+' browser '+(g===1?'guest':'guests'));
 if(c.npcs>0)parts.push(c.npcs+' '+(c.npcs===1?'NPC':'NPCs'));
 return parts.join(' · ')||'0 players';
};
const abbrev=(c)=>(c.version?'v'+c.version+' · ':'')+seatSummary(c)+' · '+c.rounds+' rounds · '+(c.funding==='maker'?'1-Click Funded':playerFunded(c)?'Player-funded':'Sponsored');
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
 return '<header><a class="site-brand" href="/" aria-label="cipheX home"><img src="/ciphex-logo-relic-transparent-v2.png" width="1983" height="793" alt="cipheX"></a>'+badge(jury?'JURY':data?.v9Ready?'RANKED V9':'RANKED')+'<span class="network">● Sepolia</span>'+
 (!jury&&data.actor?button('chooseWallet','Switch wallet'):'')+
 (!jury&&mode!=='credits'&&data.credits?button('credits','Game Credits'):'')+
 '<a href="/">Home</a>'+button('home','Matches')+button('new','Create lobby')+'<a href="/how-to-play">How to play</a><a href="/support.html">Bugs &amp; Features</a>'+ (jury?'<a href="/matches">Matches ↗</a>':data.actor?button('logout',short(data.actor)+' · Sign out'):button('connect','Connect MetaMask')+button('chooseWallet','Choose wallet'))+'</header>';
}
const pendingKey=address=>'ciphex.creditPurchase.'+address.toLowerCase();
const shieldKey=address=>'ciphex.confirmedShield.'+address.toLowerCase();
const checkoutV8Key=id=>'ciphex.checkoutV8.'+id;
const autoCheckoutTried=new Set();
function pendingCheckoutV8(id){
 try{
  const saved=JSON.parse(sessionStorage.getItem(checkoutV8Key(id)));
  return e.isHexString(saved?.hash,32)?saved:null;
 }catch{return null}
}
function savePendingCheckoutV8(id,entry){
 try{sessionStorage.setItem(checkoutV8Key(id),JSON.stringify(entry))}catch{}
}
function clearPendingCheckoutV8(id){
 try{sessionStorage.removeItem(checkoutV8Key(id))}catch{}
}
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
  (r.checkout.v8?(r.checkout.confirmed?'Checkout confirmed · waiting for a slot':r.checkout.hash?'Checkout confirming on Sepolia':(r.checkout.error||'Waiting for checkout verification')):
   (r.checkout.confirmed?'Gas prepaid · waiting for a slot':'Waiting for gas payment'))+'</p></div>'+button('open:'+r.id,r.checkout.v8?'Checkout →':'Funding →')+'</div>';
 const count=r.openPublicSeats;
 const pending=r.host&&pendingCheckoutV8(r.id);
 const availability=pending?'Pending checkout in browser · open to verify':!r.member&&r.invitation<0&&count>0?count+' public '+(count===1?'seat':'seats')+' open':
  r.seats.filter(s=>s.address).length+' / '+c.humans+' seats accepted';
 return '<div class="tile match-card '+(!r.member&&count>0?'match-tone-open':'match-tone-setup')+'">'+pic(m)+'<div><div class="tag">'+(r.invitation>=0?'Invitation':r.host?'Organizer':r.member?'Joined':'Public')+'</div><h3>'+m.name+' · '+r.id.slice(-5)+'</h3><small>'+abbrev(c)+'</small><p>'+availability+'</p></div>'+button('open:'+r.id,'Lobby →')+'</div>'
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
function acceptEntry(id,config,quote=null){
 if(config.funding!=='players')return;
 return authorizeEntry(sessionStorage,{id,actor:data.actor,configKey:entryConfig(config),token:quote?.token??data.credits?.wrapper,
  backing:quote?.backing??data.credits?.backing,credits:quote?.entryCredits??String(Math.round(economyFor(config).entry*1e6)),
  source:fromCredits(data.actor,true)?'credits':'backing'});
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
 return data.games.filter(t=>jury||t.users.includes(data.actor)||t.hostedGuest||t.hostedMaker);
}
function canArchive(t){
 return Boolean(t.id);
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
 if(jury||!data.actor||!match||!canArchive(match))throw Error('Select one of your matches to archive.');
 const ids=archiveIds();
 if(restore)ids.delete(id);
 else ids.add(id);
 localStorage.setItem(archiveKey(),JSON.stringify([...ids]));
}
function gameTile(t,archived=false){
 const c=t.config,m=boardFor(c),me=t.users.indexOf(data.actor),done=t.stage==='complete',tone=matchState(t,data.actor),favourite=readPreferences(localStorage,data.actor,'ranked').favorites.includes(t.id);
 const finalizing=!done&&t.winner!==undefined;
 const status=finalizing?(t.names[t.winner]?t.names[t.winner]+' wins · Finalizing':'No winner · Finalizing'):
  t.pause||(done?'Replay available':t.stage==='maker backing'?'Waiting for maker payment':t.stage==='deposits'?'Waiting for deposits':t.stage==='input'?(me===t.turn?'Your turn':t.names[t.turn]+' to move'):t.turn===null?'Preparing the match':'Processing move');
 return '<section class="liveTile match-tone-'+tone+'">'+pic(m)+'<div><div class="match-state">'+matchStates[tone][1]+' '+matchStates[tone][0]+'</div><div class="tag">'+status+'</div><h2>'+m.name+' <small>#'+t.id.slice(-5)+'</small></h2><small>'+abbrev(c)+'</small><p>'+t.users.map((a,i)=>t.names[i]).join(' · ')+'</p><div class="sub">'+(t.round?'Round '+t.round+ ' of '+c.rounds+' · ':'')+cash(economyFor(c).stake)+' cZAMAMock</div>'+
 '<div class="match-dates"><span>Started: '+displayDate(t.startedAt)+'</span>'+(done?'<span>Play ended: '+displayDate(t.endedAt)+'</span>':'')+'</div>'+
 (t.personal?'<p class="match-result">Settled P/L: '+cash(t.personal.received-t.personal.invested)+' cZAMAMock</p>':'')+
 '</div><div>'+(!jury&&data.actor?button('favoriteMatch:'+t.id,favourite?'★ Favourite':'☆ Favourite'):'')+link(t.id,done||finalizing?'View results':jury||(c.guest&&me<0)||!c.humans||data.actor&&me<0?'Watch':'Continue match','cta')+
 (!done&&me>=0?'<a class="open" href="/player?match='+encodeURIComponent(t.id)+'#withdraw">Withdraw…</a>':'')+'<a class="open" href="/support.html?match='+encodeURIComponent(t.id)+'">Report issue</a>'+
 (!jury&&data.actor&&canArchive(t)?(archived?button('restoreMatch:'+t.id,'Restore to matches'):
  button('archiveMatch:'+t.id,'Move to archive')):'')+
 (t.hostedGuest&&!done&&!finalizing?(t.guestClaimed?'<p>All guests joined</p>':t.guestReady?
  (t.config.visibility==='public'?'<p><small>Listed on Open Games board</small></p>':'')+
  (t.guestSlots?.length>1
   ?t.guestSlots.map(slot=>slot.claimed?'<p><small>'+slot.name+' joined</small></p>':button('guestLink:'+t.id+':'+slot.seat,'Copy '+slot.name+' link','cta')).join('')
   :button('guestLink:'+t.id,'Copy Play by Link','cta'))
  :t.makerPayment?paymentPanel(t):
  '<p>Guest link available after setup confirms.</p>'):'')+'</div></section>'
}
function quickPlay(games){
 if(data.actor&&data.canHost===false)return '';
 const quickRounds=adaptiveReady()?35:30;
 const pending=data.rooms.find(r=>r.host&&!r.config.guest&&r.config.humans===1&&r.config.npcs===3&&r.config.rounds===quickRounds&&isOpening(r.config));
 if(games.some(t=>t.stage!=='complete'&&isOpening(t.config)))return '';
 const cta=pending?button('open:'+pending.id,'Back to lobby','cta'):button('quick','Play on Crux →','cta');
 const v9=Boolean(data.v9Ready);
 const copy=v9
  ?'Collect 6 XKey, 4 X, and 3 strict physical Safe Retreat (U1–U3) pieces on systems linked to your Capital to win. Capitals defend with Capital Attack + Fleet Reserve, and the winner takes the full Prize Pool plus Unclaimed & Neutral Loot.'
  :'Collect six XKey fragments and four X fragments to decode X. Complete the three pieces of the Safe Retreat Code to win and protect your Attack.';
 const sub=v9
  ?'49 systems · '+quickRounds+' rounds · 10 Attack in Capital (+ 20H Fleet Reserve defence)'
  :'49 systems · 30 rounds · 10 Attack in your capital + 20 in Fleet Reserve';
 return '<section class="solo">'+pic(layout(4))+'<div><div class="tag">Quick start · Crux</div><h2>You versus three NPCs</h2><p>'+copy+'</p><div class="sub">'+sub+'</div></div><div>'+cta+'<small>Sponsored test stake and gas</small></div></section>';
}
function dashboard(){
 const invited=data.rooms.filter(x=>x.invitation>=0);
 const ids=archiveIds(),visible=visibleGames();
 const archived=visible.filter(t=>inArchive(t,ids));
 const prefs={...readPreferences(localStorage,data.actor,'ranked'),archives:[...ids]};
 const games=filterMatches(visible.map(t=>({...t,mapName:boardFor(t.config).name})),data.actor,prefs,libraryFilters);
 const open=games.filter(t=>t.stage!=='complete');
 const replays=games.filter(t=>t.stage==='complete');
 const groups=[['My lobbies',data.rooms.filter(r=>r.member)],['Public lobbies',data.rooms.filter(r=>!r.member&&r.invitation<0&&r.openPublicSeats>0)]];
 const tiles=matches=>'<div class="games">'+matches.map(t=>gameTile(t)).join('')+'</div>';
 const matchList=open.length?tiles(open):
  '<p class="muted">'+(jury?'No live matches.':data.actor?'No open matches.':'Connect MetaMask to see your matches.')+'</p>';
 const openGuests=jury?[]:(data.openGuests??[]);
 const openGuestSection=openGuests.length?'<h2>Open guest games · Play without a wallet</h2><div class="games">'+openGuests.map(t=>{
  const c=t.config,m=boardFor(c),seatsLeft=t.openGuestSeats?.length??1;
  return '<section class="liveTile match-tone-open">'+pic(m)+'<div><div class="tag">OPEN PLAY BY LINK · '+seatsLeft+' GUEST SEAT'+(seatsLeft===1?'':'S')+' FREE</div><h2>'+m.name+' <small>#'+t.id.slice(-5)+'</small></h2><small>'+abbrev(c)+'</small><p>Funded by Game Maker · Click to claim a browser guest seat without MetaMask.</p><div class="sub">'+cash(economyFor(c).stake)+' cZAMAMock · '+c.rounds+' rounds</div></div><div>'+link(t.id,'Play as Guest','cta')+'</div></section>';
 }).join('')+'</div>':'';
 return '<div class="spread"><div><div class="tag">ZAMA · '+data.free+' match slots available</div><h1>'+(jury?'Spectator':'Ranked matches')+'</h1></div>'+
 (jury?'':(data.actor?button('archiveView','Archive ('+archived.length+')'):'')+
  button('newLink','Create Play by Link','cta')+button('new','＋ New match'))+'</div>'+
 (code&&!invited.length&&!jury?'<p class="muted">Connect the invited wallet. The invite may have been used or revoked.</p>':'')+
 (!jury&&invited.length?'<h2>Invitations</h2>'+invited.map(roomTile).join(''):'')+
 openGuestSection+
 libraryTools()+
 '<h2>'+(jury?'Live matches':'My matches')+'</h2>'+matchList+
 (jury?'':groups.map(([name,list])=>'<h2>'+name+'</h2>'+(list.length?list.map(roomTile).join(''):'<p class="muted">No open lobbies.</p>')).join('')+quickPlay(games))+
 (replays.length?'<h2>Replays</h2>'+tiles(replays):'')+
 (jury?'<p>During play, the spectator sees public state. Replay from any player view after settlement.</p>':
 '<a href="/jury" target="_blank">Open spectator view ↗</a>')
}
function libraryTools(){
 const stats=personalSummary(visibleGames(),data.actor);
 return '<section class="match-stats"><div><b>'+stats.active+'</b><small>Active</small></div><div><b>'+stats.wins+' / '+stats.losses+' / '+stats.draws+'</b><small>Wins / losses / draws</small></div><div><b>'+cash(stats.profit)+'</b><small>Settled P/L · cZAMAMock · '+stats.settled+' known settlements</small></div></section><p class="match-note">Confirmed personal funding and payouts only; gas and unsettled positions are excluded. Favourites and archives are saved in this browser.</p><div class="match-filter">'+
 '<label>Settings / ID<input id="match-search" value="'+safeHtml(libraryFilters.query)+'" placeholder="Map, rounds, seed, funding…"></label><label>Participant / wallet<input id="match-participant" value="'+safeHtml(libraryFilters.participant)+'" placeholder="Name or wallet address"></label><label>Winner<input id="match-winner" value="'+safeHtml(libraryFilters.winner)+'"></label><label>Status<select id="match-state"><option value="">All states</option>'+Object.entries(matchStates).map(([v,[text]])=>'<option value="'+v+'" '+(libraryFilters.state===v?'selected':'')+'>'+text+'</option>').join('')+'</select></label>'+button('filterFavorites',libraryFilters.favorites?'★ Favourites only':'☆ All matches')+button('applyMatchFilter','Search')+button('clearMatchFilter','Clear')+'</div>';
}
function archivePanel(){
 const ids=archiveIds(),games=filterMatches(visibleGames().map(t=>({...t,mapName:boardFor(t.config).name})),data.actor,{...readPreferences(localStorage,data.actor,'ranked'),archives:[...ids]},{...libraryFilters,archived:true});
 return '<div class="spread"><h1>Archive</h1>'+button('home','Back to matches')+'</div>'+
  '<p class="muted">Hidden for this wallet in this browser. Active matches continue running.</p>'+libraryTools()+
  (games.length?'<div class="games">'+games.map(t=>gameTile(t,true)).join('')+'</div>':
   '<p class="muted">No archived matches.</p>');
}
function creator(){
 const reserve=adaptiveReady()?reserveFor({version:9,...creatorConfig()}):openingReserve(rounds);
 const m=layout(size),fee=prizeCost(size,rounds,reserve),organizer=!data.actor||data.canHost,v9=Boolean(data.v9Ready),v8=Boolean(data.v8Ready||v9);
 if(!organizer&&humans===0)humans=1;
 if(!v8&&humans!==1)guests=0;
 if(guests>humans)guests=humans;
 const isGuest=guests>0,wallets=humans-guests;
 if(isGuest&&funding==='players')funding='maker';
 if(!organizer&&funding==='sponsor')funding=v8?'maker':'players';
 if(!v8&&!isGuest&&funding==='maker')funding=organizer?'sponsor':'players';
 const opts=(k,a,value)=>'<div class="options">'+a.map(([v,t])=>button(k+':'+v,t,value===v?'chosen':'')).join('')+'</div>';
 const humanRange=organizer?Array.from({length:size+1},(_,i)=>[i,String(i)]):Array.from({length:size},(_,i)=>[i+1,String(i+1)]);
 const guestRange=v8?Array.from({length:humans+1},(_,i)=>[i,i===0?'0 (Wallets only)':String(i)]):[[0,'My wallet'],[1,'Guest by link']];
 const fundingOpts=isGuest
  ?(organizer?[['maker','1-Click Funded (Maker)'],['sponsor','Sponsored']]:[['maker','1-Click Funded (Maker)']])
  :(v8?(organizer?[['sponsor','Sponsored'],['maker','1-Click Funded (Maker)'],['players','Player-funded']]:[['maker','1-Click Funded (All seats)'],['players','Player-funded (Split entry)']]):
    (organizer?[['sponsor','Sponsored'],['players','Player-funded']]:[['players','Player-funded']]));
 return '<div class="spread"><h1>New match</h1>'+badge(v9?'RANKED V9 · 1-CLICK':v8?'RANKED · 1-CLICK':'RANKED')+'</div><div class="atlas">'+maps.map(a=>button('map:'+a.n,pic(a)+'<b>'+a.name+'</b><small>'+a.n+' seats</small>',size===a.n?'chosen':'')).join('')+'</div>'+
 '<div class="create"><section><div class="tag">Match setup</div><h2>'+seatSummary({humans,guests,npcs:size-humans})+'</h2>'+
 opts('humans',humanRange,humans)+
 (humans>=1&&(v8||humans===1)?'<h3>'+(v8?'Browser guest seats (Play by Link, no wallet)':'Who plays?')+'</h3>'+opts('guests',guestRange,guests):'')+
 '<p>'+(isGuest&&wallets>0?'Mixed multiplayer: wallet players join with MetaMask while browser guest seats can be claimed via Play by Link or the Open Games board with no wallet.':
  isGuest?'You fund the match. Guests claim seats in their browser without MetaMask.':
  humans?'Invite players or open seats publicly. Ready lobbies continue to payment and launch automatically.':'Set up an NPC-only match and watch as a spectator.')+'</p><h3>Rounds</h3>'+(adaptiveReady()?opts('matchMode',publicModes(size).map(x=>[x.mode,x.mode+' · '+x.rounds]),chosenMode):opts('rounds',[5,15,30,50].map(x=>[x,String(x)]),rounds))+
 (rounds===5?'<p class="red">For a full game, choose 30 rounds to give players time to uncover the secret.</p>':'')+
 (isGuest||humans>1?'<h3>Visibility</h3>'+opts('visibility',[['public','Public (Open Games board)'],['private',isGuest&&wallets===0?'Private link':'Invite only']],visibility):'')+
 (humans?'<h3>Funding</h3>'+opts('funding',fundingOpts,funding):'')+
 '</section><section><div class="tag">'+m.cells.length+' systems · '+size+' seats</div><h2>'+m.name+'</h2><p>Capital 10 · Fleet Reserve '+reserve+' · Neutrals start with 0–2 Attack</p><p>A repelled attack adds 1 Attack to the target. Systems that revert to neutral on elimination keep their Attack.</p>'+
 (v9?'<p><b>Ranked v9 rules:</b> Systems require a <b>Link to Capital</b> for Reinforce &amp; fragments, Capitals defend with <b>Capital + Fleet Reserve</b>, <b>Safe Retreat</b> uses strict <code>U1–U3</code> physical pieces, and the <b>Winner Takes Full Prize Pool + Unclaimed &amp; Neutral Loot</b>.</p>':'')+
 '<h2>'+cash(fee.prizePool)+' <small>cZAMAMock prize pool</small></h2>'+
 '<p>Per seat · '+cash(fee.territory)+' Attack and Fleet Reserve · '+cash(fee.prize)+' prize contribution · '+cash(fee.fee)+' game fee.</p>'+
 '<p>'+(humans&&funding==='players'?'Your entry: '+cash(fee.entry)+' cZAMAMock. Create & Pay continues through token authorization, preparation and entry payment automatically when the arena is ready. Each wallet pays only its own seat. The sponsor covers NPCs, neutrals and move gas.':
  funding==='maker'?'Total match stake: <b>'+cash(fee.stake)+' '+(data.creditChoice||v8?'cZAMAMock or ZAMAMock':'ZAMAMock')+'</b> + prepaid SepETH gas. Create lobby continues directly to your wallet when seats are ready.':
  'The sponsor covers '+cash(fee.stake)+' cZAMAMock and gas.')+'</p>'+
 (['maker','players'].includes(funding)&&(data.creditChoice||v8)&&data.actor?'<h3>Pay from '+short(data.actor)+'</h3>'+sourceOptions(data.actor):'')+
 (creationQuote?'<p>Gas '+(funding==='maker'?'prepayment':'estimate')+': '+e.formatEther(creationQuote.gasWei)+' SepETH. Ongoing matches use the sponsor’s available gas balance. Wallet network fees are additional. Quote valid until '+new Date(creationQuote.expires).toLocaleTimeString()+'.</p>':data.actor?'<p>Calculating the cost…</p>':'')+
 button('create',data.actor?(funding==='sponsor'?'Create & Launch':'Create & Pay'):'Connect wallet','cta',!!data.actor&&!creationQuote)+'</section></div>'
}

function roomPanel(r){
 if(r.checkout?.v8){
  const hash=r.checkout.hash,saved=pendingCheckoutV8(r.id);
  const prefill=saved?.hash&&saved.hash!==hash?saved.hash:'';
  return '<section class="info"><div class="tag">ONE-CLICK MATCH CHECKOUT · SEPOLIA</div><h2>Launching your match</h2>'+
   '<p>'+e.formatEther(r.checkout.amount)+' SepETH gas + '+creditAmount(BigInt(r.checkout.credits))+' cZAMAMock stake'+(r.checkout.confirmed?' confirmed in one transaction.':' submitted in one transaction.')+' Arena creation and funding proceed automatically.</p>'+
   (r.checkout.confirmed?'<p role="status"><b>✓ Checkout confirmed!</b> Waiting for an available match slot…</p>':
    hash?'<p role="status">Confirming on Sepolia (2 blocks)… <a rel="noreferrer" target="_blank" href="https://sepolia.etherscan.io/tx/'+hash+'">View transaction ↗</a></p>':
    '<p class="red">'+(r.checkout.error||'Checkout transaction not yet recorded.')+'</p>')+
   (hash&&r.checkout.error?'<p class="red" role="status">'+r.checkout.error+'</p>':'')+
   (r.checkout.orderKey?'<p><small>Order key <code>'+short(r.checkout.orderKey)+'</code> · Checkout <a rel="noreferrer" target="_blank" href="https://sepolia.etherscan.io/address/'+r.checkout.to+'">'+short(r.checkout.to)+' ↗</a></small></p>':'')+
   (!r.checkout.confirmed?'<details'+((!hash||r.checkout.error||prefill)?' open':'')+'><summary>Already sent checkout transaction?</summary><input id="checkout-hash" aria-label="Checkout transaction hash" placeholder="0x… transaction hash" value="'+prefill+'">'+button('recoverCheckoutV8','Verify transaction')+'</details>':'')+'</section>';
 }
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
  return {seat,label,mine,key,action:(canMove?'Move to ':c.funding==='players'?'Join & Pay at ':'Join at ')+label};
 });
 const seats=positions.map(({seat:i,label,key,action:choice})=>{
  const s=r.seats[i];
  let title='NPC',action=key?button(key,choice):'';
  if(s){
   title=s.guest?'Browser guest (Play by Link)':s.address?(s.mine?'You · ':'')+short(s.address):s.reserved?'Reserved '+short(s.invite):'Open wallet seat';
   if(r.host&&!s.address)action+='<div class="invite">'+button('copy:'+i,'Copy invitation')+
      '<input aria-label="Address for '+label+'" id="addr'+i+'" autocomplete="off" placeholder="0x… optional" value="'+(s.invite||'')+'">'+
      button('reserve:'+i,'Reserve')+button('clear:'+i,'Generate new link')+'</div>';
   else if(s.mine&&!r.host)action=button('leave:'+i,'Leave lobby');
  }
  return '<div class="seat"><b style="color:'+colors[i]+'">'+label+' · '+title+'</b>'+action+'</div>'
 }).join('');
 const useV8Checkout=Boolean(r.host&&c.funding==='maker'&&(data.v8Ready||data.v9Ready));
 const v9Match=Boolean(data.v9Ready||c.version>=9);
 const encrypted=fromCredits(data.actor,true);
 const stakeWei=BigInt(Math.round(stake*1e6))*backingUnitsPerCreditUnit;
 const cs=checkoutState&&checkoutState.actor===data.actor&&checkoutState.checkoutV8===data.checkoutV8?checkoutState:null;
 const ready1Click=Boolean(cs&&(encrypted?cs.creditOperator:cs.backingAllowance>=stakeWei));
 const status=missing?'Waiting for '+missing+' more wallet '+(missing===1?'player.':'players.'):
  !r.host?'Waiting for the organizer to launch.':budget?.reason||(!budget?'Calculating exact Sepolia gas…':
  enough?(useV8Checkout?'All costs ready · Approve & launch in 1 click.':'Ready to start on Sepolia.'):'The sponsor has no match slots available.');
 const savedCheckout=r.host?pendingCheckoutV8(r.id):null;
 const checkoutRecovery='<details'+(savedCheckout||r.checkoutError?' open':'')+'><summary>Already sent checkout transaction?</summary>'+
  (savedCheckout?'<p><small>Pending browser transaction: <a rel="noreferrer" target="_blank" href="https://sepolia.etherscan.io/tx/'+savedCheckout.hash+'">'+short(savedCheckout.hash)+' ↗</a></small></p>':'')+
  '<input id="checkout-hash" aria-label="Checkout transaction hash" placeholder="0x… transaction hash" value="'+(savedCheckout?.hash||'')+'">'+
  button('recoverCheckoutV8','Verify transaction')+'</details>';
 const checkoutBlock=autoLaunch?.id===r.id?'<p role="status">Create &amp; Pay is continuing. '+(missing?'Waiting for the remaining players.':'Follow the confirmations in MetaMask.')+'</p>':useV8Checkout
  ?'<div class="link-payment"><div class="tag">UNIFIED MATCH CHECKOUT · ALL COSTS</div>'+
   '<p><b>Attack &amp; Fleet Reserve:</b> '+cash(economy.territory)+' cZAMAMock/seat · <b>Prize Pool:</b> '+cash(economy.prizePool)+' cZAMAMock · <b>Fee:</b> '+cash(economy.fee)+' cZAMAMock/seat</p>'+
   '<p><b>Total Match Stake:</b> '+cash(stake)+' '+(encrypted?'cZAMAMock':'ZAMAMock')+'<br>'+
   '<b>Prepaid Sepolia Gas:</b> '+(budget?.required?e.formatEther(budget.required)+' SepETH':'Estimating…')+'</p>'+
   '<h3>Pay stake with</h3>'+sourceOptions(data.actor)+
   (!encrypted&&cs?.backingBalance!=null?'<p><small>Wallet balance: '+e.formatEther(cs.backingBalance)+' ZAMAMock</small></p>':'')+
   '<p><small>'+(ready1Click?'✓ 1-Click Ready — no extra approval needed. One MetaMask transaction covers gas + match stake.':
    'If needed, authorize '+(encrypted?'cZAMAMock for one hour':'the exact ZAMAMock amount')+', then confirm payment. Existing valid permission is reused.')+'</small></p>'+
   (r.checkoutError?'<p class="red" role="status">'+r.checkoutError+'</p>':'')+
   '<div class="options">'+button('checkoutV8','Resume Create & Pay','cta',!r.ready||!enough)+
   button('cancel','Cancel lobby','red')+'</div>'+((r.ready||savedCheckout||r.checkoutError)?checkoutRecovery:'')+'</div>'
  :(r.host?(budget?.required?'<p>Estimated match gas: '+e.formatEther(budget.required)+' SepETH'+
   (c.funding==='maker'?'':' · Available: '+e.formatEther(budget.available)+' SepETH')+'.</p>':'')+
   '<div class="options">'+button('start',c.funding==='sponsor'?'Start match':'Resume Create & Pay','cta',!r.ready||!enough)+
   (budget?.reason==='The sponsor has insufficient test tokens.'?button('sponsor-address','Copy sponsor address'):'')+button('cancel','Cancel lobby','red')+'</div>':'');
 return '<div class="tag">Lobby · '+(c.visibility==='private'?'Private':'Public')+' · '+r.id.slice(-5)+'</div><h1>'+m.name+'</h1><div class="create lobby"><section><h2>'+abbrev(c)+'</h2>'+seats+
 (r.host&&missing?'<small>Share each link with one wallet player, or let anyone join publicly. Guest seats are claimed automatically after launch.</small>':'')+
 '</section><section><h2>Starting capitals</h2>'+pic(m,positions)+(positions.some(p=>p.key)?'<p>Select an available capital on the map or in the list. The yellow outline marks your current capital.</p>':'')+'<h2>'+status+'</h2>'+
 (!useV8Checkout?'<p>'+cash(stake)+' cZAMAMock · total match backing</p>'+
  (perPlayer?'<p>Your entry: '+cash(perPlayer)+' cZAMAMock. Join &amp; Pay continues automatically when the arena is ready. Validate game remains a separate step.</p>'+(!r.member&&data.actor?sourceOptions(data.actor):''):'')+
  (c.guest?'<p>Copy Play by Link from My matches after setup confirms. '+(c.visibility==='public'?'Also listed automatically on the Open Games board.':'The first guest who claims it gets the seat.')+'</p>':
  economy.prizePool?'<p><b>'+cash(economy.prizePool)+' cZAMAMock prize pool.</b> '+(v9Match?'Winner Takes Full Prize Pool + Unclaimed &amp; Neutral Loot. ':'Paid in full to a human winner. ')+'If an NPC wins or the match ends without a winner, '+(perPlayer?'each human gets back their own prize contribution.':'the prize contribution returns to the sponsor.')+' Safe Retreat Code payouts go to the registered MetaMask wallets.</p>':''):
  (c.guest?'<p><small>'+(c.visibility==='public'?'Guest seats appear automatically on the Open Games board once setup confirms (no wallet needed to join).':'Copy private Play by Link URLs from My matches once setup confirms.')+'</small></p>':''))+
 checkoutBlock+'</section></div>';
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
async function updateCheckoutStatus(){
 if(jury||!(data?.v8Ready||data?.v9Ready)||!data.checkoutV8||!data.actor||!data.credits)return;
 try{
  const mm=wallet();
  if(Number(await mm.request({method:'eth_chainId'}))!==11155111)return;
  const actor=data.actor,spender=data.checkoutV8;
  const erc20=new e.Interface(['function balanceOf(address) view returns(uint256)','function allowance(address,address) view returns(uint256)']);
  const erc7984=new e.Interface(['function isOperator(address,address) view returns(bool)']);
  const [balHex,allHex,opHex]=await Promise.all([
   mm.request({method:'eth_call',params:[{to:data.credits.backing,data:erc20.encodeFunctionData('balanceOf',[actor])},'latest']}),
   mm.request({method:'eth_call',params:[{to:data.credits.backing,data:erc20.encodeFunctionData('allowance',[actor,spender])},'latest']}),
   mm.request({method:'eth_call',params:[{to:data.credits.wrapper,data:erc7984.encodeFunctionData('isOperator',[actor,spender])},'latest']}),
  ]);
  const next={
   actor,checkoutV8:spender,
   backingBalance:erc20.decodeFunctionResult('balanceOf',balHex)[0],
   backingAllowance:erc20.decodeFunctionResult('allowance',allHex)[0],
   creditOperator:Boolean(erc7984.decodeFunctionResult('isOperator',opHex)[0]),
  };
  if(data.actor===actor&&data.checkoutV8===spender){checkoutState=next;if(mode==='room'&&!active)render()}
 }catch{}
}
async function runCheckoutV8(r,recover,accepted=null){
 if(!r)throw Error('Lobby not found.');
 if(recover){
  const hash=$('checkout-hash')?.value.trim();
  if(!e.isHexString(hash,32))throw Error('Enter a valid Sepolia transaction hash.');
  await request('checkoutSubmit',{id:r.id,hash});
  clearPendingCheckoutV8(r.id);
  msg('Checkout submitted! Checking confirmation on Sepolia…');
  await refresh(true);
  return;
 }
 const actor=data.actor;
 const saved=pendingCheckoutV8(r.id);
 if(saved?.hash){await request('checkoutSubmit',{id:r.id,hash:saved.hash});clearPendingCheckoutV8(r.id);await refresh(true);return;}
 const mm=await paymentWallet(actor),rpc=new e.BrowserProvider(mm);
 msg('Fetching exact Sepolia checkout quote…');
 const q=await request('checkoutQuote',{id:r.id});
 const encrypted=fromCredits(actor,true);
 if(accepted&&(Date.now()>=accepted.expires||actor!==accepted.actor||q.checkoutV8!==accepted.checkout||q.wrapper!==accepted.token||q.backing!==accepted.backing||BigInt(q.gasWei)>BigInt(accepted.gasWei)||q.stakeCredits!==accepted.stakeCredits||encrypted!==accepted.encrypted))throw Error('Payment terms changed. Review the new cost.');
 const checkoutIface=new e.Interface([
  'function payWithBacking(bytes32 roomId,uint64 credits) payable',
  'function payWithCredits(bytes32 roomId,bytes32 encAmount,bytes inputProof,uint64 expectedCredits) payable',
 ]);
 let txData,authorized,approve;
 if(encrypted){
  const wrapperIface=new e.Interface([
   'function isOperator(address,address) view returns(bool)',
   'function setOperator(address,uint48)',
  ]);
  authorized=async()=>wrapperIface.decodeFunctionResult('isOperator',
   await rpc.call({to:q.wrapper,data:wrapperIface.encodeFunctionData('isOperator',[actor,q.checkoutV8])}))[0];
  approve=async()=>{
   await checkMaker(mm,actor);
   msg('Authorize cZAMAMock checkout for one hour in MetaMask…');
   const opHash=await mm.request({method:'eth_sendTransaction',params:[{
    from:actor,to:q.wrapper,data:wrapperIface.encodeFunctionData('setOperator',[q.checkoutV8,Math.floor(Date.now()/1000)+3600])
   }]});
   const opReceipt=await rpc.waitForTransaction(opHash,1,120000);
   if(opReceipt?.status!==1)throw Error('The one-time operator approval did not confirm.');
   msg('One-time approval confirmed! Encrypting stake…');
  };
 }else{
  const erc20=new e.Interface([
   'function balanceOf(address) view returns(uint256)',
   'function allowance(address,address) view returns(uint256)',
   'function approve(address,uint256)',
  ]);
  const [balRes,allRes]=await Promise.all([
   rpc.call({to:q.backing,data:erc20.encodeFunctionData('balanceOf',[actor])}),
   rpc.call({to:q.backing,data:erc20.encodeFunctionData('allowance',[actor,q.checkoutV8])}),
  ]);
  const balance=erc20.decodeFunctionResult('balanceOf',balRes)[0];
  authorized=async()=>erc20.decodeFunctionResult('allowance',await rpc.call({to:q.backing,data:erc20.encodeFunctionData('allowance',[actor,q.checkoutV8])}))[0]>=BigInt(q.stakeBackingWei);
  if(balance<BigInt(q.stakeBackingWei))throw Error('Insufficient ZAMAMock balance. Switch to cZAMAMock or claim test ZAMAMock in Game Credits.');
  approve=async()=>{
   await checkMaker(mm,actor);
   msg('Authorize this exact ZAMAMock amount in MetaMask…');
   const appHash=await mm.request({method:'eth_sendTransaction',params:[{
    from:actor,to:q.backing,data:erc20.encodeFunctionData('approve',[q.checkoutV8,BigInt(q.stakeBackingWei)])
   }]});
   const appReceipt=await rpc.waitForTransaction(appHash,1,120000);
   if(appReceipt?.status!==1)throw Error('The one-time ZAMAMock approval did not confirm.');
   msg('One-time approval confirmed! Confirm match launch in MetaMask…');
  };
  txData=checkoutIface.encodeFunctionData('payWithBacking',[q.orderKey,BigInt(q.stakeCredits)]);
 }
 const normalize=q=>({actor,chainId:11155111,roomId:r.id,revision:q.revision,rulesetId:r.config.rulesetId,deploymentId:r.config.deploymentId,token:encrypted?q.wrapper:q.backing,checkout:q.checkoutV8,credits:q.stakeCredits,gasWei:q.gasWei,orderKey:q.orderKey,expires:q.expires});
 const flow=new CheckoutFlow({save:(id,value)=>savePendingCheckoutV8(id,{...value,actor,orderKey:q.orderKey,revision:r.revision})});
 flow.authorize(normalize(q));
 await flow.run({authorized,approve,
  context:async()=>({actor:(await mm.request({method:'eth_accounts'}))[0]??'',chainId:Number(await mm.request({method:'eth_chainId'}))}),
  quote:async()=>{await request('checkoutCheck',{id:r.id,revision:q.revision,orderKey:q.orderKey});return normalize(q);},
  pay:async()=>{
   if(encrypted){const {encryptEntry}=await import('./encrypt.js');const enc=await encryptEntry(BigInt(q.stakeCredits),q.checkoutV8,actor);txData=checkoutIface.encodeFunctionData('payWithCredits',[q.orderKey,enc.encryptedValues[0],enc.inputProof,BigInt(q.stakeCredits)]);}
   await checkMaker(mm,actor);await request('checkoutCheck',{id:r.id,revision:q.revision,orderKey:q.orderKey});
   msg('Confirm match payment in MetaMask…');
   return mm.request({method:'eth_sendTransaction',params:[{from:actor,to:q.checkoutV8,value:e.toQuantity(BigInt(q.gasWei)),data:txData}]});
  },submit:hash=>request('checkoutSubmit',{id:r.id,hash})});
 clearPendingCheckoutV8(r.id);
 checkoutState=null;
 msg('Checkout submitted! Confirming on Sepolia and launching arena automatically.');
 await refresh(true);
}
async function recoverPendingCheckouts(info){
 if(jury||!info?.actor||!(info.v8Ready||info.v9Ready))return;
 for(const g of info.games??[])clearPendingCheckoutV8(g.id);
 for(const r of info.rooms??[]){
  const saved=pendingCheckoutV8(r.id);
  if(!saved)continue;
  if(saved.actor&&saved.actor!==info.actor)continue;
  if(!r.host||r.config.funding!=='maker'){clearPendingCheckoutV8(r.id);continue}
  if(r.checkout?.v8&&(r.checkout.confirmed||(r.checkout.hash===saved.hash&&!r.checkout.error))){
   clearPendingCheckoutV8(r.id);continue;
  }
  const attemptKey=r.id+':'+saved.hash;
  if(autoCheckoutTried.has(attemptKey))continue;
  autoCheckoutTried.add(attemptKey);
  try{
   await request('checkoutSubmit',{id:r.id,hash:saved.hash});
   clearPendingCheckoutV8(r.id);
   msg('Recovered pending checkout transaction! Confirming on Sepolia…');
   await refresh(true);
   return;
  }catch(err){
   if(/revert|does not match|Encrypted payment declined|This room is not waiting|not enabled/i.test(err.message)){
    clearPendingCheckoutV8(r.id);
   }
   msg(err.message);
  }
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
  const started=info.games.find(t=>t.id===selected);
  if(started&&!started.users.includes(info.actor)){mode='home';selected=null}
  else{location.assign('/'+role+'?match='+encodeURIComponent(selected));return}
 }
 const signature=JSON.stringify(info);
 if(!force&&signature===previous)return;
 if(login&&!info.actor){login='';sessionStorage.removeItem('ranked.lobby')}
 const initial=!data;
 data=info;previous=signature;
 if(initial&&mode==='new'){
  funding=data.actor&&!data.canHost?(data.v8Ready||data.v9Ready?'maker':'players'):'sponsor';
  if(adaptiveReady())rounds=selectMode(size,chosenMode).rounds;
  await updateCreationQuote();
 }
 if(mode==='credits'&&(initial||force))await updateCreditAccount();
 render();
 if(mode==='room'&&(info.v8Ready||info.v9Ready)&&info.actor)void updateCheckoutStatus();
 if(!jury&&(info.v8Ready||info.v9Ready)&&info.actor)void recoverPendingCheckouts(info);
 if(autoLaunch&&!active)void continueCreatedLobby();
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

async function action(key,acceptedStart=null){
 const [op,v,w]=key.split(':'),i=Number(v);
 if(op==='favoriteMatch'){if(!data.actor)throw Error('Connect a wallet first.');togglePreference(localStorage,data.actor,'ranked','favorites',v);render();return;}
 if(op==='applyMatchFilter'){libraryFilters={...libraryFilters,query:$('match-search')?.value??'',participant:$('match-participant')?.value??'',winner:$('match-winner')?.value??'',state:$('match-state')?.value??''};render();return;}
 if(op==='clearMatchFilter'){libraryFilters={query:'',participant:'',winner:'',state:'',favorites:false};render();return;}
 if(op==='filterFavorites'){libraryFilters.favorites=!libraryFilters.favorites;render();return;}

 if(op==='archiveView'&&!jury&&data.actor){mode='archive';history.replaceState(null,'','/archives');render();return}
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
 if(op==='home'){mode='home';selected=null;history.replaceState(null,'',jury?'/jury':'/matches');code=null}
 else if(op==='credits'&&!jury){mode='credits';await updateCreditAccount()}
 else if(['shield-credits','claim-credits','check-credits'].includes(op)){await creditAction(op);return}
 else if(op==='new'||op==='newLink'){
  const v8=Boolean(data.v8Ready||data.v9Ready);
  mode='new';humans=1;guests=op==='newLink'?1:0;
  history.replaceState(null,'','/create');code=null;
  visibility=guests?'public':'private';
  funding=guests?'maker':(data.actor&&!data.canHost?(v8?'maker':'players'):'sponsor');
  if(adaptiveReady())rounds=selectMode(size,chosenMode).rounds;
 }
 else if(op==='map'){size=i;humans=Math.min(size,humans);if(data.actor&&!data.canHost&&humans===0)humans=1;if(guests>humans)guests=humans}
 else if(op==='humans'){
  const v8=Boolean(data.v8Ready||data.v9Ready);
  humans=i;
  if(!v8&&humans!==1)guests=0;
  if(guests>humans)guests=humans;
  if(!guests&&funding==='maker'&&!v8)funding=data.actor&&!data.canHost?'players':'sponsor';
 }
 else if(op==='guests'||op==='guest'){
  const v8=Boolean(data.v8Ready||data.v9Ready);
  guests=Math.min(humans,Math.max(0,i));
  if(guests>0){visibility='public';if(funding==='players')funding='maker';if(!data.canHost)funding='maker'}
  else if(funding==='maker'&&!v8)funding=data.actor&&!data.canHost?'players':'sponsor';
 }
 else if(op==='rounds')rounds=i;
 else if(op==='matchMode'){chosenMode=v;rounds=selectMode(size,chosenMode).rounds;}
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
  const seatArg=w!==undefined?Number(w):undefined;
  const res=await request('guestLink',{id:v,...(seatArg!==undefined?{seat:seatArg}:{})});
  const url=location.origin+'/player?match='+encodeURIComponent(v)+'#guest='+encodeURIComponent(res.link)+(res.seat?'&seat='+res.seat:'');
  try{await navigator.clipboard.writeText(url);msg('Link copied. Share it with one guest.')}
  catch{window.prompt('Copy the private guest link',url)}
  return;
 }
 else {
  const r=data.rooms.find(r=>r.id===selected);
  if(op==='checkoutV8'||op==='recoverCheckoutV8')return runCheckoutV8(r,op==='recoverCheckoutV8');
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
  if(op==='logout'){const old=login;checkoutState=null;reset();await request('logout',{login:old})}
  else{
   if(!data.actor){msg('Confirm lobby access in MetaMask.');await identify();data=await request('list',{scope:role});msg('');if(op==='create'){await updateCreationQuote();return;}}
   const q={id:r?.id,revision:r?.revision,seat:i};
   if(op==='create'||op==='quick'){
    if(op==='quick'){size=4;humans=1;guests=0;rounds=adaptiveReady()?35:30;chosenMode='standard';visibility='private'}
    const guestCount=op==='quick'?0:guests;
    const count=op==='quick'?1:humans;
    const nextFunding=op==='quick'?'sponsor':(guestCount>0?(data.canHost&&funding==='sponsor'?'sponsor':'maker'):
     (count?(data.canHost?funding:(funding==='maker'&&(data.v8Ready||data.v9Ready)?'maker':'players')):'sponsor'));
    const nextVisibility=guestCount>0||count>1?visibility:'private';
    const config={humans:count,npcs:size-count,rounds,visibility:nextVisibility,funding:nextFunding,
     guest:guestCount>0,...(guestCount>1||(guestCount>0&&count>1)?{guests:guestCount}:{}),...(adaptiveReady()?selectMode(size,chosenMode):{})};
    if(op==='create'&&(!creationQuote||creationQuote.expires<=Date.now()||creationQuote.config!==JSON.stringify(config))){await updateCreationQuote();msg('Review the refreshed cost and create the lobby.');return;}
    const accepted=op==='create'?creationQuote:null;
    selected=(await request('room',{config,...(accepted&&{creationKey:accepted.key})})).id;mode='room';
    if(accepted){acceptEntry(selected,config,accepted);autoLaunch={...accepted,id:selected,config:JSON.stringify(settingsForIntent(config)),encrypted:fromCredits(data.actor,true)};}
   }else if(op==='reserve'||op==='clear'){
    const address=op==='clear'?'':$('addr'+i).value.trim();
    if(op==='reserve'&&(!e.isAddress(address)||address===e.ZeroAddress))throw Error('Enter a valid Ethereum address.');
    await request('reserve',{...q,address});msg(address?'Invitation sent to the lobby.':'New invitation created. The previous link has expired.');
   }else if(op==='position'){
    await request(op,{...q,position:i});
   }else if(['join','cancel','leave'].includes(op)){
    if(op==='join'){if(r.config.funding==='players')await paymentWallet();acceptEntry(r.id,r.config);}
    try{await request(op,op==='join'?{...q,position:i,seat:r.positions[i].joinSeat}:q);}catch(err){if(op==='join')sessionStorage.removeItem(entryKey(r.id));throw err;}
    if(op==='leave'||op==='cancel')sessionStorage.removeItem(entryKey(r.id));
    if(op!=='join'){selected=null;mode='home'}
    if(code){history.replaceState(null,'','/player');code=null}
   }else if(op==='start'){
    const w=wallet();
    const [current]=await w.request({method:'eth_requestAccounts'});
    if(e.getAddress(current)!==data.actor)throw Error('Connect the organizer’s wallet.');
    if(Number(await w.request({method:'eth_chainId'}))!==11155111)await w.request({method:'wallet_switchEthereumChain',params:[{chainId:'0xaa36a7'}]});
    const {key,message,gas}=await request('quote',q);
    if(acceptedStart&&(Date.now()>=acceptedStart.expires||BigInt(gas)>BigInt(acceptedStart.gasWei)))throw Error('Gas quote changed. Review the new cost.');
    msg('Review the match and budget in MetaMask.');
    const signature=await sign(message,data.actor);
    msg(r.config.guest?'Starting the match. The guest link will be available in My matches.':'Starting the match. You can authorize your session once the game accounts are ready.');
    const {id,checkout}=await request('start',{...q,key,gas,signature});
    // The exact per-seat payment intent survives arena setup independently of the gas quote.
    if(r.config.funding==='players'&&!sessionStorage.getItem(entryKey(id)))acceptEntry(id,r.config,acceptedStart);
    if(checkout){msg('Funding quote approved. Prepay the Sepolia gas to continue.');await refresh(true);return}
    if(r.config.guest&&!r.seats.some(s=>s.mine)){mode='home';selected=null;await refresh(true);return}
    location.assign('/player?match='+encodeURIComponent(id));return;
   }
  }
  await refresh(true);return;
 }
 if(mode==='new'&&['new','newLink','map','humans','guests','guest','rounds','matchMode','visibility','funding'].includes(op)){
  if(adaptiveReady())rounds=selectMode(size,chosenMode).rounds;
  await updateCreationQuote();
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
 finally{active=false;if(b.tagName==='BUTTON')b.disabled=false;if(autoLaunch)void continueCreatedLobby();}
}
root.addEventListener('click',ev=>{void activate(ev.target.closest('[data-op]'))});
root.addEventListener('keydown',ev=>{
 const b=ev.target.closest('[role="button"][data-op]');
 if(b&&(ev.key==='Enter'||ev.key===' ')){ev.preventDefault();void activate(b)}
});
root.addEventListener('input',ev=>{
 const field=({'match-search':'query','match-participant':'participant','match-winner':'winner','match-state':'state'})[ev.target.id];if(field)libraryFilters[field]=ev.target.value;
 if(ev.target.id==='credit-amount'){requestedCredits=ev.target.value;syncCreditQuote()}
});
async function poll(){
 if(active)return;
 try{await refresh()}
 catch{msg('Lobby unavailable. Retrying…')}
}
void poll();setInterval(poll,5000);
