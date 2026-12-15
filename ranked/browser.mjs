import {JsonRpcProvider} from 'ethers';
import {createConfig,ZamaSDK,memoryStorage} from '@zama-fhe/sdk';
import {EthersProvider} from '@zama-fhe/sdk/ethers';
import {web} from '@zama-fhe/sdk/web';
import {sepolia} from '@zama-fhe/sdk/chains';
let sdk;
function encryptionSdk(){
 const network='https://ethereum-sepolia-rpc.publicnode.com';
 return sdk??=new ZamaSDK(createConfig({chains:[{...sepolia,network}],provider:new EthersProvider({provider:new JsonRpcProvider(network)}),storage:memoryStorage,relayers:{[sepolia.id]:web({offloadEncrypt:false,timeout:120000})}}));
}
export async function encrypt(values,contractAddress,userAddress){
 return encryptionSdk().encrypt({values:values.map(value=>({type:'euint16',value:BigInt(value)})),contractAddress,userAddress});
}
export async function encryptEntry(value,contractAddress,userAddress){
 return encryptionSdk().encrypt({values:[{type:'euint64',value}],contractAddress,userAddress});
}
