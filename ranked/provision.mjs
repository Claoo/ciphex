// The first signed match of a version sponsors its linked implementation and factory.
// Persist each address after the receipt. Replay a journaled step without resending.
import {strict as assert} from 'node:assert';
export const steps=['RankBoard','RankSecrets','Settlement','RankCombat','RankArenaV3','GameFactory'];
export const prizeSteps=['RankAwards','RankArenaV4','GameFactory'];
export const reusedLibraries=['RankBoard','RankSecrets','Settlement','RankCombat'];
export const retreatReuse=['RankBoard','Settlement','RankAwards'];
const retreatSteps=['RankBoard','RankSecrets','Settlement','RankCombat','RankAwards','RankArenaV5','GameFactory'];
export const fundedReuse=['RankBoard','RankSecrets','RankCombat'];
const fundedSteps=['RankBoard','RankSecrets','Settlement','RankCombat','RankAwards','RankEntry','RankArenaV6','GameFactory'];
export const deploymentSteps=version=>version===6?fundedSteps:version===5?retreatSteps:version===4?[...reusedLibraries,...prizeSteps]:steps;
export const arenaModel=version=>version>=3?'RankArenaV'+version:version===2?'RankArenaOpen':'RankArena';
export function deploymentArgs(name,addresses,payer,wrap,version=3){
 assert(deploymentSteps(version).includes(name));
 const model=arenaModel(version);
 if(name===model)return [payer,wrap];
 if(name==='GameFactory')return [addresses[model]];
 return [];
}
export async function provision(id,read,write,deploy,{version=3,base={}}={}){
 let state=await read();
 if(!state){
  state={owner:id,addresses:{...base}};
  await write(state);
 }
 const {owner,addresses}=state;
 for(const name of deploymentSteps(version)){
  if(addresses[name])continue;
  if(owner!==id)throw Error('Waiting for the first signed Ranked v'+version+' deployment');
  addresses[name]=await deploy(name,addresses);
  assert(/^0x[0-9a-f]{40}$/i.test(addresses[name]));
  await write(state);
 }
 return addresses;
}
