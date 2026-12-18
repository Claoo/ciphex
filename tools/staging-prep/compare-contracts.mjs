// Compare packaged public compiled artifacts. No RPC, keys or chain transactions.
import {readdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const mode=process.argv[2];assert(['baseline','compare'].includes(mode));
// The v9 model uses the actual GameFactoryV8 artifact; GameFactoryV9 is a
// deployment-manifest role, not a separately compiled contract in these images.
const names=['RankBoard','RankSecrets','Settlement','RankCombat','RankAwards','RankEntry','RankArenaV7','GameFactory','GameAccount','NpcController','GameFactoryV8','MatchCheckoutV8','RankBoardV9','RankSecretsV9','SettlementV9','RankCombatV9','RankAwardsV9','RankArenaV9'];
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const hash=x=>createHash('sha256').update(typeof x==='string'?x:JSON.stringify(canonical(x))).digest('hex');
function withoutMetadata(bytecode){
 const s=bytecode.replace(/^0x/,'');if(!s||s.length<6)return bytecode;
 const length=Number.parseInt(s.slice(-4),16),at=s.length-4-length*2;
 // Diagnostic only. Raw equality remains mandatory; no metadata differences ignored.
 if(!Number.isInteger(length)||length<1||at<0||!/^a[0-9a-f]/i.test(s.slice(at)))return bytecode;
 return '0x'+s.slice(0,at);
}
async function walk(dir){const out=[];for(const e of await readdir(dir,{withFileTypes:true})){const p=dir+'/'+e.name;if(e.isDirectory())out.push(...await walk(p));else if(e.name.endsWith('.json')&&!e.name.endsWith('.dbg.json'))out.push(p);}return out;}
const contracts={};
for(const file of await walk('/runner/ranked/compiled')){
 const a=JSON.parse(await readFile(file,'utf8'));if(!names.includes(a.contractName))continue;
 assert(!contracts[a.contractName],'Duplicate packaged artifact '+a.contractName);
 assert(Array.isArray(a.abi)&&typeof a.bytecode==='string'&&typeof a.deployedBytecode==='string');
 contracts[a.contractName]={path:file.replace('/runner/ranked/compiled/',''),abi:hash(a.abi),creation:hash(a.bytecode),runtime:hash(a.deployedBytecode),creationWithoutMetadata:hash(withoutMetadata(a.bytecode)),runtimeWithoutMetadata:hash(withoutMetadata(a.deployedBytecode)),linkReferences:hash(a.linkReferences??{}),deployedLinkReferences:hash(a.deployedLinkReferences??{}),runtimeBytes:(a.deployedBytecode.length-2)/2};
}
const missing=names.filter(name=>!contracts[name]);assert.deepEqual(missing,[],'Required legacy artifact missing; do not silently substitute a different contract');
console.log(JSON.stringify({phase:mode,artifactHashes:contracts}));
if(mode==='baseline'){
 await writeFile('/reports/legacy-artifacts.json',JSON.stringify({schema:1,contracts},null,2));
 console.log(JSON.stringify({status:'BASELINE_RECORDED',contracts:names.length}));
}else{
 const old=JSON.parse(await readFile('/reports/legacy-artifacts.json','utf8')),differences=[];
 const fields=['abi','creation','runtime','linkReferences','deployedLinkReferences'];
 for(const name of names){const changed=fields.filter(f=>old.contracts[name][f]!==contracts[name][f]);if(changed.length)differences.push({name,changed,executableRuntimeEqual:old.contracts[name].runtimeWithoutMetadata===contracts[name].runtimeWithoutMetadata,old:old.contracts[name],candidate:contracts[name]});}
 const report={schema:1,status:differences.length?'DIFFERENCES_REQUIRE_REVIEW':'EXACT_ARTIFACT_MATCH',contracts:names.length,differences,scope:'Packaged artifact equality only; not on-chain bytecode verification or FHE behavior'};
 await writeFile('/reports/contract-comparison.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify({...report,differences:differences.map(({name,changed,executableRuntimeEqual})=>({name,changed,executableRuntimeEqual}))}));
 if(differences.length)process.exitCode=2;
}
