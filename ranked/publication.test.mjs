import assert from 'node:assert/strict';
import test from 'node:test';
import {ZeroHash} from 'ethers';
import {PublicationReadError,publicationHandle} from './publication.mjs';

const handle='0x'+'1'.repeat(64);
const receipt={block:12};
function fixture(head,states){
 const read=field=>async({blockTag})=>{
  assert(Number.isInteger(blockTag), 'Expected a pinned block');
  return states[blockTag][field];
 };
 return [{send:async(method)=>{
  assert.equal(method,'eth_blockNumber');
  return '0x'+head.toString(16);
 }},{step:read('step'),pending:read('pending')}];
}

test('publication reads retry a stale block or handle and recover without a new order',async()=>{
 const states={12:{step:4n,pending:handle},13:{step:4n,pending:ZeroHash}};
 await assert.rejects(publicationHandle(...fixture(11,states),receipt,4),PublicationReadError);
 await assert.rejects(publicationHandle(...fixture(13,states),receipt,4),PublicationReadError);
 states[13].pending=handle;
 assert.equal(await publicationHandle(...fixture(13,states),receipt,4),handle);
});

test('publication stops if the chain advanced beyond the local journal',async()=>{
 const states={12:{step:4n,pending:handle},13:{step:5n,pending:ZeroHash}};
 await assert.rejects(publicationHandle(...fixture(13,states),receipt,4),/outside the local journal/);
});
