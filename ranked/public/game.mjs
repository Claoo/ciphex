import * as e from './ethers.mjs';
import {boardFor,roundAt,seedPlan,neutralLimit} from './openings.mjs';
import {label,defence,colors,progress,validate,turnHistory} from './rules.mjs';
import {sessionData,orderHash,cancellation,guestProof} from './auth.mjs';
import {finalStandings,seatFinances} from './finance.mjs';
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
let reconnecting=null;
let guestEpoch,guestRecoverFailed=false;
let mapFeedback=null,feedbackTimer;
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
const pickFrame=()=>g.frames.at(g.complete&&replay>=0?replay:-1);
const mine=()=>!jury&&g.seat>=0;
const acting=()=>mine()&&online&&!busy&&g.canAct&&session;
const view=()=>g.complete?(as===m.n?pickFrame()?.observer:pickFrame()?.views[as]):pickFrame()?.private;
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
 const p=progress(view()?.types);
 return '<div class="keys">'+targets.map((n,i)=>'<div style="--c:'+colors[[0,2,3][i]]+'"><strong>'+fragmentNames[i]+' '+p[i]+'/'+n+'</strong><div class="pieces">'+Array.from({length:n},(_,j)=>'<i class="'+(j<p[i]?'lit':'')+'"></i>').join('')+'</div></div>').join('')+'</div>';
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
 return '<header>'+btn('←','home')+'<div class="brand"><svg viewBox="0 0 42 46" width="32" fill="none" stroke="#77f1d4" stroke-width="2.7"><path d="M21 2 39 13v20L21 44 3 33V13Z M12 14v18m18-18v18M12 23h18"/><circle fill="#77f1d4" cx="21" cy="23" r="3"/></svg> cipheX</div><small class="badge">'+(jury?'JURY · SPECTATOR':mySeatIsGuest()?'RANKED · BROWSER GUEST':'RANKED · PLAYER')+'</small><span class="network">'+(online?'● Sepolia':'○ Offline')+'</span>'+(mine()&&!mySeatIsGuest()?btn(names[g.seat]+' · Sign out','logout'):jury?'<a href="/player" target="_blank">Player ↗</a>':'')+'</header>'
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
 const xs=pt.map(x=>x[0]),ys=pt.map(x=>x[1]),x0=Math.min(...xs)-1.12,y0=Math.min(...ys)-1.05,w=Math.max(...xs)+1.12-x0,h=Math.max(...ys)+1.05-y0;
 const cell=(i,k=1)=>[Math.sin(i*Math.PI/3)*k,-Math.cos(i*Math.PI/3)*k].join(',');
 const hex=Array.from({length:6},(_,i)=>cell(i,.953)).join(' ');
 return '<svg class="map" aria-label="'+m.name+'" viewBox="'+[x0,y0,w,h].join(' ')+'">'+pt.map(([a,b],i)=>{
  const o=owners[i],c=o===m.n?colors[8]:colors[o],hot=i===sel&&!mini,priv=!mini&&v?.balances?.[i]!==undefined;
  const code=label(m,owners,i),capital=m.homes.includes(i),candidate=!mini&&openingPair().includes(i);
  const contour=(!mini&&o===(g.complete?as:g.seat)&&o<m.n)?m.links[i].map((j,k)=>owners[j]===o?'':'<polyline stroke="'+c+'" stroke-width=".075" points="'+cell(k,.98)+' '+cell(k+1,.98)+'"/>').join(''):'';
  const selection=hot?'<polygon class="selected-hex" points="'+hex+'"/>':'';
  const stroke=candidate?'#98f8df':c,line=candidate?.067:.026;
  return '<g transform="translate('+a+' '+b+')" '+(mini?'':'role="button" tabindex="0" data-k="cell:'+i+'" aria-label="'+code+'" aria-pressed="'+hot+'"')+'><polygon points="'+hex+'" style="--hex-stroke:'+stroke+';--hex-line:'+line+'" stroke="'+stroke+'" stroke-width="'+line+'" fill="'+c+'" fill-opacity="'+(o===m.n?.1:.25)+'"/>'+contour+selection+
  (capital?'<text y="-.45" fill="#ffda91" font-size=".33">★</text>':'')+(mini?'':'<text y="'+(priv?-.05:.12)+'" font-size="'+(code.length>6?.32:.385)+'" fill="'+(o===m.n?'#ccdfef':c)+'">'+code+'</text>'+(priv?'<text y=".39" font-size=".34" fill="white">T '+v.balances[i]+'</text>':''))+'</g>'
 }).join('')+(mini?'':mapOrder(f,pt))+'</svg>'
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
 return [...(neighbours?[2]:[]),...(v.reserve>0?[3]:[])];
}
function orderBox(f,v,kind){
 const own=kind!==1;
 const max=own?10-v.balances[sel]:Infinity;
 const ids=kind===3?[255]:orderSources(f,v);
 const sum=ids.reduce((a,i)=>a+(parts[i]||0),0);
 const list=ids.map(i=>{
  const n=parts[i]||0,limit=Math.min(i===255?v.reserve:v.balances[i]-1,max-sum+n);
  const control=(t,a,disabled,c='')=>btn(t,'adjust:'+i+':'+a,c,disabled);
  return '<div class="src"><div><b>'+(i===255?'Reserve':label(m,f.owners,i))+'</b><small>Max. '+limit+'</small></div>'+control('−',n-1,!n)+'<b>'+n+'</b>'+control('+',n+1,n>=limit)+control('×',0,!n,'red')+control('✓',limit,n>=limit,'green')+'</div>';
 }).join('');
 return '<section class="info" id="order-controls" aria-labelledby="order-heading"><h3 id="order-heading" tabindex="-1">'+actions[kind]+' · '+m.labels[sel]+'</h3>'+
 (kind===3?'<p>Send troops from reserve.</p>':kind===2?'<p>Move troops from your neighbouring systems.</p>':'')+
 list+'<div class="row">'+btn(sum?actions[kind]+' · '+sum:'Choose troops','act:'+kind,'cta',!sum)+btn('Cancel','cancel-order')+'</div></section>';
}
function withdrawControl(){
 return '<details><summary>Withdraw from match</summary><p>Complete the Safe Retreat Code to recover the value of your reserve and remaining troops. Withdrawal is permanent.</p>'+btn('Confirm withdrawal','act:4','red')+'</details>';
}
function neutralHint(f){
 if(f.owners[sel]!==m.n)return '';
 const limit=neutralLimit(m,g.frames,f.step,sel);
 if(limit===null)return '<small>'+(m.independent?'This system reverted to neutral. It can hold more than two troops.':g.config.version===2?'v2 rules · 1–9 troops at the start.':'Original rules · troops are hidden.')+'</small>';
 const donations=limit-2,d=defence(m,f.owners,sel);
 return '<small>Possible troops '+donations+'–'+limit+' · Guaranteed capture with '+(limit+d+1)+' troops at Defence '+d+'.</small>';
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
 const origin=order.sources.map(i=>i===255?'Reserve':m.labels[i]).join(' + ');
 const target=order.kind>=1&&order.kind<=3?m.labels[order.target]:'';
 const route=target?' · '+origin+' → '+target:'';
 const amount=draft?.amount?' · '+draft.amount+' troops':'';
 const links=[order.submitted&&scan(order.submitted,'Order confirmed','tx'),order.published&&scan(order.published,'Result published','tx')].filter(Boolean).join(' · ');
 const heading=own?'Your move in progress':names[order.seat]+' · move in progress';
 return '<section class="info" aria-label="'+heading+'"><small>'+heading+'</small><h3>'+actions[order.kind]+route+amount+'</h3>'+
 '<p role="status">'+stage()+' · <span data-clock="'+order.started+'"></span></p>'+(links?'<p>'+links+'</p>':'')+'</section>';
}
function turnRecap(f){
 if(g.complete||f.ended||!mine()||turn()!==g.seat||g.stage!=='input'||g.pause||busy)return '';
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
 const info=sel>=0?'<section class="info"><h2>'+label(m,f.owners,sel)+' <small>'+(m.homes.includes(sel)?'Capital · ':'')+(names[f.owners[sel]]||'Neutral')+'</small></h2><div class="metrics">'+stat(f.owners[sel]===m.n?0:f.owners[sel]+1,'Owner')+stat(defence(m,f.owners,sel),'Defence')+stat(v?.balances[sel]??'?','Troops')+'</div>'+
 neutralHint(f)+fragments+'</section>':'';
 const pair=openingPair();
 const help=pair.length?'<p class="hint">Choose <b>'+pair.map(i=>m.labels[i]).join(' or ')+'</b>. '+(m.independent?'Either system can be captured with 7 troops.':'One of the two systems can be captured with 9 troops. Its identity is hidden.')+'</p>':'<p>Select a hex on the map.</p>';
 let state=ended()?(f.winner===m.n?'Match ended':names[f.winner]+' wins'):!waiting?stage():playing?'Your turn, '+names[g.seat]:names[who]+' to move';
 const last=f.move;
 const event=last&&!showRecap?'<p class="result">'+names[last.seat]+' · '+actions[last.kind]+(last.sources?.length&&last.kind!==3?' · '+last.sources.map(i=>m.labels[i]).join(' + ')+' →':'')+(last.kind>0&&last.kind<4?' · '+m.labels[last.target]+' · '+(last.result&2?'captured':!(last.result&1)?'invalid':last.kind===1?'repelled':'confirmed'):'')+' · '+duration(last.ms)+(last.reason?'<br>'+last.reason:'')+'</p>':'';
 const recoverable=seatFinances(g.economy,v,Boolean(f.alive&(1<<(g.complete?as:g.seat)))).withdrawable;
 const puzzleHint=u<3&&(m.retreatRequired&&k===6&&t===4)
  ?'X is ready to decode. Complete your Safe Retreat Code to win.'
  :k<6?'Find the remaining XKey fragments.':t<4?'Collect the remaining X fragments.':'You decoded X.';
 const retreatHint=u<3?' Safe Retreat Code '+u+'/3.'+(m.retreatRequired?' A newly found XKey duplicate fills one missing piece.':''):' Safe Retreat Code complete.';
 const privateInfo=v&&as!==m.n?'<div class="private"><div class="tag">View for '+names[g.complete?as:g.seat]+'</div><div class="metrics">'+stat(Object.keys(v.balances).length,'Systems')+stat(Object.values(v.balances).reduce((a,b)=>a+b,0),'Troops')+stat(v.reserve,'Reserve')+'</div>'+
 (mySeatIsGuest()?'':'<small>On withdrawal · '+(v.paid??recoverable).toLocaleString('en-US')+' cZAMAMock · sponsored seat</small>')+
 '<p>'+(v.paid!=null?'Withdrawal · '+v.paid+' cZAMAMock':puzzleHint+retreatHint)+'</p>'+(v.answer!=null?'<b>X · '+v.answer+'</b>':'')+'</div>':'';
 const timeline=!waiting&&!g.complete?'<div class="steps">'+['Order','Confirmation','Zama KMS','Publication','Private view'].map((l,i)=>'<span class="'+(i===({order:0,npc:0,act:1,kms:2,publish:3,private:4}[g.stage.split(' ')[0]]??0)?'chosen':'')+'">'+(i+1)+' · '+l+'</span>').join('')+'</div>':'';
 return '<aside><div class="tag">'+(g.complete?'Replay · Step '+f.step:ended()?'Final':'P'+(who+1)+' · Next '+names[next])+'</div><h2>'+state+'</h2>'+
 (g.complete?'':!waiting?(pendingMove(f)||'<p>'+names[who]+' · '+stage()+' · <span data-clock="'+g.changed+'"></span></p>')+timeline:playing?help:!mine()&&!jury&&hasWalletSeats()?'<p>Authorize your session to see your troops and play. The authorization is valid for up to seven days in this tab.</p>':'<p>Waiting for '+names[who]+'. There is no turn timer.</p>')+event+info+
 (playing?((availableOrders(f,v).includes(orderKind)?orderBox(f,v,orderKind):'')+'<div class="row">'+btn('Pass','act:0')+'</div>'+(mySeatIsGuest()?'':withdrawControl())):'')+
 (!mine()&&!jury&&!g.complete&&hasWalletSeats()?walletLoginBtn():'')+privateInfo+
 (jury&&!g.complete?'<p class="muted">Only public data is visible during play. Player views and secrets unlock after settlement.</p>':'')+'</aside>'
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
 if(!mine()||g.complete||!f.private)return '';
 if(mySeatIsGuest())return '<p class="muted">Browser guest seat · All payouts for this seat go to the Game Treasury.</p>';
 const money=seatFinances(g.economy,f.private,Boolean(f.alive&(1<<g.seat)));
 return '<section class="finance-banner" aria-label="Your match finances">'+
  '<div><b>My finances</b><small>cZAMAMock · '+(g.funding?'player-funded':'sponsored')+'</small>'+
  (g.config.version>=4?'<small>Payout wallet '+scan(g.users[g.seat],short(g.users[g.seat]))+'</small>':'')+'</div>'+
  stat(amount(money.invested),'Invested')+stat(amount(money.position),'Position value')+
  '<div><b class="'+profitClass(money.profit)+'">'+profit(money.profit)+'</b><small>Game P/L</small></div>'+
  (f.private.paid!=null?stat(amount(money.paid),'Paid out'):stat(amount(money.withdrawable),'Available to withdraw'))+
  '</section>';
}
function resultsScreen(){
 const f=g.frames.at(-1);
 const winner=g.finish?.winner??f.winner,moves=g.finish?.moves??f.step;
 const won=winner<m.n,headline=won?names[winner]+' wins':'No winner';
 const standings=g.complete?finalStandings(g.economy,f,m.n,g.settlement):[];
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
  '</div>'+(!g.complete?finishProgress()+pauseHelp():
  '<div class="finish-title"><h2>Final standings</h2><span>cZAMAMock</span></div>'+
  '<ol class="finish-list" role="list" aria-label="Ranked by total game value">'+standings.map(resultRow).join('')+'</ol>'+
  refund+(hasGuestSeats()&&!hasWalletSeats()?'<p>The sponsor receives all confirmed payouts for this match.</p>':hasGuestSeats()?'<p>Wallet seat payouts go to their registered MetaMask wallets; guest seat payouts go to the Game Treasury.</p>':'')+'<details class="finish-notes"><summary>How totals are calculated</summary>'+
  '<p>Game value adds earlier withdrawals, any prize and any prize refund to the larger of the final position and Safe Retreat Code recovery. The final position values troops and reserve. Game P/L subtracts the initial entry amount.</p>'+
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
 const {seat,place,invested,position,earlier,recovery,prize,stakeRefund,total,profit:net,paid,status,award}=row;
 const won=status==='Winner';
 const paidAmount=award?.paid?scan(award.hash,amount(paid),'tx'):amount(paid);
 const valueDetails=stat(amount(invested),g.funding&&seat<g.config.humans?'Player deposit':'Sponsored investment')+stat(amount(position),'Final position')+
  stat(amount(earlier),'Earlier withdrawals')+
  (g.settlement?stat(amount(recovery),'Safe Retreat Code recovery')+stat(amount(prize),'Prize'):'')+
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
 if(!f)return nav()+'<section class="card"><div class="mini">'+mapSvg(true)+'</div><div><div class="tag">'+m.name+' · '+m.cells.length+' systems</div><h2>'+(g.pause?'Setup is on hold':stage())+'</h2><progress max="'+setupTotal+'" value="'+g.receipts.length+'"></progress><p>'+g.receipts.length+' / '+setupTotal+' confirmed transactions · <span data-clock="'+g.since+'"></span></p><p>'+(g.pause?'You can return to this match at any time.':g.stage==='maker backing'?'The maker can complete payment in My matches.':mine()?'Your session is active. Waiting for the map to open.':'The server is preparing the map. You can return at any time.')+'</p>'+pauseHelp()+(!mine()&&!jury&&g.config.humans&&g.accounts.length===m.n?login():'')+'</div></section>'+ledger();
 const moves=g.frames.filter(x=>x.move),last=moves.at(-1)?.move,recap=turnRecap(f);
 const openCount=g.openGuestSeats?.length??(g.openGuest?1:0);
 const guestWelcome=hasGuestSeats()&&!jury&&!mine()&&(guestLink||guestKey()||g.openGuest)?
  '<section class="info"><h2>Join '+m.name+' as a guest</h2><p>Play in this browser without MetaMask. '+
  (g.openGuest?'This is a public Play by Link game ('+openCount+' open guest '+(openCount===1?'seat':'seats')+') — click below to claim a seat. ':'')+
  (g.config.funding==='maker'?'The Game Maker paid for this match. Guest seat payouts go to the Game Treasury.':
   'The sponsor covers entry and gas and receives guest seat payouts.')+'</p>'+guestLoginBtn()+'</section>':'';
 return '<div class="hud">'+btn(jury?'← Jury':'← Home','home')+'<div><b>'+m.name+'</b><small>Round '+roundAt(f.slot,first(),m.n,g.config.rounds)+' / '+g.config.rounds+'</small></div>'+(view()&&as!==m.n?bars():'<span class="badge">'+(g.complete?'REPLAY':'PUBLIC · SEPOLIA')+'</span>')+'<strong class="status">'+(g.stage==='input'?(acting()?'Your turn':names[turn()]+' to move'):stage())+'</strong></div>'+
 guestWelcome+pauseHelp()+financesBanner(f)+
 '<div class="turns" style="--count:'+m.n+'">'+names.map((n,i)=>'<div class="'+(i===turn()&&!ended()?'current':'')+'" style="--c:'+colors[i]+'"><b>P'+(i+1)+' · '+n+'</b><small>'+(!(f.alive&(1<<i))?'Eliminated':ended()?'Final':i===turn()?'To move':rank(i)<rank(turn())?'✓ Moved':i<g.config.humans?'Player':'NPC')+'</small></div>').join('')+'</div>'+
 recap+
 (g.complete?'<section class="row">'+btn('Results','results')+btn('←','back','',f.step===0)+'<b>'+f.step+' / '+(g.frames.length-1)+'</b>'+btn('→','next','',f.step===g.frames.length-1)+'<select id="pov" aria-label="Replay perspective">'+['Public',...names,'Observer'].map((a,i)=>'<option value="'+(i-1)+'" '+(i-1===as?'selected':'')+'>'+a+'</option>').join('')+'</select></section>':'')+
 '<div class="grid"><section class="sky"><div class="toolbar"><small>'+m.cells.length+' systems · ★ Capital</small>'+zoomControls()+
 (focused?btn('← Galaxy map','map-overview'):'')+'</div>'+
 (focused&&sel>=0?'<div class="map-selection" role="region" aria-label="Selected system '+m.labels[sel]+'"><strong>'+label(m,f.owners,sel)+
 (m.homes.includes(sel)?' · Capital':'')+'</strong><div class="map-selection-actions">'+
 availableOrders(f,view()).map(kind=>btn(actions[kind],'choose-order:'+kind,kind===orderKind?'chosen':'')).join('')+'</div></div>':'')+
 '<div id="map-viewport" class="map-viewport'+(zoomLevel?' zoomed':'')+'" style="--map-scale:'+zoomSteps[zoomLevel]+'"'+
 (zoomLevel?' tabindex="0" role="region" aria-label="Zoomed map. Scroll or drag to move."':'')+'>'+
 (zoomLevel?'<div class="map-pan">'+mapSvg()+'</div>':mapSvg())+'</div>'+
 '<small>Owner – coordinates – Defence &nbsp; · &nbsp; 0 neutral &nbsp; · &nbsp; T troops</small>'+
 '</section>'+panel(f,Boolean(recap))+'</div>'+
 '<div class="foot">Zama · KMS pending '+(g.stage==='kms'?1:0)+' &nbsp; Last move '+(last?duration(last.ms):'—')+' &nbsp; Average '+(last?duration(moves.reduce((a,x)=>a+x.move.ms,0)/moves.length):'—')+' &nbsp; Total <span '+(g.complete?'':'data-clock="'+g.since+'"')+'>'+duration((g.complete?g.changed:Date.now())-g.since)+'</span></div>'+ledger();
}
function fundingScreen(){
 const f=g.funding,paid=f.paid.filter(Boolean).length,expired=Date.now()>=f.deadline*1000;
 const verified=Boolean(f.paid[depositSeat]);
 return '<section class="info" aria-labelledby="deposit-title"><h1 id="deposit-title">Fund this match</h1>'+
  '<p>'+amount(f.perPlayer)+' cZAMAMock per human player · '+paid+' of '+f.paid.length+' deposits verified.</p>'+
  '<p>Deposit deadline '+new Date(f.deadline*1000).toLocaleString()+'. The sponsor funds NPCs and neutral systems and pays move gas.</p>'+
  '<ul>'+f.paid.map((value,seat)=>'<li>'+names[seat]+' · '+short(g.users[seat])+(seat===depositSeat?' (selected)':'')+' · '+(value?'Deposit verified':'Waiting for deposit')+'</li>').join('')+'</ul>'+
  (jury||expired?'':btn('Choose wallet','chooseWallet','',!!busy)) +
  (jury?'':btn(verified?'Deposit verified':'Deposit '+amount(f.perPlayer)+' cZAMAMock','deposit','cta',!!busy||!online||expired||verified||paid===f.paid.length))+
  (jury||verified||expired?'':' <a href="/player#credits='+encodeURIComponent(id)+'&amp;amount='+encodeURIComponent(f.perPlayer)+'">Get Game Credits</a>')+
  (depositHash?'<p>'+scan(depositHash,'View submitted deposit','tx')+(verified?' · Verified.':' · The game is checking acceptance.')+'</p>':'')+
  '<p role="status">'+(expired?'Deposit window closed.':busy||stage())+'</p></section>';
}
async function deposit(){
 const f=g.funding,match=g.match;
 if(!f||f.confirmed||f.refundsPending||Date.now()>=f.deadline*1000)throw Error('Deposits are closed.');
 const mm=provider();
 const [selected]=await mm.request({method:'eth_requestAccounts'}),address=e.getAddress(selected),seat=g.users.indexOf(address);
 if(seat<0)throw Error('Select your registered wallet in MetaMask.');
 depositSeat=seat;
 if(f.paid[seat])throw Error('Your deposit is already verified.');
 if(Number(await mm.request({method:'eth_chainId'}))!==chain)await mm.request({method:'wallet_switchEthereumChain',params:[{chainId:'0xaa36a7'}]});
 const {encryptEntry}=await import('./encrypt.js');
 const encrypted=await encryptEntry(e.parseUnits(String(f.perPlayer),6),f.token,address);
 const [current]=await mm.request({method:'eth_accounts'});
 if(!current||e.getAddress(current)!==address||Number(await mm.request({method:'eth_chainId'}))!==chain)throw Error('The active wallet or network changed.');
 const token=new e.Interface(['function confidentialTransferAndCall(address,bytes32,bytes,bytes)']);
 const data=token.encodeFunctionData('confidentialTransferAndCall',[match,encrypted.encryptedValues[0],encrypted.inputProof,e.hexlify(Uint8Array.of(seat))]);
 depositHash=await mm.request({method:'eth_sendTransaction',params:[{from:address,to:f.token,data}]});
}
function zoomControls(){
 return '<div class="map-zoom" role="group" aria-label="Map zoom">'+
  '<button type="button" data-k="zoom:out" aria-label="Zoom out" '+(zoomLevel?'':'disabled')+'>−</button>'+
  '<button type="button" data-k="zoom:reset" aria-label="Reset map zoom" '+(zoomLevel?'':'disabled')+'>'+Math.round(zoomSteps[zoomLevel]*100)+'%</button>'+
  '<button type="button" data-k="zoom:in" aria-label="Zoom in" '+(zoomLevel===zoomSteps.length-1?'disabled':'')+'>+</button></div>';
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
  const tile=viewport.querySelector('[data-k="cell:'+zoomTarget+'"] > polygon');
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
let lastFrame='',reading=false,serial=0;
function render(){
 if(mapDrag?.active){renderAfterDrag=true;return}
 if(g?.cancelled){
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
 txOpen=$('audit')?.open??txOpen;
 root.innerHTML=screen==='home'?home():screen==='results'?resultsScreen():gameScreen();clocks();
 restoreMapScroll();
 if(screen==='game'&&g.cancellation&&!jury){
  (root.querySelector('aside')||root.querySelector('.card>div:last-child')||root).insertAdjacentHTML('beforeend',cancelControls());
  if(opened&&$('cancelBox'))$('cancelBox').open=true;
 }
}
function clearOrder(){
 orderKind=0;parts={};
}
function resetZoom(){
 zoomLevel=0;mapScroll={left:0,top:0};zoomAnchor=null;zoomTarget=null;
}
function clocks(){document.querySelectorAll('[data-clock]').forEach(x=>x.textContent=duration(Math.max(0,Date.now()-Number(x.dataset.clock))))}
function show(msg){$('toast').hidden=!msg;$('toast').textContent=msg;}
function recordFeedback(previous,fresh){
 const nowFrame=fresh.frames.at(-1),move=nowFrame?.move;
 if(!previous||fresh.complete||!move||!(move.kind>=1&&move.kind<=3)||previous.frames.at(-1)?.step===nowFrame.step)return;
 const success=Boolean(move.result&(move.kind===1?2:1));
 mapFeedback={step:nowFrame.step,target:move.target,success,until:Date.now()+2400,
   label:success?(move.kind===1?'Captured':'Order completed'):(move.result&1?'Attack repelled':'Order rejected')};
 clearTimeout(feedbackTimer);
 feedbackTimer=setTimeout(()=>{mapFeedback=null;render()},2400);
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
  recordFeedback(g,fresh);
  const justFinished=(fresh.finish||fresh.complete)&&!(g?.finish||g?.complete);
  if(orderKind&&(justFinished||fresh.seat!==g.seat||fresh.frames.at(-1)?.step!==g.frames.at(-1)?.step))clearOrder();
  if(justFinished)screen='results';
  g=fresh;names=g.names;m=boardFor(g.config);plan=seedPlan(m);batches=plan.length;
  if(draftOrder&&pickFrame()?.step!==draftOrder.step)draftOrder=null;
  if(force||!previous||last!==key){
   const fkey=g.seat+'-'+g.frames.length+'-'+g.canAct;
   if(lastFrame!==fkey){lastFrame=fkey;if(!focused)suggest()}
   last=key;render();
   if(justFinished)scrollTo(0,0);
  }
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
 draftOrder={step,kind,target:o.target,sources:o.parts.map(([i])=>i),parts:o.parts,amount:o.amount,started:Date.now()};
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
 if(k==='deposit'&&!jury)return task('Confirm deposit in MetaMask',deposit);
 if(k==='cancelMatch'&&g.cancellation&&!jury)return task('Confirm cancellation in MetaMask',signCancel);
 if(k==='logout'){forget();screen='home';lastFrame='';void refresh(true)}
 if(k==='act'&&acting()){
  const kind=Number(v);
  return task('Preparing order',async()=>{await act(kind);clearOrder()});
 }
 if(k==='home'){location.assign('/'+role);return}
 if(k==='game'){screen=k;scrollTo(0,0)}
 if(k==='results'&&g.complete){screen=k;scrollTo(0,0)}
 if(k==='zoom'){
  changeZoom(v);
  render();
  const control=root.querySelector('[data-k="zoom:'+v+'"]');
  if(control?.disabled)root.querySelector('[data-k="zoom:reset"]:enabled')?.focus({preventScroll:true});
  else control?.focus({preventScroll:true});
  return;
 }
 if(k==='map-overview'){focused=false;clearOrder();resetZoom()}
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
 if(k==='back'||k==='next')replay=Math.max(0,Math.min(g.frames.length-1,pickFrame().step+(k==='back'?-1:1)));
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
root.addEventListener('change',ev=>{if(ev.target.id==='pov'){as=+ev.target.value;render()}});
$('toast').onclick=()=>show('');
await refresh(true);
setInterval(refresh,2600);setInterval(clocks,1000);
