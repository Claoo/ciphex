import {capitalMap,target,capitalScene} from './capital-layout.mjs';
import {deriveScene} from '../../../ranked/public/presentation/geometry.mjs';
import {validate,defence} from '../../../ranked/public/rules.mjs';
export const adjacent=capitalMap.links[target].filter(id=>id>=0);
const map={...capitalMap,n:3,linkedSupply:true};
export function hangarFixture(kind='reinforce',{amount=4,reserve=18,garrison=6}={}){
 if(!['reinforce','defend'].includes(kind))throw Error('Invalid scenario');
 if(!Number.isInteger(reserve)||reserve<0||!Number.isInteger(garrison)||garrison<1)throw Error('Invalid strength');
 const owners=[...capitalScene.snapshot.owners],balances=Array(map.cells.length).fill(5);balances[target]=garrison;
 let order,error='';
 if(kind==='reinforce'){
  const dst=adjacent[0];owners[dst]=0;balances[dst]=4;order={kind:3,target:dst,parts:[[255,amount]],amount};
  try{order=validate(map,owners,0,{balances,reserve},order);}catch{error='Cantitate invalidă: maximum 6 pentru destinația 4/10, fără depășirea rezervei.';}
 }else{
  adjacent.forEach(id=>{owners[id]=1;balances[id]=9;});
  order=validate(map,owners,1,{balances,reserve:0},{kind:1,target,parts:adjacent.map((id,i)=>[id,i===0?7:6])});
 }
 const d=defence(map,owners,target),actor=kind==='reinforce'?0:1;
 return {kind,owners,balances,reserve,garrison,defence:d,actor,order,error,result:kind==='reinforce'?'success':order.amount>garrison+reserve+d?'win':'loss'};
}
export function lockHangar(input){if(input.error)throw Error(input.error);return structuredClone(input);}
export function hangarView(input,role,stage='draft'){
 if(!['owner','attacker','observer'].includes(role)||!['draft','pending','resolved'].includes(stage))throw Error('Invalid view');
 const reinforce=input.kind==='reinforce',author=reinforce?role==='owner':role==='attacker',o=input.order;
 // This demo resolves only reinforcement or successful capital defence.
 // A hypothetical capture needs absorption/elimination events from the live game.
 if(stage==='resolved'&&!reinforce&&input.result==='win')throw Error('Capital capture is outside this demonstration');
 let numbers=null;
 if(role==='owner')numbers=reinforce?{amount:o.amount,before:input.balances[o.target],after:input.balances[o.target]+o.amount,reserve:input.reserve,reserveAfter:input.reserve-o.amount,garrison:input.garrison}: {defenderAttack:input.garrison+(stage==='resolved'?1:0),initialGarrison:input.garrison,reserve:input.reserve,totalDefence:input.garrison+input.reserve+input.defence};
 if(!reinforce&&role==='attacker')numbers={total:o.amount,parts:o.parts.map(p=>[...p])};
 return {operation:input.kind,role:reinforce?'observer':role==='owner'?'defender':role,perspective:role,stage,actor:input.actor,defender:0,target:o.target,capital:target,scene:deriveScene(capitalMap,{owners:input.owners}),previousScene:null,
  command:stage!=='draft'||author?{kind:o.kind,sources:o.parts.map(([id])=>id),target:o.target}:null,numbers,result:stage==='resolved'?input.result:null};
}
