import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
export const LIBRARIES=['RankEntry','RankBoardV9','RankSecretsV9','SettlementV9','RankCombatV9','RankAwardsV9'];
export function parsePublicJSON(text){return JSON.parse(text.replace(/^\uFEFF/,''));}
const address=a=>{assert(/^0x[0-9a-f]{40}$/i.test(a),'Invalid library address');return a.slice(2).toLowerCase();};
export function artifactFingerprint(a){return createHash('sha256').update(JSON.stringify({code:a.deployedBytecode,links:a.deployedLinkReferences??{},immutables:a.immutableReferences??{}})).digest('hex');}
export function librarySelfSlots(code){
 const bytes=code.length/2,metadataLength=Number.parseInt(code.slice(-4),16);
 assert(Number.isInteger(bytes)&&Number.isInteger(metadataLength)&&metadataLength>0&&metadataLength+2<bytes,'Invalid Solidity metadata boundary');
 const end=bytes-metadataLength-2;assert((Number.parseInt(code.slice(end*2,end*2+2),16)&0xe0)===0xa0,'Expected Solidity CBOR map');
 const slots=[];
 for(let pc=0;pc<end;){
  const opcode=Number.parseInt(code.slice(pc*2,pc*2+2),16);assert(Number.isInteger(opcode),'Non-opcode placeholder');
  // Solidity's opcode-boundary INVALID separates appended constant data. That
  // tail remains byte-exact compared; it is never searched for self relocations.
  if(opcode===0xfe)break;
  if(opcode===0x73&&pc+23<=end&&code.slice(pc*2,(pc+23)*2)==='73'+'0'.repeat(40)+'3014')slots.push(pc+1);
  if(opcode===0x30&&pc+35<=end&&code.slice(pc*2,(pc+35)*2)==='307f'+'0'.repeat(64)+'14')slots.push(pc+14);
  const width=opcode>=0x60&&opcode<=0x7f?opcode-0x5f:0;assert(pc+1+width<=end,'Truncated opcode before metadata');pc+=1+width;
 }
 return slots;
}
export function expectedLibraryCode(name,artifact,addresses){
 assert(LIBRARIES.includes(name)&&artifact.contractName===name,'Unexpected library artifact');
 assert(Object.values(artifact.immutableReferences??{}).every(r=>Array.isArray(r)&&r.length===0),'Immutable relocation is forbidden');
 assert(typeof artifact.deployedBytecode==='string'&&artifact.deployedBytecode.startsWith('0x'),'Missing runtime bytecode');
 let code=artifact.deployedBytecode.slice(2).toLowerCase();
 const selfSlots=librarySelfSlots(code);
 const occupied=new Set();
 for(const start of selfSlots){code=code.slice(0,start*2)+address(addresses[name])+code.slice((start+20)*2);for(let i=start;i<start+20;i++)occupied.add(i);}
 for(const names of Object.values(artifact.deployedLinkReferences??{}))for(const [dep,refs] of Object.entries(names)){
  assert(LIBRARIES.includes(dep),'Unknown linked library');const linked=address(addresses[dep]);
  for(const ref of refs){assert(Number.isInteger(ref.start)&&ref.start>=0&&ref.length===20&&ref.start*2+40<=code.length,'Invalid deployed link');for(let i=ref.start;i<ref.start+20;i++){assert(!occupied.has(i),'Overlapping relocation');occupied.add(i);}code=code.slice(0,ref.start*2)+linked+code.slice(ref.start*2+40);}
 }
 assert(code.length>0&&code.length%2===0&&/^[0-9a-f]+$/.test(code),'Unresolved runtime placeholder');
 return '0x'+code;
}
export function verifyLibraryCode(name,artifact,addresses,actual){
 assert(typeof actual==='string'&&actual!=='0x','Missing deployed library');
 const expected=expectedLibraryCode(name,artifact,addresses),received=actual.toLowerCase();
 if(received!==expected){
  let at=2;while(at<Math.min(expected.length,received.length)&&expected[at]===received[at])at++;
  const error=new Error('Full runtime bytecode mismatch: '+name);
  error.diagnostic={reason:'BYTECODE_MISMATCH',library:name,expectedBytes:(expected.length-2)/2,actualBytes:(received.length-2)/2,firstMismatchByte:Math.floor((at-2)/2)};throw error;
 }
 return artifactFingerprint(artifact);
}
export async function verifyLibraries({artifacts,addresses,getCode,hash,onStage=()=>{}}){
 assert(LIBRARIES.every(n=>addresses[n]),'All six library addresses required');const verified={};
 for(const name of LIBRARIES){onStage('FETCH_LIBRARY',name);const code=await getCode(addresses[name]);onStage('COMPARE_LIBRARY',name);const fingerprint=verifyLibraryCode(name,artifacts[name],addresses,code);verified[name]={address:addresses[name],codeHash:hash(code),artifactFingerprint:fingerprint};}
 return verified;
}
