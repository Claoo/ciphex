import {request as httpRequest} from 'node:http';
import {request as httpsRequest} from 'node:https';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
export const PRODUCTION_API='https://ciphex-v7.duckdns.org/api';
export const PRODUCTION_DEPLOYMENT='adaptive-live-20261218';
export const PRODUCTION_KEEPER='0xf8bec33ea7ca978e1790427f7f082593098af18f';
export const PRODUCTION_IMAGE='us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app@sha256:96d2b347a098be3dc0d63f5acbe9181f9d386f9084a58024cf9cad934d46ecdf';
const addr=a=>typeof a==='string'&&/^0x[0-9a-f]{40}$/i.test(a)&&!/^0x0{40}$/i.test(a);
export function endpointPolicy(endpoint,env){
 const url=new URL(endpoint);assert(!url.username&&!url.password&&!url.search&&!url.hash&&url.pathname==='/api','Unexpected API URL');
 const production=env.CIPHEX_PRODUCTION_ACCEPTANCE==='1';
 if(production){assert.equal(endpoint,PRODUCTION_API,'Production smoke must use the exact HTTPS API');assert.equal(env.CIPHEX_ADAPTIVE_DEPLOYMENT,PRODUCTION_DEPLOYMENT,'Explicit production deployment required');}
 else assert(url.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname),'Only loopback is allowed without production opt-in');
 return {url,production};
}
export function verifyProductionManifest(manifest){
 assert(manifest?.schema===1&&manifest.chainId===11155111&&manifest.rulesetId==='ranked-v9-adaptive-1');
 assert.equal(manifest.deploymentId,PRODUCTION_DEPLOYMENT);assert.equal(manifest.image,PRODUCTION_IMAGE);assert.equal(manifest.keeper?.toLowerCase(),PRODUCTION_KEEPER);
 assert(/^[0-9a-f]{64}$/.test(manifest.bundleHash));assert(/^[0-9a-f]{64}$/.test(manifest.topologyHash));
 for(const field of ['model','factory','checkout','token','backing'])assert(addr(manifest[field]),'Invalid public manifest address');
 return manifest;
}
export function verifyProductionReady(info,manifest){
 verifyProductionManifest(manifest);assert.equal(info.adaptiveReady,true);assert.equal(info.ready,true);assert.equal(info.rulesetId,manifest.rulesetId);
 assert.equal(info.capacity?.limit,10);assert(Number.isInteger(info.capacity.active)&&info.capacity.active>=0&&info.capacity.active<=10);
 const live=info.adaptiveDeployment;assert(live);for(const field of ['deploymentId','chainId','rulesetId','bundleHash','topologyHash'])assert.equal(live[field],manifest[field],'Public deployment differs: '+field);
 for(const field of ['model','factory','checkout'])assert.equal(live[field]?.toLowerCase(),manifest[field].toLowerCase(),'Public address differs: '+field);
 assert.deepEqual(live.codeHashes,manifest.codeHashes,'Public runtime hashes differ');
 return true;
}
export function sendJson(url,body){return new Promise((resolve,reject)=>{
 const req=(url.protocol==='https:'?httpsRequest:httpRequest)(url,{method:'POST',rejectUnauthorized:true,headers:{Host:url.host,Origin:url.origin,'X-Ranked':'1','Content-Type':'application/json'},timeout:150000},res=>{
  let raw='';res.on('data',b=>{raw+=b;if(raw.length>20_000_000)req.destroy(Error('ACCEPTANCE_RESPONSE_TOO_LARGE'));});
  res.on('end',()=>{try{assert.equal(res.statusCode,200);const data=JSON.parse(raw);if(data.error){const error=new Error('ACCEPTANCE_API_REJECTED');error.apiReason=data.error;throw error;}resolve(data);}catch(e){reject(e);}});
 });req.on('error',reject);req.on('timeout',()=>req.destroy(Error('ACCEPTANCE_API_TIMEOUT')));req.end(JSON.stringify(body));
});}
// Loopback remains the default. Production requires both exact opt-in identity
// and read-only public readiness before every non-read request, including login.
export function localApi(endpoint=process.env.STAGING_API_URL??'http://127.0.0.1:18869/api',{
 env=process.env,transport=sendJson,loadManifest=async()=>JSON.parse(await readFile('/adaptive/manifest.json','utf8')),
}={}){
 const {url,production}=endpointPolicy(endpoint,env);let manifest;
 const readonly=new Set(['list','view','sessionEpoch']);
 return async body=>{
  if(production){manifest??=verifyProductionManifest(await loadManifest());
   if(!readonly.has(body.op))verifyProductionReady(await transport(url,{op:'list'}),manifest);
   const result=await transport(url,body);if(body.op==='list')verifyProductionReady(result,manifest);return result;
  }
  return transport(url,body);
 };
}
