import {linkedSystems} from './rules.mjs';
import {boardFor} from './openings.mjs';

const scale=1_000_000;

export function seatFinances(economy,view,alive,opts={}){
 const invested=economy.entry;
 const linkedMode=Boolean(opts?.board?.linkedSupply);
 if(!view){
  return linkedMode
   ?{invested,position:null,protectedPosition:null,profit:null,paid:null,withdrawable:null}
   :{invested,position:null,profit:null,paid:null,withdrawable:null};
 }
 const allAttack=Object.values(view.balances).reduce((total,amount)=>total+amount,0);
 const paid=view.paid??0;
 const position=alive?(view.reserve+allAttack)*economy.rate:0;
 let protectedPosition=position;
 if(linkedMode&&(opts.linked||(opts.owners&&opts.seat!==undefined))){
  const linked=opts.linked??linkedSystems(opts.board,opts.owners,opts.seat);
  const linkedAttack=Object.entries(view.balances).reduce((sum,[i,amt])=>sum+(linked.has(Number(i))?amt:0),0);
  protectedPosition=alive?(view.reserve+linkedAttack)*economy.rate:0;
 }
 const effectiveValue=position+paid;
 const profit=Math.round((effectiveValue-invested)*scale)/scale;
 const withdrawable=alive&&(view.types&7168)===7168?(linkedMode?protectedPosition:position):0;
 return linkedMode
  ?{invested,position,protectedPosition,profit,paid,withdrawable}
  :{invested,position,profit,paid,withdrawable};
}

export function finalStandings(economy,frame,seatCount,settlement,config){
 const isV9=Boolean(config?.version>=9||settlement?.payouts?.some(p=>p?.loot!=null));
 let board=config?.board??(config?.linkedSupply?config:null);
 if(!board&&isV9&&Number.isInteger(config?.seed)&&Number.isInteger(config?.humans)&&Number.isInteger(config?.npcs)){
  board=boardFor(config);
 }
 const seats=Array.from({length:seatCount},(_,seat)=>{
  const view=frame.views?.[seat];
  const alive=Boolean(frame.alive&(1<<seat));
  const finOpts=board&&frame?.owners?{board,owners:frame.owners,seat}:(isV9?{board:{linkedSupply:true}}:undefined);
  const fin=seatFinances(economy,view,alive,finOpts);
  const {invested,position,paid:earlier}=fin;
  const award=settlement?.payouts?.[seat];
  const recovery=award?.protected??0;
  const prize=award?.prize??0;
  const status=seat===frame.winner?'Winner':view?.paid!=null?'Withdrew':alive?'Finished':'Eliminated';
  if(isV9){
   const loot=award?.loot??0;
   const stakeRefund=0;
   const hasU=Boolean(view&&(view.types&7168)===7168);
   const protectedPos=fin.protectedPosition??position;
   const protectedVal=protectedPos==null?null:(settlement?(alive&&hasU?protectedPos:0):protectedPos);
   const total=position==null?null:(
    settlement
     ?(award
      ?Math.round((earlier+(award.paid??(recovery+prize+loot)))*scale)/scale
      :Math.round((protectedVal+earlier+recovery+prize+loot)*scale)/scale)
     :Math.round((Math.max(protectedVal,recovery)+earlier+prize+loot+stakeRefund)*scale)/scale
   );
   const profit=total==null?null:Math.round((total-invested)*scale)/scale;
   const paid=earlier==null?null:Math.round((earlier+(award?.paid??0))*scale)/scale;
   return {seat,invested,position,protectedPosition:protectedPos,earlier,recovery,prize,loot,stakeRefund,total,profit,paid,status,award};
  }
  const stakeRefund=award?.stakeRefund??0;
  // The closing position and terminal recovery can represent the same troops.
  const total=position==null?null:Math.round((Math.max(position,recovery)+earlier+prize+stakeRefund)*scale)/scale;
  const profit=total==null?null:Math.round((total-invested)*scale)/scale;
  const paid=earlier==null?null:Math.round((earlier+(award?.paid??0))*scale)/scale;
  return {seat,invested,position,earlier,recovery,prize,stakeRefund,total,profit,paid,status,award};
 }).sort((a,b)=>(b.total??-1)-(a.total??-1)||a.seat-b.seat);
 let place=null,previous=null;
 return seats.map((seat,index)=>{
  if(seat.total!==previous)place=index+1;
  previous=seat.total;
  return {...seat,place:seat.total==null?null:place};
 });
}
