import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {publicFile} from './public-files.mjs';
import {readFile} from 'node:fs/promises';

// Execute the actual server dispatcher without booting RPC, signers or HTTP.
const source=await readFile(new URL('./server.mjs',import.meta.url),'utf8');
const dispatcher=source.slice(source.indexOf('async function directoryApi('),source.indexOf('\nexport async function start('));
test('Support dispatcher derives operator access only from an unexpired authenticated session',async()=>{
 const address='0x'+'ab'.repeat(20),logins=new Map([
  ['valid',{address,expires:Date.now()+60000}],
  ['expired',{address,expires:Date.now()-1}],
 ]);
 const context=vm.createContext({logins,challenges:new Map(),maintainers:new Set([address]),support:async()=>({api:async(body,auth)=>auth})});
 const api=new vm.Script(dispatcher+'\ndirectoryApi').runInContext(context);
 const valid=await api({op:'supportList',login:'valid'});assert.equal(valid.actor,address);assert.equal(valid.admin,true);
 for(const login of ['expired','forged',undefined]){
  const auth=await api({op:'supportList',login,admin:true,address});assert.equal(auth.actor,undefined);assert.equal(auth.admin,false);
 }
 assert.equal(logins.has('expired'),false);
});
test('Public proxy and server both allow library/support assets and exclude private service files',async()=>{
 const proxy=await readFile(new URL('./preview.mjs',import.meta.url),'utf8');
 assert.match(proxy,/publicFile\(path.pathname\)/);
 assert.match(source,/servePublic\(req,res,path\)/);
 for(const name of ['brand.css','ciphex-logo-relic-transparent-v2.png','match-library.mjs','match-library.css','support.html','support.mjs','support.css']){
  assert.equal(publicFile('/'+name),name,name);
 }
 for(const name of ['support-store.mjs','server.mjs','support-reports.json','../secrets/keeper']){
  assert.equal(publicFile('/'+name),null,name);
 }
});
