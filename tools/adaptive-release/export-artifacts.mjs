// Run at build time after Hardhat compile. Public compiler output only.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {NAMES,EXTRA,sha} from './model.mjs';
const root=resolve(process.argv[2]??'ranked/artifacts/contracts'),output=resolve(process.argv[3]??'ranked/artifacts/adaptive-release-artifacts.json');
const artifacts={};
for(const name of [...NAMES,...EXTRA]){
 const source=EXTRA.includes(name)?'GameFactory':name,path=join(root,source+'.sol',name+'.json');
 const artifact=JSON.parse(await readFile(path,'utf8')),dbg=JSON.parse(await readFile(path.replace(/\.json$/,'.dbg.json'),'utf8'));
 const info=JSON.parse(await readFile(resolve(dirname(path),dbg.buildInfo),'utf8')),compiled=info.output.contracts[artifact.sourceName][name];
 assert('0x'+compiled.evm.bytecode.object===artifact.bytecode&&'0x'+compiled.evm.deployedBytecode.object===artifact.deployedBytecode,'Compiler artifact mismatch');
 const ast=info.output.sources[artifact.sourceName].ast,variables=new Map();let kind;
 function walk(node){if(!node||typeof node!=='object')return;if(node.nodeType==='VariableDeclaration'&&node.mutability==='immutable')variables.set(String(node.id),node.name);if(node.nodeType==='ContractDefinition'&&node.name===name)kind=node.contractKind;for(const value of Object.values(node))if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);}
 walk(ast);assert(['library','contract'].includes(kind));
 const immutables=Object.entries(compiled.evm.deployedBytecode.immutableReferences??{}).flatMap(([id,refs])=>{assert(variables.has(id)||(kind==='library'&&id==='library_deploy_address'),'Unknown compiler immutable');return refs.map(r=>({...r,name:id==='library_deploy_address'?id:variables.get(id)}));});
 artifacts[name]={contractName:name,sourceName:artifact.sourceName,kind,abi:artifact.abi,bytecode:artifact.bytecode,linkReferences:artifact.linkReferences,deployedBytecode:artifact.deployedBytecode,deployedLinkReferences:artifact.deployedLinkReferences,immutableReferences:immutables};
}
const bundle={schema:1,kind:'adaptive-release-artifacts',artifacts,bundleHash:sha(artifacts)};await mkdir(dirname(output),{recursive:true});await writeFile(output,JSON.stringify(bundle)+'\n');console.log(JSON.stringify({status:'ARTIFACT_EXPORT_PASS',contracts:Object.keys(artifacts).length,bundleHash:bundle.bundleHash}));
