import {readFile,mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createState,applyOrder} from '../design/local-replay-lab/model.mjs';
import {tactical} from '../ranked/tactics.mjs';
import {keyMoments} from '../design/local-app/study-model.mjs';
const root=new URL('../',import.meta.url),out=new URL('design/local-app/studies/',root);
await mkdir(out,{recursive:true});
const manifest=JSON.parse(await readFile(new URL('artifacts/local-replay-backend/fixtures/index.json',root))),records=[];
for(const record of manifest.records){
 const bytes=await readFile(new URL('artifacts/local-replay-backend/fixtures/'+record.file,root));
 const fixture=JSON.parse(bytes),s=createState(fixture.config),decisions=[],r=s.config.reserve;
 const economy={rate:.5,prize:15,fee:2.5,territory:(10+r)*.5,entry:(10+r)*.5+17.5,prizePool:s.m.n*15};
 while(!s.ended){
  const seat=s.slot%s.m.n,view=s.frames.at(-1).views[seat],remaining=s.config.rounds-Math.floor((s.slot-s.config.first)/s.m.n);
  const decision=tactical(s.m,s.owners,seat,view,s.memories[seat],remaining,{economy});
  decisions.push({reason:decision.reason,order:decision.order});applyOrder(s,seat,decision.order);
 }
 assert.deepEqual(s.frames,fixture.frames,`Archived ${record.file} no longer reproduces`);
 const study={...fixture,decisions,provenance:{kind:'NPC-only deterministic simulation',fixture:'artifacts/local-replay-backend/fixtures/'+record.file,sha256:createHash('sha256').update(bytes).digest('hex'),policy:'ranked/tactics.mjs',model:'design/local-replay-lab/model.mjs',verification:'Every recorded frame reproduced exactly; all seats use tactical().',onChain:false},map:{...fixture.map,linkedSupply:true}};
 study.moments=keyMoments(study);
 await writeFile(new URL(record.file,out),JSON.stringify(study)+'\n');
 records.push({...record,name:fixture.map.name,cells:fixture.map.cells.length,moments:study.moments,counts:fixture.summary.counts});
}
await writeFile(new URL('index.json',out),JSON.stringify({schema:1,source:manifest.source,records},null,2)+'\n');
console.log(JSON.stringify(records.map(({name,moves,winner})=>({name,moves,winner}))));
