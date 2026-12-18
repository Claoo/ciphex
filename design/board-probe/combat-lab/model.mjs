import {sector} from '../fixtures.mjs';
import {deriveScene} from '../../../ranked/public/presentation/geometry.mjs';
import {validate,defence} from '../../../ranked/public/rules.mjs';
export const roles=['attacker','defender','observer'];
export const resolveAt=7,duration=11;
export const sourceBalances=[8,7,9,6,8,7],defaultParts=[4,3,5,2,4,3];
export function fixture(sourceCount=3,amounts=defaultParts,requestedResult='win'){
 if(!Number.isInteger(sourceCount)||sourceCount<1||sourceCount>6)throw Error('Invalid source count');
 const owners=[1,...Array.from({length:6},(_,i)=>i<sourceCount?0:1)],balances=[0,...sourceBalances];
 const parts=Array.from({length:sourceCount},(_,i)=>[i+1,amounts[i]??0]).filter(([,n])=>n>0);
 const total=parts.reduce((s,[,n])=>s+n,0),d=defence(sector,owners,0);
 // Ordinary non-capital target: no hangar reserve bonus. Test garrison chosen
 // to demonstrate the requested outcome when possible; strict > is the real rule.
 const defenderAttack=requestedResult==='win'?Math.max(1,total-d-2):Math.max(1,total-d);
 balances[0]=defenderAttack;
 let order={kind:1,target:0,parts,amount:total},error='';
 try{order=validate({...sector,n:2},owners,0,{balances},order);}catch(e){error=parts.length?'Contribuție invalidă. Păstrează cel puțin 1 în fiecare sursă.':'Selectează cel puțin o contribuție.';}
 return {owners,balances,eligible:Array.from({length:sourceCount},(_,i)=>i+1),
  order:{...order,actor:0,sources:order.parts.map(([id])=>id)},defenderAttack,error,
  result:!error&&total>defenderAttack+d?'win':'loss'};
}
export function lockOrder(input){if(input.error)throw Error(input.error);return structuredClone(input);}
// After submission, directions and symbolic combat are common to every role.
// Only private numeric payloads differ. A draft belongs solely to its author.
export function viewFor(input,role,stage='draft'){
 if(!roles.includes(role)||!['draft','pending','resolved'].includes(stage))throw Error('Invalid view');
 const resolved=stage==='resolved',win=resolved&&input.result==='win';
 const owners=input.owners.map((o,i)=>win&&i===input.order.target?input.order.actor:o);
 const scene=deriveScene(sector,{owners});
 const command=stage!=='draft'||role==='attacker'?{actor:0,target:0,sources:[...input.order.sources]}:null;
 return {role,stage,scene,target:0,actor:0,defender:input.owners[0],resolved,result:resolved?input.result:null,command,
  numbers:role==='attacker'?{total:input.order.amount,parts:input.order.parts.map(p=>[...p])}:role==='defender'?{defenderAttack:input.defenderAttack}:null,
  previousScene:win?deriveScene(sector,{owners:input.owners}):null};
}
export function phaseAt(t,stage){return stage==='draft'?'Înainte de confirmare':stage==='pending'?(t<3?'Flote în apropiere':'Calcul în curs'):t<9?'Rezultat public':'Stabilizat';}
export function resultText(view){
 if(view.stage==='draft')return view.role==='attacker'?'Previzualizare privată · ordin netrimis':'Ordinul nu este încă public';
 if(!view.resolved)return 'Calcul în curs · proprietarul nu este încă stabilit';
 if(view.role==='attacker')return view.result==='win'?'Ai cucerit sistemul':'Atacul tău a fost respins';
 if(view.role==='defender')return view.result==='win'?'Ai pierdut sistemul':'Ai apărat sistemul';
 return view.result==='win'?'Sistemul are un nou proprietar':'Proprietarul sistemului rămâne același';
}
