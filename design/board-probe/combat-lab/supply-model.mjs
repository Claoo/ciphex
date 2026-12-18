import {sector} from '../fixtures.mjs';
import {deriveScene} from '../../../ranked/public/presentation/geometry.mjs';
import {validate} from '../../../ranked/public/rules.mjs';
export const systemCap=10;
// Seven-cell excerpt; capital is the neighboring source F1.
export const supplyMap={...sector,n:2,homes:[1],linkedSupply:true};
export function supplyFixture({kind=2,count=6,targetBalance=4,amounts=[1,1,1,1,1,1],reserveAmount=4,reserve=18}={}){
 if(![2,3].includes(kind)||!Number.isInteger(count)||count<1||count>6||!Number.isInteger(targetBalance)||targetBalance<1||targetBalance>10)throw Error('Invalid fixture');
 const owners=[0,...Array.from({length:6},(_,i)=>i<count?0:1)],balances=[targetBalance,5,4,6,3,7,5];
 const eligible=Array.from({length:count},(_,i)=>i+1),parts=kind===2?eligible.map((id,i)=>[id,amounts[i]??0]).filter(([,n])=>n!==0):[[255,reserveAmount]];
 let order={kind,target:0,parts,amount:parts.reduce((sum,[,n])=>sum+n,0)},error='';
 try{order=validate(supplyMap,owners,0,{balances,reserve},order);}catch(e){
  error=order.amount+targetBalance>systemCap?'Capacitate depășită: existent + toate contribuțiile trebuie să fie cel mult 10.':kind===3?'Reinforcement invalid: verifică rezerva, cantitatea și legătura cu capitala.':'Transfer invalid: cantități întregi pozitive, minimum 1 rămas în fiecare sursă.';
 }
 return {owners,balances,reserve,eligible,order,error};
}
export function lockSupply(input){if(input.error)throw Error(input.error);return structuredClone(input);}
export function supplyView(input,role,stage='draft'){
 if(!['owner','other'].includes(role)||!['draft','pending','resolved'].includes(stage))throw Error('Invalid view');
 const own=role==='owner',visible=own||stage!=='draft',o=input.order;
 const before=input.balances[0],after=before+o.amount;
 return {role,stage,actor:0,target:0,defender:0,scene:deriveScene(sector,{owners:input.owners}),previousScene:null,result:null,
  command:visible?{kind:o.kind,sources:o.parts.map(([id])=>id),target:0}:null,
  numbers:own?{parts:o.parts.map(p=>[...p]),total:o.amount,before,after,balance:stage==='resolved'?after:before,reserve:input.reserve,reserveAfter:input.reserve-(o.kind===3?o.amount:0),sources:input.eligible.map(id=>({id,before:input.balances[id],after:input.balances[id]-(o.parts.find(([src])=>src===id)?.[1]??0)}))}:null};
}
