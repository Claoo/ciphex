import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {publicFile,servePublic,byteRange} from './public-files.mjs';

test('Public routes/assets admit release content and reject workspace, private files and traversal',()=>{
 for(const p of ['/','/player','/jury','/matches','/create','/archives'])assert.equal(publicFile(p),'index.html');
 assert.equal(publicFile('/how-to-play'),'how-to-play.html');
 for(const p of ['/presentation/board.mjs','/presentation/material/assets/ship.png','/learning/studies/octans.json','/tutorials/transparent-v3/01-trailer-chapters.vtt']){
  assert.ok(publicFile(p),p);
 }
 for(const p of ['/server.mjs','/support-store.mjs','/presentation/test.test.mjs','/presentation/../server.mjs','/learning/%2e%2e/secrets.json','/learning/x\\y.json','/design/local-app/app.mjs','/api','/secrets/keeper','/learning/.env'])assert.equal(publicFile(p),null,p);
});
test('Video byte ranges include suffix and reject unsatisfiable/malformed requests',()=>{
 assert.deepEqual(byteRange('bytes=2-5',10),{start:2,end:5});
 assert.deepEqual(byteRange('bytes=-3',10),{start:7,end:9});
 assert.deepEqual(byteRange('bytes=8-',10),{start:8,end:9});
 for(const r of ['bytes=10-','bytes=6-2','bytes=-0','bytes=-','bytes=1-2,4-5','bytes=1e2-','bytes=999999999999999999999-'])assert.equal(byteRange(r,10),false,r);
});
test('HTTP release assets stream correctly for GET/HEAD/range, with private paths unavailable',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'ciphex-public-'));let server;
 try{
  await mkdir(join(folder,'tutorials'));await writeFile(join(folder,'tutorials','sample.mp4'),Buffer.from('0123456789'));
  await writeFile(join(folder,'index.html'),'<main>Public shell</main>');await writeFile(join(folder,'support-store.mjs'),'PRIVATE');
  server=createServer(async(req,res)=>{if(!await servePublic(req,res,new URL(req.url,'http://local').pathname,{base:pathToFileURL(folder+'/')})){res.writeHead(403);res.end();}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
  const shell=await fetch(base+'/matches');assert.equal(await shell.text(),'<main>Public shell</main>');
  const video=await fetch(base+'/tutorials/sample.mp4',{headers:{Range:'bytes=2-5'}});assert.equal(video.status,206);assert.equal(video.headers.get('Content-Range'),'bytes 2-5/10');assert.equal(await video.text(),'2345');
  const head=await fetch(base+'/tutorials/sample.mp4',{method:'HEAD'});assert.equal(head.headers.get('Content-Length'),'10');assert.equal(await head.text(),'');
  assert.equal((await fetch(base+'/tutorials/sample.mp4',{headers:{Range:'bytes=20-'}})).status,416);
  assert.equal((await fetch(base+'/support-store.mjs')).status,403);
  assert.equal((await fetch(base+'/matches',{method:'POST'})).status,403);
 }finally{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await rm(folder,{recursive:true,force:true});}
});
