// Read-only chain validation; writes only a public verified inventory on staging.
import assert from 'node:assert/strict';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {JsonRpcProvider,keccak256} from '/runner/node_modules/ethers/lib.esm/index.js';
import {LIBRARIES,verifyLibraries,parsePublicJSON} from './library-verification.mjs';
let phase='RPC_CHAIN',library=null;
async function publicJSON(path,kind){phase='READ_'+kind;const text=await readFile(path,'utf8');phase='PARSE_'+kind;return parsePublicJSON(text);}
async function main(){
 const provider=new JsonRpcProvider(process.env.SOLO_RPC??'https://ethereum-sepolia-rpc.publicnode.com',undefined,{batchMaxCount:1});assert.equal(Number((await provider.getNetwork()).chainId),11155111);
 const input=await publicJSON('/staging/library-addresses.json','INVENTORY'),addresses=input.addresses??input,artifacts={};
 for(const name of LIBRARIES){library=name;artifacts[name]=await publicJSON('/runner/ranked/compiled/'+name+'.sol/'+name+'.json','ARTIFACT');}
 phase='VALIDATE_INVENTORY';library=null;
 const libraries=await verifyLibraries({artifacts,addresses,getCode:a=>provider.getCode(a),hash:keccak256,onStage:(p,n)=>{phase=p;library=n;}});
 const record={schema:1,chainId:11155111,kind:'candidate-byte-exact-libraries',libraries};
 phase='WRITE_VERIFIED_INVENTORY';library=null;
 await writeFile('/staging/verified-libraries.json.tmp',JSON.stringify(record,null,2)+'\n',{mode:0o600});await rename('/staging/verified-libraries.json.tmp','/staging/verified-libraries.json');
 console.log(JSON.stringify({verified:true,...record}));
}
main().catch(error=>{
 const details={error:'LIBRARY_VERIFICATION_FAILED',phase,library};
 if(error.diagnostic){for(const k of ['reason','expectedBytes','actualBytes','firstMismatchByte'])details[k]=error.diagnostic[k];}
 else if(['ENOENT','EACCES','EPERM','NETWORK_ERROR','TIMEOUT','SERVER_ERROR','BAD_DATA'].includes(error.code))details.code=error.code;
 else if(error instanceof SyntaxError)details.code='INVALID_JSON';
 else if(error.code==='ERR_ASSERTION')details.code='ARTIFACT_OR_LINK_VALIDATION';
 console.error(JSON.stringify(details));process.exitCode=1;
});
