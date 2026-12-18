import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {trainingView,analyseMove} from './study-model.mjs';
import {lessons,studyEditorial} from './learning-content.mjs';
import {validate,defence} from '../../ranked/public/rules.mjs';
const read=async file=>JSON.parse(await readFile(new URL(file,import.meta.url)));
const manifest=await read('./studies/index.json');
const studies=await Promise.all(manifest.records.map(r=>read('./studies/'+r.file)));
test('Seven NPC-only studies retain their existing archived frames and provenance',async()=>{
 assert.deepEqual(studies.map(s=>s.map.n),[2,3,4,5,6,7,8]);
 for(const s of studies){const bytes=await readFile(new URL('../../'+s.provenance.fixture,import.meta.url));
  assert.equal(s.provenance.sha256,createHash('sha256').update(bytes).digest('hex'));
  assert.deepEqual(s.frames,JSON.parse(bytes).frames);assert.equal(s.provenance.onChain,false);
  assert.equal(s.decisions.length,s.frames.length-1);assert.equal(s.frames[0].move,null);assert.equal(s.frames.at(-1).ended,true);
 }
});
test('Every annotated order is legal with only the actor view; every battle explains the actual result',()=>{
 for(const s of studies)for(let i=1;i<s.frames.length;i++){
  const b=s.frames[i-1],a=s.frames[i],m=a.move,decision=s.decisions[i-1];
  const validated=validate(s.map,b.owners,m.seat,b.views[m.seat],decision.order);
  assert.equal(validated.amount,m.amount);assert.deepEqual(validated.parts.map(p=>p[0]),m.sources);
  assert.ok(decision.reason.length>10);const analysis=analyseMove(s,i);assert.equal(analysis.index,i);assert.ok(analysis.notes.length);
  if(m.kind===1){const victim=b.owners[m.target],capital=s.map.homes[victim]===m.target&&(b.alive&(1<<victim));
   const resistance=b.troops[m.target]+defence(s.map,b.owners,m.target)+(capital?b.reserves[victim]:0);
   assert.equal(Boolean(m.result&2),m.amount>resistance);
   assert.ok(analysis.hindsight.includes(`${resistance} total resistance`));
  }
 }
});
test('Default study board hides enemy and neutral fleets, reveal is explicit, foreign DTOs are rejected',()=>{
 for(const s of studies)for(const i of [0,Math.floor(s.frames.length/2),s.frames.length-1])for(let seat=0;seat<s.map.n;seat++){
  const v=trainingView(s,i,seat),all=trainingView(s,i,seat,{hindsight:true}),f=s.frames[i];
  f.owners.forEach((owner,j)=>assert.equal(v.units[j],owner===seat?f.troops[j]:null));
  assert.deepEqual(all.units,f.troops);assert.equal(v.reserve,f.reserves[seat]);
  f.owners.forEach((_,j)=>assert.equal(v.fragments[j],f.views[seat].found[j]??null));
 }
 assert.throws(()=>trainingView({...studies[0],source:'ranked'},0,0),/Synthetic training/);
});
test('All lesson scenarios and editorial references point to real frames, including equality and disconnected territory',()=>{
 const gemini=studies[0];for(const lesson of lessons){assert.ok(gemini.frames[lesson.frame]);if(lesson.answers)assert.ok(lesson.answers[lesson.correct]);}
 for(const s of studies)for(const p of studyEditorial[s.map.name].points)assert.ok(s.frames[p.index]);
 const equal=analyseMove(studies[6],62);assert.match(equal.hindsight,/12 attack ≤ 12 total resistance/);
 assert.ok(analyseMove(gemini,10).linkChanges.some(c=>c.seat===0&&c.lost.length===2));
 assert.equal(studies[5].summary.winner,-1);assert.match(analyseMove(studies[5],259).outcome.join(' '),/round limit/);
 const opening=gemini.decisions[0].order;assert.equal(gemini.map.labels[opening.target],'B5');assert.equal(opening.amount,9);
 assert.throws(()=>validate(gemini.map,gemini.frames[0].owners,0,gemini.frames[0].views[0],{...opening,parts:[[opening.parts[0][0],10]]}),/Invalid source/);
});
