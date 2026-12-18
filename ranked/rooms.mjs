import {randomBytes} from 'node:crypto';
import {layout} from './public/rules.mjs';
import {capitalOrder,economyFor,fundingFor,isOpening,openingReserve,playerFunded} from './public/openings.mjs';
import {ADAPTIVE,validateProfile} from './public/profiles.mjs';

export const random=()=>randomBytes(24).toString('base64url');
export const allowedRounds=[5,15,30,50];
export function check(value,why='Action not allowed'){if(!value)throw new Error(why)}
export function guestSeatsOf(config){
 if(!config)return [];
 if(typeof config.guestMask==='number'){
  const list=[];
  for(let i=0;i<config.humans;i++)if(config.guestMask&(1<<i))list.push(i);
  return list;
 }
 return config.guest?[0]:[];
}
export function settings({humans,npcs,rounds,visibility,funding='sponsor',guest=false,guests=0,rulesetId,mode}){
 check([humans,npcs].every(v=>Number.isInteger(v)&&v>=0));
 const n=humans+npcs;
 check(n>=2&&n<=8&&['public','private'].includes(visibility),'Invalid match settings');
 validateProfile({humans,npcs,rounds,version:9,rulesetId,mode});
 check(Number.isInteger(guests)&&guests>=0,'Invalid match settings');
 const guestCount=guests||(guest?1:0);
 const isGuest=Boolean(guest||guestCount>0);
 check(['sponsor','players','maker'].includes(funding)&&(funding!=='players'||humans>0&&!isGuest)&&(funding!=='maker'||humans>0),'Invalid funding mode');
 check(typeof guest==='boolean'&&(!isGuest||guestCount>=1&&guestCount<=humans&&funding!=='players'),'Guest links require one or more sponsored or maker-funded human seats.');
 let guestMask=0;
 for(let i=humans-guestCount;i<humans;i++)if(isGuest)guestMask|=(1<<i);
 return {humans,npcs,rounds,visibility,funding,...(rulesetId&&{rulesetId}),...(rulesetId===ADAPTIVE&&{mode}),...(isGuest&&{guest:true}),...(guestCount>1||isGuest&&humans>1?{guests:guestCount,guestMask}:{})};
}
export function lookup(c){
 const m=layout(c.humans+c.npcs);
 return {name:m.name,n:m.n,systems:m.cells.length,...economyFor(c),...fundingFor(c)};
}
export function createRoom(address,input,sponsor,opts={}){
 const terms=settings(input);
 const version=typeof opts==='number'?opts:(opts?.version??7);
 check(!terms.rulesetId||version===9,'Ruleset requires version 9');
 check(terms.rulesetId!==ADAPTIVE||opts?.rulesetId===ADAPTIVE,'Adaptive deployment is not enabled');
 const config={...terms,version,seed:randomBytes(4).readUInt32BE()},id='ranked-'+randomBytes(12).toString('hex');
 const guestList=guestSeatsOf(config);
 check(!guestList.length||sponsor,'The Sepolia sponsor is unavailable.');
 check(config.funding!=='maker'||address!==sponsor,'Play by Link requires a separate Game Maker wallet.');
 const seats=Array.from({length:config.humans},(_,i)=>{
  const seatGuest=guestList.includes(i);
  return {address:seatGuest?sponsor:(i===0?address:null),invite:null,code:random(),...(seatGuest&&{guest:true})};
 });
 return {id,maker:address,config,seats,revision:0,created:Date.now(),state:'waiting'};
}
export function present(room,address,code){
 const {id,maker,config,seats,revision,created,state}=room;
 const host=address===maker;
 const member=host||seats.some(s=>address&&s.address===address);
 const invitation=seats.findIndex(s=>!s.address&&(address&&s.invite===address||code&&code===s.code&&(!s.invite||s.invite===address)));
 if(state==='paying'&&host)return {id,config,revision,host,member,invitation:-1,openPublicSeats:0,checkout:room.checkout};
 if(state!=='waiting'||(!member&&config.visibility==='private'&&invitation<0))return null;
 const allGuests=config.humans>0&&guestSeatsOf(config).length===config.humans;
 const humanSeats=seats.map((s,i)=>({
    address:s.address,guest:Boolean(s.guest||config.guest&&!config.guestMask&&i===0),
    mine:allGuests?(host&&i===0):(!s.guest&&!!address&&s.address===address),
    reserved:!!s.invite,eligible:!member&&!s.address&&(!address||!seats.some(x=>x!==s&&x.invite===address))&&
     ((s.invite?s.invite===address:config.visibility==='public')||invitation===i),
    ...(host&&!s.address?{code:s.code,invite:s.invite}:{})
  }));
 const own=humanSeats.findIndex(s=>s.mine);
 const eligible=invitation>=0&&humanSeats[invitation].eligible?invitation:humanSeats.findIndex(s=>s.eligible);
 const order=capitalOrder(config);
 const positions=order.map((_,position)=>{
  const seat=order.indexOf(position),s=humanSeats[seat];
  const available=!s?.address&&!s?.reserved;
  return {seat,canMove:own>=0&&own!==seat&&available,joinSeat:
   s?.eligible?(invitation>=0&&seat!==invitation&&available?eligible:seat):available?eligible:-1};
 });
 const openPublicSeats=config.visibility==='public'?humanSeats.filter(s=>s.eligible&&!s.reserved).length:0;
 return {id,config,revision,created,host,invitation,member,openPublicSeats,ready:seats.every(s=>s.address),seats:humanSeats,positions,
  ...(host&&room.checkout?.error&&{checkoutError:room.checkout.error})};
}
function chooseCapital(room,seat,position){
 const order=capitalOrder(room.config).slice(),other=order.indexOf(position);
 [order[seat],order[other]]=[order[other],order[seat]];
 room.config.capitals=order;
}
export function update(room,actor,cmd){
 check(room.state==='waiting'&&room.revision===cmd.revision,'The lobby changed. Check the available seats.');
 const host=actor===room.maker;
 const seat=room.seats[cmd.seat];
 switch(cmd.op){
 case 'cancel':check(host);room.state='cancelled';break;
 case 'reserve':
  check(host&&seat&&Number.isInteger(cmd.seat)&&!seat.address);
  check(!cmd.address||!room.seats.some(x=>x!==seat&&(x.address===cmd.address||x.invite===cmd.address)),'Adresa are deja un loc.');
  seat.invite=cmd.address||null;seat.code=random();break;
 case 'join':
  check(Number.isInteger(cmd.seat)&&seat,'The seat is unavailable or the invitation expired.');
  if(cmd.position===undefined){
   check(present(room,actor,cmd.code)?.seats[cmd.seat]?.eligible,'The seat is unavailable or the invitation expired.');
  }else{
   check(Number.isInteger(cmd.position)&&present(room,actor,cmd.code)?.positions[cmd.position]?.joinSeat===cmd.seat,
    'That capital is unavailable or the invitation expired.');
   chooseCapital(room,cmd.seat,cmd.position);
  }
  seat.address=actor;seat.invite=null;seat.code=random();break;
 case 'position':{
  const allGuests=room.config.humans>0&&guestSeatsOf(room.config).length===room.config.humans;
  const own=allGuests&&host?0:room.seats.findIndex(s=>!s.guest&&s.address===actor);
  check(own>=0&&Number.isInteger(cmd.position)&&present(room,actor)?.positions[cmd.position]?.canMove,'That capital is unavailable.');
  chooseCapital(room,own,cmd.position);break;
 }
 case 'leave':
  check(!host&&seat?.address===actor);
  seat.address=null;seat.code=random();break;
 case 'start':
  check(host&&room.seats.every(s=>s.address),'Wait for all players to accept their seats.');
  room.state='started';break;
 default:throw Error('Unknown action');
 }
 room.revision++;
}
export function startMessage(r,wei,nonce){
 const {name,stake,territory,prize,fee,prizePool,perPlayer,sponsored}=lookup(r.config);
 const ownFunds=playerFunded(r.config);
 const guests=guestSeatsOf(r.config).length;
 const v9=r.config.version>=9;
 const ranked=r.config.version>=4
  ?['Ranked v'+r.config.version+(ownFunds?' / player-funded entry':r.config.version>=7&&r.config.funding==='maker'?(' / maker-funded'+(guests>1?' guests':guests===1?' guest':'')):' / sponsored payouts')+' / neutrals start with 0–2 troops',
    ...(v9?[
      'Win by decoding X and collecting physical Safe Retreat Code pieces U1–U3 (no K→U conversion).',
      'Link to Capital is required to reinforce or protect territory. Capital + Fleet Reserve defends your capital.',
    ]:r.config.version>=5?[
      'Win by decoding X and completing the Safe Retreat Code.',
      'A newly found duplicate XKey fragment fills one missing Safe Retreat Code piece.',
    ]:[]),
    'Per seat: '+territory+' position / '+prize+' prize / '+fee+' game fee in cZAMAMock',
    v9?'Prize pool: '+prizePool+' cZAMAMock. Winner Takes Full Prize Pool + Unclaimed/Neutral Loot.':
     'Prize pool: '+prizePool+' cZAMAMock. Human winner receives the full pool.',
    v9?'NPC win or no winner: no player prize refunds; remaining pool returns to the sponsor.':
     (ownFunds?'NPC win or no winner: each human gets their own prize contribution back.':'NPC win or no winner: prize contributions return to the sponsor.'),
    guests?(guests>1?(guests+' browser guests via '+(r.config.visibility==='public'?'the public Open Games board. ':'private links. ')+(r.config.humans>guests?'Guest payouts go to the sponsor; wallet players receive their own payouts.':'All payouts go to the sponsor.')):(r.config.visibility==='public'?'One browser guest via the public Open Games board. ':'One browser guest via a private link. ')+(r.config.humans>1?'Guest payouts go to the sponsor; wallet players receive their own payouts.':'All payouts go to the sponsor.')):
     ((r.config.version===5||r.config.version>=7)?'Safe Retreat Code recovery':'U-protected value')+' and prizes for humans go to the registered MetaMask wallets.',
    'Confirmed payout amounts appear in the final match results.',
    r.config.funding==='maker'?('The Game Maker funds all seats.'+(guests>1?' Guests pay nothing.':guests===1?' The guest pays nothing.':'')):
     ownFunds?'Each human funds '+perPlayer+' cZAMAMock from their wallet. Deposits close one hour after the arena is created.':'The sponsor funds all seats. Personal deposits: 0.',
    ...(ownFunds?['Before play, cancelled entries are refunded. After start, refunds use the available balance, minus prior withdrawals.']:[]),
    'The gas estimate includes any required shared deployments. Ongoing matches use the sponsor’s available SepETH balance, not a fixed match cap.']
  :isOpening(r.config)?[(r.config.version===3?'Ranked v3 / neutrals start with 0–2 troops':'Ranked v2 / guaranteed opening')+' / reserve '+openingReserve(r.config.rounds),
    'If required, the gas estimate includes deployment of six shared contracts. Ongoing matches use the sponsor’s available SepETH balance.']:[];
 const {homes,labels}=layout(r.config.humans+r.config.npcs);
 const capitals=capitalOrder(r.config).slice(0,r.config.humans).map(i=>labels[homes[i]]);
 return ['cipheX Ranked · Sepolia 11155111','Start '+name+' / '+r.id,
  ...(r.config.rulesetId?[`Ruleset ${r.config.rulesetId} / deployment ${r.config.deploymentId??'unassigned'} / topology ${r.config.topologyHash??'unassigned'}`]:[]),
  ...ranked,...(isOpening(r.config)?['Map seed '+r.config.seed+' / starting seat selected at creation']:[]),
  'Players: '+r.seats.map((s,i)=>s.address+' → '+capitals[i]).join(', '),'NPC: '+r.config.npcs+' / Rounds: '+r.config.rounds,
  r.config.funding==='maker'?'Game Maker: '+stake+(r.config.creditChoice?' cZAMAMock from existing credits or the same amount in ZAMAMock':' ZAMAMock')+' for the arena and '+wei+' wei in prepaid test gas. Unused prepayment and arena payouts stay with the Game Treasury.':
   'Sponsor: '+(ownFunds?sponsored:stake)+' cZAMAMock / estimated '+wei+' wei in test gas; actual gas is paid from the available sponsor balance',
  'Revision '+r.revision+' / '+nonce].join('\n');
}
