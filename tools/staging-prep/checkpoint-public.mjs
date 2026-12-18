// Public completed-match comparison only; never reads keys or private VM state.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
const label=process.argv[2];
assert(['initial','final','old','restored'].includes(label));
const response=await fetch('http://127.0.0.1:18883/api',{
 method:'POST',headers:{Origin:'http://127.0.0.1:18883','X-Ranked':'1','Content-Type':'application/json'},
 body:JSON.stringify({op:'view',id:'ranked-9e1e02713e5d163357cef165'})
});
assert.equal(response.status,200);const game=await response.json();
assert(game.complete&&game.settlement&&game.frames.at(-1).observer);
function canonical(value){
 if(Array.isArray(value))return value.map(canonical);
 if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
 return value;
}
const hashes={};
for(const key of ['id','config','economy','match','users','accounts','frames','settlement']){
 assert(game[key]!==undefined,key);
 hashes[key]=createHash('sha256').update(JSON.stringify(canonical(game[key]))).digest('hex');
}
const directory='artifacts/release-candidate/';
if(label!=='initial'){
 const baseline=JSON.parse(await readFile(directory+'staging-public-initial.json','utf8'));
 assert.deepEqual(hashes,baseline.hashes,'Completed public checkpoint changed across images');
}
const result={status:'PASS',label,id:game.id,frames:game.frames.length,hashes,comparedTo:label==='initial'?null:'initial'};
await writeFile(directory+'staging-public-'+label+'.json',JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result));
