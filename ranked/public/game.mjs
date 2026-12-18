import * as e from './ethers.mjs';
import {boardFor,roundAt,seedPlan,neutralLimit} from './openings.mjs';
import {label,defence,colors,progress,validate,turnHistory,linkedSystems,borderSides} from './rules.mjs';
import {sessionData,orderHash,cancellation,guestProof} from './auth.mjs';
import {finalStandings,seatFinances} from './finance.mjs';
import {FxEngine} from './fx.mjs';
import {Replay,speeds,projectReplay} from './replay.mjs';
import {RankedView} from './presentation/ranked-view.mjs';
import {collectionMarkup} from './presentation/fragments.mjs';
import {lifecycleMarkup,lifecyclePhase} from './presentation/lifecycle.mjs';
import {authorizeEntry,readEntry,payEntry,entryConfig,entryKey} from './entry-flow.mjs';
import {creditWallet} from './credits.mjs';
const skippedLifecycles=new Set();
const lifecycle=()=>lifecycleMarkup(g,stage(),{skipped:skippedLifecycles.has(lifecyclePhase(g))});
for(const href of ['/presentation/board.css','/presentation/game.css']){const style=document.createElement('link');style.rel='stylesheet';style.href=href;document.head.append(style);}
const getLinkedSystems=(m,owners,seat)=>linkedSystems(m,owners,seat);
const getBorderSides=(m,i)=>borderSides(m,i);
function loadView3d(){
 try{const v=localStorage.getItem('ciphex.view3d');if(v==='1'||v==='true')return true;if(v==='0'||v==='false')return false;}catch{}
 return typeof window!=='undefined'?window.innerWidth>=900:true;
}
function loadFxQuality(){
 try{const v=localStorage.getItem('ciphex.fx');if(v==='full'||v==='light')return v;}catch{}
 const reduced=typeof window!=='undefined'&&window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 const mobile=typeof window!=='undefined'&&window.innerWidth<900;
 return (reduced||mobile)?'light':'full';
}
const jury=location.pathname==='/jury',role=jury?'jury':'player';
const link=document.createElement('link');link.rel='manifest';link.href='/'+role+'.webmanifest';document.head.append(link);
document.title=jury?'cipheX · Jury':'cipheX · Player';
navigator.serviceWorker?.register('/sw.js').catch(()=>{});
const $=i=>document.getElementById(i),root=$('root'),chain=11155111;
const id=new URLSearchParams(location.search).get('match');
const hashParams=new URLSearchParams(location.hash.slice(1));
let guestLink=jury?null:hashParams.get('guest');
let guestSeatParam=jury?null:hashParams.get('seat');
let m,names,batches,plan;
const cache=key=>'ranked.'+id+'.'+key;
const actions=['Pass','Attack','Transfer','Reinforce','Withdrawal'];
let g=null,ticket=jury?'':sessionStorage.getItem(cache('ticket')),session=null,screen='game',sel=-1,parts={},orderKind=0,busy='',notice='',last='',txOpen=false,replay=-1,as=-1,connected='',online=false,activeMM;
const zoomSteps=[1,1.35,1.8,2.4,3.2];
let zoomLevel=0,mapScroll={left:0,top:0},zoomAnchor=null,zoomTarget=null,mapDrag=null,renderAfterDrag=false,suppressMapClickUntil=0;
let draftOrder=null;
let focused=false;
let depositHash='',depositSeat=-1;
let autoDepositStarted=false,entryRetryAt=0;
async function continueEntryPayment(){
 if(autoDepositStarted||busy||document.hidden||jury||!g?.funding||g.funding.confirmed||Date.now()<entryRetryAt)return;
 const intent=readEntry(sessionStorage,id);
 if(!intent?.identity||intent.paused||intent.complete||intent.depositHash)return;
 const seat=g.users.indexOf(intent.actor);if(seat<0||g.funding.paid[seat])return;
 autoDepositStarted=true;entryRetryAt=Date.now()+10000;
 try{await task('Continuing entry checkout',runEntryPayment);}finally{autoDepositStarted=false;}
}
let reconnecting=null;
let guestEpoch,guestRecoverFailed=false;
let mapFeedback=null,feedbackTimer;
let view3d=loadView3d(),fxQuality=loadFxQuality();
const fx=new FxEngine(fxQuality);
let inspectStep=-1,historyTimer=null;
const replayState=new Replay();let replayTimer=null,replayLastTime=0;
function emitReplay({from=null,to=null,reason='view'}={}){
 if(!g?.complete)return;
 if(reason==='play')rankedView.replay(from-1,to,replayState.speed);
 const options={perspective:as,filters:replayState.filters};
 const events=reason==='play'&&from!=null&&to>=from?Array.from({length:to-from+1},(_,i)=>projectReplay(g,m,from+i,options).event).filter(Boolean):[];
 window.dispatchEvent(new CustomEvent('ciphex:replay',{detail:{...projectReplay(g,m,replayState.index,options),clock:{position:replayState.position,speed:replayState.speed,playing:replayState.playing},filters:{...replayState.filters},traversal:{reason,from,to},events}}));
}
function stopReplay(){replayState.pause();if(replayTimer)clearInterval(replayTimer);replayTimer=null;}
function startReplay(){
 if(replayState.position>=replayState.last)rankedView.seek();
 stopReplay();replayState.last=g.frames.length-1;replayState.play();replayLastTime=performance.now();
 replay=replayState.index;
 if(replayState.playing)replayTimer=setInterval(()=>{
  const now=performance.now(),before=replayState.index;
  replayState.advance((now-replayLastTime)/1000);replayLastTime=now;replay=replayState.index;
  if(!replayState.playing)stopReplay();
  if(before!==replayState.index||!replayState.playing)render();emitReplay({from:before+1,to:replayState.index,reason:'play'});
 },50);
}
document.addEventListener('visibilitychange',()=>{if(document.hidden){stopReplay();stopHistoryPlay();rankedView.suspend();}else {if(g?.frames?.length)render();rankedView.maybeRecap(true);}});
let lostSegments=new Map(),pendingImpact=null,pendingFlyIns=[],toastTimer=null;
const api=async(op,body={})=>{
 const r=await fetch('/api',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json','X-Ranked':'1'},body:JSON.stringify({op,id,ticket,...body})});
 if(!r.ok)throw Error('Request rejected. Check your session, order and whose turn it is.');
 const response=await r.json();
 if(response.retired){forget();location.replace('/'+role);throw Error(response.error)}
 if(response.error)throw Error(response.error);return response
};
const short=a=>a?a.slice(0,7)+'…'+a.slice(-5):'—';
const duration=n=>n<0?'—':n>=60000?Math.floor(n/60000)+' min '+Math.floor(n/1000)%60+' s':(n/1000).toFixed(1)+' s';
const btn=(t,k,c='',d=false)=>'<button data-k="'+k+'" class="'+c+'" '+(d?'disabled':'')+'>'+t+'</button>';
const stat=(v,k)=>'<div><b>'+v+'</b><small>'+k+'</small></div>';
const formatCredit=new Intl.NumberFormat('en-US',{maximumFractionDigits:6});
const signedCredit=new Intl.NumberFormat('en-US',{maximumFractionDigits:6,signDisplay:'exceptZero'});
const amount=v=>v==null?'—':formatCredit.format(v);
const profitClass=v=>v>0?'gain':v<0?'loss':'';
const profit=v=>v==null?'—':signedCredit.format(v);
const scan=(a,t,type='address')=>'<a rel="noreferrer" target="_blank" href="https://sepolia.etherscan.io/'+type+'/'+a+'">'+t+' ↗</a>';
const pickFrame=()=>{
 if(!g?.frames?.length)return undefined;
 if(g.complete)return g.frames.at(replay>=0&&replay<g.frames.length?replay:-1);
 if(inspectStep>=0&&inspectStep<g.frames.length)return g.frames[inspectStep];
 return g.frames.at(-1);
};
const mine=()=>!jury&&g.seat>=0;
const acting=()=>mine()&&online&&!busy&&g.canAct&&session&&inspectStep<0;
function stopHistoryPlay(){if(historyTimer){clearInterval(historyTimer);historyTimer=null}}
const view=()=>{
 if(!g.complete)return pickFrame()?.private;
 const original=as===m.n?pickFrame()?.observer:pickFrame()?.views[as];
 if(!original)return original;
 const projection=projectReplay(g,m,Math.max(0,replay),{perspective:as,filters:replayState.filters});
 const visible=values=>Object.fromEntries(values.flatMap((v,i)=>v==null?[]:[[i,v]]));
 return {...original,balances:visible(projection.units),fragments:visible(projection.fragments),found:visible(projection.fragments)};
};
const ended=()=>pickFrame()?.ended;
const turn=()=>pickFrame()?.slot%m.n;

const first=()=>g.frames[0]?.slot??0;
const rank=i=>(m.n+i-first())%m.n;
function openingPair(){
 if(!acting()||!(m.opening||m.independent)||pickFrame().slot-first()>=m.n)return [];
 const home=m.homes[g.seat];
 return m.links[home].filter(j=>j>=0&&m.initial[j]===m.n).sort((a,b)=>a-b).slice(0,2);
}
const targets=[3,6,4];
const fragmentNames=['Safe Retreat Code','XKey','X'];
function bars(){
 const p=progress(view()?.types),now=Date.now();
 return '<div class="keys">'+targets.map((n,i)=>'<div style="--c:'+colors[[0,2,3][i]]+'"><strong>'+fragmentNames[i]+' '+p[i]+'/'+n+'</strong><div class="pieces">'+Array.from({length:n},(_,j)=>{
  const lostUntil=lostSegments.get(i+':'+j)||0;
  const cls=j<p[i]?'lit':(lostUntil>now?'link-lost':'');
  return '<i class="'+cls+'"></i>';
 }).join('')+'</div></div>').join('')+'</div>';
}
const stages={provision:'Checking Ranked contracts',start:'Preparing the match',create:'Creating the match and game accounts',shield:'Funding the match in cZAMAMock',proof:'Checking encrypted funding',open:'Opening the map',private:'KMS · updating player views',input:'Waiting for a move',order:'Order received',npc:'NPC is preparing a move',kms:'Zama · verifying the result',settling:'Ending the match',settle:'Settling the match fund',archive:'Reconstructing the map',complete:'Replay available'};
function stage(){
 if(g.stage==='maker backing')return 'Waiting for the Game Maker to fund the arena';
 if(g.stage==='cancel')return g.pause||'Sepolia · returning the encrypted balance';
 if(g.stage==='payout')return g.pause||'Zama · confirming the transferred amounts';
 if(g.stage==='deposits')return g.pause||'Waiting for confirmed player deposits';
 if(g.stage==='confirm deposits')return g.pause||'Sepolia · confirming all player deposits';
 if(g.stage==='forward checkout')return g.pause||'Sepolia · forwarding checkout to arena';
 const [k,v]=g.stage.split(' ');
 if(k==='award')return g.pause||'Sepolia · settling seat '+(Number(v)+1)+' / '+m.n;
 return (!online?'Connection lost':busy||g.pause||stages[k]||({deploy:'Deploying contract · '+v,seed:'FHE generation · batch '+(1+plan.findIndex(x=>x.offset===Number(v)))+' / '+batches,act:'Sepolia · confirming the order',publish:'Sepolia · confirming result publication',grant:'Authorizing replay'}[k])||'Publishing '+k)
}
const guestSeatsList=()=>g?.guestSeats??(g?.config?.guest?[0]:[]);
const mySeatIsGuest=()=>mine()&&guestSeatsList().includes(g.seat);
const hasWalletSeats=()=>Boolean(g&&g.config.humans>guestSeatsList().length);
const hasGuestSeats=()=>guestSeatsList().length>0;
function nav(){
 return '<header>'+btn('←','home')+'<a class="site-brand" href="/" aria-label="cipheX home"><img src="/ciphex-logo-relic-transparent-v2.png" width="1983" height="793" alt="cipheX"></a><small class="badge">'+(jury?'JURY · SPECTATOR':mySeatIsGuest()?'RANKED · BROWSER GUEST':'RANKED · PLAYER')+'</small><span class="network">'+(online?'● Sepolia':'○ Offline')+'</span>'+(mine()&&!mySeatIsGuest()?btn(names[g.seat]+' · Sign out','logout'):jury?'<a href="/player" target="_blank">Player ↗</a>':'')+'</header>'
}
const guestKey=()=>localStorage.getItem(cache('guest-key'));
const guestLoginBtn=()=>hasGuestSeats()&&(guestLink||guestKey()||g.openGuest)?btn(busy||'Play as guest','joinGuest','cta',!!busy||!online||!g.frames.length):'';
const walletLoginBtn=()=>hasWalletSeats()&&!guestLink?btn(busy||'Authorize game session in MetaMask','login',hasGuestSeats()&&g.openGuest?'':'cta',!!busy||!online||!g.match||g.accounts.length!==m.n):'';
const login=()=>guestLoginBtn()+walletLoginBtn();
function home(){
 return nav()+'<section class="welcome"><div><div class="tag">GAME WALLET · ZAMA</div><h1>'+(mine()?'Hello, '+names[g.seat]+'!':'Join the match')+'</h1><p>'+(mine()?short(g.users[g.seat])+' · '+scan(g.accounts[g.seat],'Game Account'):'Use the Chrome profile with the wallet registered for this match.')+'</p></div>'+(mine()?'<div class="metrics">'+stat(g.economy.stake,'cZAMAMock fund')+stat(g.economy.entry,g.funding?'Player entry':'Sponsored seat')+stat(g.funding?'Player':'Sponsor','Deposit gas payer')+'</div>':login())+'</section>'+
 '<div class="spread"><h2>My matches</h2><a href="/jury" target="_blank">Open spectator view ↗</a></div>'+
 '<section class="card"><div class="mini">'+mapSvg(true)+'</div><div><div class="tag">RANKED · '+g.config.humans+' HUMAN PLAYERS + '+g.config.npcs+' NPC</div><h1>'+m.name+'</h1><p>'+m.cells.length+' systems · '+g.config.rounds+' rounds · '+m.n+' seats</p><p class="status">'+(!g.frames.length?stage():g.complete?'Match ended':g.canAct?'Your turn':g.stage==='input'?names[turn()]+' to move':stage())+'</p>'+btn(g.complete?'Open replay':mine()?'Continue match':'View public map','game','cta')+'</div></section>'+
 '<p class="muted">Sepolia test match. '+(g.funding?'Each human pays the entry and deposit gas. The sponsor pays move gas.':'The sponsor covers the stake and gas.')+' Your game session only authorizes orders for this match. The host manages the Zama readers.</p>'+ledger()
}
function mapSvg(mini=false){
 const f=pickFrame(),owners=f?.owners||m.initial,v=view(),pt=m.cells.map(([q,r])=>[Math.sqrt(3)*(q+r/2),1.5*r]);
 const xs=pt.map(x=>x[0]),ys=pt.map(x=>x[1]),x0=Math.min(...xs)-1.20,y0=Math.min(...ys)-1.14,w=Math.max(...xs)+1.20-x0,h=Math.max(...ys)+1.14-y0;
 const cellXY=(i,k=1)=>[Math.sin(i*Math.PI/3)*k,-Math.cos(i*Math.PI/3)*k];
 const cell=(i,k=1)=>cellXY(i,k).join(',');
 const hex=Array.from({length:6},(_,i)=>cell(i,.953)).join(' ');
 const hexInner=Array.from({length:6},(_,i)=>cell(i,.87)).join(' ');
 const prefix=mini?'m-':'g-';
 const focusSeat=g.complete?as:g.seat;
 const linkedBySeat=new Map();
 if(!mini&&m.linkedSupply){
  for(let s=0;s<m.n;s++)linkedBySeat.set(s,getLinkedSystems(m,owners,s));
 }
 const defs='<defs>'+
  '<radialGradient id="'+prefix+'capGlow" cx="50%" cy="35%" r="55%"><stop offset="0%" stop-color="#ffe794" stop-opacity=".42"/><stop offset="100%" stop-color="#ffe794" stop-opacity="0"/></radialGradient>'+
  '<linearGradient id="'+prefix+'hexSheen" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ffffff" stop-opacity=".12"/><stop offset="100%" stop-color="#030b14" stop-opacity=".22"/></linearGradient>'+
 '</defs>';
 const depths=mini?'':'<g class="hex-depths" aria-hidden="true">'+pt.map(([a,b])=>'<polygon class="hex-depth" transform="translate('+a+' '+(b+.08)+')" points="'+hex+'"/>').join('')+'</g>';
 const tiles=pt.map(([a,b],i)=>{
  const o=owners[i],c=o===m.n?colors[8]:colors[o],hot=i===sel&&!mini,priv=!mini&&v?.balances?.[i]!==undefined;
  const d=defence(m,owners,i),code=label(m,owners,i),capital=m.homes.includes(i),candidate=!mini&&openingPair().includes(i);
  const noLink=Boolean(!mini&&m.linkedSupply&&o<m.n&&!linkedBySeat.get(o)?.has(i));
  const contour=(!mini&&o===focusSeat&&o<m.n)?m.links[i].map((j,k)=>owners[j]===o?'':'<polyline stroke="'+c+'" stroke-width=".075" points="'+cell(k,.98)+' '+cell(k+1,.98)+'"/>').join(''):'';
  const selection=hot?'<polygon class="selected-hex" points="'+hex+'"/>':'';
  const stroke=candidate?'#98f8df':c,line=candidate?.067:.026;
  const bSides=mini?[]:getBorderSides(m,i);
  const meteorite=bSides.map(k=>{
   const v0=cellXY(k,.965),v1=cellXY(k+1,.965),dx=v1[0]-v0[0],dy=v1[1]-v0[1],len=Math.hypot(dx,dy)||1;
   const tx=dx/len,ty=dy/len,nx=ty,ny=-tx;
   const arc='<line class="meteorite-arc" x1="'+(v0[0]+nx*.075).toFixed(3)+'" y1="'+(v0[1]+ny*.075).toFixed(3)+'" x2="'+(v1[0]+nx*.075).toFixed(3)+'" y2="'+(v1[1]+ny*.075).toFixed(3)+'"/>';
   const rocks=[.24,.5,.76].map((t,rIdx)=>{
    const rx=v0[0]+dx*t+nx*(.055+rIdx%2*.02),ry=v0[1]+dy*t+ny*(.055+rIdx%2*.02),sz=.048+rIdx%2*.014;
    const p1=[rx+tx*sz,ry+ty*sz].map(n=>n.toFixed(3)).join(',');
    const p2=[rx+nx*sz*.85,ry+ny*sz*.85].map(n=>n.toFixed(3)).join(',');
    const p3=[rx-tx*sz*.9,ry-ty*sz*.9].map(n=>n.toFixed(3)).join(',');
    const p4=[rx-nx*sz*.45,ry-ny*sz*.45].map(n=>n.toFixed(3)).join(',');
    return '<polygon class="meteorite-belt" points="'+p1+' '+p2+' '+p3+' '+p4+'"/>';
   }).join('');
   return arc+rocks;
  }).join('');
  const shield=(!mini&&d>0)?'<polygon class="defence-shield" points="'+hexInner+'" stroke="'+(o===m.n?'#7fc9eb':c)+'" stroke-opacity="'+(0.28+d*0.09).toFixed(2)+'"/>'+
   Array.from({length:d},(_,pIdx)=>{
    const px=(pIdx-(d-1)/2)*0.135,py=0.715;
    return '<polygon class="shield-pip" fill="'+(o===m.n?'#93dcff':c)+'" points="'+px+','+(py-.042)+' '+(px+.042)+','+py+' '+px+','+(py+.042)+' '+(px-.042)+','+py+'"/>';
   }).join(''):'';
  const capVisual=capital
   ?(mini?'<text y="-.45" fill="#ffda91" font-size=".33">★</text>'
    :'<circle cx="0" cy="-.05" r=".70" fill="url(#'+prefix+'capGlow)" pointer-events="none"/>'+
     '<circle class="capital-ring" cx="0" cy="-.52" r=".20"/>'+
     '<g class="capital-spire"><polygon fill="#ffd774" stroke="#624912" stroke-width=".02" points="0,-.71 .085,-.54 -.085,-.54"/><text y="-.44" fill="#ffe79e" font-size=".30">★</text></g>')
   :'';
  const ownerBadge=(!mini&&o<m.n)?'<g class="owner-pip" transform="translate(-.54 -.32)"><polygon points="0,-.115 .10,-.058 .10,.058 0,.115 -.10,.058 -.10,-.058" fill="'+c+'" stroke="#06121e" stroke-width=".02"/><text y=".045" fill="#06121e">P'+(o+1)+'</text></g>':'';
  const hangar=(!mini&&priv&&capital&&m.hangarDefense)?(o===focusSeat&&v.reserve!=null?v.reserve:(v.reserves?.[o]??null)):null;
  const readout=mini?'':'<text y="'+(priv?-.09:.06)+'" font-size="'+(code.length>6?.29:.34)+'" fill="'+(o===m.n?'#ccdfef':c)+'">'+code+'</text>'+
   (priv?'<text y=".23" font-size=".26" fill="#ffffff">ATK '+v.balances[i]+'</text>'+
    (hangar!=null?'<rect class="hangar-pill" x="-.36" y=".31" width=".72" height=".21" rx=".10"/><text class="hangar-text" y=".455" font-size=".17">+'+hangar+'H</text>':
     noLink?'<rect class="nolink-tag-bg" x="-.40" y=".31" width=".80" height=".21" rx=".07"/><text class="nolink-tag" y=".455" font-size=".15">NO LINK</text>':'')
   :'<text class="hex-fog" y=".28" font-size=".22">ATK ?</text>'+
    (noLink?'<rect class="nolink-tag-bg" x="-.40" y=".36" width=".80" height=".21" rx=".07"/><text class="nolink-tag" y=".505" font-size=".15">NO LINK</text>':''));
  const gCls=noLink?' class="no-link"':'';
  return '<g'+gCls+' transform="translate('+a+' '+b+')" '+(mini?'':'role="button" tabindex="0" data-k="cell:'+i+'" aria-label="'+code+(noLink?' No Link':'')+'" aria-pressed="'+hot+'"')+'>'+
   '<polygon class="hex-face" points="'+hex+'" style="--hex-stroke:'+stroke+';--hex-line:'+line+'" stroke="'+stroke+'" stroke-width="'+line+'" fill="'+c+'" fill-opacity="'+(o===m.n?.11:.26)+'"/>'+
   (mini?'':'<polygon points="'+hex+'" fill="url(#'+prefix+'hexSheen)" pointer-events="none"/>')+
   meteorite+shield+contour+selection+capVisual+ownerBadge+readout+'</g>';
 }).join('');
 const overlay=mini?'':(g.complete||inspectStep>=0?mapReplayArc(f,pt):mapOrder(f,pt));
 return '<svg class="map" aria-label="'+m.name+'" viewBox="'+[x0,y0,w,h].join(' ')+'">'+defs+depths+tiles+overlay+'</svg>';
}
function mapReplayArc(f,points){
 const mv=f?.move;
 if(!mv||!(mv.kind>=1&&mv.kind<=3)||!points[mv.target])return '';
 const [tx,ty]=points[mv.target];
 const color=mv.kind===1?(mv.result&2?'#73edcb':(mv.result&1)?'#ffd073':'#ff9a90'):mv.kind===2?'#7fcaff':'#73edcb';
 let paths='';
 if(mv.kind===3){
  paths='<path class="replay-arc-glow" stroke="'+color+'" stroke-width=".13" d="M'+tx+','+(ty-.98)+' L'+tx+','+(ty-.26)+'"/>'+
   '<path class="replay-arc" stroke="'+color+'" stroke-width=".055" d="M'+tx+','+(ty-.98)+' L'+tx+','+(ty-.26)+'"/>';
 }else{
  for(const src of mv.sources||[]){
   const sp=points[src];
   if(!sp)continue;
   const [sx,sy]=sp,dx=tx-sx,dy=ty-sy,len=Math.hypot(dx,dy)||1;
   const cx=(sx+tx)/2-dy/len*.24,cy=(sy+ty)/2+dx/len*.24;
   const ex=tx-dx/len*.28,ey=ty-dy/len*.28;
   const tipX=tx-dx/len*.16,tipY=ty-dy/len*.16;
   const dPath='M'+sx+','+sy+' Q'+cx.toFixed(3)+','+cy.toFixed(3)+' '+ex.toFixed(3)+','+ey.toFixed(3);
   paths+='<path class="replay-arc-glow" stroke="'+color+'" stroke-width=".12" d="'+dPath+'"/>'+
    '<path class="replay-arc" stroke="'+color+'" stroke-width=".052" d="'+dPath+'"/>'+
    '<polygon fill="'+color+'" points="'+tipX.toFixed(3)+','+tipY.toFixed(3)+' '+(ex-dy/len*.09).toFixed(3)+','+(ey+dx/len*.09).toFixed(3)+' '+(ex+dy/len*.09).toFixed(3)+','+(ey-dx/len*.09).toFixed(3)+'" pointer-events="none"/>';
  }
 }
 const pillClass=mv.kind===1?(mv.result&2?'captured':(mv.result&1)?'repelled':'invalid'):(mv.result&1?'confirmed':'invalid');
 const pillLabel=mv.kind===1?(mv.result&2?'CAPTURED':(mv.result&1)?'REPELLED':'INVALID'):(mv.result&1?'CONFIRMED':'INVALID');
 return '<g class="replay-layer" aria-label="Move '+f.step+' '+pillLabel+'">'+paths+
  '<g class="replay-pill '+pillClass+'" transform="translate('+tx+','+(ty+.66)+')">'+
  '<rect x="-.56" y="-.155" width="1.12" height=".31" rx=".11"/>'+
  '<text y=".06">'+pillLabel+'</text></g></g>';
}
const attackIcon='<path d="M-.14,.13 .14,-.13 M-.02,-.13 H.14 V.03"/>';
const reinforceIcon='<path d="M0,-.17 .15,-.11 V.02 Q.13,.11 0,.18 Q-.13,.11 -.15,.02 V-.11 Z M-.065,0 H.065 M0,-.06 V.06"/>';
const transferIcon='<path d="M-.16,0 H.14 M.035,-.10 .145,0 .035,.10"/>';
function mapOrder(f,points){
 const staged=orderKind&&acting()?Object.entries(parts).filter(([,n])=>n>0).map(([id,n])=>[Number(id),n]):[];
 const current=visibleOrder(f)??(staged.length?{planning:true,order:{kind:orderKind,target:sel,sources:staged.map(([i])=>i)},
  draft:{parts:staged,amount:staged.reduce((sum,[,n])=>sum+n,0)}}:null);
 const order=current?.order;
 const flash=!g.complete&&mapFeedback?.step===f?.step&&mapFeedback.until>Date.now()?mapFeedback:null;
 const p=points[order?.target],end=points[flash?.target];
 let output='';
 if(p&&order.kind>=1&&order.kind<=3){
  const [x,y]=p;
  const theme=['','attack','transfer','reinforce'][order.kind];
  const icon=[null,attackIcon,transferIcon,reinforceIcon][order.kind];
  const amount=current.draft?.amount;
  const from=order.sources.map(src=>{
   const begin=points[src];
   if(!begin)return '';
   const dx=x-begin[0],dy=y-begin[1],distance=Math.hypot(dx,dy);
   if(!distance)return '';
   const add=(t,off=0)=>[begin[0]+t*dx-off*dy/distance,begin[1]+t*dy+off*dx/distance];
   const tail=add(.28),tip=add(.79),left=add(.68,.12),right=add(.68,-.12);
   const units=current.draft?.parts.find(([i])=>i===src)?.[1];
   const weight=units==null?.07:.07+.025*Math.log2(units+1);
   return '<path class="order-arrow" stroke-width="'+weight+'" d="M'+tail+' L'+tip+' M'+left+' L'+tip+' L'+right+'"/>'+
    (units==null?'':'<text class="order-count" x="'+add(.49,.2)[0]+'" y="'+add(.49,.2)[1]+'">'+units+'</text>');
  }).join('');
  output+='<g class="map-order '+theme+'" aria-label="'+actions[order.kind]+(current.planning?' draft':' pending')+'" data-map-order="'+theme+'">'+from+
   '<g transform="translate('+x+','+(y+.69)+')"><rect x="-.39" y="-.18" width=".78" height=".36" rx=".15"/>'+
   '<g class="order-icon" transform="translate(-.2,0) scale(.8)">'+icon+'</g>'+
   '<text x=".13" y=".095">'+(amount??'…')+'</text></g></g>';
 }
 if(end){
  const [x,y]=end;
  const symbol=flash.success?'M-.12,0 -.035,.095 .14,-.105':'M-.105,-.105 .105,.105 M.105,-.105 -.105,.105';
  output+='<g class="map-feedback '+(flash.success?'success':'failure')+'" aria-label="'+flash.label+'" transform="translate('+x+','+(y-.61)+')">'+
   '<circle r=".24"/><path d="'+symbol+'"/></g>';
 }
 return output;
}
function ledger(){
 const sum=g.receipts.reduce((v,r)=>v+Number(r.costWei),0)/1e18,gas=g.receipts.reduce((v,r)=>v+Number(r.gasUsed),0);
 return '<details id="audit" '+(txOpen?'open':'')+'><summary>Transactions · '+g.receipts.length+' transactions · '+gas.toLocaleString('en-US')+' gas · '+sum.toFixed(9)+' SepETH</summary>'+
 (g.match?'<p>'+scan(g.match,'MatchArena')+' · '+g.accounts.map((a,i)=>scan(a,names[i])).join(' · ')+'</p>':'')+g.history.slice(-7).map(a=>'<div class="spread"><small>'+ (stages[a.name]||a.name)+'</small><small>'+duration(a.ms)+'</small></div>').join('')+g.receipts.slice().reverse().map(t=>'<div class="spread">'+scan(t.hash,t.label,'tx')+'<small>'+Number(t.gasUsed).toLocaleString('en-US')+' gas · Block '+t.block+'</small></div>').join('')+'</details>'
}
function orderSources(f,v){
 return m.links[sel].filter(i=>i>=0&&f.owners[i]===g.seat&&v.balances[i]>1);
}
function availableOrders(f,v){
 if(!acting()||sel<0||!v?.balances)return [];
 const neighbours=orderSources(f,v).length>0;
 if(f.owners[sel]!==g.seat)return neighbours?[1]:[];
 if(!(v.balances[sel]<10))return [];
 const linked=!m.linkedSupply||getLinkedSystems(m,f.owners,g.seat).has(sel);
 return [...(neighbours?[2]:[]),...(v.reserve>0&&linked?[3]:[])];
}
function orderBox(f,v,kind){
 const own=kind!==1;
 const max=own?10-v.balances[sel]:Infinity;
 const ids=kind===3?[255]:orderSources(f,v);
 const sum=ids.reduce((a,i)=>a+(parts[i]||0),0);
 const list=ids.map(i=>{
  const n=parts[i]||0,limit=Math.min(i===255?v.reserve:v.balances[i]-1,max-sum+n);
  const control=(t,a,disabled,c='')=>btn(t,'adjust:'+i+':'+a,c,disabled);
  return '<div class="src"><div><b>'+(i===255?'Fleet Reserve':label(m,f.owners,i))+'</b><small>Max. '+limit+'</small></div>'+control('−',n-1,!n)+'<b>'+n+'</b>'+control('+',n+1,n>=limit)+control('×',0,!n,'red')+control('✓',limit,n>=limit,'green')+'</div>';
 }).join('');
 return '<section class="info" id="order-controls" aria-labelledby="order-heading"><h3 id="order-heading" tabindex="-1">'+actions[kind]+' · '+m.labels[sel]+'</h3>'+
 (kind===3?'<p>Send Attack from reserve.</p>':kind===2?'<p>Move Attack from neighbouring systems.</p>':'')+
 list+'<div class="row">'+btn(sum?actions[kind]+' · '+sum:'Choose Attack power','act:'+kind,'cta',!sum)+btn('Cancel','cancel-order')+'</div></section>';
}
function withdrawControl(){
 const protectedUnits=m.linkedSupply?'units linked to the capital':'units across your systems';
 return '<details id="withdraw-panel" '+(location.hash==='#withdraw'?'open':'')+'><summary>Withdraw from match</summary><p>Withdrawal is permanent. With all three active U pieces, your reserve and '+protectedUnits+' are protected. Without complete U, you may receive zero and forfeit the remaining position. '+(m.linkedSupply?'Disconnected units are not protected. ':'')+'You can withdraw only on your turn; no order is submitted by opening this panel.</p>'+btn('Confirm permanent withdrawal','act:4','red')+'</details>';
}
function neutralHint(f){
 if(f.owners[sel]!==m.n)return '';
 const limit=neutralLimit(m,g.frames,f.step,sel);
 if(limit===null)return '<small>'+(m.independent?'This system reverted to neutral. It can hold more than 2 Attack.':g.config.version===2?'v2 rules · 1–9 Attack at the start.':'Original rules · Attack is hidden.')+'</small>';
 const donations=limit-2,d=defence(m,f.owners,sel);
 return '<small>Possible Attack '+donations+'–'+limit+' · Guaranteed capture with '+(limit+d+1)+' Attack at Defence '+d+'.</small>';
}
function visibleOrder(frame){
 if(!frame||g.complete)return null;
 const ownOrder=mine()?(g.pendingOrder??(busy&&draftOrder?.step===frame.step?draftOrder:null)):null;
 const order=ownOrder??g.publicOrder;
 if(!order||order.step!==frame.step)return null;
 const draft=ownOrder&&draftOrder?.step===order.step&&draftOrder.kind===order.kind&&draftOrder.target===order.target&&
   draftOrder.sources.join()===order.sources.join()?draftOrder:null;
 return {order,draft,own:Boolean(ownOrder)};
}
function pendingMove(frame){
 const visible=visibleOrder(frame);
 if(!visible)return '';
 const {order,draft,own}=visible;
 const origin=order.sources.map(i=>i===255?'Fleet Reserve':m.labels[i]).join(' + ');
 const target=order.kind>=1&&order.kind<=3?m.labels[order.target]:'';
 const route=target?' · '+origin+' → '+target:'';
 const amount=draft?.amount?' · '+draft.amount+' Attack':'';
 const links=[order.submitted&&scan(order.submitted,'Order confirmed','tx'),order.published&&scan(order.published,'Result published','tx')].filter(Boolean).join(' · ');
 const heading=own?'Your move in progress':names[order.seat]+' · move in progress';
 return '<section class="info" aria-label="'+heading+'"><small>'+heading+'</small><h3>'+actions[order.kind]+route+amount+'</h3>'+
 '<p role="status">'+stage()+' · <span data-clock="'+order.started+'"></span></p>'+(links?'<p>'+links+'</p>':'')+'</section>';
}
function turnRecap(f){
 if(g.complete||inspectStep>=0||f.ended||!mine()||turn()!==g.seat||g.stage!=='input'||g.pause||busy)return '';
 const {firstTurn,events,lost}=turnHistory(g.frames,g.seat);
 if(firstTurn&&!events.length)return '';
 const owner=i=>i===g.seat?'You':i===m.n?'Neutral':names[i]??'Unknown';
 const defending=i=>i===g.seat?'you':i===m.n?'Neutral systems':owner(i);
 const lines=events.map(({seat,kind,target,result,defender,changes})=>{
  const system=m.labels[target],actor=owner(seat);
  const capture=kind===1&&changes.find(change=>change.system===target&&change.to===seat);
  let action='';
  if(kind===1){
   action=actor+' attacked '+defending(defender)+' at '+system+' · '+(capture?'Captured':result&1?'Repelled':'Order rejected');
   if(capture&&capture.from===g.seat)action+=' · You lost '+system;
  }else if(kind===2||kind===3){
   action=actor+' · '+actions[kind]+' at '+system+(result&1?'':' · Order rejected');
  }else if(kind===4){
   action=actor+' · Withdrawal';
  }
  const groups=new Map();
  for(const change of changes){
   if(change===capture)continue;
   const message=change.from===g.seat?'You lost · '+owner(change.to):
    change.to===m.n?owner(change.from)+' → Neutral':owner(change.from)+' → '+owner(change.to);
   if(!groups.has(message))groups.set(message,[]);
   groups.get(message).push(m.labels[change.system]);
  }
  const details=[...groups].map(([message,systems])=>'<small>'+message+' · '+systems.join(', ')+'</small>').join('');
  return '<li>'+(action?'<span>'+action+'</span>':'')+details+'</li>';
 }).join('');
 return '<section class="turn-history" aria-labelledby="turn-history-title">'+
 '<h2 id="turn-history-title">'+(firstTurn?'Before your first move':'Since your last move')+'</h2>'+
 (lost.length?'<div class="turn-history-lost"><strong>Systems you lost · '+lost.length+'</strong><ul>'+
 lost.map(({system,to})=>'<li>'+m.labels[system]+' · '+owner(to)+'</li>').join('')+'</ul></div>':
 '<p class="turn-history-summary">No systems lost.</p>')+
 (events.length?'<ol class="turn-history-events">'+lines+'</ol>':'<p class="turn-history-summary">No moves to report.</p>')+'</section>';
}
function panel(f,showRecap){
 const v=view(),[u,k,t]=progress(v?.types),who=turn(),playing=acting(),waiting=g.stage==='input'&&!busy&&!g.pause;
 let next=who;for(let i=1;i<=m.n;i++){next=(who+i)%m.n;if(f.alive&(1<<next))break;}
 const mask=g.complete&&as===m.n?v?.fragments?.[sel]:v?.found?.[sel];
 const fragments=mask!==undefined?'<small>'+progress(mask).map((count,i)=>fragmentNames[i]+' '+count).join(' · ')+'</small>':'';
 const selOwner=sel>=0?f.owners[sel]:m.n;
 const seatId=g.complete?as:g.seat;
 const selUnlinked=Boolean(sel>=0&&m.linkedSupply&&selOwner<m.n&&!getLinkedSystems(m,f.owners,selOwner).has(sel));
 const selHangar=(sel>=0&&m.homes.includes(sel)&&m.hangarDefense&&v?.balances?.[sel]!==undefined)
  ?(selOwner===seatId&&v.reserve!=null?v.reserve:(v.reserves?.[selOwner]??null)):null;
 const atkStat=sel>=0?(v?.balances[sel]??'?'):'?';
 const info=sel>=0?'<section class="info"><h2>'+label(m,f.owners,sel)+' <small>'+(m.homes.includes(sel)?'Capital · ':'')+(names[selOwner]||'Neutral')+'</small></h2><div class="metrics">'+stat(selOwner===m.n?0:selOwner+1,'Owner')+stat(defence(m,f.owners,sel),'Defence')+stat(selHangar!=null?atkStat+' + '+selHangar+'H':atkStat,'Attack')+'</div>'+
 neutralHint(f)+fragments+(selUnlinked?'<p class="nolink-note">No Link to Capital — Reinforce &amp; fragments paused until reconnected</p>':'')+'</section>':'';
 const pair=openingPair();
 const help=pair.length?'<p class="hint">Choose <b>'+pair.map(i=>m.labels[i]).join(' or ')+'</b>. '+(m.independent?'Either system can be captured with 7 Attack.':'One of the two systems can be captured with 9 Attack. Its identity is hidden.')+'</p>':'<p>Select a hex on the map.</p>';
 let state=ended()?(f.winner===m.n?'Match ended':names[f.winner]+' wins'):!waiting?stage():playing?'Your turn, '+names[g.seat]:names[who]+' to move';
 const last=f.move;
 const event=last&&!showRecap?'<p class="result">'+names[last.seat]+' · '+actions[last.kind]+(last.sources?.length&&last.kind!==3?' · '+last.sources.map(i=>m.labels[i]).join(' + ')+' →':'')+(last.kind>0&&last.kind<4?' · '+m.labels[last.target]+' · '+(last.result&2?'captured':!(last.result&1)?'invalid':last.kind===1?'repelled':'confirmed'):'')+' · '+duration(last.ms)+(last.reason?'<br>'+last.reason:'')+'</p>':'';
 const linkedForView=m.linkedSupply&&seatId>=0&&seatId<m.n?getLinkedSystems(m,f.owners,seatId):null;
 const recoverable=seatFinances(g.economy,v,Boolean(f.alive&(1<<seatId)),{board:m,linked:linkedForView,owners:f.owners,seat:seatId}).withdrawable;
 const puzzleHint=m.strictRetreat
  ?(k<6||t<4||u<3?'Collect 6 XKey + 4 X + 3 Safe Retreat pieces on systems linked to your Capital.':'You decoded X. Safe Retreat Code complete.')
  :(u<3&&(m.retreatRequired&&k===6&&t===4)
   ?'X is ready to decode. Complete your Safe Retreat Code to win.'
   :k<6?'Find the remaining XKey fragments.':t<4?'Collect the remaining X fragments.':'You decoded X.');
 const retreatHint=m.strictRetreat
  ?''
  :(u<3?' Safe Retreat Code '+u+'/3.'+(m.retreatRequired?' A newly found XKey duplicate fills one missing piece.':''):' Safe Retreat Code complete.');
 const privateInfo=v&&as!==m.n?'<div class="private"><div class="tag">View for '+names[seatId]+'</div><div class="metrics">'+stat(Object.keys(v.balances).length,'Systems')+stat(Object.values(v.balances).reduce((a,b)=>a+b,0),'Attack')+stat(v.reserve,'Fleet Reserve')+'</div>'+
 (mySeatIsGuest()?'':'<small>On withdrawal · '+(v.paid??recoverable).toLocaleString('en-US')+' cZAMAMock · sponsored seat</small>')+
 '<p>'+(v.paid!=null?'Withdrawal · '+v.paid+' cZAMAMock':puzzleHint+retreatHint)+'</p>'+(v.answer!=null?'<b>X · '+v.answer+'</b>':'')+'</div>':'';
 const timeline=!waiting&&!g.complete&&inspectStep<0?'<div class="steps">'+['Order','Confirmation','Zama KMS','Publication','Private view'].map((l,i)=>'<span class="'+(i===({order:0,npc:0,act:1,kms:2,publish:3,private:4}[g.stage.split(' ')[0]]??0)?'chosen':'')+'">'+(i+1)+' · '+l+'</span>').join('')+'</div>':'';
 const inspectBanner=!g.complete&&inspectStep>=0?'<div class="inspect-banner"><span>Inspecting Move #'+f.step+' (read-only)</span>'+btn('Return to Live','hist:live','cta history-live-inline')+'</div>':'';
 return '<aside><div class="tag">'+(g.complete?'Replay · Step '+f.step:inspectStep>=0?'History · Move '+f.step:ended()?'Final':'P'+(who+1)+' · Next '+names[next])+'</div><h2>'+state+'</h2>'+
 inspectBanner+
 (g.complete||inspectStep>=0?'':!waiting?(pendingMove(f)||'<p>'+names[who]+' · '+stage()+' · <span data-clock="'+g.changed+'"></span></p>')+timeline:playing?help:!mine()&&!jury&&hasWalletSeats()?'<p>Authorize your session to see your Attack and play. The authorization is valid for up to seven days in this tab.</p>':'<p>Waiting for '+names[who]+'. There is no turn timer.</p>')+event+info+
 (playing?((availableOrders(f,v).includes(orderKind)?orderBox(f,v,orderKind):'')+'<div class="row">'+btn('Pass','act:0')+'</div>'+(mySeatIsGuest()?'':withdrawControl())):'')+
 (!mine()&&!jury&&!g.complete&&hasWalletSeats()?walletLoginBtn():'')+privateInfo+tacticalLog(f)+
 (jury&&!g.complete?'<p class="muted">Only public data is visible during play. Player views and secrets unlock after settlement.</p>':'')+'</aside>'
}
function tacticalLog(f){
 if(g.frames.length<2)return '';
 const curStep=f?.step??g.frames.at(-1)?.step;
 const rows=[];
 for(let idx=g.frames.length-1;idx>=1;idx--){
  const fr=g.frames[idx],mv=fr.move;
  if(!mv)continue;
  const actor=names[mv.seat]||('P'+(mv.seat+1));
  const actName=actions[mv.kind]||'Move';
  const tgt=mv.kind>=1&&mv.kind<=3?' → '+m.labels[mv.target]:'';
  let outcome='Confirmed',cls='confirmed';
  if(mv.kind===1){
   if(mv.result&2){outcome='Captured';cls='captured'}
   else if(mv.result&1){outcome='Repelled';cls='repelled'}
   else{outcome='Invalid';cls='invalid'}
  }else if(mv.kind===2||mv.kind===3){
   if(!(mv.result&1)){outcome='Invalid';cls='invalid'}
  }else if(mv.kind===0){
   outcome='Passed';cls='passed';
  }else if(mv.kind===4){
   outcome='Withdrew';cls='repelled';
  }
  rows.push('<button type="button" class="tactical-item'+(fr.step===curStep?' active':'')+'" data-k="hist:jump:'+fr.step+'" style="--c:'+colors[mv.seat]+'">'+
   '<span class="tactical-step">#'+fr.step+'</span>'+
   '<span class="tactical-actor">'+actor+'</span>'+
   '<span class="tactical-act">'+actName+tgt+'</span>'+
   '<span class="tactical-outcome '+cls+'">'+outcome+'</span></button>');
 }
 if(!rows.length)return '';
 return '<div class="tactical-log-wrap"><h3>Match History &amp; Tactical Log</h3><div class="tactical-log" role="list" aria-label="Match History and Tactical Log">'+rows.join('')+'</div></div>';
}
function cancelControls(){
 const a=g.cancellation;
 if(!a||jury)return '';
 const count=a.signed.length;
 if(count===a.required&&!g.pause)return '<p class="hint">All approvals received. The current move will finish before the balance is returned.</p>';
 const signed=a.signed.map(i=>g.config.humans?names[i]:'Organizer').join(', ');
 return '<details id="cancelBox"><summary>Cancel by agreement · '+count+'/'+a.required+'</summary>'+
 '<p>'+(g.config.humans?'Every human player must sign.':'The organizer must sign.')+
 (a.playerFunded?' Before play, each confirmed player deposit is returned. After start, refunds are capped at each deposit less prior withdrawals and share any shortfall proportionally.':
 ' The remaining cZAMAMock balance returns to sponsor '+short(a.refundTo)+'.')+' Cancelling leaves the map hidden and the match without a winner. Gas fees are non-refundable.</p>'+
 (signed?'<p>Signed by '+signed+' · valid until '+new Date(a.deadline*1000).toLocaleTimeString('en-US')+'</p>':'')+
 btn('Sign cancellation in MetaMask','cancelMatch','red',!!busy||!online)+'</details>';
}
async function signCancel(){
 const mm=provider();
 const [selected]=await mm.request({method:'eth_requestAccounts'}),address=e.getAddress(selected);
 if(g.config.humans&&!g.users.includes(address))throw Error('Select the wallet registered for this match.');
 if(Number(await mm.request({method:'eth_chainId'}))!==chain)await mm.request({method:'wallet_switchEthereumChain',params:[{chainId:'0xaa36a7'}]});
 const {deadline,refundTo}=await api('cancelQuote');
 if(refundTo!==g.cancellation?.refundTo)throw Error('The sponsor address changed.');
 const a=cancellation(g.match,refundTo,deadline);
 const typed=e.TypedDataEncoder.getPayload(a.domain,a.types,a.value);
 const signature=await mm.request({method:'eth_signTypedData_v4',params:[address,JSON.stringify(typed)]});
 await api('cancelVote',{deadline,signature});
 show('Your approval has been recorded.');
}
function financesBanner(f){
 const liveFrame=g.frames.at(-1)||f;
 const livePriv=liveFrame?.private;
 if(!mine()||g.complete||!livePriv)return '';
 if(mySeatIsGuest())return '<p class="muted">Browser guest seat · All payouts for this seat go to the Game Treasury.</p>';
 const linked=m.linkedSupply?getLinkedSystems(m,liveFrame.owners,g.seat):null;
 const money=seatFinances(g.economy,livePriv,Boolean(liveFrame.alive&(1<<g.seat)),{board:m,linked,owners:liveFrame.owners,seat:g.seat});
 const protectedSub=money.protectedPosition!=null&&money.protectedPosition!==money.position
  ?'<div><b>'+amount(money.protectedPosition)+'</b><small>Protected (Linked)</small></div>':'';
 return '<section class="finance-banner" aria-label="Your match finances">'+
  '<div><b>My finances</b><small>cZAMAMock · '+(g.funding?'player-funded':'sponsored')+'</small>'+
  (g.config.version>=4?'<small>Payout wallet '+scan(g.users[g.seat],short(g.users[g.seat]))+'</small>':'')+'</div>'+
  stat(amount(money.invested),'Invested')+stat(amount(money.position),'Position value')+protectedSub+
  '<div><b class="'+profitClass(money.profit)+'">'+profit(money.profit)+'</b><small>Game P/L</small></div>'+
  (livePriv.paid!=null?stat(amount(money.paid),'Paid out'):stat(amount(money.withdrawable),'Available to withdraw'))+
  '</section>';
}
function resultsScreen(){
 const f=g.frames.at(-1);
 const winner=g.finish?.winner??f.winner,moves=g.finish?.moves??f.step;
 const won=winner<m.n,headline=won?names[winner]+' wins':'No winner';
 const standings=g.complete?finalStandings(g.economy,f,m.n,g.settlement,g.config):[];
 const winnerValue=standings.find(row=>row.seat===winner)?.total;
 const sponsor=g.settlement?.sponsor;
 const refund=sponsor?.refund?'<div class="finish-note"><b>Prize pool refunded to sponsor</b><span>'+
  amount(sponsor.refund)+' cZAMAMock · '+scan(sponsor.hash,'Settlement receipt','tx')+'</span></div>':'';
 return '<div class="hud finance-hud">'+btn(jury?'← Jury':'← Home','home')+
  '<div><b>'+m.name+'</b><small>'+moves+' moves · Sepolia</small></div>'+btn('Watch replay','game','cta',!g.complete)+'</div>'+
  '<section class="finance-results" aria-labelledby="results-title"><div class="finish-hero'+(won?' victory':'')+'">'+
   '<div class="finish-emblem" aria-hidden="true">'+(won?'✦':'◇')+'</div>'+
   '<div><small class="tag">'+(g.complete?'MATCH COMPLETE':'RESULT CONFIRMED')+'</small><h1 id="results-title">'+headline+'</h1>'+
   '<span>'+m.name+' · '+moves+' moves</span></div>'+
   (won&&g.complete?'<div class="finish-hero-value">'+stat(amount(winnerValue),'Winner’s game value · cZAMAMock')+'</div>':'')+
  '</div>'+(!g.complete?lifecycle()+finishProgress()+pauseHelp():
  '<div class="finish-title"><h2>Final standings</h2><span>cZAMAMock</span></div>'+
  '<ol class="finish-list" role="list" aria-label="Ranked by total game value">'+standings.map(resultRow).join('')+'</ol>'+
  refund+(hasGuestSeats()&&!hasWalletSeats()?'<p>The sponsor receives all confirmed payouts for this match.</p>':hasGuestSeats()?'<p>Wallet seat payouts go to their registered MetaMask wallets; guest seat payouts go to the Game Treasury.</p>':'')+'<details class="finish-notes"><summary>How totals are calculated</summary>'+
  '<p>Game value adds earlier withdrawals, any Prize Pool, any Unclaimed &amp; Neutral Loot, and any prize refund to the larger of the final position and Protected Attack. The final position values Attack and Fleet Reserve. Game P/L subtracts the initial entry amount.</p>'+
  '<p>Paid out shows confirmed transfers to the registered wallet. The app ranks equal totals together.</p></details>')+'</section>';
}
function finishProgress(){
 const f=g.finish;
 const row=(name,detail,done)=>'<li><b>'+name+'</b><span'+(done?' class="gain"':'')+'>'+detail+'</span></li>';
 const label=(done,ready='Confirmed')=>done?ready:'Pending';
 return '<div class="finish-title"><h2>Finalizing the match</h2></div>'+
  '<p role="status">'+stage()+' · <span data-clock="'+g.changed+'"></span></p>'+
  '<ul class="finish-progress">'+
  row('Match result · Sepolia',f.resultHash?scan(f.resultHash,'Confirmed','tx'):'Confirmed',true)+
  row('Final player views · Zama KMS',label(f.finalViewReady,'Ready'),f.finalViewReady)+
  (f.awardTotal?row('Seat settlements · Sepolia',f.awards+' / '+f.awardTotal+' confirmed',f.awards===f.awardTotal):'')+
  row('Treasury settlement · Sepolia',label(f.settled),f.settled)+
  (f.awardTotal?row('Payout verification · Zama KMS',label(f.payoutConfirmed,'Verified'),f.payoutConfirmed):'')+
  row('Replay access · Sepolia',f.grants+' / '+f.grantTotal+' confirmed',f.grants===f.grantTotal)+
  row('Replay data · Zama KMS',g.stage==='archive'?'Loading':'Pending',false)+'</ul>';
}
function resultRow(row){
 const {seat,place,invested,position,earlier,recovery,prize,stakeRefund,loot,total,profit:net,paid,status,award}=row;
 const won=status==='Winner';
 const lootValue=loot??award?.loot??0;
 const paidAmount=award?.paid?scan(award.hash,amount(paid),'tx'):amount(paid);
 const valueDetails=stat(amount(invested),g.funding&&seat<g.config.humans?'Player deposit':'Sponsored investment')+stat(amount(position),'Final position')+
  stat(amount(earlier),'Earlier withdrawals')+
  (g.settlement?stat(amount(recovery),'Protected Attack')+stat(amount(prize),'Prize Pool'):'')+
  ((lootValue>0||g.config.version>=9)?stat(amount(lootValue),'Unclaimed & Neutral Loot'):'')+
  (stakeRefund?stat(amount(stakeRefund),'Prize contribution returned'):'');
 return '<li class="finish-entry'+(won?' finish-winner':'')+'"'+(place?' value="'+place+'"':'')+
  ' style="--seat-color:'+colors[seat]+'"><div class="finish-rank" aria-label="'+(place?'Place '+place:'Unranked')+'">'+(place?'#'+place:'—')+'</div>'+
  '<div class="finish-player"><b>'+names[seat]+'</b><small>'+(seat<g.config.humans?'Human':'NPC')+
  ' <span>·</span> <span class="finish-status">'+status+'</span></small></div>'+
  '<div class="finish-value">'+stat(amount(total),'Game value')+'</div>'+
  '<div class="finish-net">'+stat(paidAmount,'Paid out')+
  '<div><b class="'+profitClass(net)+'">'+profit(net)+'</b><small>Game P/L</small></div></div>'+
  '<details class="finish-breakdown"><summary aria-label="Breakdown for '+names[seat]+'">Breakdown</summary>'+
  '<div>'+valueDetails+(award?stat(scan(award.recipient,short(award.recipient)),'Payout wallet'):'')+
  '</div></details></li>';
}
function pauseHelp(){
 if(!g.pause||g.complete)return '';
 const copy=g.pause==='Sponsor test credits needed'?'Your match is saved. The sponsor needs more ZAMAMock to finish setup.':
  /retry|checking again/i.test(g.pause)?'Your match is saved. The game is checking again automatically.':
  g.stage==='shield'?'Your match is saved. The sponsor funding step needs attention.':
  g.stage==='kms'?'The order is saved. The game is waiting for its encrypted result.':
  g.frames.length?'The match is saved. The last step needs to be checked.':
  'The lobby is saved. Setup will continue when the last step can be completed.';
 return '<section class="info" aria-label="Match recovery"><p role="status">'+copy+'</p>'+
 '<div class="row">'+btn('Check status','refreshStatus','',!!busy)+
 (g.canRetrySetup&&!jury?btn('Retry setup','retrySetup','cta',!!busy):'')+
 (g.cancellation&&!jury?btn('Review cancellation','cancelOptions','',!!busy):'')+'</div></section>';
}
function displayToggles(){
 return '<div class="view-toggles" role="group" aria-label="Board display settings">'+
  btn(view3d?'3D Table':'2D Flat','toggle-view3d',view3d?'chosen':'')+
  btn(fxQuality==='full'?'FX: Full':'FX: Light','toggle-fx',fxQuality==='full'?'chosen':'')+btn(rankedView.board.starMode==='identity'?'Team stars':'Natural stars','toggle-stars')+
 '</div>';
}
function invasionBar(f){
 if(g.complete||inspectStep>=0)return '';
 const active=visibleOrder(f);
 if(!active)return '';
 const st=busy&&/Encrypt/i.test(busy)?'encrypt':g.stage.split(' ')[0];
 const idx=st==='encrypt'||st==='order'||st==='npc'?0:st==='act'?1:st==='kms'?2:3;
 const labels=['1. FHEVM Encrypting','2. Sepolia Tx','3. Zama KMS','4. Invasion Impact'];
 return '<div class="invasion-bar" role="status" aria-label="Live order telemetry">'+
  labels.map((lbl,i)=>'<span class="'+(i<idx?'done':i===idx?'active':'')+'">'+lbl+'</span>').join('')+'</div>';
}
function historyBar(f){
 if(g.complete)return '<section class="history-bar" aria-label="Replay controls">'+
  btn('Restart','replay:first')+btn(replayState.playing?'Pause':'Play','replay:play')+
  '<label>Speed <select id="replay-speed">'+speeds.map(s=>'<option value="'+s+'" '+(s===replayState.speed?'selected':'')+'>'+s+'×</option>').join('')+'</select></label>'+
  '<input type="range" id="replay-range" min="0" max="'+(g.frames.length-1)+'" value="'+replayState.index+'" aria-label="Replay move">'+
  [['names','Labels'],['units','Units'],['neutralUnits','Neutral units'],['fragments','Fragments'],['defence','Defence'],['paths','Paths']].map(([key,title])=>'<label><input type="checkbox" data-replay-filter="'+key+'" '+(replayState.filters[key]?'checked':'')+'>'+title+'</label>').join('')+'</section>';
 if(g.complete||g.frames.length<2)return '';
 const maxStep=g.frames.length-1;
 const cur=inspectStep>=0?Math.min(inspectStep,maxStep):maxStep;
 const ticks=maxStep>0?g.frames.slice(1).map(fr=>{
  const mv=fr.move;
  if(!mv)return '';
  const pct=(fr.step/maxStep*100).toFixed(2);
  const cls=mv.kind===1?(mv.result&2?' tick-capture':' tick-repel'):'';
  return '<i class="history-tick'+cls+'" style="left:'+pct+'%;--c:'+colors[mv.seat]+'"></i>';
 }).join(''):'';
 return '<div class="history-bar" role="region" aria-label="Live move history scrubber">'+
  '<div class="history-controls">'+
   '<button type="button" data-k="hist:first" title="First move" aria-label="First move" '+(cur===0?'disabled':'')+'>⏮</button>'+
   '<button type="button" data-k="hist:prev" title="Previous move" aria-label="Previous move" '+(cur===0?'disabled':'')+'>◀</button>'+
   '<button type="button" data-k="hist:play" title="'+(historyTimer?'Pause':'Play moves')+'" aria-label="'+(historyTimer?'Pause':'Play')+'">'+(historyTimer?'⏸':'▶')+'</button>'+
   '<button type="button" data-k="hist:next" title="Next move" aria-label="Next move" '+(inspectStep<0?'disabled':'')+'>▶</button>'+
  '</div>'+
  '<div class="history-track"><div class="history-ticks" aria-hidden="true">'+ticks+'</div>'+
   '<input type="range" id="history-range" min="0" max="'+maxStep+'" value="'+cur+'" aria-label="Inspect match history move"></div>'+
  '<span class="history-step-label">Move '+cur+' / '+maxStep+(inspectStep<0?' · Live':'')+'</span>'+
  (inspectStep>=0?btn(g.canAct?'⚡ Your Turn · Return to Live':'↩ Return to Live','hist:live','cta history-live'+(g.canAct?' pulse':'')):'')+
 '</div>';
}
function gameScreen(){
 const f=pickFrame();
 if(g.funding?.refundsPending)return nav()+'<section class="info"><h2>Returning player deposits</h2><p role="status">'+stage()+'</p></section>'+pauseHelp();
 if(!f&&g.funding&&!g.funding.confirmed)return nav()+fundingScreen()+pauseHelp();
 const deploying=g.receipts.some(t=>t.label.startsWith('deploy '))||g.stage.startsWith('deploy ');
 const sharedDeployments=g.config.version===7
  ?(g.stage==='deploy RankBoard'||g.receipts.some(t=>t.label==='deploy RankBoard')?8:2)
  :g.config.version>=4
  ?(g.stage==='deploy RankBoard'||g.receipts.some(t=>t.label==='deploy RankBoard')?7:g.config.version===5?4:3)
  :6;
 const extra=deploying?sharedDeployments:0;
 const forwardCheckout=g.config.funding==='maker'&&(g.stage==='forward checkout'||g.receipts.some(t=>t.label==='forward checkout')||(Boolean(g.addresses?.GameFactoryV8)&&g.stage!=='maker backing'));
 const setupTotal=(forwardCheckout?3:4)+batches+extra;
 if(!f)return nav()+lifecycle()+'<section class="card"><div class="mini">'+mapSvg(true)+'</div><div><div class="tag">'+m.name+' · '+m.cells.length+' systems</div><h2>'+(g.pause?'Setup is on hold':stage())+'</h2><progress max="'+setupTotal+'" value="'+g.receipts.length+'"></progress><p>'+g.receipts.length+' / '+setupTotal+' confirmed transactions · <span data-clock="'+g.since+'"></span></p><p>'+(g.pause?'You can return to this match at any time.':g.stage==='maker backing'?'The maker can complete payment in My matches.':mine()?'Your session is active. Waiting for the map to open.':'The server is preparing the map. You can return at any time.')+'</p>'+pauseHelp()+(!mine()&&!jury&&g.config.humans&&g.accounts.length===m.n?login():'')+'</div></section>'+ledger();
 const moves=g.frames.filter(x=>x.move),last=moves.at(-1)?.move,recap=turnRecap(f);
 const openCount=g.openGuestSeats?.length??(g.openGuest?1:0);
 const guestWelcome=hasGuestSeats()&&!jury&&!mine()&&(guestLink||guestKey()||g.openGuest)?
  '<section class="info"><h2>Join '+m.name+' as a guest</h2><p>Play in this browser without MetaMask. '+
  (g.openGuest?'This is a public Play by Link game ('+openCount+' open guest '+(openCount===1?'seat':'seats')+') — click below to claim a seat. ':'')+
  (g.config.funding==='maker'?'The Game Maker paid for this match. Guest seat payouts go to the Game Treasury.':
   'The sponsor covers entry and gas and receives guest seat payouts.')+'</p>'+guestLoginBtn()+'</section>':'';
 const v=view();
 const selNoLinkOrder=Boolean(acting()&&sel>=0&&m.linkedSupply&&f.owners[sel]===g.seat&&v?.balances?.[sel]<10&&!getLinkedSystems(m,f.owners,g.seat).has(sel));
 const frameIndex=g.complete?replayState.index:inspectStep>=0?inspectStep:g.frames.length-1;
 const projection=projectReplay(g,m,frameIndex,{perspective:g.complete?as:g.seat,filters:g.complete?replayState.filters:{units:true,fragments:true}});
 const replayControls=g.complete?'<section class="replay-sidebar">'+btn('Results','results')+'<label>Perspective <select id="pov" aria-label="Replay perspective">'+['Public',...names,'Observer'].map((a,i)=>'<option value="'+(i-1)+'" '+(i-1===as?'selected':'')+'>'+a+'</option>').join('')+'</select></label>'+historyBar(f)+'</section>':'';
 const sidebar=panel(f,false).replace('<aside>','<aside class="ranked-sidebar">'+replayControls).replace('</aside>','<details class="ranked-finances"><summary>Finances &amp; match details</summary>'+financesBanner(f)+'<small>'+id+'</small></details></aside>');
 return nav()+'<section class="ranked-match"><div class="match-heading"><h1>'+m.name+'</h1><span>Round '+roundAt(f.slot,first(),m.n,g.config.rounds)+' / '+g.config.rounds+'</span><strong role="status">'+(g.stage==='input'?(acting()?'Your turn':names[turn()]+' to move'):stage())+'</strong></div>'+guestWelcome+pauseHelp()+
 '<div class="grid ranked-grid"><section class="ranked-board-column"><div class="toolbar">'+displayToggles()+zoomControls()+btn('Fit','map-overview')+btn('Recent moves','recent-moves','',g.complete||g.seat<0)+'</div>'+
 (focused&&sel>=0?'<div class="map-selection"><strong>'+m.labels[sel]+(m.homes.includes(sel)?' · Capital':'')+'</strong><div class="map-selection-actions">'+availableOrders(f,v).map(kind=>btn(actions[kind],'choose-order:'+kind,kind===orderKind?'chosen':'')).join('')+(selNoLinkOrder?'<span class="nolink-note">No link to capital</span>':'')+'</div></div>':'')+
 '<div class="ranked-map-wrap"><div id="presentation-slot"></div><section id="fragment-overlay" class="fragment-overlay" aria-live="polite" hidden></section><section id="ranked-recap" class="turn-recap" aria-live="polite" hidden></section></div>'+collectionMarkup(projection.collectionMasks)+
 '</section>'+sidebar+'</div></section>'+ledger();
}

function fundingScreen(){
 const f=g.funding,paid=f.paid.filter(Boolean).length,expired=Date.now()>=f.deadline*1000,intent=readEntry(sessionStorage,id);
 const seat=depositSeat>=0?depositSeat:g.users.indexOf(intent?.actor),verified=Boolean(f.paid[seat]);
 const continuing=!!intent?.identity&&!intent.paused&&!intent.depositHash&&!verified;
 const source=intent?.source??(localStorage.getItem('ciphex.linkSource.'+(g.users[seat]??'').toLowerCase())==='credits'?'credits':'backing');
 const sourceChoice=!intent?.identity&&!jury&&!expired&&!verified;
 return '<section class="info" aria-labelledby="deposit-title"><h1 id="deposit-title">Entry checkout</h1>'+
  '<p>Your entry: <b>'+amount(f.perPlayer)+' cZAMAMock</b> · '+paid+' of '+f.paid.length+' players paid.</p>'+
  '<p>One flow: authorize tokens if needed → prepare credits → pay entry. Confirm the required transactions in MetaMask. Validate game remains separate.</p>'+
  '<p>Entry deadline '+new Date(f.deadline*1000).toLocaleString()+'. The sponsor funds NPCs and neutral systems and pays move gas.</p>'+
  '<ul>'+f.paid.map((value,i)=>'<li>'+names[i]+' · '+short(g.users[i])+' · '+(value?'Paid':'Waiting for entry')+'</li>').join('')+'</ul>'+
  (sourceChoice?'<label>Pay from <select id="entry-source"><option value="backing" '+(source==='backing'?'selected':'')+'>ZAMAMock</option><option value="credits" '+(source==='credits'?'selected':'')+'>Existing cZAMAMock</option></select></label>':'')+
  (jury||expired||verified?'':continuing?'<p role="status">Continuing your accepted checkout…</p>':btn(intent?.depositHash?'Check payment':intent?.identity?'Resume checkout':'Join & Pay','deposit','cta',!!busy||!online||paid===f.paid.length))+
  (verified?'<p role="status">Your entry is paid. Waiting for the other players and game setup.</p>':'')+
  ((depositHash||intent?.depositHash)?'<p>'+scan(depositHash||intent.depositHash,'View entry transaction','tx')+'</p>':'')+
  '<p role="status">'+(expired?'Entry window closed.':busy||stage())+'</p></section>';
}
async function runEntryPayment(){
 const intent=readEntry(sessionStorage,id);if(!intent?.identity)throw Error('Review your entry and choose Join & Pay.');
 // Preserve a deposit submitted by the previous UI before this upgrade.
 const seat=g.users.indexOf(intent.actor),prior=seat>=0?sessionStorage.getItem(cache('deposit.'+seat)):null;
 if(!intent.depositHash&&/^0x[0-9a-f]{64}$/i.test(prior??'')){
  intent.depositHash=prior;sessionStorage.setItem(entryKey(id),JSON.stringify(intent));
 }
 let client;
 const walletClient=async()=>client??=await creditWallet(e,provider(),{wrapper:intent.token,backing:intent.backing});
 await payEntry(sessionStorage,id,{
  context:async()=>{
   const mm=provider(),[actor]=await mm.request({method:'eth_accounts'}),f=g.funding;
   const seat=g.users.indexOf(intent.actor);depositSeat=seat;
   return {id,actor,configKey:entryConfig(g.config),chainId:Number(await mm.request({method:'eth_chainId'})),token:f?.token,backing:f?.backing,
    credits:String(Math.round((f?.perPlayer??0)*1e6)),paid:seat>=0&&!!f?.paid[seat],
    closed:!f||f.confirmed||f.refundsPending||Date.now()>=f.deadline*1000||seat<0};
  },
  balance:async()=>(await walletClient()).balance(),allowance:async()=>(await walletClient()).allowance(),
  send:async(action,onPending)=>(await walletClient()).send(action,BigInt(intent.credits),onPending),
  check:async tx=>(await walletClient()).check(tx),
  deposit:onSent=>deposit(intent.actor,onSent),
  depositStatus:async hash=>{const receipt=await new e.BrowserProvider(provider()).getTransactionReceipt(hash);if(receipt?.status===0)sessionStorage.removeItem(cache('deposit.'+depositSeat));return receipt?receipt.status===1:null;},
  onState:text=>{busy=text;render();},
 });
}
async function beginEntryPayment(sourceSelection=null){
 const mm=provider(),[selected]=await mm.request({method:'eth_requestAccounts'}),actor=e.getAddress(selected);
 if(!g.users.includes(actor))throw Error('Select your registered wallet in MetaMask.');
 if(Number(await mm.request({method:'eth_chainId'}))!==chain)await mm.request({method:'wallet_switchEthereumChain',params:[{chainId:'0xaa36a7'}]});
 const old=readEntry(sessionStorage,id),f=g.funding,source=sourceSelection??old?.source??'credits';
 authorizeEntry(sessionStorage,{id,actor,configKey:entryConfig(g.config),token:f.token,backing:f.backing,credits:String(Math.round(f.perPlayer*1e6)),source});
 await runEntryPayment();
}
async function deposit(expectedActor=null,onSent=()=>{}){
 const f=g.funding,match=g.match;
 if(!f||f.confirmed||f.refundsPending||Date.now()>=f.deadline*1000)throw Error('Deposits are closed.');
 const mm=provider();
 const [selected]=await mm.request({method:'eth_requestAccounts'}),address=e.getAddress(selected),seat=g.users.indexOf(address);
 if(expectedActor&&address!==expectedActor)throw Error('The active wallet changed. Review your entry payment.');
 if(seat<0)throw Error('Select your registered wallet in MetaMask.');
 depositSeat=seat;
 if(f.paid[seat])throw Error('Your deposit is already verified.');
 const pending=sessionStorage.getItem(cache('deposit.'+seat));
 if(pending){depositHash=pending;throw Error('Your deposit was already sent. Waiting for verification.');}
 if(Number(await mm.request({method:'eth_chainId'}))!==chain)await mm.request({method:'wallet_switchEthereumChain',params:[{chainId:'0xaa36a7'}]});
 const {encryptEntry}=await import('./encrypt.js');
 const encrypted=await encryptEntry(e.parseUnits(String(f.perPlayer),6),f.token,address);
 const [current]=await mm.request({method:'eth_accounts'});
 if(!current||e.getAddress(current)!==address||Number(await mm.request({method:'eth_chainId'}))!==chain)throw Error('The active wallet or network changed.');
 const token=new e.Interface(['function confidentialTransferAndCall(address,bytes32,bytes,bytes)']);
 if(g.match!==match||g.funding?.token!==f.token||g.funding?.perPlayer!==f.perPlayer||g.funding?.confirmed||g.funding?.refundsPending||Date.now()>=f.deadline*1000)throw Error('Entry payment changed or closed.');
 const data=token.encodeFunctionData('confidentialTransferAndCall',[match,encrypted.encryptedValues[0],encrypted.inputProof,e.hexlify(Uint8Array.of(seat))]);
 depositHash=await mm.request({method:'eth_sendTransaction',params:[{from:address,to:f.token,data}]});
 sessionStorage.setItem(cache('deposit.'+seat),depositHash);onSent(depositHash);
}
function zoomControls(){
 return '<div class="map-zoom" role="group" aria-label="Map zoom">'+btn('−','zoom:out')+'<button data-k="zoom:reset" data-zoom-label aria-label="Reset zoom">'+Math.round(rankedView.board.zoom*100)+'%</button>'+btn('+','zoom:in')+'</div>';
}

function changeZoom(action){
 const viewport=$('map-viewport'),svg=viewport?.querySelector('svg');
 if(!svg)return;
 const next=action==='reset'?0:Math.min(zoomSteps.length-1,Math.max(0,zoomLevel+(action==='in'?1:-1)));
 if(next===zoomLevel)return;
 if(next===0){zoomAnchor=null;mapScroll={left:0,top:0}}
 else{
  const bounds=viewport.getBoundingClientRect();
  const svgRect=svg.getBoundingClientRect();
  const selected=zoomLevel===0?svg.querySelector('[aria-pressed="true"]')?.getBoundingClientRect():null;
  const cx=selected?selected.left+selected.width/2:bounds.left+viewport.clientWidth/2;
  const cy=selected?selected.top+selected.height/2:bounds.top+viewport.clientHeight/2;
  zoomAnchor={x:(cx-svgRect.left)/svgRect.width,y:(cy-svgRect.top)/svgRect.height};
 }
 zoomLevel=next;
}
function restoreMapScroll(){
 const viewport=$('map-viewport');
 if(!viewport||!zoomLevel)return;
 const bounds=viewport.getBoundingClientRect();
 if(zoomTarget!==null){
  const tile=viewport.querySelector('[data-k="cell:'+zoomTarget+'"] > polygon.hex-face');
  if(tile){
   const selected=tile.getBoundingClientRect();
   mapScroll={left:viewport.scrollLeft+selected.left+selected.width/2-bounds.left-viewport.clientWidth/2,
    top:viewport.scrollTop+selected.top+selected.height/2-bounds.top-viewport.clientHeight/2};
  }
  zoomTarget=null;
 }else if(zoomAnchor){
  const svg=viewport.querySelector('svg');
  const svgRect=svg.getBoundingClientRect();
  mapScroll={left:viewport.scrollLeft+svgRect.left-bounds.left+svg.clientWidth*zoomAnchor.x-viewport.clientWidth/2,
   top:viewport.scrollTop+svgRect.top-bounds.top+svg.clientHeight*zoomAnchor.y-viewport.clientHeight/2};
  zoomAnchor=null;
 }
 viewport.scrollLeft=mapScroll.left;
 viewport.scrollTop=mapScroll.top;
}
function suggest(){
 const f=pickFrame();clearOrder();
 if(!f)return;
 if(!mine()||!g.canAct){sel=f.move?.target??m.homes[0];return}
 const v=f.private;
 const source=m.homes[g.seat];
 if(openingPair().length){sel=openingPair()[0];return}
 const origins=[source,...Object.keys(v.balances).map(Number)];
 for(const i of origins){
  if(!(v.balances[i]>1))continue;
  const j=m.links[i].find(x=>x>=0&&f.owners[x]!==g.seat);
  if(j!==undefined){sel=j;return}
 }
 sel=source
}
function hexBox(cellIdx){
 const host=$('map-fx-host'),svg=$('map-viewport')?.querySelector('svg.map');
 if(!host||!svg||cellIdx==null||cellIdx<0)return null;
 const poly=svg.querySelector('[data-k="cell:'+cellIdx+'"] > polygon.hex-face');
 if(!poly)return null;
 const hr=host.getBoundingClientRect(),r=poly.getBoundingClientRect();
 return {
  xy:{x:r.left+r.width/2-hr.left,y:r.top+r.height/2-hr.top},
  viewportXY:{x:r.left+r.width/2,y:r.top+r.height/2},
  hexR:Math.max(14,Math.min(r.width,r.height)*0.48),
 };
}
function syncFxOrder(){
 if(screen!=='game'||!g||!m||g.complete||inspectStep>=0){fx.syncOrder(null);return}
 const f=pickFrame(),active=visibleOrder(f);
 if(!active||!(active.order.kind>=1&&active.order.kind<=3)){fx.syncOrder(null);return}
 const target=hexBox(active.order.target);
 if(!target){fx.syncOrder(null);return}
 const sourceXYs=(active.order.sources||[]).filter(s=>s!==255).map(s=>hexBox(s)?.xy).filter(Boolean);
 const st=busy&&/Encrypt/i.test(busy)?'encrypt':g.stage.split(' ')[0];
 fx.syncOrder({
  key:f.step+':'+active.order.seat+':'+active.order.kind+':'+active.order.target+':'+(active.order.sources||[]).join(','),
  kind:active.order.kind,
  stage:st,
  targetXY:target.xy,
  sourceXYs,
  color:colors[active.order.seat]||'#73edcb',
  isBorder:getBorderSides(m,active.order.target).length>0,
  hasShield:defence(m,f.owners,active.order.target)>0,
  hexR:target.hexR,
 });
}
function flushFxEvents(){
 if(g.complete||inspectStep>=0){pendingImpact=null;pendingFlyIns=[];return}
 if(pendingImpact){
  const box=hexBox(pendingImpact.target);
  if(box)fx.triggerImpact({xy:box.xy,kind:pendingImpact.kind,success:pendingImpact.success,color:pendingImpact.color,isBorder:pendingImpact.isBorder,hexR:box.hexR});
  pendingImpact=null;
 }
 if(pendingFlyIns.length){
  for(const item of pendingFlyIns){
   if(item.isLinkLost){
    const hBox=hexBox(m.homes?.[g.seat]);
    fx.launchFragmentFlyIn({fromXY:hBox?.viewportXY||null,toXY:null,kindName:'Link Lost',color:'#ffb25e',deltaText:'Link Lost',subText:'Fragments paused until reconnected'});
   }else{
    const box=hexBox(item.targetCell)||hexBox(m.homes?.[g.seat]);
    const hudSelector='.keys > div:nth-child('+(item.kindIndex+1)+') .pieces i:nth-child('+(item.slotIndex+1)+')';
    const hudSlotEl=document.querySelector(hudSelector);
    const hr=hudSlotEl?.getBoundingClientRect();
    const toXY=hr?{x:hr.left+hr.width/2,y:hr.top+hr.height/2}:null;
    fx.launchFragmentFlyIn({fromXY:box?.viewportXY||toXY,toXY,kindName:item.kindName,color:item.color,deltaText:item.deltaText,subText:item.subText,hudSlotEl,hudSelector});
   }
  }
  pendingFlyIns=[];
 }
}
let lastFrame='',reading=false,serial=0;
const presentationHost=document.createElement('div');presentationHost.id='presentation-host';
const rankedView=new RankedView(systemId=>{sel=systemId;clearOrder();focused=true;render();});
window.addEventListener('focus',()=>rankedView.maybeRecap(true));
function render(){
 if(mapDrag?.active){renderAfterDrag=true;return}
 if(g?.cancelled){
  fx.syncOrder(null);
  const refunds=g.refunds?'<ul>'+g.refunds.map((row,seat)=>'<li>'+g.names[seat]+' · '+amount(row.paid)+' cZAMAMock · '+scan(row.hash,'Refund receipt','tx')+'</li>').join('')+'</ul>':
   '<p>The remaining cZAMAMock balance was returned to sponsor '+short(g.refundTo)+'.</p>';
  root.innerHTML='<section class="welcome"><div><div class="tag">SEPOLIA · CANCELLED</div><h1>Balance returned</h1>'+refunds+scan(g.hash,'Cancellation transaction','tx')+'</div><a href="/'+role+'">Back to matches</a></section>';
  return;
 }
 if(!g||!m)return;
 const oldViewport=$('map-viewport');
 if(oldViewport?.classList.contains('zoomed')&&zoomLevel&&!zoomAnchor&&zoomTarget===null){
  mapScroll={left:oldViewport.scrollLeft,top:oldViewport.scrollTop};
 }
 const opened=$('cancelBox')?.open;
 const oldHistory=root.querySelector('.tactical-log');
 const historyScroll=oldHistory?{top:oldHistory.scrollTop,left:oldHistory.scrollLeft,
  focused:oldHistory.contains(document.activeElement)?document.activeElement?.getAttribute('data-k'):null}:null;
 txOpen=$('audit')?.open??txOpen;
 presentationHost.remove();
 root.innerHTML=screen==='home'?home():screen==='results'?resultsScreen():gameScreen();clocks();
 if(screen==='game'&&$('presentation-slot'))$('presentation-slot').append(presentationHost);
 restoreMapScroll();
 if(screen==='game'&&$('map-fx-host')){
  fx.setQuality(fxQuality);
  fx.attach($('map-fx-host'));
  $('map-viewport')?.addEventListener('scroll',syncFxOrder,{passive:true});
  syncFxOrder();
  flushFxEvents();
 }else{
  fx.syncOrder(null);
 }
 if(screen==='game'&&g.cancellation&&!jury){
  (root.querySelector('aside')||root.querySelector('.card>div:last-child')||root).insertAdjacentHTML('beforeend',cancelControls());
  if(opened&&$('cancelBox'))$('cancelBox').open=true;
 }
 const newHistory=root.querySelector('.tactical-log');
 if(newHistory&&historyScroll){
  if(historyScroll.focused)[...newHistory.querySelectorAll('[data-k]')].find(el=>el.getAttribute('data-k')===historyScroll.focused)?.focus({preventScroll:true});
  newHistory.scrollTop=historyScroll.top;newHistory.scrollLeft=historyScroll.left;
 }
 const frameIndex=g.complete?replayState.index:inspectStep>=0?inspectStep:g.frames.length-1;
 if(screen==='game'&&frameIndex>=0&&$('presentation-slot')){
  const active=visibleOrder(pickFrame());
  rankedView.render({host:presentationHost,game:g,map:m,index:frameIndex,perspective:g.complete?as:g.seat,filters:g.complete?replayState.filters:{units:true,fragments:true,names:true,defence:true},selected:sel,mode:view3d?'board':'strategy',starMode:rankedView.board.starMode,light:fxQuality==='light',live:!g.complete&&inspectStep<0,canAct:Boolean(g.canAct&&mine()),busy:Boolean(busy||g.pause),pending:active?.order,draft:orderKind?{target:sel,parts:Object.entries(parts).filter(([,n])=>n>0).map(([id,n])=>[Number(id),n])}:active?.draft});
 }else rankedView.suspend();
 window.dispatchEvent(new CustomEvent('ciphex:state',{detail:{schema:1,host:presentationHost,matchId:g.id,topology:m,
  state:frameIndex>=0?projectReplay(g,m,frameIndex,{perspective:g.complete?as:g.seat,filters:g.complete?replayState.filters:{units:true,fragments:true}}):null,
  lifecycle:{stage:g.stage,ready:g.stage==='input',complete:g.complete===true,result:g.finish??null},
  selection:sel,clock:{position:g.complete?replayState.position:frameIndex,speed:replayState.speed,playing:g.complete&&replayState.playing}}}));
}
window.addEventListener('ciphex:intent',ev=>{
 const intent=ev.detail;
 if(!g||!m||!intent)return;
 if(intent.type==='selectSystem'&&Number.isInteger(intent.systemId)&&intent.systemId>=0&&intent.systemId<m.cells.length){sel=intent.systemId;clearOrder();focused=true;render();rankedView.board.focus();return;}
 if(intent.type==='command'&&acting()){
  try{
   const order=validate(m,pickFrame().owners,g.seat,pickFrame().private,{kind:intent.kind,target:intent.target,parts:intent.parts});
   sel=order.target;orderKind=order.kind;parts=Object.fromEntries(order.parts);render();
  }catch(error){show(error.message);}
 }
});
function clearOrder(){
 orderKind=0;parts={};
}
function resetZoom(){
 zoomLevel=0;mapScroll={left:0,top:0};zoomAnchor=null;zoomTarget=null;
}
function clocks(){document.querySelectorAll('[data-clock]').forEach(x=>x.textContent=duration(Math.max(0,Date.now()-Number(x.dataset.clock))))}
function show(msg,ok=false){
 const t=$('toast');
 t.classList.toggle('ok',Boolean(ok));
 t.hidden=!msg;t.textContent=msg;
 clearTimeout(toastTimer);
 if(msg&&ok)toastTimer=setTimeout(()=>{if(t.textContent===msg)t.hidden=true},3800);
}
function recordFeedback(previous,fresh){
 const prevFrame=previous?.frames?.at(-1),nowFrame=fresh.frames.at(-1),move=nowFrame?.move;
 if(!previous||fresh.complete||!nowFrame||prevFrame?.step===nowFrame.step)return;
 const freshMap=boardFor(fresh.config);
 if(move&&move.kind>=1&&move.kind<=3){
  const success=Boolean(move.result&(move.kind===1?2:1));
  mapFeedback={step:nowFrame.step,target:move.target,success,until:Date.now()+2400,
    label:success?(move.kind===1?'Captured':'Order completed'):(move.result&1?'Attack repelled':'Order rejected')};
  clearTimeout(feedbackTimer);
  feedbackTimer=setTimeout(()=>{mapFeedback=null;render()},2400);
  pendingImpact={
   step:nowFrame.step,target:move.target,kind:move.kind,success,
   color:colors[move.seat]||'#73edcb',
   isBorder:getBorderSides(freshMap,move.target).length>0,
  };
 }
 if(fresh.seat>=0&&prevFrame?.private&&nowFrame.private){
  const prevP=progress(prevFrame.private.types),nowP=progress(nowFrame.private.types);
  const nowTs=Date.now();
  for(const [k,until] of lostSegments)if(until<=nowTs)lostSegments.delete(k);
  let lostAny=false,totalGain=0;
  for(let i=0;i<3;i++){
   if(nowP[i]<prevP[i]){
    lostAny=true;
    for(let slot=nowP[i];slot<prevP[i];slot++)lostSegments.set(i+':'+slot,nowTs+2800);
   }else if(nowP[i]>prevP[i]){
    totalGain+=nowP[i]-prevP[i];
   }
  }
  if(lostAny)pendingFlyIns.push({isLinkLost:true});
  if(totalGain>0){
   const targetCell=move?.target??freshMap.homes?.[fresh.seat]??0;
   const multiLink=totalGain>1;
   let firstFly=true;
   for(let i=0;i<3;i++){
    for(let slot=prevP[i];slot<nowP[i];slot++){
     lostSegments.delete(i+':'+slot);
     pendingFlyIns.push({
      targetCell,kindIndex:i,slotIndex:slot,kindName:fragmentNames[i],color:colors[[0,2,3][i]],
      deltaText:multiLink&&firstFly?('Link Restored · +'+totalGain+' Fragments'):('+1 '+fragmentNames[i]+' Fragment · '+nowP[i]+'/'+targets[i]),
      subText:'System '+(freshMap.labels[targetCell]||''),
     });
     firstFly=false;
    }
   }
  }
 }
}
async function refresh(force=false){
 if(g?.cancelled)return;
 if(reading&&!force)return;
 reading=true;const n=++serial;
 try{
  const raw=await api('view');if(n!==serial)return;
  const fresh=raw.cancelled||raw.finish||raw.complete?raw:await recoverSession(raw);
  if(n!==serial)return;
  const previous=online;online=true;
  if(fresh.cancelled){forget();g=fresh;render();return}
  const key=[fresh.seat,fresh.stage,fresh.pause,fresh.canRetrySetup,fresh.canAct,fresh.frames.length,fresh.accounts.length,fresh.receipts.length,
   JSON.stringify(fresh.cancellation),JSON.stringify(fresh.pendingOrder),JSON.stringify(fresh.publicOrder),JSON.stringify(fresh.finish),JSON.stringify(fresh.funding)].join();
  const wasCanAct=Boolean(g?.canAct);
  recordFeedback(g,fresh);
  const justFinished=(fresh.finish||fresh.complete)&&!(g?.finish||g?.complete);
  if(orderKind&&(justFinished||fresh.seat!==g.seat||fresh.frames.at(-1)?.step!==g.frames.at(-1)?.step))clearOrder();
  if(justFinished){screen='results';inspectStep=-1;stopHistoryPlay();}
  if(fresh.canAct&&!wasCanAct){
   inspectStep=-1;stopHistoryPlay();
   show('⚡ Your turn — returned to live board',true);
  }
  g=fresh;names=g.names;m=boardFor(g.config);plan=seedPlan(m);batches=plan.length;
  if(g.funding?.paid)g.funding.paid.forEach((paid,seat)=>{if(paid)sessionStorage.removeItem(cache('deposit.'+seat));});
  if(g.complete&&replay<0){replayState.last=g.frames.length-1;replayState.seek(0);replay=0;as=m.n;}
  if(draftOrder&&pickFrame()?.step!==draftOrder.step)draftOrder=null;
  if(force||!previous||last!==key){
   const fkey=g.seat+'-'+g.frames.length+'-'+g.canAct;
   if(lastFrame!==fkey){lastFrame=fkey;if(!focused&&inspectStep<0)suggest()}
   last=key;render();
   if(justFinished)scrollTo(0,0);
  }
  void continueEntryPayment();
 }catch(err){online=false;render();if(!g)root.innerHTML='<a href="/'+role+'">← Home</a><p>The match may be unavailable while the server reconnects.</p>'}
 finally{reading=false}
}
function forget(){
 draftOrder=null;
 ticket='';session=null;sessionStorage.removeItem(cache('ticket'));sessionStorage.removeItem(cache('play'));
 sessionStorage.removeItem(cache('authorization'));
 if(g){g.seat=-1;g.canAct=false;for(const f of g.frames)delete f.private}
}
function provider(){
 const w=window.ethereum;const mm=w?.providers?.find(x=>x.isMetaMask)||w;
 if(!mm?.isMetaMask)throw Error('Open this page in the Chrome profile with MetaMask.');
 if(mm!==activeMM){
  activeMM=mm;
  const reset=()=>{forget();screen=g?.funding&&!g.frames.length?'game':'home';last='';render();void refresh(true)};
  mm.on?.('accountsChanged',reset);mm.on?.('chainChanged',reset);
 }
 return mm;
}
async function typed(mm,seat,address,key){
 const expiry=Math.floor(Date.now()/1000)+7*86400-300;
 const {epoch}=await api('sessionEpoch',{seat});
 const a=sessionData(g.accounts[seat],g.match,seat,key,expiry,epoch);
 const data=e.TypedDataEncoder.getPayload(a.domain,a.types,a.value);
 const signature=await mm.request({method:'eth_signTypedData_v4',params:[address,JSON.stringify(data)]});
 return {session:key,expiry,epoch,signature};
}
async function openTicket(seat,auth,key){
 const challenge=Date.now().toString();
 const proof=await key.signMessage('Ranked login '+challenge);
 return (await api('login',{seat,auth,challenge,proof})).ticket;
}
function setSession(key,nextTicket){
 ticket=nextTicket;session=key;
 sessionStorage.setItem(cache('ticket'),ticket);
}
async function loginGuest(){
 const saved=guestKey()||sessionStorage.getItem(cache('guest-pending'));
 const key=saved?new e.Wallet(saved):e.Wallet.createRandom();
 sessionStorage.setItem(cache('guest-pending'),key.privateKey);
 const challenge=Date.now().toString();
 const proof=await key.signMessage(guestProof(id,challenge));
 const grant=await api('guestClaim',{link:guestLink,challenge,proof,...(guestSeatParam!==null&&guestSeatParam!==''?{seat:Number(guestSeatParam)}:{})});
 localStorage.setItem(cache('guest-key'),key.privateKey);
 sessionStorage.removeItem(cache('guest-pending'));
 guestEpoch=grant.epoch;
 setSession(key,grant.ticket);
 if(guestLink||guestSeatParam){history.replaceState(null,'',location.pathname+location.search);guestLink=null;guestSeatParam=null}
 screen='game';lastFrame='';
}
async function recoverSession(state){
 if(jury||state.seat>=0&&session)return state;
 const stateGuests=state.guestSeats??(state.config.guest?[0]:[]);
 const seatIsGuest=state.seat>=0&&stateGuests.includes(state.seat);
 const seatIsWallet=state.seat>=0&&!seatIsGuest;
 const saved=sessionStorage.getItem(cache('authorization'));
 const privateKey=sessionStorage.getItem(cache('play'));
 const hasWalletAuth=stateGuests.length<state.config.humans&&Boolean(privateKey&&(ticket||saved));
 if(stateGuests.length&&state.frames.length&&guestKey()&&!guestRecoverFailed&&!seatIsWallet&&(guestLink||seatIsGuest||!hasWalletAuth)){
  reconnecting??=loginGuest().then(()=>api('view')).catch(err=>{
   guestRecoverFailed=true;show(err.message);return state;
  }).finally(()=>{reconnecting=null});
  return reconnecting;
 }
 if(stateGuests.length===state.config.humans||seatIsGuest)return state;
 if(!privateKey||(!ticket&&!saved))return state;
 reconnecting??=(async()=>{
  const mm=provider();
  const [address]=await mm.request({method:'eth_accounts'});
  const auth=saved?JSON.parse(saved):null;
  const seat=auth?.seat??state.seat;
  if(!address||state.users[seat]!==e.getAddress(address)||Number(await mm.request({method:'eth_chainId'}))!==chain||
     auth&&(state.match!==auth.match||state.accounts[seat]!==auth.account||auth.proof.expiry*1000<=Date.now())){
   forget();
   return state.seat<0?state:api('view',{ticket:''});
  }
  const key=new e.Wallet(privateKey);
  if(state.seat>=0){session=key;return state}
  if(!auth||auth.proof.session!==key.address){forget();return state}
  const {epoch}=await api('sessionEpoch',{seat,ticket:''});
  if(epoch!==auth.proof.epoch){forget();return state}
  const nextTicket=await openTicket(seat,auth.proof,key);
  if(sessionStorage.getItem(cache('authorization'))!==saved)return state;
  setSession(key,nextTicket);
  return api('view');
 })().finally(()=>{reconnecting=null});
 return reconnecting;
}
async function loginWallet(){
 const mm=provider();
 const [address]=await mm.request({method:'eth_requestAccounts'});
 const seat=g.users.indexOf(e.getAddress(address));
 if(seat<0)throw Error('Select the registered wallet in MetaMask.');
 if(Number(await mm.request({method:'eth_chainId'}))!==chain)await mm.request({method:'wallet_switchEthereumChain',params:[{chainId:e.toQuantity(chain)}]});
 const key=e.Wallet.createRandom();
 const auth=await typed(mm,seat,address,key.address);
 if(e.getAddress((await mm.request({method:'eth_accounts'}))[0])!==e.getAddress(address))throw Error('The wallet profile changed.');
 sessionStorage.setItem(cache('play'),key.privateKey);
 sessionStorage.setItem(cache('authorization'),JSON.stringify({seat,match:g.match,account:g.accounts[seat],proof:auth}));
 setSession(key,await openTicket(seat,auth,key));
 screen='game';lastFrame='';scrollTo(0,0);
}
const actAbi=new e.Interface(['function act(uint16,(uint8 seat,uint8 kind,uint8 dst,bytes sources),bytes32[],bytes)']);
async function act(kind){
 const seat=g.seat,sessionKey=session,account=g.accounts[seat],match=g.match;
 const f=pickFrame(),step=f.step;
 const mm=mySeatIsGuest()?null:provider();
 if(!sessionKey||(mm&&(Number(await mm.request({method:'eth_chainId'}))!==chain||e.getAddress((await mm.request({method:'eth_accounts'}))[0])!==g.users[seat])))throw Error('Reconnect your game session on Sepolia.');
 const o=validate(m,f.owners,seat,f.private,{kind,target:sel,parts:Object.entries(parts).filter(([,v])=>v).map(([k,v])=>[Number(k),v])});
 draftOrder={seat,step,kind,target:o.target,sources:o.parts.map(([i])=>i),parts:o.parts,amount:o.amount,started:Date.now()};
 let handles=[],proof='0x';
 if(o.parts.length){
  busy='Encrypting in browser · Zama';render();
  const client=await import('./encrypt.js');
  const enc=await client.encrypt(o.parts.map(([,v])=>v),match,account);
  handles=enc.encryptedValues;proof=enc.inputProof;
 }
 const data=actAbi.encodeFunctionData('act',[step,[seat,kind,o.target,e.hexlify(Uint8Array.from(o.parts.map(([i])=>i)))],handles,proof]);
 const saved=sessionStorage.getItem(cache('authorization'));
 let epoch=mySeatIsGuest()?guestEpoch:saved?JSON.parse(saved).proof.epoch:0;
 let exit,signature;
 if(kind===4){
  const address=g.users[seat];exit=await typed(mm,seat,address,address);
  epoch=exit.epoch;
  signature=await mm.request({method:'personal_sign',params:[orderHash(e,account,match,seat,data,epoch),address]});
 }else signature=await sessionKey.signMessage(e.getBytes(orderHash(e,account,match,seat,data,epoch)));
 if(!session||sessionKey.address!==session.address||seat!==g.seat)throw Error('The wallet profile changed.');
 busy='Checking on Sepolia';render();
 await api('act',{step,data,signature,exit});
 scrollTo(0,0);
}
async function task(t,fn){
 if(busy)return;busy=t;show('');render();
 try{await fn()}catch(err){draftOrder=null;show(err.code===4001?'Signature cancelled.':String(err.shortMessage||err.message).slice(0,190))}
 finally{busy='';await refresh(true);render()}
}
root.addEventListener('click',ev=>{
 if(Date.now()<suppressMapClickUntil&&ev.target.closest('#map-viewport'))return;
 const el=ev.target.closest('[data-k]');if(!el||el.disabled||el.getAttribute('aria-disabled')==='true')return;
 const [k,v,w]=el.dataset.k.split(':');
 if(k==='skip-lifecycle'){skippedLifecycles.add(lifecyclePhase(g));render();return;}
 if(k==='refreshStatus')return refresh(true);
 if(k==='retrySetup')return task('Retrying setup',()=>api('retrySetup'));
 if(k==='cancelOptions'){
  const box=$('cancelBox');
  if(box){box.open=true;box.scrollIntoView({block:'nearest'});box.querySelector('summary')?.focus();}
  return;
 }
 if(k==='login')return task('Confirm in MetaMask',loginWallet);
 if(k==='joinGuest')return task('Opening guest seat',async()=>{await loginGuest();guestRecoverFailed=false});
 if(k==='chooseWallet'&&!jury)return task('Choose your registered wallet in MetaMask',async()=>{
  const mm=provider();
  await mm.request({method:'wallet_requestPermissions',params:[{eth_accounts:{}}]});
  const [account]=await mm.request({method:'eth_accounts'});
  depositSeat=account?g.users.indexOf(e.getAddress(account)):-1;
  depositHash='';
  if(depositSeat<0)throw Error('Choose a wallet registered for this game.');
 });
 if(k==='deposit'&&!jury){const source=$('entry-source')?.value;return task('Continuing entry checkout',()=>beginEntryPayment(source));}
 if(k==='cancelMatch'&&g.cancellation&&!jury)return task('Confirm cancellation in MetaMask',signCancel);
 if(k==='logout'){forget();screen='home';lastFrame='';void refresh(true)}
 if(k==='act'&&acting()){
  const kind=Number(v);
  return task('Preparing order',async()=>{await act(kind);clearOrder()});
 }
 if(k==='home'){location.assign('/'+role);return}
 if(k==='game'){screen=k;if(g.complete){stopReplay();replayState.seek(0);replay=0;emitReplay();}scrollTo(0,0)}
 if(k==='results'&&g.complete){stopReplay();screen=k;scrollTo(0,0)}
 if(k==='replay'&&g.complete){
  if(v==='first'){rankedView.seek();stopReplay();replayState.seek(0);replay=0;}
  if(v==='play'){if(replayState.playing)stopReplay();else startReplay();}
  render();emitReplay();return;
 }
 if(k==='zoom'){rankedView.dismissRecap();if(v==='reset')rankedView.board.fit();else rankedView.board.scale(rankedView.board.zoom*(v==='in'?1.25:.8));return;}
 if(k==='recent-moves'){rankedView.showRecap();return;}
 if(k==='toggle-stars'){rankedView.board.starMode=rankedView.board.starMode==='natural'?'identity':'natural';render();return;}
 if(k==='toggle-view3d'){
  view3d=!view3d;
  try{localStorage.setItem('ciphex.view3d',view3d?'1':'0')}catch{}
  render();
  setTimeout(syncFxOrder,380);
  return;
 }
 if(k==='toggle-fx'){
  fxQuality=fxQuality==='full'?'light':'full';
  try{localStorage.setItem('ciphex.fx',fxQuality)}catch{}
  fx.setQuality(fxQuality);
  render();
  return;
 }
 if(k==='hist'){
  rankedView.seek();
  const maxStep=Math.max(0,(g?.frames?.length??1)-1);
  if(v==='first'){inspectStep=0;stopHistoryPlay();}
  else if(v==='prev'){const cur=inspectStep>=0?inspectStep:maxStep;inspectStep=Math.max(0,cur-1);stopHistoryPlay();}
  else if(v==='next'){if(inspectStep>=0){inspectStep=inspectStep+1>=maxStep?-1:inspectStep+1;stopHistoryPlay();}}
  else if(v==='live'){inspectStep=-1;stopHistoryPlay();}
  else if(v==='play'){
   if(historyTimer){stopHistoryPlay();}
   else{
    if(inspectStep<0||inspectStep>=maxStep)inspectStep=0;
    historyTimer=setInterval(()=>{
     const limit=Math.max(0,(g?.frames?.length??1)-1);
     if(!g||g.complete||inspectStep<0||inspectStep>=limit){inspectStep=-1;stopHistoryPlay();render();return}
     inspectStep++;
     if(inspectStep>=limit)inspectStep=-1,stopHistoryPlay();
     render();
    },1100);
   }
  }else if(v==='jump'){
   const step=Math.max(0,Math.min(maxStep,Number(w)));
   if(g.complete){stopReplay();replayState.seek(step);replay=replayState.index;emitReplay();}
   else{inspectStep=step>=maxStep?-1:step;stopHistoryPlay();}
  }
  render();
  return;
 }
 if(k==='map-overview'){focused=false;clearOrder();resetZoom();rankedView.dismissRecap();rankedView.board.fit()}
 if(k==='cancel-order')clearOrder();
 if(k==='choose-order'&&availableOrders(pickFrame(),view()).includes(Number(v))){
  clearOrder();orderKind=Number(v);render();
  $('order-heading')?.focus({preventScroll:true});
  if(innerWidth<851)$('order-controls')?.scrollIntoView({block:'start'});
  return;
 }
 if(k==='cell'){
  sel=Number(v);clearOrder();focused=true;
  zoomLevel=Math.max(2,zoomLevel);zoomAnchor=null;zoomTarget=sel;
 }
 if(k==='adjust')parts[v]=Number(w);
 if(k==='back'||k==='next'){rankedView.seek();stopReplay();replayState.seek(replayState.index+(k==='back'?-1:1));replay=replayState.index;emitReplay();}
 render();
 if(k==='cell'&&ev.detail===0)root.querySelector('[data-k="cell:'+sel+'"]')?.focus({preventScroll:true});
});
root.addEventListener('pointerdown',ev=>{
 const viewport=ev.target.closest('.map-viewport.zoomed');
 if(!viewport||!ev.target.closest('svg.map')||ev.pointerType!=='mouse'||ev.button!==0)return;
 mapDrag={id:ev.pointerId,viewport,x:ev.clientX,y:ev.clientY,left:viewport.scrollLeft,top:viewport.scrollTop,active:false};
});
window.addEventListener('pointermove',ev=>{
 if(!mapDrag||ev.pointerId!==mapDrag.id||!mapDrag.viewport.isConnected)return;
 const dx=ev.clientX-mapDrag.x,dy=ev.clientY-mapDrag.y;
 if(!mapDrag.active){
  if(Math.hypot(dx,dy)<5)return;
  mapDrag.active=true;
  mapDrag.viewport.classList.add('dragging');
  mapDrag.viewport.setPointerCapture(ev.pointerId);
 }
 mapDrag.viewport.scrollLeft=mapDrag.left-dx;
 mapDrag.viewport.scrollTop=mapDrag.top-dy;
 ev.preventDefault();
});
function stopMapDrag(ev){
 if(!mapDrag||ev.pointerId!==mapDrag.id)return;
 if(mapDrag.active){
  mapDrag.viewport.classList.remove('dragging');
  suppressMapClickUntil=Date.now()+250;
 }
 mapDrag=null;
 if(renderAfterDrag){renderAfterDrag=false;render()}
}
window.addEventListener('pointerup',stopMapDrag);
window.addEventListener('pointercancel',stopMapDrag);
root.addEventListener('keydown',ev=>{
 if((ev.key==='Enter'||ev.key===' ')&&ev.target.matches('g[data-k]')){
  ev.preventDefault();ev.target.dispatchEvent(new MouseEvent('click',{bubbles:true}))
 }
});
root.addEventListener('input',ev=>{
 if(ev.target.id!=='history-range'||!g||g.complete)return;
 const maxStep=Math.max(0,g.frames.length-1);
 const val=Math.max(0,Math.min(maxStep,Number(ev.target.value)));
 inspectStep=val>=maxStep?-1:val;
 stopHistoryPlay();
 const f=pickFrame();
 const surface=root.querySelector('.map-surface');
 if(surface)surface.innerHTML=mapSvg();
 const aside=root.querySelector('.grid > aside');
 if(aside){aside.outerHTML=panel(f,false);}
 const lbl=root.querySelector('.history-step-label');
 if(lbl)lbl.textContent='Move '+val+' / '+maxStep+(inspectStep<0?' · Live':'');
 syncFxOrder();
});
root.addEventListener('change',ev=>{
 if(ev.target.id==='pov'){rankedView.seek();as=+ev.target.value;replayState.setPerspective(as,m.n);render();emitReplay()}
 else if(ev.target.id==='replay-speed'){replayState.setSpeed(Number(ev.target.value));emitReplay()}
 else if(ev.target.id==='replay-range'){rankedView.seek();stopReplay();replayState.seek(Number(ev.target.value));replay=replayState.index;render();emitReplay()}
 else if(ev.target.dataset.replayFilter){rankedView.seek();replayState.setFilter(ev.target.dataset.replayFilter,ev.target.checked);render();emitReplay()}
 else if(ev.target.id==='history-range'&&!g?.complete){
  const maxStep=Math.max(0,(g?.frames?.length??1)-1);
  const val=Math.max(0,Math.min(maxStep,Number(ev.target.value)));
  inspectStep=val>=maxStep?-1:val;
  stopHistoryPlay();
  render();
 }
});
$('toast').onclick=()=>show('');
await refresh(true);
setInterval(refresh,2600);setInterval(clocks,1000);
