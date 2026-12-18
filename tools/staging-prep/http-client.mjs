import {request} from 'node:http';
import assert from 'node:assert/strict';
// Transport can point only to loopback. Preserve production server Host/Origin checks.
export function localApi(endpoint=process.env.STAGING_API_URL??'http://127.0.0.1:18869/api'){
 const url=new URL(endpoint);assert(url.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname)&&url.pathname==='/api'&&!url.username&&!url.password);
 return body=>new Promise((resolve,reject)=>{
  const req=request(url,{method:'POST',headers:{Host:'127.0.0.1:18869',Origin:'http://127.0.0.1:18869','X-Ranked':'1','Content-Type':'application/json'},timeout:150000},res=>{
   let raw='';res.on('data',b=>{raw+=b;if(raw.length>20_000_000)req.destroy(Error('STAGING_RESPONSE_TOO_LARGE'));});
   res.on('end',()=>{try{assert.equal(res.statusCode,200);const data=JSON.parse(raw);if(data.error){const error=new Error('STAGING_API_REJECTED');error.apiReason=data.error;throw error;}resolve(data);}catch(e){reject(e);}});
  });req.on('error',reject);req.on('timeout',()=>req.destroy(Error('STAGING_API_TIMEOUT')));req.end(JSON.stringify(body));
 });
}
