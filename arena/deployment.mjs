import {ContractFactory,getAddress} from 'ethers';
export function linkedFactory(artifact,libraries){
 let code=artifact.bytecode.slice(2);
 for(const names of Object.values(artifact.linkReferences))for(const [name,refs]of Object.entries(names)){
  if(!libraries[name])throw Error('Missing library '+name);const address=getAddress(libraries[name]).slice(2).toLowerCase();
  for(const ref of refs){if(ref.length!==20)throw Error('Unexpected link width');const start=ref.start*2;code=code.slice(0,start)+address+code.slice(start+ref.length*2);}
 }
 if(!/^[a-f0-9]+$/i.test(code))throw Error('Unlinked bytecode');return new ContractFactory(artifact.abi,'0x'+code);
}
