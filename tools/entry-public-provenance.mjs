import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const base='https://ciphex-v7.duckdns.org',out='artifacts/release-candidate/entry-checkout';
const hash=b=>createHash('sha256').update(b).digest('hex'),files=[];
for(const name of ['directory.mjs','game.mjs','entry-flow.mjs','presentation/board.mjs','presentation/combat/battle-view.mjs']){
 const response=await fetch(base+'/'+name,{cache:'no-store'});assert.equal(response.status,200);
 const online=Buffer.from(await response.arrayBuffer()),local=await readFile('ranked/public/'+name);
 assert.equal(hash(online),hash(local),name+' differs from reviewed source');files.push({name,sha256:hash(online)});
}
const response=await fetch(base+'/api',{method:'POST',headers:{Origin:base,'X-Ranked':'1','Content-Type':'application/json'},body:JSON.stringify({op:'list'})});assert.equal(response.status,200);
const info=await response.json();assert.equal(info.adaptiveReady,true);assert.equal(info.capacity.limit,10);assert.equal(info.adaptiveDeployment.deploymentId,'adaptive-live-20261218');assert.equal(info.adaptiveDeployment.profiles.length,21);
await mkdir(out,{recursive:true});const evidence={at:new Date().toISOString(),base,files,adaptiveReady:info.adaptiveReady,capacity:info.capacity,profiles:21,deploymentId:info.adaptiveDeployment.deploymentId,matchIds:info.games.map(g=>g.id)};
await writeFile(out+'/public-provenance.json',JSON.stringify(evidence,null,2));console.log(JSON.stringify(evidence));
