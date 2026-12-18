// Read-only public bytecode diagnostic. No wallet/key access.
import {readFile} from 'node:fs/promises';
import {JsonRpcProvider} from '/runner/node_modules/ethers/lib.esm/index.js';
const provider=new JsonRpcProvider('https://ethereum-sepolia-rpc.publicnode.com',undefined,{batchMaxCount:1});
const {addresses}=JSON.parse(await readFile('/staging/library-addresses.json','utf8'));
for(const name of Object.keys(addresses)){
 const a=JSON.parse(await readFile(`/runner/ranked/compiled/${name}.sol/${name}.json`,'utf8'));
 const code=await provider.getCode(addresses[name]);
 console.log(JSON.stringify({name,address:addresses[name],candidatePrefix:a.deployedBytecode.slice(0,130),chainPrefix:code.slice(0,130),links:a.deployedLinkReferences}));
}
provider.destroy();
