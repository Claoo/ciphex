import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
export const RULESET='ranked-v9-adaptive-1';
export const NAMES=['RankEntry','TopologyCatalog','RankBoardV9Adaptive','RankSecretsV9','SettlementV9Adaptive','RankCombatV9Adaptive','RankAwardsV9Adaptive','RankArenaV9Adaptive','GameFactoryV8','MatchCheckoutV8'];
export const EXTRA=['GameAccount','NpcController'];
export const sha=value=>createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
export function address(value){assert(/^0x[0-9a-f]{40}$/i.test(value)&&!/^0x0{40}$/i.test(value),'Invalid address');return value.toLowerCase();}
export function immutableValues(name,config,addresses,createAddress){
 if(name==='RankArenaV9Adaptive')return {keeper:config.keeper,token:config.token};
 if(name==='MatchCheckoutV8')return {keeper:config.keeper,backing:config.backing,wrapper:config.token};
 if(name==='GameFactoryV8')return {keeper:config.keeper,model:addresses.RankArenaV9Adaptive,human:createAddress(addresses.GameFactoryV8,1),bot:createAddress(addresses.GameFactoryV8,2)};
 return {};
}
export function runtime(artifact,addresses,values={}){
 let code=artifact.deployedBytecode.slice(2).toLowerCase();const occupied=new Set();
 function patch(start,length,hex){assert(Number.isInteger(start)&&start>=0&&hex.length===length*2&&(start+length)*2<=code.length,'Invalid relocation');for(let i=start;i<start+length;i++){assert(!occupied.has(i),'Overlapping relocation');occupied.add(i);}code=code.slice(0,start*2)+hex+code.slice((start+length)*2);}
 for(const names of Object.values(artifact.deployedLinkReferences??{}))for(const [name,refs]of Object.entries(names))for(const ref of refs){assert(ref.length===20);patch(ref.start,20,address(addresses[name]).slice(2));}
 for(const ref of artifact.immutableReferences){const value=artifact.kind==='library'&&ref.name==='library_deploy_address'?addresses[artifact.contractName]:values[ref.name];assert(ref.length===32&&value,'Unknown immutable');patch(ref.start,32,address(value).slice(2).padStart(64,'0'));}
 assert(code.length&&code.length%2===0&&/^[0-9a-f]+$/.test(code),'Unlinked runtime');return '0x'+code;
}

export function validateBundle(bundle){
 assert(bundle?.schema===1&&bundle.kind==='adaptive-release-artifacts','Invalid artifact bundle');
 assert(bundle.bundleHash===sha(bundle.artifacts),'Artifact bundle hash differs');
 assert(Object.keys(bundle.artifacts).sort().join() === [...NAMES,...EXTRA].sort().join(),'Artifact inventory differs');
 for(const name of [...NAMES,...EXTRA])assert(bundle.artifacts[name].contractName===name,'Artifact name differs');
 return bundle.artifacts;
}
export async function verifyPackagedDeployment(manifest,{bundle,getCode,hash,createAddress}){
 const artifacts=validateBundle(bundle);assert(manifest.chainId===11155111&&manifest.rulesetId===RULESET,'Adaptive Sepolia manifest required');
 assert(manifest.bundleHash===bundle.bundleHash,'Manifest artifact provenance differs');
 if(!hash||!createAddress){const ethers=await import('ethers');hash??=ethers.keccak256;createAddress??=((from,nonce)=>ethers.getCreateAddress({from,nonce}));}
 const addresses={...manifest.libraries,RankArenaV9Adaptive:manifest.model,GameFactoryV8:manifest.factory,MatchCheckoutV8:manifest.checkout};
 const aliases={RankArenaV9Adaptive:'model',GameFactoryV8:'factory',MatchCheckoutV8:'checkout'};
 const verified={};
 for(const name of NAMES){
  const at=address(addresses[name]),actual=(await getCode(at)).toLowerCase();
  const expected=runtime(artifacts[name],addresses,immutableValues(name,manifest,addresses,createAddress));
  assert(actual===expected,'Packaged runtime differs: '+name);
  const codeHash=hash(actual);assert(codeHash.toLowerCase()===manifest.codeHashes[aliases[name]??name]?.toLowerCase(),'Manifest code hash differs: '+name);verified[name]=codeHash;
 }
 for(const [name,nonce]of [['GameAccount',1],['NpcController',2]]){
  const at=createAddress(manifest.factory,nonce),actual=(await getCode(at)).toLowerCase();
  assert(actual===runtime(artifacts[name],addresses),'Factory child runtime differs: '+name);verified[name]=hash(actual);
 }
 return {verified:true,bundleHash:bundle.bundleHash,codeHashes:verified};
}
