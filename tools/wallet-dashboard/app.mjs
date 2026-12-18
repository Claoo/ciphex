import * as e from '/ethers.mjs';
import { encryptEntry } from '/encrypt.js';

const $ = id => document.getElementById(id);
let state = null;
let connected = '';

function log(html) {
  const line = document.createElement('div');
  line.innerHTML = `[${new Date().toLocaleTimeString()}] ${html}`;
  $('log').prepend(line);
}

function fmtNum(v, decimals = 4) {
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  return n.toLocaleString('en-US', { maximumFractionDigits: decimals });
}

function getMetaMask() {
  const w = window.ethereum;
  const mm = w?.providers?.find(x => x.isMetaMask) || w;
  if (!mm?.isMetaMask) throw Error('MetaMask not detected in this browser.');
  return mm;
}

async function ensureAdminMetaMask() {
  const mm = getMetaMask();
  const [acc] = await mm.request({ method: 'eth_requestAccounts' });
  const addr = e.getAddress(acc);
  if (Number(await mm.request({ method: 'eth_chainId' })) !== 11155111) {
    await mm.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0xaa36a7' }] });
  }
  connected = addr;
  $('btn-connect').textContent = `${addr.slice(0, 6)}…${addr.slice(-4)} (Connected)`;
  if (state && addr.toLowerCase() !== state.admin.address.toLowerCase()) {
    throw Error(`Switch MetaMask to your Admin wallet ${state.admin.address} (currently ${addr}).`);
  }
  return { mm, addr };
}

async function refreshBalances({ decryptSponsor = true } = {}) {
  const res = await fetch('/api/balances');
  const data = await res.json();
  if (!res.ok) throw Error(data.error || 'Failed to fetch balances');
  state = data;

  $('admin-addr').textContent = data.admin.address;
  $('admin-eth').textContent = `${fmtNum(data.admin.sepEth, 6)} SepETH`;
  $('admin-zama').textContent = `${fmtNum(data.admin.zamaMock, 4)} ZAMAMock`;
  if (data.admin.cZamaZero) $('admin-czama').textContent = '0 cZAMAMock';

  $('sponsor-addr').textContent = data.sponsor.address;
  $('sponsor-eth').textContent = `${fmtNum(data.sponsor.sepEth, 6)} SepETH`;
  $('sponsor-zama').textContent = `${fmtNum(data.sponsor.zamaMock, 4)} ZAMAMock`;
  if (data.sponsor.cZamaZero) $('sponsor-czama').textContent = '0 cZAMAMock';
  else if (decryptSponsor) await decryptSponsorBalance();
}

async function decryptSponsorBalance() {
  $('sponsor-czama').textContent = 'Decrypting via Zama KMS…';
  try {
    const res = await fetch('/api/decrypt-sponsor', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw Error(data.error || 'Sponsor decryption failed');
    $('sponsor-czama').textContent = `${fmtNum(data.cZamaMock, 6)} cZAMAMock`;
  } catch (err) {
    $('sponsor-czama').textContent = 'Decrypt failed (retry)';
    log(`<span style="color:#ffa28c">Sponsor cZAMAMock decrypt error: ${err.message}</span>`);
  }
}

async function decryptAdminBalance() {
  $('btn-decrypt-admin').disabled = true;
  $('admin-czama').textContent = 'Preparing EIP-712 request…';
  try {
    const { mm, addr } = await ensureAdminMetaMask();
    const res1 = await fetch('/api/decrypt-admin/start', { method: 'POST' });
    const start = await res1.json();
    if (!res1.ok) throw Error(start.error || 'Could not start Admin decryption');
    if (start.done) {
      $('admin-czama').textContent = `${fmtNum(start.cZamaMock, 6)} cZAMAMock`;
      return;
    }
    $('admin-czama').textContent = 'Sign decryption authorization in MetaMask…';
    const td = start.typedData;
    const payload = {
      domain: td.domain,
      types: td.types,
      primaryType: td.primaryType,
      message: td.message,
    };
    const signature = await mm.request({
      method: 'eth_signTypedData_v4',
      params: [addr, JSON.stringify(payload)],
    });
    $('admin-czama').textContent = 'Decrypting via Zama KMS…';
    const res2 = await fetch('/api/decrypt-admin/finish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId: start.jobId, signature }),
    });
    const done = await res2.json();
    if (!res2.ok) throw Error(done.error || 'Admin decryption failed');
    $('admin-czama').textContent = `${fmtNum(done.cZamaMock, 6)} cZAMAMock`;
    log(`Decrypted Admin cZAMAMock balance: <b>${fmtNum(done.cZamaMock, 6)} cZAMAMock</b>`);
  } catch (err) {
    $('admin-czama').textContent = 'Encrypted (click Decrypt)';
    log(`<span style="color:#ffa28c">Admin cZAMAMock decrypt error: ${err.message}</span>`);
  } finally {
    $('btn-decrypt-admin').disabled = false;
  }
}

