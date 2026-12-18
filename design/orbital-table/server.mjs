import http from 'node:http';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(fileURLToPath(new URL('../../',import.meta.url)));
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.mjs':'text/javascript','.md':'text/plain; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.mp4':'video/mp4','.json':'application/json'};
http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://127.0.0.1');
  let pathname=decodeURIComponent(url.pathname);
  if(pathname==='/'){res.writeHead(302,{Location:'/design/orbital-table/index.html'});res.end();return}
  // Only preview files, public geometry and the explicitly reviewed reference media.
  const allowed=pathname.startsWith('/design/orbital-table/')||/^\/ranked\/public\/(rules|maps)\.mjs$/.test(pathname)||/^\/videos\/tutorials\/(00-ciphex-commercial-trailer\.mp4|commercial\/art-(battle|capital|fhe)\.jpg)$/.test(pathname);
  const file=path.resolve(root,'.'+pathname);
  const inPreview=!pathname.startsWith('/design/orbital-table/')||file.startsWith(path.join(root,'design','orbital-table')+path.sep);
  if(!allowed||!inPreview||!file.startsWith(root+path.sep)||!['GET','HEAD'].includes(req.method)){res.writeHead(404);res.end();return}
  const info=await stat(file);if(!info.isFile())throw Error('Not a file');
  const headers={'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
  const range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
  let start=0,end=info.size-1,status=200;
  if(range){start=Number(range[1]);end=Math.min(end,range[2]?Number(range[2]):end);if(start>end){res.writeHead(416,{'Content-Range':`bytes */${info.size}`});res.end();return}status=206;headers['Content-Range']=`bytes ${start}-${end}/${info.size}`}
  headers['Content-Length']=end-start+1;headers['Accept-Ranges']='bytes';res.writeHead(status,headers);
  if(req.method==='HEAD')res.end();else createReadStream(file,{start,end}).pipe(res);
 }catch{res.writeHead(404);res.end('Not found')}
}).listen(18881,'127.0.0.1',()=>console.log('Orbital Table preview: http://127.0.0.1:18881'));
