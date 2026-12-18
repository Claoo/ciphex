import assert from 'node:assert/strict';
import {ADAPTIVE,ruleset,validateProfile,reserveFor} from './public/profiles.mjs';
import {createRoom} from './rooms.mjs';
import {topologyCatalog} from './public/topology-catalog.mjs';
import {backendCatalog} from './backend-catalog.mjs';
const address=a=>typeof a==='string'&&/^0x[0-9a-f]{40}$/i.test(a)&&!/^0x0{40}$/i.test(a);
export const adaptiveLibraries=Object.freeze(['TopologyCatalog','RankBoardV9Adaptive','RankSecretsV9','SettlementV9Adaptive','RankCombatV9Adaptive','RankAwardsV9Adaptive','RankEntry']);
export function deploymentSelection(env){
 const production=env.CIPHEX_ADAPTIVE_MANIFEST,local=env.CIPHEX_LOCAL_ADAPTIVE_MANIFEST;
 assert(!(production&&local),'Choose one adaptive registry');
 if(!production&&!local){assert(!env.CIPHEX_ADAPTIVE_DEPLOYMENT,'Adaptive deployment has no registry');return null;}
 if(production)assert(env.CIPHEX_ADAPTIVE_DEPLOYMENT,'Select an explicit adaptive deployment');
 return {path:production||local,id:env.CIPHEX_ADAPTIVE_DEPLOYMENT||null,localOnly:!production};
}
export function selectDeployment(deployments,selection){
 assert(deployments.length>0,'Adaptive registry is empty');
 assert.equal(new Set(deployments.map(d=>d.deploymentId)).size,deployments.length,'Duplicate deployment id');
 assert(deployments.every(d=>d.verified),'Unverified adaptive registry');
 if(selection.localOnly)assert(deployments.every(d=>d.chainId===31337),'Local adaptive registry requires chain 31337');
 const current=selection.id?deployments.find(d=>d.deploymentId===selection.id):deployments.at(-1);
 assert(current,'Selected adaptive deployment is unavailable');return current;
}
export function validateDeployment(manifest,chainId){
 assert(manifest?.schema===1&&manifest.rulesetId===ADAPTIVE,'Invalid adaptive manifest');
 assert(manifest.chainId===chainId&&[31337,11155111].includes(chainId),'Adaptive deployment chain differs or is unsupported');
 assert(typeof manifest.deploymentId==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(manifest.deploymentId),'Invalid deployment id');
 assert.equal(manifest.topologyHash,topologyCatalog.hash,'Topology catalog differs');
 for(const key of ['factory','model','keeper','token','backing','checkout'])assert(address(manifest[key]),'Missing '+key);
 for(const key of ['factory','model','checkout'])assert(/^0x[0-9a-f]{64}$/i.test(manifest.codeHashes?.[key]),'Missing code hash');
 if(chainId===11155111)assert(/^[0-9a-f]{64}$/i.test(manifest.bundleHash),'Missing artifact bundle hash');
 if(chainId===11155111)for(const key of adaptiveLibraries){
  assert(address(manifest.libraries?.[key]),'Missing adaptive library '+key);
  assert(/^0x[0-9a-f]{64}$/i.test(manifest.codeHashes?.[key]),'Missing library code hash '+key);
 }
 return structuredClone(manifest);
}
export async function verifyDeployment(manifest,io){
 const value=validateDeployment(manifest,await io.chainId());
 const [factory,model,checkout]=await Promise.all([io.factory(value.factory),io.model(value.model),io.checkout(value.checkout)]);
 const same=(a,b)=>a.toLowerCase()===b.toLowerCase();
 assert(same(factory.model,value.model)&&same(factory.keeper,value.keeper),'Factory identity differs');
 assert(model.rulesetId===ADAPTIVE&&same(model.keeper,value.keeper)&&same(model.token,value.token),'Model identity differs');
 assert(same(checkout.keeper,value.keeper)&&same(checkout.backing,value.backing)&&same(checkout.wrapper,value.token),'Checkout identity differs');
 for(const key of ['factory','model','checkout'])assert.equal((await io.codeHash(value[key])).toLowerCase(),value.codeHashes[key].toLowerCase(),'Deployed code differs');
 if(value.chainId===11155111){
  for(const key of adaptiveLibraries)assert.equal((await io.codeHash(value.libraries[key])).toLowerCase(),value.codeHashes[key].toLowerCase(),'Deployed library code differs: '+key);
  assert(typeof io.verifyArtifacts==='function','Sepolia requires packaged artifact verification');
  await io.verifyArtifacts(value);
  assert(typeof io.initialReserveFor==='function','Sepolia requires on-chain profile verification');
  for(const p of backendCatalog.profiles)assert.equal(Number(await io.initialReserveFor(value.model,p.seats,p.rounds)),p.reserve,'On-chain adaptive reserve differs');
 }
 return Object.freeze({...value,verified:true});
}
export function createDeploymentRoom(actor,input,sponsor,version,current){
 if(current)assert(input?.rulesetId===ADAPTIVE,'This server requires the adaptive ruleset for new lobbies. Refresh the application.');
 const adaptive=input?.rulesetId===ADAPTIVE;
 assert(!adaptive||current?.verified,'Adaptive deployment is not enabled');
 const room=createRoom(actor,input,sponsor,{version:adaptive?9:version,...(adaptive&&{rulesetId:ADAPTIVE})});
 if(adaptive)room.config=pinDeployment(room.config,current);
 return room;
}
export function publicDeployment(deployment){
 if(!deployment)return null;
 assert(deployment.verified,'Unverified adaptive deployment');
 const {deploymentId,chainId,rulesetId,topologyHash,factory,model,checkout,codeHashes,bundleHash}=deployment;
 return {deploymentId,chainId,rulesetId,topologyHash,factory,model,checkout,codeHashes,bundleHash,cdtd:backendCatalog.cdtd,anchors:backendCatalog.anchors,
  capabilities:{adaptiveRounds:true,adaptiveReserves:true,pinnedTopology:true,verifiedRuntime:true},
  profiles:backendCatalog.profiles.map(p=>({...p,reserve:reserveFor({version:9,rulesetId,humans:p.seats,npcs:0,rounds:p.rounds})}))};
}
export function pinDeployment(config,deployment){
 validateProfile(config);
 assert(ruleset(config)===ADAPTIVE&&deployment?.verified===true,'Unverified adaptive deployment');
 const t=topologyCatalog.topologies.find(t=>t.n===config.humans+config.npcs);
 assert(backendCatalog.topologyHash===topologyCatalog.hash&&backendCatalog.anchors[t.id],'Unbound catalog topology');
 assert(backendCatalog.profiles.some(p=>p.seats===t.n&&p.rounds===config.rounds&&p.rulesetId===ADAPTIVE),'Profile absent from business catalog');
 return {...config,deploymentId:deployment.deploymentId,topologyId:t.id,topologyRevision:t.revision,topologyHash:t.hash};
}
export function resolveDeployment(config,deployments){
 if(ruleset(config)!==ADAPTIVE)return null;
 const d=deployments.find(d=>d.deploymentId===config.deploymentId&&d.verified);
 assert(d,'Historical adaptive deployment is unavailable');
 const pinned=pinDeployment(config,d);
 for(const key of ['topologyId','topologyRevision','topologyHash'])assert.equal(config[key],pinned[key],'Pinned topology differs');
 return d;
}
