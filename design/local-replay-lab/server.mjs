import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
import {simulate,choices,initialReserve} from './model.mjs';
import {createLocalService} from './service.mjs';
// JSON backend only. The main conversation owns the renderer and graphical UI.
export function makeServer(){const service=createLocalService();return createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://127.0.0.1');
  if(!/^127\.0\.0\.1(?::\d+)?$/.test(req.headers.host??'')){res.writeHead(403).end();return;}
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  if(req.method==='POST'&&url.pathname==='/api/local'){
   if(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host){res.writeHead(403).end();return;}
   let body='';for await(const chunk of req){body+=chunk;if(body.length>32000)throw Error('Request too large');}
   const data=await service(JSON.parse(body));
   res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(data));return;
  }
  if(req.method!=='GET'){res.writeHead(405).end();return;}
  if(url.pathname==='/'||url.pathname==='/health'){
   res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify({status:'ok',scope:'local synthetic backend only',schema:1,endpoints:['/api/profiles','/api/simulate?seats=4&rounds=35&seed=42&profile=adaptive','POST /api/local']}));return;
  }
  if(url.pathname==='/api/profiles'){
   const profiles=Array.from({length:7},(_,i)=>i+2).map(seats=>({seats,modes:choices(seats).map((rounds,i)=>({mode:['blitz','standard','campaign'][i],rounds,reserve:initialReserve(seats,rounds,'adaptive')}))}));
   res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify({schema:1,profiles}));return;
  }
  if(url.pathname==='/api/simulate'){
   const data=simulate({seats:Number(url.searchParams.get('seats')??4),rounds:Number(url.searchParams.get('rounds')??35),seed:Number(url.searchParams.get('seed')??42),profile:url.searchParams.get('profile')??'adaptive'});
   res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(data));return;
  }
  res.writeHead(404).end('Not found');
 }catch(error){res.writeHead(400,{'Content-Type':'application/json'}).end(JSON.stringify({error:error.message}));}
});}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const port=Number(process.argv[2]??8817);const server=makeServer();
 server.listen(port,'127.0.0.1',()=>console.log(`cipheX local replay: http://127.0.0.1:${port}/`));
}
