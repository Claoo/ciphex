// Read-only exercise of the ACTUAL packaged public client. No signer, RPC or wallet API.
import {createServer} from 'node:http';
import {readFile,readdir} from 'node:fs/promises';
import {publicFile,servePublic} from '../../ranked/public-files.mjs';
const root=new URL('../../',import.meta.url),port=8830,origin=`http://127.0.0.1:${port}`;
const games=new Map();
for(const name of await readdir(new URL('artifacts/local-contracts/archives/',root))){
 if(!name.endsWith('.json'))continue;
 const d=JSON.parse(await readFile(new URL('artifacts/local-contracts/archives/'+name,root),'utf8'));
 if(d.stage!=='complete'||!d.game?.frames?.length)continue;
 const n=d.config.humans+d.config.npcs,names=Array.from({length:n},(_,i)=>i===0?'Local test seat':'NPC '+i),users=Array.from({length:n},(_,i)=>'0x'+String(i+1).repeat(40));
 const last=d.game.frames.at(-1),first=d.game.frames[0];
 games.set(d.id,{...d.game,users,names,accounts:[],addresses:{},match:null,seat:-1,config:d.config,economy:d.economy,
  stage:'complete',complete:true,canAct:false,canRetrySetup:false,since:first.at,changed:last.at,history:[],receipts:[],guestSeats:[],openGuestSeats:[],openGuest:false,
  finish:{winner:d.results.winner??n,moves:last.step,at:last.at},
  settlement:{payouts:d.results.payouts.map(p=>({...p,protected:Math.max(0,p.paid-(p.prize??0)),loot:0})),sponsor:{paid:d.results.sponsorPaid}},
 });
}
const banner='<div role="note" style="padding:8px;text-align:center;background:#403016;color:#ffe0a2">PUBLIC CLIENT PREVIEW · recorded local FHE mock · read-only · no wallet or RPC operations</div>';
createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
 const json=(code,value)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
 try{
  if(req.headers.host!==`127.0.0.1:${port}`||req.headers.origin&&req.headers.origin!==origin)return json(403,{error:'Loopback only'});
  const url=new URL(req.url,origin);
  if(req.method==='POST'&&url.pathname==='/api'){
   if(req.headers.origin!==origin||req.headers['x-ranked']!=='1')return json(403,{error:'Same-origin Ranked client required'});
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>16000)throw Error('Request too large');}
   const body=JSON.parse(raw);
   if(body.op==='view'){const game=games.get(body.id);return game?json(200,game):json(404,{error:'Fixture not found'});}
   if(body.op==='list')return json(200,{actor:null,canHost:false,ready:true,v8Ready:true,v9Ready:true,adaptiveReady:false,creditChoice:false,credits:null,free:0,share:'0',held:0,treasury:0,rooms:[],openGuests:[],games:[...games.values()].map(g=>({id:g.id,names:g.names,users:g.users,config:g.config,stage:'complete',step:g.frames.at(-1).step,winner:g.finish.winner,since:g.since,startedAt:g.since,endedAt:g.changed}))});
   return json(405,{error:'Read-only public client preview. Wallet, payment and game mutations are unavailable.'});
  }
  if(!['GET','HEAD'].includes(req.method))return json(405,{error:'Read-only'});
  const file=publicFile(url.pathname);
  if(file?.endsWith('.html')){
   const html=(await readFile(new URL('ranked/public/'+file,root),'utf8')).replace('<body>','<body>'+banner);
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(req.method==='HEAD'?undefined:html);
  }
  if(file==='ethers.mjs'){
   const js=await readFile(new URL('artifacts/optimization-bench-20261218/node_modules/ethers/dist/ethers.min.js',root));
   res.writeHead(200,{'Content-Type':'text/javascript'});return res.end(req.method==='HEAD'?undefined:js);
  }
  if(!await servePublic(req,res,url.pathname)){json(404,{error:'Not public'});}
 }catch(e){if(res.headersSent)res.destroy();else json(400,{error:e.message});}
}).listen(port,'127.0.0.1',()=>console.log(`${origin}/ · ${games.size} archived local fixtures · READ ONLY`));