async function waitTx(mm, hash, label) {
  log(`${label} submitted: <a target="_blank" rel="noreferrer" href="https://sepolia.etherscan.io/tx/${hash}">${hash.slice(0, 14)}… ↗</a> (confirming…)`);
  const rpc = new e.BrowserProvider(mm);
  const receipt = await rpc.waitForTransaction(hash, 1, 120_000);
  if (!receipt || receipt.status !== 1) throw Error(`${label} failed or timed out.`);
  log(`<span style="color:#70edcd">Confirmed ${label} in block ${receipt.blockNumber}.</span>`);
}

async function sendSepEth() {
  const { mm, addr } = await ensureAdminMetaMask();
  const value = e.parseEther($('amt-eth').value.trim());
  if (value <= 0n) throw Error('Enter a positive SepETH amount.');
  log(`Requesting MetaMask signature to send ${$('amt-eth').value.trim()} SepETH → Sponsor…`);
  const hash = await mm.request({
    method: 'eth_sendTransaction',
    params: [{ from: addr, to: state.sponsor.address, value: e.toBeHex(value) }],
  });
  await waitTx(mm, hash, `SepETH (${$('amt-eth').value.trim()})`);
  await refreshBalances({ decryptSponsor: false });
}

async function sendZamaMock() {
  const { mm, addr } = await ensureAdminMetaMask();
  const value = e.parseEther($('amt-zama').value.trim());
  if (value <= 0n) throw Error('Enter a positive ZAMAMock amount.');
  const abi = new e.Interface(['function transfer(address to, uint256 amount) returns (bool)']);
  const data = abi.encodeFunctionData('transfer', [state.sponsor.address, value]);
  log(`Requesting MetaMask signature to send ${$('amt-zama').value.trim()} ZAMAMock → Sponsor…`);
  const hash = await mm.request({
    method: 'eth_sendTransaction',
    params: [{ from: addr, to: state.backing, data }],
  });
  await waitTx(mm, hash, `ZAMAMock (${$('amt-zama').value.trim()})`);
  await refreshBalances({ decryptSponsor: false });
}

function parseCreditUnits(text) {
  const v = text.trim().replace(',', '.');
  if (!/^(?:0|[1-9]\d{0,13})(?:\.\d{1,6})?$/.test(v)) throw Error('Enter a valid cZAMAMock amount (up to 6 decimals).');
  const [w, f = ''] = v.split('.');
  const units = BigInt(w) * 1_000_000n + BigInt(f.padEnd(6, '0'));
  if (units <= 0n) throw Error('Enter a positive cZAMAMock amount.');
  return units;
}

async function sendCZamaMock() {
  const { mm, addr } = await ensureAdminMetaMask();
  const units = parseCreditUnits($('amt-czama').value);
  log(`Encrypting ${$('amt-czama').value.trim()} cZAMAMock with Zama FHEVM SDK…`);
  const enc = await encryptEntry(units, state.wrapper, addr);
  const abi = new e.Interface([
    'function confidentialTransfer(address to, bytes32 encryptedAmount, bytes inputProof) returns (bytes32)',
  ]);
  const data = abi.encodeFunctionData('confidentialTransfer', [
    state.sponsor.address,
    enc.encryptedValues[0],
    enc.inputProof,
  ]);
  log(`Requesting MetaMask signature to send ${$('amt-czama').value.trim()} cZAMAMock → Sponsor…`);
  const hash = await mm.request({
    method: 'eth_sendTransaction',
    params: [{ from: addr, to: state.wrapper, data }],
  });
  await waitTx(mm, hash, `cZAMAMock (${$('amt-czama').value.trim()})`);
  await refreshBalances({ decryptSponsor: true });
}

async function runButton(btnId, fn) {
  const b = $(btnId);
  b.disabled = true;
  try { await fn(); }
  catch (err) {
    const msg = err.code === 4001 ? 'Transaction/signature declined in MetaMask.' : (err.shortMessage || err.message);
    log(`<span style="color:#ffa28c">${msg}</span>`);
  } finally { b.disabled = false; }
}

$('btn-connect').onclick = () => runButton('btn-connect', async () => {
  await ensureAdminMetaMask();
  log(`Connected Admin MetaMask wallet: ${connected}`);
});
$('btn-refresh').onclick = () => runButton('btn-refresh', () => refreshBalances({ decryptSponsor: true }));
$('btn-decrypt-sponsor').onclick = () => runButton('btn-decrypt-sponsor', decryptSponsorBalance);
$('btn-decrypt-admin').onclick = decryptAdminBalance;
$('btn-send-eth').onclick = () => runButton('btn-send-eth', sendSepEth);
$('btn-send-zama').onclick = () => runButton('btn-send-zama', sendZamaMock);
$('btn-send-czama').onclick = () => runButton('btn-send-czama', sendCZamaMock);
$('btn-send-all').onclick = () => runButton('btn-send-all', async () => {
  await sendSepEth();
  await sendZamaMock();
  await sendCZamaMock();
  log('<span style="color:#70edcd">All 3 transfers confirmed!</span>');
});

refreshBalances({ decryptSponsor: true }).catch(err => log(`<span style="color:#ffa28c">${err.message}</span>`));
