import test from 'node:test';
import assert from 'node:assert/strict';
import {LIBRARIES,expectedLibraryCode,verifyLibraryCode,verifyLibraries,parsePublicJSON,librarySelfSlots} from './library-verification.mjs';
const addresses=Object.fromEntries(LIBRARIES.map((n,i)=>[n,'0x'+String(i+1).repeat(40)]));
function artifact(name){return {contractName:name,deployedBytecode:'0x73'+'0'.repeat(40)+'30146000'+'0'.repeat(40)+'a164736f6c634300081b000a',deployedLinkReferences:{file:{RankEntry:[{start:25,length:20}]}},immutableReferences:{}};}
test('all six libraries match full runtime including metadata with only self and declared link relocation',async()=>{const artifacts=Object.fromEntries(LIBRARIES.map(n=>[n,artifact(n)]));const map=Object.fromEntries(LIBRARIES.map(n=>[addresses[n],expectedLibraryCode(n,artifacts[n],addresses)]));const result=await verifyLibraries({artifacts,addresses,getCode:async a=>map[a],hash:x=>x});assert.equal(Object.keys(result).length,6);});
test('any byte or metadata corruption fails',()=>{const a=artifact('RankBoardV9'),good=expectedLibraryCode('RankBoardV9',a,addresses);assert.throws(()=>verifyLibraryCode('RankBoardV9',a,addresses,good.slice(0,-2)+'ff'),/mismatch/);});
test('public JSON accepts UTF8 BOM and mismatch diagnostics contain only lengths/offset',()=>{assert.deepEqual(parsePublicJSON('\ufeff{"schema":1}'),{schema:1});const a=artifact('RankBoardV9'),good=expectedLibraryCode('RankBoardV9',a,addresses);try{verifyLibraryCode('RankBoardV9',a,addresses,good.slice(0,-2)+'ff');assert.fail();}catch(e){assert.equal(e.diagnostic.firstMismatchByte,(good.length-2)/2-1);assert.deepEqual(Object.keys(e.diagnostic).sort(),['actualBytes','expectedBytes','firstMismatchByte','library','reason']);}});
test('wrong self-address and linked address both fail',()=>{const a=artifact('RankBoardV9'),good=expectedLibraryCode('RankBoardV9',a,addresses);assert.throws(()=>verifyLibraryCode('RankBoardV9',a,addresses,good.slice(0,4)+'f'.repeat(40)+good.slice(44)),/mismatch/);assert.throws(()=>verifyLibraryCode('RankBoardV9',a,addresses,expectedLibraryCode('RankBoardV9',a,{...addresses,RankEntry:addresses.RankAwardsV9})),/mismatch/);});
test('missing library, immutables, unresolved placeholders and overlapping links fail closed',async()=>{await assert.rejects(verifyLibraries({artifacts:{},addresses:{},getCode:async()=>'',hash:x=>x}),/six/);const a=artifact('RankBoardV9');a.immutableReferences={x:[{start:0,length:32}]};assert.throws(()=>expectedLibraryCode('RankBoardV9',a,addresses),/Immutable/);delete a.immutableReferences;a.deployedBytecode=a.deployedBytecode.slice(0,-24)+'73'+'__$'+'a'.repeat(34)+'$__'+a.deployedBytecode.slice(-24);assert.throws(()=>expectedLibraryCode('RankBoardV9',a,addresses),/placeholder/);const b=artifact('RankBoardV9');b.deployedLinkReferences.file.RankEntry[0].start=1;assert.throws(()=>expectedLibraryCode('RankBoardV9',b,addresses),/Overlapping/);});
test('via-IR self checks are patched at opcode boundaries including dispatcher and repeated checks',()=>{
 const check='307f'+'0'.repeat(64)+'14',body='60a0604052'+check+'5b'+check,metadata='a164736f6c634300081b000a';
 assert.deepEqual(librarySelfSlots(body+metadata),[19,55]);
 const a={contractName:'RankAwardsV9',deployedBytecode:'0x'+body+metadata,deployedLinkReferences:{}};
 const code=expectedLibraryCode('RankAwardsV9',a,addresses);assert.equal(code.slice(2+19*2,2+39*2),addresses.RankAwardsV9.slice(2));assert.equal(code.slice(2+55*2,2+75*2),addresses.RankAwardsV9.slice(2));verifyLibraryCode('RankAwardsV9',a,addresses,code);
 assert.throws(()=>verifyLibraryCode('RankAwardsV9',a,addresses,code.slice(0,40)+'f'+code.slice(41)),/mismatch/);
});
test('patterns inside PUSH immediates or metadata are never relocated',()=>{
 const legacy='73'+'0'.repeat(40)+'3014';
 const body='7f'+legacy+'0'.repeat(18); // entire matching pattern is PUSH32 data
 const cbor='a15823'+'307f'+'0'.repeat(64)+'14';
 const metadata=cbor+(cbor.length/2).toString(16).padStart(4,'0');
 assert.deepEqual(librarySelfSlots(body+metadata),[]);
 assert.deepEqual(librarySelfSlots('00fe'+'307f'+'0'.repeat(64)+'14'+metadata),[]);
});
