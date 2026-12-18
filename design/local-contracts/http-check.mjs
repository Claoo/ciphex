// Read-only checks against an already-running local contract server.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const base='http://127.0.0.1:8820';
const request=(headers={},body={op:'catalog'})=>fetch(base+'/api/local-contracts',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
assert.equal((await request()).status,403);
assert.equal((await request({'X-Ciphex-Local':'1',Origin:'https://example.com'})).status,403);
assert.equal((await request({'X-Ciphex-Local':'1'})).status,200);
assert.equal((await fetch(base+'/ranked/server.mjs')).status,404);
assert.equal((await fetch(base+'/design/local-contracts/service.mjs')).status,404);
const root=await fetch(base+'/');assert.equal(root.status,200);
assert(root.headers.get('content-security-policy').includes("connect-src 'self'"));
assert((await root.text()).includes('app.mjs'));
const list=(await (await request({'X-Ciphex-Local':'1'},{op:'list'})).json()).data;
const archived=list.lobbies.find(l=>l.archived);
if(archived){
  const view=(await (await request({'X-Ciphex-Local':'1'},{op:'view',id:archived.id})).json()).data;
  assert(view.archived&&view.game.complete&&!view.canAct);
  const replay=(await (await request({'X-Ciphex-Local':'1'},{op:'replay',id:archived.id,index:0,perspective:view.map.n,filters:{units:true,neutralUnits:true,fragments:true}})).json()).data;
  assert.equal(replay.projection.event,null);assert(replay.projection.units.every(Number.isInteger));
}
const result={source:'local-contracts',checks:['UI served on loopback','missing client header refused','foreign origin refused','private sources inaccessible','CSP forbids external connections'],restoredArchive:archived?.id??null};
if(process.argv.includes('--exercise')){
  const call=async body=>{const response=await request({'X-Ciphex-Local':'1'},body),payload=await response.json();assert.equal(response.status,200,payload.error);assert(payload.ok,payload.error);return payload.data;};
  let live=await call({op:'create',config:{seats:2,mode:'blitz',seed:42}});
  await call({op:'pay',id:live.id});live=await call({op:'start',id:live.id});
  live=await call({op:'autoplay',id:live.id,revision:live.revision});
  assert.equal(live.stage,'playing');assert(live.game.frames.some(f=>f.move?.seat===1));
  assert(live.game.frames.every(f=>!f.move||!Object.hasOwn(f.move,'amount')));
  assert(live.game.frames.every(f=>f.views[1]===null&&!f.observer));
  assert(live.projection.units.some(v=>v===null));
  result.livePrivacy={id:live.id,sessionId:live.sessionId,moves:live.game.frames.length-1,encryptedAmountsAbsent:true,npcViewsAbsent:true};
}
await writeFile(new URL('../../artifacts/local-contracts/http-check.json',import.meta.url),JSON.stringify(result,null,2));
console.log(JSON.stringify(result));
