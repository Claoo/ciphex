import {JsonRpcProvider} from 'ethers';
import {createConfig,ZamaSDK,memoryStorage} from '@zama-fhe/sdk';
import {EthersProvider} from '@zama-fhe/sdk/ethers';
import {web} from '@zama-fhe/sdk/web';
import {sepolia} from '@zama-fhe/sdk/chains';
let sdk;
export async function encrypt(values,contractAddress,userAddress){
 const network='https://ethereum-sepolia-rpc.publicnode.com';
 if(!sdk)sdk=new ZamaSDK(createConfig({chains:[{...sepolia,network}],provider:new EthersProvider({provider:new JsonRpcProvider(network)}),storage:memoryStorage,relayers:{[sepolia.id]:web({offloadEncrypt:false,timeout:120000})}}));
 return sdk.encrypt({values:values.map(value=>({type:'euint16',value:BigInt(value)})),contractAddress,userAddress});
}
