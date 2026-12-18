import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,cp,mkdir,readFile,writeFile,access,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url));
const inputs=['tools/build-adaptive.mjs','toolchain/adaptive-sources','ranked/public/rules.mjs','ranked/public/maps.mjs','ranked/public/profiles.mjs','design/board-probe/backend-anchor-evidence.json','design/board-probe/catalog.compiled.json',...['RankBoardV9','RankCombatV9','SettlementV9','RankAwardsV9','RankArenaV9'].map(n=>'ranked/contracts/'+n+'.sol')];
const generated=['ranked/backend-catalog.mjs','ranked/public/topology-catalog.mjs',...['TopologyCatalog','RankBoardV9Adaptive','RankCombatV9Adaptive','SettlementV9Adaptive','RankAwardsV9Adaptive','RankArenaV9Adaptive'].map(n=>'ranked/contracts/'+n+'.sol')];
async function fixture(t){
 const tempRoot=path.resolve(tmpdir()),dir=await mkdtemp(path.join(tempRoot,'ciphex-adaptive-repro-'));
 t.after(async()=>{assert.equal(path.dirname(dir),tempRoot);assert(path.basename(dir).startsWith('ciphex-adaptive-repro-'));await rm(dir,{recursive:true,force:true})});
 for(const p of [...inputs,...generated]){const to=path.join(dir,p);await mkdir(path.dirname(to),{recursive:true});await cp(path.join(root,p),to,{recursive:true});}
 return {dir,run:(...args)=>spawnSync(process.execPath,['tools/build-adaptive.mjs',...args],{cwd:dir,encoding:'utf8'})};
}
test('all production outputs reproduce byte-for-byte without historical artifacts or node_modules',async t=>{
 const {dir,run}=await fixture(t);await assert.rejects(access(path.join(dir,'artifacts')));
 const checked=run('--check');assert.equal(checked.status,0,checked.stderr);const proof=JSON.parse(checked.stdout);assert.equal(Object.keys(proof.outputs).length,8);assert.equal(proof.topologyHash,'334bade3fbd714e76247ada40ddfc714c43473fb857c5431c2db59b24c97ff71');
 const generatedRun=run();assert.equal(generatedRun.status,0,generatedRun.stderr);
 for(const p of generated)assert.deepEqual(await readFile(path.join(dir,p)),await readFile(path.join(root,p)),p);
 await assert.rejects(access(path.join(dir,'artifacts')));
});
test('check rejects stale generated output and leaves the stale bytes intact',async t=>{
 const {dir,run}=await fixture(t),p=path.join(dir,'ranked/contracts/RankArenaV9Adaptive.sol');
 const changed=(await readFile(p,'utf8'))+'\n// stale output\n';await writeFile(p,changed);
 const result=run('--check');assert.notEqual(result.status,0);assert.match(result.stderr,/Generated output differs: ranked\/contracts\/RankArenaV9Adaptive.sol/);assert.equal(await readFile(p,'utf8'),changed);
});
test('hash verification refuses changed measured templates before writing any output',async t=>{
 const {dir,run}=await fixture(t),p=path.join(dir,'toolchain/adaptive-sources/RankCombatOptimized.sol');
 await writeFile(p,(await readFile(p,'utf8'))+'\n// unreviewed mutation\n');
 const result=run();assert.notEqual(result.status,0);assert.match(result.stderr,/Adaptive source hash changed: RankCombatOptimized/);
 for(const p of generated)assert.deepEqual(await readFile(path.join(dir,p)),await readFile(path.join(root,p)),p);
});
