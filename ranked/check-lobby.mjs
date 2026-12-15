// Run only in an isolated container with empty, temporary volumes.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {request} from 'node:http';
import {Wallet} from 'ethers';
import {serialQueue} from '../arena/capacity.mjs';
assert.equal(process.env.ISOLATED_LOBBY_TEST,'1');
const a=Wallet.createRandom(),b=Wallet.createRandom(),c=Wallet.createRandom();
process.env.CIPHEX_ORGANIZERS=a.address;
await mkdir('/matches/treasury');
await writeFile('/matches/treasury/transactions.json','{"receipts":[]}');
const {mock}=await import('node:test');
const chain=await import('../arena/chain.mjs');
const provider={_getConnection:()=>({url:'http://unused'}),getFeeData:async()=>({gasPrice:900000n}),
 getBalance:async()=>10n**18n,estimateGas:async()=>5000000n};
mock.module('../arena/chain.mjs',{namedExports:{...chain,newProvider:()=>provider}});
process.env.CIPHEX_SPONSOR=c.address;
const {start,entries}=await import('./server.mjs');
const queued=[];
const status={free:3,share:'1000000000000000',held:527.5,treasury:3625};
await start((entry,req)=>{queued.push([entry,req]);return new Promise(()=>{})},async()=>status,serialQueue());
const host='127.0.0.1:18869';
function post(op,login,body={},preview=false){
 return new Promise((resolve,reject)=>{
  const headers={host,origin:'http://'+host,'x-ranked':'1'};
  if(preview)headers['x-ranked-preview']='https://ranked-fixture.example';
  const req=request({hostname:'127.0.0.1',port:8082,path:'/api',method:'POST',headers},async res=>{
   let text='';for await(const chunk of res)text+=chunk;
   const obj=JSON.parse(text);
   if(res.statusCode!==200||obj.error)reject(Error(obj.error||'forbidden'));else resolve(obj)
  });
  req.on('error',reject);req.end(JSON.stringify({op,login,...body}))
 })
}
async function auth(w){
 const address=w.address,{key,message}=await post('challenge',null,{address});
 const q={key,address,signature:await w.signMessage(message)};
 const {login}=await post('identify',null,q);
 await assert.rejects(post('identify',null,q));return login;
}
const x=await auth(a),y=await auth(b),z=await auth(c);
assert.equal((await post('list',y,{},true)).canHost,false);
await assert.rejects(post('room',y,{config:{humans:1,npcs:1,visibility:'private',rounds:15}},true),/fund your own game/);
assert.equal((await post('list',x)).canHost,true);
assert.equal((await post('list',x)).games.length,0);
let count=0;
for(let n=2;n<=8;n++)for(let h=0;h<=n;h++){
 const config={humans:h,npcs:n-h,visibility:'private',rounds:15};
 const {id}=await post('room',x,{config});
 const r=(await post('list',x)).rooms[0];
 assert.equal(r.id,id);assert.equal(r.seats.length,h);assert.equal(r.ready,h<=1);
 assert.equal((await post('list',y)).rooms.length,0);
 await post('cancel',x,{id,revision:0});count++;
}
const room=(humans,visibility='private')=>post('room',x,{config:{humans,npcs:8-humans,rounds:50,visibility}});
const {id}=await room(2);
const code=(await post('list',x)).rooms[0].seats[1].code;
const q={id,seat:1,revision:0,code};
await assert.rejects(post('quote',x,q));
await post('reserve',x,{...q,address:b.address});q.revision++;
assert.equal((await post('list',z,{code})).rooms.length,0);
assert.equal((await post('list',y)).rooms[0].invitation,1);
await assert.rejects(post('join',z,q));
await post('join',y,{...q,position:5});q.revision++;
await assert.rejects(post('position',x,{...q,position:5}));
await post('position',x,{...q,position:6});q.revision++;
await assert.rejects(post('cancel',y,q));
status.free=0;await assert.rejects(post('quote',x,q));status.free=3;
const {message,key,gas}=await post('quote',x,q);
assert(BigInt(gas)>0n&&BigInt(gas)<=2000000000000000n);
assert.match(message,/Ranked v7/);
await assert.rejects(post('start',x,{...q,key,gas,signature:await b.signMessage(message)}));
assert.equal(queued.length,0);
async function launch(id,revision){
 const {message,key,gas}=await post('quote',x,{id,revision});
 const body={id,revision,key,gas,signature:await a.signMessage(message)};
 await post('start',x,body);await assert.rejects(post('start',x,body));
 const view=await post('view',null,{id});
 assert.equal(view.stage,'start');
 assert.equal(view.seat,-1);
 assert(!('npcMemory' in view));
 const checkpoint=JSON.parse(await readFile('/secrets/'+id+'/state.json'));
 assert.equal(checkpoint.npcMemory.length,view.config.npcs);
}
await launch(id,3);assert.deepEqual(entries.at(-1).users,[a.address,b.address]);
assert.deepEqual(entries.at(-1).config.capitals,[6,5,2,3,4,1,0,7]);
const npc=(await room(0)).id;
await launch(npc,0);assert.deepEqual(entries.at(-1).users,[]);
const player={scope:'player'};
const directory=(login,extra={})=>post('list',login,{...player,...extra});
assert.deepEqual((await directory(x)).games.map(game=>game.id),[id]);
assert.deepEqual((await directory(y)).games.map(game=>game.id),[id]);
assert.deepEqual((await directory(z)).games,[]);
assert.deepEqual((await directory(null)).games,[]);
assert.deepEqual((await post('list',null,{scope:'jury'})).games.map(game=>game.id),[npc,id]);
const reserved=await room(2,'public');
await post('reserve',x,{...reserved,seat:1,revision:0,address:b.address});
assert(!(await directory(z)).rooms.some(r=>r.id===reserved.id));
assert(!(await directory(null)).rooms.some(r=>r.id===reserved.id));
assert((await directory(y)).rooms.some(r=>r.id===reserved.id&&r.invitation===1&&r.openPublicSeats===0));
assert((await directory(x)).rooms.some(r=>r.id===reserved.id&&r.host));
const pub=await room(2,'public');
assert((await directory(null)).rooms.some(r=>r.id===pub.id&&r.openPublicSeats===1));
const rows=await Promise.allSettled([y,z].map(w=>post('join',w,{...pub,revision:0,seat:1})));
assert.equal(rows.filter(r=>r.status==='fulfilled').length,1);
assert(!(await directory(null)).rooms.some(r=>r.id===pub.id));
assert.deepEqual(queued.map(q=>q[1].op),['sync','sync']);
console.log('PASS',count,'configurations, signed login/start, replay protection, private address, public seats, wallet-scoped matches and public race. No RPC.');
process.exit(0);
