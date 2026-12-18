import {createServer} from 'node:http';
import {readFile,realpath} from 'node:fs/promises';
import path from 'node:path';

export async function serve(service,{root,port=8820}) {
  if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid local port');
  const allowed=['design/local-app','ranked/public','design/board-probe'];
  const types={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2','.mp4':'video/mp4','.webm':'video/webm','.ico':'image/x-icon'};
  const server=createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
    const reply=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));};
    try{
      if(req.headers.host!==`127.0.0.1:${port}`)return reply(403,{ok:false,error:'Loopback host only'});
      if(req.headers.origin&&req.headers.origin!==`http://127.0.0.1:${port}`)return reply(403,{ok:false,error:'Same-origin requests only'});
      const url=new URL(req.url,`http://127.0.0.1:${port}`);
      if(req.method==='GET'&&url.pathname==='/api/local-contracts/health')return reply(200,{ok:true,data:{status:'ready',...service.info()}});
      if(req.method==='POST'&&url.pathname==='/api/local-contracts'){
        if(!req.headers['content-type']?.startsWith('application/json')||req.headers['x-ciphex-local']!=='1')return reply(403,{ok:false,error:'Local JSON client required'});
        let body='';for await(const chunk of req){body+=chunk;if(body.length>32000)throw Error('Request too large');}
        return reply(200,{ok:true,data:await service.api(JSON.parse(body))});
      }
      if(req.method!=='GET')return reply(405,{ok:false,error:'Method not allowed'});
      if(url.pathname==='/'){res.writeHead(302,{Location:'/design/local-app/index.html'});res.end();return;}
      const relative=decodeURIComponent(url.pathname).replace(/^\//,'');
      const base=allowed.find(prefix=>relative.startsWith(prefix+'/'));
      if(!base||!types[path.extname(relative)])return reply(404,{ok:false,error:'Not found'});
      const target=await realpath(path.resolve(root,relative)),boundary=await realpath(path.join(root,base));
      if(!target.startsWith(boundary+path.sep))return reply(403,{ok:false,error:'Outside local public files'});
      const body=await readFile(target);res.writeHead(200,{'Content-Type':types[path.extname(target)]});res.end(body);
    }catch(error){reply(error.code==='ENOENT'?404:400,{ok:false,error:String(error.shortMessage??error.message).slice(0,2000)});}
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
  console.log(`cipheX LOCAL CONTRACTS · http://127.0.0.1:${port}/ · chain 31337 · FHE mock · no real funds`);
  return server;
}
