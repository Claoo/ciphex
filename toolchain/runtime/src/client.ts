import { createConfig, ZamaSDK, memoryStorage } from "@zama-fhe/sdk";
import { EthersProvider, EthersSigner } from "@zama-fhe/sdk/ethers";
import { node } from "@zama-fhe/sdk/node";
import { sepolia } from "@zama-fhe/sdk/chains";
import { FetchRequest, JsonRpcProvider, Wallet } from "ethers";

/** No cleartext transport or legacy relayer client is admitted by this adapter. */
export async function makeClient(rpcUrl: string, key?: string) {
  const request = new FetchRequest(rpcUrl);
  request.timeout = 15000;
  const provider = new JsonRpcProvider(request, undefined, { batchMaxCount: 1 });
  const wallet = key ? new Wallet(key, provider) : undefined;
  const signer = wallet ? new EthersSigner({ signer: wallet }) : undefined;
  if (signer) await signer.refreshWalletAccount();
  const sdk = new ZamaSDK(createConfig({
    chains: [{ ...sepolia, network: rpcUrl }],
    provider: new EthersProvider({ provider }), signer,
    storage: memoryStorage,
    relayers: { [sepolia.id]: node({ timeout: 120000, debug: false }) },
  }));
  return { sdk, provider, wallet, close() { sdk.terminate(); provider.destroy(); } };
}
