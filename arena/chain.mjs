import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Contract, JsonRpcProvider, Wallet, getAddress, keccak256, parseEther } from 'ethers';
import { createConfig, memoryStorage, ZamaSDK } from '@zama-fhe/sdk';
import { EthersProvider } from '@zama-fhe/sdk/ethers';
import { sepolia } from '@zama-fhe/sdk/chains';
import { node } from '@zama-fhe/sdk/node';
import { estimateForLabel } from './funding.mjs';
import {checkGasFunding,transactionGasCeiling,networkGasLimit} from './gas-policy.mjs';
import { chainId, rpcUrl } from './session.mjs';

export const EVIDENCE = process.env.SOLO_EVIDENCE ?? '/evidence';
const secret = process.env.SOLO_KEEPER_FILE ?? '/run/secrets/keeper';

export async function keeperWallet(provider) {
  return new Wallet((await readFile(secret, 'utf8')).trim(), provider);
}

export async function readRecord(path, fallback = null) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

export async function writeRecord(path, data) {
  const staged = path + '.tmp';
  await writeFile(staged, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
  await rename(staged, path);
}

export function newProvider() {
  return new JsonRpcProvider(process.env.SOLO_RPC ?? rpcUrl, undefined, { batchMaxCount: 1 });
}

export async function ensureSepolia(provider) {
  if (Number(await provider.send('eth_chainId', [])) !== chainId) throw Error('Sepolia required');
}

export function publicDecryptor(provider) {
  const sdk = new ZamaSDK(createConfig({
    chains: [{ ...sepolia, network: process.env.SOLO_RPC ?? rpcUrl }],
    provider: new EthersProvider({ provider }), storage: memoryStorage,
    relayers: { [chainId]: node({ timeout: 90_000 }) },
  }));
  return async handle => {
    const result = await sdk.decryption.decryptPublicValues([handle]);
    return [result.clearValues[handle], result.decryptionProof];
  };
}

export async function signerQueue(provider, {
  deploymentMargin = 25n, evidence = EVIDENCE,
  budget = parseEther(process.env.SOLO_BUDGET ?? '0.005'), guard, window = 1, networkGasCeiling = false,
} = {}) {
  if(deploymentMargin<15n||deploymentMargin>25n)throw Error('Invalid deployment margin');
  if(typeof networkGasCeiling!=='boolean'||(networkGasCeiling&&typeof guard!=='function'))throw Error('Network gas policy requires a registered-job guard');
  await ensureSepolia(provider);
  const wallet = await keeperWallet(provider);
  const journalPath = join(evidence, 'transactions.json');
  const journal = await readRecord(journalPath, { receipts: [], pending: null });
  if (!Number.isInteger(window) || window < 1 || window > 5 || (window > 1 && !guard)) throw Error('Invalid sender window');
  // Keep the legacy pending head. Only the multi-match signer can append a suffix.
  let pending = [journal.pending, ...(journal.queued ?? [])].filter(Boolean);
  if (pending.length > window || (!journal.pending && pending.length)) throw Error('Incompatible sender journal');
  for (const [i,entry] of pending.entries()) {
    const previous = i ? pending[i-1] : journal.receipts.at(-1);
    if (keccak256(entry.raw) !== entry.hash ||
        (window > 1 && previous && entry.preflight.nonce !== previous.preflight.nonce+1))
      throw Error('Inconsistent signed transaction journal');
  }
  const accepted = new Set();
  async function persist(receipts, next) {
    await writeRecord(journalPath, {receipts,pending:next[0]??null,...(next.length>1?{queued:next.slice(1)}:{})});
    journal.receipts = receipts;
    pending = next;
  }
  let queue = Promise.resolve();

  function serial(action) {
    const next = queue.then(action);
    queue = next.catch(() => {});
    return next;
  }

  async function broadcast({hash,raw}) {
    try {
      const tx=await provider.broadcastTransaction(raw);
      if(tx.hash!==hash)throw Error('Broadcast hash mismatch');
    } catch (error) {
      if (!await provider.getTransaction(hash)) throw error;
    }
    accepted.add(hash);
  }

  async function collect() {
    const { hash, label, preflight } = pending[0];
    let receipt = await provider.getTransactionReceipt(hash);
    if (!receipt) {
      if (!accepted.has(hash)) await broadcast(pending[0]);
      try { receipt = await provider.waitForTransaction(hash, 1, 45_000); }
      finally {
        if (!receipt) accepted.delete(hash);
      }
    }
    if (!receipt) throw Error('Awaiting the Sepolia receipt');
    if (receipt.hash !== hash || receipt.from !== wallet.address) throw Error('Receipt identity mismatch');
    const row = {
      label, hash, preflight, observedAt: Date.now(), status: receipt.status, block: receipt.blockNumber,
      contractAddress: receipt.contractAddress, gasUsed: String(receipt.gasUsed), costWei: String(receipt.fee),
    };
    await serial(async()=>{
      if(pending[0]?.hash!==hash)throw Error('Receipt order mismatch');
      await persist([...journal.receipts,row], pending.slice(1));
      accepted.delete(hash);
    });
    return row;
  }

  // Only one collector advances the confirmed prefix. Network receipt waits
  // never own the lock protecting nonce assignment and journal replacement.
  let collecting;
  async function reconcile(prefix='') {
    let result=null;
    while (pending.some(p=>p.label.startsWith(prefix))) {
      collecting ??= collect().finally(()=>{collecting=undefined});
      result=await collecting;
    }
    return result;
  }

  async function dispatch(label, transaction) {
    if(window===1)await reconcile();
    const entry=await serial(async () => {
      const previous = journal.receipts.findLast(row => row.label === label && row.status === 1);
      if (previous) return previous;
      const existing=pending.find(p=>p.label===label);
      if(existing)return existing;
      if(pending.length>=window || pending.some(p=>!accepted.has(p.hash)))throw Error('Pending sender reconciliation');
      await ensureSepolia(provider);
      const { nonce: expectedNonce, ...request } = transaction;
      const call = { ...request, from: wallet.address, value: 0n };
      const [estimate, fees, balance, remote, block] = await Promise.all([
        estimateForLabel(provider,call,label,journal.receipts), provider.getFeeData(),
        provider.getBalance(wallet.address), provider.send('eth_getTransactionCount', [wallet.address, 'pending']).then(Number),
        networkGasCeiling?provider.getBlock('latest'):Promise.resolve(null),
      ]);
      const nonce=pending.length ? pending.at(-1).preflight.nonce+1 : remote;
      if(remote>nonce)throw Error('Unexpected transaction in sponsor account');
      if (expectedNonce !== undefined && expectedNonce !== nonce) throw Error('Solo deployment nonce changed');
      const factor = !call.to && estimate > 13_400_000n ? 100n + deploymentMargin : 125n;
      const padded = (estimate * factor + 99n) / 100n;
      const network = networkGasCeiling?networkGasLimit(estimate,padded,block):null;
      const gasLimit = network?.gasLimit??padded;
      const priority = fees.maxPriorityFeePerGas ?? 1n;
      const maxFee = fees.maxFeePerGas ?? (fees.gasPrice ?? 1n) * 2n + priority;
      const cost = gasLimit * maxFee;
      const spent = journal.receipts.reduce((total, entry) => total + BigInt(entry.costWei), 0n);
      const reserved=pending.map(({label,preflight})=>({label,preflight,costWei:preflight.maxCostWei}));
      const reservedCost=reserved.reduce((v,r)=>v+BigInt(r.costWei),0n);
      const maximumSpend = typeof budget === 'function' ? budget(journal.receipts) : budget;
      // Registered Ranked jobs follow the current network limit. Standalone
      // tools retain their reviewed fixed ceiling and optional spending budget.
      const ceiling = network?.ceiling??transactionGasCeiling(label,call.to);
      checkGasFunding({gasLimit,ceiling,cost,balance,reserved:reservedCost,spent,budget:maximumSpend});
      if (guard) guard({ label, cost, nonce, estimate, receipts: [...journal.receipts,...reserved] });
      const raw = await wallet.signTransaction({
        ...call, chainId, type: 2, nonce, gasLimit, maxFeePerGas: maxFee, maxPriorityFeePerGas: priority,
      });
      const preflight = { at: Date.now(), nonce, estimate: String(estimate), limit: String(gasLimit),
        maxFeeWei: String(maxFee), maxCostWei: String(cost) };
      if(network)preflight.network={blockNumber:network.blockNumber,blockHash:network.blockHash,gasLimit:String(network.ceiling)};
      if(window>1)preflight.inFlight=pending.length+1;
      const signed = { label, hash: keccak256(raw), raw, preflight };
      await persist(journal.receipts,[...pending,signed]);
      await broadcast(signed);
      return signed;
    });
    if(entry.status===1)return entry;
    await reconcile(label);
    const result=journal.receipts.find(r=>r.hash===entry.hash);
    if (result?.status !== 1) throw Error('Sepolia receipt reverted: ' + entry.hash);
    return result;
  }

  let single=Promise.resolve();
  function send(label,transaction){
    if(window>1)return dispatch(label,transaction);
    const result=single.then(()=>dispatch(label,transaction));
    single=result.catch(()=>{});
    return result;
  }
  return {
    address: wallet.address, send, reconcile,
    receipts: () => journal.receipts.slice(),
    recorded: label => journal.receipts.findLast(row => row.label === label && row.status === 1),
    invoke: (label, contract, method, args = []) => send(label, {
      to: contract.target, data: contract.interface.encodeFunctionData(method, args),
    }),
  };
}

export function contracts(provider, configured, artifacts) {
  return {
    match: new Contract(configured.match, artifacts.match.abi, provider),
    account: new Contract(configured.account, artifacts.account.abi, provider),
  };
}

export async function verifyAddresses(connection, configured) {
  const [account, keeper, owner] = await Promise.all([
    connection.match.account(), connection.match.keeper(), connection.account.owner(),
  ]);
  if (account !== getAddress(configured.account) || keeper !== getAddress(configured.keeper) ||
      owner !== getAddress(configured.owner)) throw Error('Solo deployment identity mismatch');
}
