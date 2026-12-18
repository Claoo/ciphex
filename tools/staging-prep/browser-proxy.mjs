// Local browser bridge to an IAP tunnel. No keys, signer, or alternate data source.
import {createServer,request} from 'node:http';
import {pipeline} from 'node:stream/promises';
import {publicFile} from '../../ranked/public-files.mjs';
const origin='http://127.0.0.1:18883';
createServer(async(req,res)=>{
 try{
  if(req.headers.host!=='127.0.0.1:18883')throw Error('host');
  const url=new URL(req.url,origin);if(url.origin!==origin)throw Error('origin');
  const api=req.method==='POST'&&url.pathname==='/api';
  const asset=['GET','HEAD'].includes(req.method)&&publicFile(url.pathname);
  if(!asset&&!(api&&req.headers.origin===origin&&req.headers['x-ranked']==='1'))throw Error('route');
  let body;
  if(api){const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>32000)throw Error('size');chunks.push(chunk);}body=Buffer.concat(chunks);}
  const headers={host:'127.0.0.1:18869'};
  if(req.headers.range)headers.range=req.headers.range;
  if(api)Object.assign(headers,{origin:'http://127.0.0.1:18869','x-ranked':'1','content-type':'application/json','content-length':body.length});
  const upstream=await new Promise((resolve,reject)=>{
   const r=request({hostname:'127.0.0.1',port:18882,path:url.pathname+url.search,method:req.method,headers,timeout:150000},resolve);
   r.on('error',reject);r.on('timeout',()=>r.destroy(Error('timeout')));r.end(body);
  });
  res.writeHead(upstream.statusCode,upstream.headers);await pipeline(upstream,res);
 }catch{if(res.headersSent)res.destroy();else res.writeHead(403,{'cache-control':'no-store'}).end();}
}).listen(18883,'127.0.0.1',()=>console.log('STAGING_BROWSER_PROXY http://127.0.0.1:18883 → IAP loopback18882 only'));
