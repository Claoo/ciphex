import {stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';

const rootFiles=new Set([
 'index.html','how-to-play.html','support.html','brand.css','ciphex-logo-relic-transparent-v2.png',
 ...['landing','directory','match-library','support','openings','profiles','replay','checkout-flow','entry-flow','topology-catalog','game','app','auth','finance','credits','rules','maps','tutorials','fx','ethers'].map(x=>x+'.mjs'),
 ...['style','directory','landing','match-library','support'].map(x=>x+'.css'),
 'encrypt.js','sw.js','icon-192.png','icon-512.png','player.webmanifest','jury.webmanifest',
]);
const shellRoutes=new Set(['/','/player','/jury','/matches','/create','/archives']);
export const publicTypes={mjs:'text/javascript; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',html:'text/html; charset=utf-8',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',svg:'image/svg+xml',mp4:'video/mp4',webmanifest:'application/manifest+json',json:'application/json',vtt:'text/vtt; charset=utf-8',srt:'application/x-subrip',txt:'text/plain; charset=utf-8'};

// Both the external proxy and app use this same deliberately narrow policy.
export function publicFile(pathname){
 if(shellRoutes.has(pathname))return 'index.html';
 if(pathname==='/how-to-play')return 'how-to-play.html';
 if(typeof pathname!=='string'||!pathname.startsWith('/')||/[\\%?#\0]/.test(pathname))return null;
 const name=pathname.slice(1);
 if(rootFiles.has(name))return name;
 if(/^presentation\/(?:[a-z0-9][a-z0-9-]*\/)*[a-z0-9][a-z0-9-]*\.(?:mjs|css|png|jpg|webp|svg)$/.test(name))return name;
 if(/^learning\/(?:[a-z0-9][a-z0-9-]*\/)*[a-z0-9][a-z0-9-]*\.(?:mjs|css|json|png|svg)$/.test(name))return name;
 if(/^tutorials\/(?:transparent-v3\/)?[a-z0-9][a-z0-9-]*\.(?:mp4|png|jpg|jpeg|vtt|srt|txt|json)$/.test(name))return name;
 return null;
}

export function byteRange(header,length){
 if(!header)return null;
 const m=/^bytes=(\d*)-(\d*)$/.exec(header);
 if(!m||(!m[1]&&!m[2]))return false;
 const a=m[1]?Number(m[1]):Math.max(0,length-Number(m[2]));
 const b=m[1]&&m[2]?Math.min(length-1,Number(m[2])):length-1;
 if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<0||a>=length||a>b)return false;
 return {start:a,end:b};
}

export async function servePublic(req,res,pathname,{base=new URL('./public/',import.meta.url)}={}){
 if(!['GET','HEAD'].includes(req.method))return false;
 const name=publicFile(pathname);if(!name)return false;
 const url=new URL(name,base),mime=publicTypes[name.split('.').at(-1)];
 let info;try{info=await stat(url);}catch(e){if(e.code==='ENOENT'){res.writeHead(404);res.end();return true;}throw e;}
 if(!info.isFile())return false;
 const video=mime==='video/mp4',range=video?byteRange(req.headers.range,info.size):null;
 if(video){res.setHeader('Accept-Ranges','bytes');res.setHeader('Cache-Control','public, max-age=3600');}
 if(range===false){res.writeHead(416,{'Content-Range':'bytes */'+info.size});res.end();return true;}
 const {start,end}=range??{start:0,end:info.size-1};
 res.setHeader('Content-Type',mime);res.setHeader('Content-Length',range?end-start+1:info.size);
 if(range)res.setHeader('Content-Range',`bytes ${start}-${end}/${info.size}`);
 res.writeHead(range?206:200);
 if(req.method==='HEAD'||!info.size){res.end();return true;}
 // Stream media: do not load a whole 1080p movie into the small production VM.
 await pipeline(createReadStream(url,range?{start,end}:undefined),res);
 return true;
}
