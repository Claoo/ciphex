// Explicit public/build inputs only. Never upload the working tree wholesale.
import {readFile,readdir,mkdir,copyFile,writeFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {publicFile} from '../ranked/public-files.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const digest=b=>createHash('sha256').update(b).digest('hex');
async function files(dir){const out=[];for(const e of await readdir(path.join(root,dir),{withFileTypes:true})){if(e.isSymbolicLink())throw Error('Symlink excluded: '+dir+'/'+e.name);if(e.isDirectory())out.push(...await files(dir+'/'+e.name));else out.push(dir+'/'+e.name);}return out;}
const allPublic=(await files('ranked/public')).filter(f=>publicFile('/'+f.slice('ranked/public/'.length)));
const generated=new Set(['ethers.mjs','encrypt.js']);
const issues=[];
for(const name of allPublic){
 if(!/\.(mjs|css|html)$/.test(name))continue;
 const source=await readFile(path.join(root,name),'utf8'),refs=[];
 if(name.endsWith('.mjs')){
  for(const m of source.matchAll(/\b(?:import|export)\s+(?:[^;'"\n]*?\s+from\s*)?['"]([^'"]+)['"]/g))refs.push(m[1]);
  for(const m of source.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g))refs.push(m[1]);
  if(/\bfetch\(\s*['"]https?:\/\/(?:localhost|127\.0\.0\.1)/.test(source))issues.push(name+': localhost API dependency');
 }
 if(name.endsWith('.css'))for(const m of source.matchAll(/(?:url\(\s*|@import\s+)['"]?([^'"\s)]+)['"]?\s*\)?/g))refs.push(m[1]);
 if(name.endsWith('.html'))for(const m of source.matchAll(/(?:src|href)=["']([^"']+)["']/g))refs.push(m[1]);
 for(const ref of refs){
  if(/^(?:https?:|data:|#|mailto:)/.test(ref)||ref.includes('${'))continue;
  const resolved=new URL(ref,'https://public.invalid/'+name.slice('ranked/public/'.length));
  const file=publicFile(resolved.pathname);
  if(!file){issues.push(`${name}: non-public dependency ${ref}`);continue;}
  if(generated.has(file))continue;
  try{if(!(await stat(path.join(root,'ranked/public',file))).isFile())throw Error();}catch{issues.push(`${name}: missing ${file}`);}
 }
}
if(issues.length)throw Error(issues.join('\n'));
const chosen=['Dockerfile','.dockerignore'];
for(const dir of ['arena','ranked'])for(const name of await readdir(path.join(root,dir)))if(/\.(mjs|cjs)$/.test(name))chosen.push(dir+'/'+name);
chosen.push(...(await files('ranked/contracts')).filter(x=>x.endsWith('.sol')),...(await files('ranked/test')).filter(x=>/\.(mjs|cjs)$/.test(x)),...allPublic);
for(const dir of ['toolchain/contracts','toolchain/runtime'])for(const n of ['package.json','package-lock.json'])chosen.push(dir+'/'+n);
chosen.push('toolchain/runtime/tsconfig.json',...(await files('toolchain/runtime/src')).filter(x=>x.endsWith('.ts')));
chosen.push('tools/build-adaptive.mjs',...(await files('toolchain/adaptive-sources')),
 'tools/adaptive-release/model.mjs','tools/adaptive-release/export-artifacts.mjs',
 'design/board-probe/backend-anchor-evidence.json','design/board-probe/catalog.compiled.json');
const entries=[];
for(const name of [...new Set(chosen)].sort()){const b=await readFile(path.join(root,name));entries.push({path:name,bytes:b.length,sha256:digest(b)});}
const sourceHash=digest(JSON.stringify(entries)),manifest={schema:1,sourceHash,files:entries.length,bytes:entries.reduce((n,f)=>n+f.bytes,0),entries};
if(process.argv.includes('--snapshot')){
 const relative='artifacts/release-candidate/candidate-'+sourceHash.slice(0,16),destination=path.join(root,relative);
 await mkdir(path.dirname(destination),{recursive:true});
 try{await mkdir(destination);}catch(e){if(e.code!=='EEXIST')throw e;throw Error('Snapshot already exists; preserve it and use its recorded source hash: '+relative);}
 for(const f of entries){const target=path.join(destination,f.path);await mkdir(path.dirname(target),{recursive:true});await copyFile(path.join(root,f.path),target);if(digest(await readFile(target))!==f.sha256)throw Error('Source changed during snapshot: '+f.path);}
 await writeFile(path.join(destination,'source-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
 console.log(JSON.stringify({snapshot:relative,sourceHash,files:manifest.files,bytes:manifest.bytes}));
}else console.log(JSON.stringify({status:'public-dependencies-verified',sourceHash,files:manifest.files,bytes:manifest.bytes}));
