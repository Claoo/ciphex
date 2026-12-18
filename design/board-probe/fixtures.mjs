import {dirs} from '../../ranked/public/rules.mjs';
import {topology} from '../../ranked/public/presentation/geometry.mjs';
export const sector=topology([[0,0],...dirs]);
export const names=['NEXUS','VEGA','ASTER','TALOS','LYRA','CYGNUS','ORION'];
export function initialSnapshot(){
  return {context:'lab:sector:1',revision:0,owners:[1,0,0,0,1,1,1],uMask:3,
    order:{id:'fixture-attack',target:0,sources:[1,2,3],actor:0,phase:'draft'},result:null};
}
export function resolveFixture(snapshot,result){
  if(snapshot.order.phase!=='active')return snapshot;
  return {...snapshot,revision:snapshot.revision+1,
    owners:snapshot.owners.map((o,i)=>result==='success'&&i===0?0:o),
    order:{...snapshot.order,phase:'resolved'},result};
}
