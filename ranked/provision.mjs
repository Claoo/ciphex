// The first signed match of a version sponsors its linked implementation and factory.
// Persist each address after the receipt. Replay a journaled step without resending.
import {strict as assert} from 'node:assert';
import {ADAPTIVE,validateProfile} from './public/profiles.mjs';
export const steps=['RankBoard','RankSecrets','Settlement','RankCombat','RankArenaV3','GameFactory'];
export const prizeSteps=['RankAwards','RankArenaV4','GameFactory'];
export const reusedLibraries=['RankBoard','RankSecrets','Settlement','RankCombat'];
export const retreatReuse=['RankBoard','Settlement','RankAwards'];
const retreatSteps=['RankBoard','RankSecrets','Settlement','RankCombat','RankAwards','RankArenaV5','GameFactory'];
export const fundedReuse=['RankBoard','RankSecrets','RankCombat'];
const fundedSteps=['RankBoard','RankSecrets','Settlement','RankCombat','RankAwards','RankEntry','RankArenaV6','GameFactory'];
export const unifiedReuse=['RankBoard','RankSecrets','Settlement','RankCombat','RankAwards','RankEntry'];
const unifiedSteps=[...unifiedReuse,'RankArenaV7','GameFactory'];
export const v9Reuse=['RankEntry'];
export const v9Steps=['RankBoardV9','RankSecretsV9','SettlementV9','RankCombatV9','RankAwardsV9',...v9Reuse,'RankArenaV9','GameFactoryV9'];
export const adaptiveSteps=['TopologyCatalog','RankBoardV9Adaptive','RankSecretsV9','SettlementV9Adaptive','RankCombatV9Adaptive','RankAwardsV9Adaptive','RankEntry','RankArenaV9Adaptive','GameFactoryV9'];
// Both estimation and dispatch must encode exactly the mode in the signed room.
 export function creationCall(config,id,users,readers,observer,board){
 const args=[id,users,readers,observer,Uint8Array.from(board.cells.flat(),v=>v+32),Uint8Array.from(board.homes),config.rounds];
 if(config.version!==7)return {method:'create',args};
 const mode=new Map([['sponsor',1],['players',2],['maker',3]]).get(config.funding);
 assert(mode&&users.length===config.humans&&readers.length===config.humans+config.npcs,'Invalid v7 seats or funding');
 assert(mode!==2||users.length>0,'Missing player deposits');
 assert(mode!==3||config.guest&&users.length===1,'Maker funding requires one guest');
 return {method:'createV7',args:[...args,mode],mode};
}
export function creationCallV8(config,id,users,guestMask,readers,observer,board){
 if(config.rulesetId===ADAPTIVE)validateProfile(config);
 const args=[id,users,guestMask,readers,observer,Uint8Array.from(board.cells.flat(),v=>v+32),Uint8Array.from(board.homes),config.rounds];
 const mode=new Map([['sponsor',1],['players',2],['maker',3]]).get(config.funding);
 assert(mode&&users.length===config.humans&&readers.length===config.humans+config.npcs,'Invalid v8 seats or funding');
 assert(mode!==2||(users.length>0&&guestMask===0),'Player-funded requires wallet seats');
 assert(mode!==3||users.length>0,'Maker funding requires human or guest seats');
 return {method:'createV8',args:[...args,mode],mode};
}
export const deploymentSteps=(version,rulesetId)=>rulesetId===ADAPTIVE?adaptiveSteps:version===9?v9Steps:version===7?unifiedSteps:version===6?fundedSteps:version===5?retreatSteps:version===4?[...reusedLibraries,...prizeSteps]:steps;
export const arenaModel=(version,rulesetId)=>rulesetId===ADAPTIVE?'RankArenaV9Adaptive':version>=3?(version===8?'RankArenaV7':'RankArenaV'+version):version===2?'RankArenaOpen':'RankArena';
export function deploymentArgs(name,addresses,payer,wrap,version=3,rulesetId){
 assert(deploymentSteps(version,rulesetId).includes(name));
 const model=arenaModel(version,rulesetId);
 if(name===model)return [payer,wrap];
 if(name==='GameFactory'||name==='GameFactoryV8'||name==='GameFactoryV9')return [addresses[model]];
 return [];
}
export async function provision(id,read,write,deploy,{version=3,base={},rulesetId}={}){
 let state=await read();
 if(!state){
  state={owner:id,addresses:{...base},...(rulesetId&&{rulesetId})};
  await write(state);
 }
 const {owner,addresses}=state;
 assert.equal(state.rulesetId,rulesetId,'Deployment ruleset differs');
 for(const name of deploymentSteps(version,rulesetId)){
  if(addresses[name])continue;
  if(owner!==id)throw Error('Waiting for the first signed Ranked v'+version+' deployment');
  addresses[name]=await deploy(name,addresses);
  assert(/^0x[0-9a-f]{40}$/i.test(addresses[name]));
  await write(state);
 }
 return addresses;
}
