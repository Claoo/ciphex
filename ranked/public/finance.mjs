const scale=1_000_000;

export function seatFinances(economy,view,alive){
 const invested=economy.entry;
 if(!view)return {invested,position:null,profit:null,paid:null,withdrawable:null};
 const troops=Object.values(view.balances).reduce((total,amount)=>total+amount,0);
 const paid=view.paid??0;
 const position=alive?(view.reserve+troops)*economy.rate:0;
 const effectiveValue=position+paid;
 const profit=Math.round((effectiveValue-invested)*scale)/scale;
 const withdrawable=alive&&(view.types&7168)===7168?position:0;
 return {invested,position,profit,paid,withdrawable};
}

export function finalStandings(economy,frame,seatCount,settlement){
 const seats=Array.from({length:seatCount},(_,seat)=>{
  const view=frame.views?.[seat];
  const alive=Boolean(frame.alive&(1<<seat));
  const {invested,position,paid:earlier}=seatFinances(economy,view,alive);
  const award=settlement?.payouts?.[seat];
  const recovery=award?.protected??0;
  const prize=award?.prize??0;
  const stakeRefund=award?.stakeRefund??0;
  // The closing position and terminal recovery can represent the same troops.
  const total=position==null?null:Math.round((Math.max(position,recovery)+earlier+prize+stakeRefund)*scale)/scale;
  const profit=total==null?null:Math.round((total-invested)*scale)/scale;
  const paid=earlier==null?null:Math.round((earlier+(award?.paid??0))*scale)/scale;
  const status=seat===frame.winner?'Winner':view?.paid!=null?'Withdrew':alive?'Finished':'Eliminated';
  return {seat,invested,position,earlier,recovery,prize,stakeRefund,total,profit,paid,status,award};
 }).sort((a,b)=>(b.total??-1)-(a.total??-1)||a.seat-b.seat);
 let place=null,previous=null;
 return seats.map((seat,index)=>{
  if(seat.total!==previous)place=index+1;
  previous=seat.total;
  return {...seat,place:seat.total==null?null:place};
 });
}
