import {publicFile} from './public-files.mjs';
import {createServer,request} from 'node:http';
import {readFile} from 'node:fs/promises';
import {pipeline} from 'node:stream/promises';

const local='127.0.0.1:18869';
const originFile=process.env.RANKED_PREVIEW_ORIGIN_FILE??'/preview/origin';
const redirectBase=(process.env.RANKED_REDIRECT_URL??'').replace(/\/+$/,'');


createServer(async(req,res)=>{
 try{
  if(redirectBase){
   const u=new URL(req.url||'/',redirectBase);
   const targetPath=publicFile(u.pathname)?u.pathname:'/';
   const location=redirectBase+targetPath+u.search;
   res.writeHead(req.method==='GET'||req.method==='HEAD'?301:308,{Location:location,'Cache-Control':'no-store'});
   res.end();
   return;
  }
  const origin=(await readFile(originFile,'utf8')).trim();
  const publicUrl=new URL(origin);
  if(publicUrl.protocol!=='https:'||publicUrl.origin!==origin||publicUrl.host!==req.headers.host){
   res.writeHead(404).end();return;
  }
  const path=new URL(req.url,origin);
  if(path.origin!==origin){res.writeHead(403).end();return}
  const api=req.method==='POST'&&path.pathname==='/api';
  const asset=(req.method==='GET'||req.method==='HEAD')&&Boolean(publicFile(path.pathname));
  if(!asset&&(!api||req.headers.origin!==origin||req.headers['x-ranked']!=='1')){
   res.writeHead(403).end();return;
  }
  let body;
  if(api){
   const chunks=[];let size=0;
   for await(const chunk of req){
    size+=chunk.length;
    if(size>32000){res.writeHead(413).end();return}
    chunks.push(chunk);
   }
   body=Buffer.concat(chunks,size);
  }
  const headers={host:local};
  if(req.headers.range)headers.range=req.headers.range;
  if(api)Object.assign(headers,{origin:'http://'+local,'x-ranked':'1','x-ranked-preview':origin,
   'content-type':'application/json','content-length':body.length});
  const upstream=await new Promise((resolve,reject)=>{
   const forwarded=request({
    hostname:'play',port:8082,path:path.pathname+path.search,method:req.method,headers,timeout:45000,
   },resolve);
   forwarded.on('timeout',()=>forwarded.destroy(Error('Ranked upstream timeout')));
   forwarded.on('error',reject);forwarded.end(body);
  });
  res.writeHead(upstream.statusCode,upstream.headers);
  await pipeline(upstream,res);
 }catch{
  if(res.headersSent)res.destroy();
  else res.writeHead(503,{'cache-control':'no-store','content-type':'text/plain'}).end('HexOrion preview is starting. Try again shortly.');
 }
}).listen(8080,'0.0.0.0');
