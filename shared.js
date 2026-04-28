const ethersLib = window.ethers;
if (!ethersLib) alert('Ethers.js failed to load. Check your internet connection or CDN access.');

const { BrowserProvider, Contract, formatEther, formatUnits, parseUnits, isAddress } = ethersLib;

const ARC = {
  chainIdHex: '0x4cef52',
  chainIdDec: 5042002,
  chainName: 'Arc Testnet',
  rpcUrl: 'https://rpc.testnet.arc.network',
  explorerUrl: 'https://testnet.arcscan.app',
  nativeCurrency: { name: 'USDC', symbol: 'USDC', decimals: 18 },
};

const TOKENS = {
  USDC: { symbol: 'USDC', name: 'USD Coin', address: '0x3600000000000000000000000000000000000000', decimals: 6, color: 'U', price: 1.0 },
  EURC: { symbol: 'EURC', name: 'Euro Coin', address: '0x89B50855Aa3bE2F677cD6303Cec089B5F319D72a', decimals: 6, color: 'E', price: 1.0 },
};

const ERC20_ABI = [
  'function balanceOf(address) view returns (uint256)',
  'function transfer(address to, uint256 amount) returns (bool)'
];

let provider = null;
let signer = null;
let address = null;
let balances = { native: 0, USDC: 0, EURC: 0 };
let walletMenuOpen = false;

const el = (id) => document.getElementById(id);
const exists = (id) => !!document.getElementById(id);
const fmt = {
  usd: (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(Number(n || 0)),
  token: (n, decimals = 4) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: decimals }),
  short: (addr) => addr ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : '—',
};

function setStatus(text, busy = false) {
  if (exists('statusText')) el('statusText').textContent = text;
  if (exists('spinner')) el('spinner').classList.toggle('on', !!busy);
}

function addActivity(title, meta = '') {
  const log = el('activityLog');
  if (!log) return;
  if (log.children.length === 1 && log.children[0].textContent.includes('Waiting for first action')) log.innerHTML = '';
  const li = document.createElement('li');
  li.innerHTML = `<span>${title}</span><span>${meta || new Date().toLocaleTimeString()}</span>`;
  log.prepend(li);
}

function setWalletMenu(open) {
  walletMenuOpen = open;
  if (exists('walletMenu')) el('walletMenu').style.display = open ? 'block' : 'none';
}

function updateWalletUI(connected) {
  if (exists('walletDot')) el('walletDot').classList.toggle('on', connected);
  if (exists('walletLabel')) el('walletLabel').textContent = connected ? fmt.short(address) : 'Wallet disconnected';
  if (exists('connectionState')) el('connectionState').textContent = connected ? 'Connected' : 'Not connected';
  if (exists('connectionHint')) el('connectionHint').textContent = connected ? 'Ready for transactions on Arc.' : 'Connect wallet to begin.';
  if (exists('connectBtn')) el('connectBtn').style.display = connected ? 'none' : 'inline-flex';
  if (!connected) setWalletMenu(false);
}

async function ensureProvider() {
  if (!window.ethereum) throw new Error('MetaMask not found.');
  provider = new BrowserProvider(window.ethereum);
  return provider;
}

async function getChainId() {
  if (!window.ethereum) return null;
  return Number(await window.ethereum.request({ method: 'eth_chainId' }));
}

async function rebindProvider() {
  await ensureProvider();
  if (address) signer = await provider.getSigner();
}

async function ensureArcSelected() {
  const chainId = await getChainId().catch(() => null);
  if (chainId !== ARC.chainIdDec) {
    if (exists('networkBanner')) el('networkBanner').style.display = 'block';
    return false;
  }
  if (exists('networkBanner')) el('networkBanner').style.display = 'none';
  return true;
}

async function addOrSwitchArc() {
  if (!window.ethereum) {
    alert('Install MetaMask first.');
    return;
  }
  try {
    await window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: ARC.chainIdHex }] });
    setStatus('Switched to Arc Testnet.');
    addActivity('Network switched', ARC.chainName);
    await rebindProvider();
    await refreshAll();
  } catch (switchError) {
    if (switchError?.code === 4902) {
      await window.ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [{ chainId: ARC.chainIdHex, chainName: ARC.chainName, nativeCurrency: ARC.nativeCurrency, rpcUrls: [ARC.rpcUrl], blockExplorerUrls: [ARC.explorerUrl] }],
      });
      setStatus('Arc Testnet added.');
    } else {
      console.error(switchError);
      setStatus('Could not switch to Arc Testnet.');
      alert(switchError?.message || 'Could not switch to Arc Testnet');
    }
  }
}

async function connectWallet() {
  try {
    await ensureProvider();
    const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
    address = accounts?.[0] || null;
    if (!address) throw new Error('No wallet address returned.');
    signer = await provider.getSigner();
    updateWalletUI(true);
    addActivity('Wallet connected', fmt.short(address));
    await addOrSwitchArc();
    await refreshAll();
  } catch (err) {
    console.error(err);
    setStatus(err?.message || 'Wallet connection failed.');
    alert(err?.message || 'Wallet connection failed');
  }
}

async function refreshBalances() {
  if (!provider || !address) return;
  const onArc = await ensureArcSelected();
  if (!onArc) return;
  const nativeBal = await provider.getBalance(address);
  balances.native = Number(formatEther(nativeBal));
  for (const key of ['USDC', 'EURC']) {
    const token = TOKENS[key];
    const contract = new Contract(token.address, ERC20_ABI, provider);
    const raw = await contract.balanceOf(address);
    balances[key] = Number(formatUnits(raw, token.decimals));
  }
  const totalUsd = balances.native + balances.USDC + balances.EURC;
  if (exists('portfolioValue')) el('portfolioValue').textContent = fmt.usd(totalUsd);
  if (exists('nativeBalance')) el('nativeBalance').textContent = `${balances.native.toFixed(4)} USDC`;
  if (exists('nativeValue')) el('nativeValue').textContent = 'Native gas token on Arc Testnet (18 decimals).';
  if (exists('usdcBalance')) el('usdcBalance').textContent = `${balances.USDC.toFixed(4)} USDC`;
  if (exists('eurcBalance')) el('eurcBalance').textContent = `${balances.EURC.toFixed(4)} EURC`;
  if (exists('tokenList')) renderTokenList();
  if (exists('portfolioSummary')) renderPortfolioSummary();
  if (exists('holdingsList')) renderHoldingsList();
}

function refreshQuotePanel() {
  if (!exists('tokenSelect')) return;
  const token = el('tokenSelect').value;
  if (exists('selectedTokenLabel')) el('selectedTokenLabel').textContent = token;
  if (exists('selectedTokenPrice')) el('selectedTokenPrice').textContent = fmt.usd(TOKENS[token].price);
}

async function refreshAll() {
  if (!provider || !address) return;
  setStatus('Refreshing data...', true);
  try {
    await refreshBalances();
    refreshQuotePanel();
    if (exists('activityStats')) renderActivityStats();
    setStatus('Dashboard updated.');
  } catch (err) {
    console.error(err);
    setStatus(err?.message || 'Refresh failed.');
  } finally {
    if (exists('spinner')) el('spinner').classList.remove('on');
  }
}

async function sendToken() {
  if (!provider || !signer || !address) {
    alert('Connect MetaMask first.');
    return;
  }
  const tokenKey = el('tokenSelect')?.value;
  const recipient = el('recipient')?.value.trim();
  const amount = el('amount')?.value.trim();
  if (!recipient || !isAddress(recipient)) return alert('Enter a valid recipient address.');
  if (!amount || Number(amount) <= 0) return alert('Enter a valid amount.');
  const onArc = await ensureArcSelected();
  if (!onArc) return alert('Switch to Arc Testnet first.');
  try {
    setStatus(`Sending ${tokenKey}...`, true);
    const token = TOKENS[tokenKey];
    const contract = new Contract(token.address, ERC20_ABI, signer);
    const parsed = parseUnits(amount, token.decimals);
    const tx = await contract.transfer(recipient, parsed);
    addActivity(`Sent ${tokenKey}`, tx.hash.slice(0, 10));
    setStatus('Transaction submitted. Waiting for confirmation...');
    await tx.wait();
    addActivity(`Confirmed ${tokenKey} transfer`, `${amount} ${tokenKey}`);
    setStatus('Transfer confirmed.');
    await refreshAll();
  } catch (err) {
    console.error(err);
    setStatus(err?.shortMessage || err?.message || 'Transfer failed.');
    alert(err?.shortMessage || err?.message || 'Transfer failed');
  }
}

function useMaxBalance() {
  if (!exists('tokenSelect') || !exists('amount')) return;
  const tokenKey = el('tokenSelect').value;
  const available = tokenKey === 'USDC' ? balances.USDC : balances.EURC;
  el('amount').value = available > 0 ? available.toFixed(4) : '';
  addActivity('Max filled', tokenKey);
}

function renderTokenList() {
  if (!exists('tokenList')) return;
  el('tokenList').innerHTML = `
    <div class="token-row">
      <div class="token-meta"><div class="token-badge">N</div><div><div class="token-name">Native USDC</div><div class="token-symbol">Gas token · 18 decimals</div></div></div>
      <div class="token-amount"><div>${balances.native.toFixed(4)} USDC</div><div class="usd">${fmt.usd(balances.native)}</div></div>
    </div>
    <div class="token-row">
      <div class="token-meta"><div class="token-badge">U</div><div><div class="token-name">USDC</div><div class="token-symbol">ERC-20 interface · 6 decimals</div></div></div>
      <div class="token-amount"><div>${balances.USDC.toFixed(4)} USDC</div><div class="usd">${fmt.usd(balances.USDC)}</div></div>
    </div>
    <div class="token-row">
      <div class="token-meta"><div class="token-badge">E</div><div><div class="token-name">EURC</div><div class="token-symbol">Stablecoin · 6 decimals</div></div></div>
      <div class="token-amount"><div>${balances.EURC.toFixed(4)} EURC</div><div class="usd">${fmt.usd(balances.EURC)}</div></div>
    </div>`;
}

function renderPortfolioSummary() {
  const total = balances.native + balances.USDC + balances.EURC;
  if (!exists('portfolioSummary')) return;
  const pct = (x) => total > 0 ? (x / total) * 100 : 0;
  el('portfolioSummary').innerHTML = `
    <div class="hero-stat"><div class="kicker">Total portfolio value</div><div class="value">${fmt.usd(total)}</div><div class="muted">Updated from onchain balances on Arc Testnet.</div></div>
    <div class="breakdown-list">
      ${['native','USDC','EURC'].map((k) => {
        const label = k === 'native' ? 'Native USDC' : k;
        const val = balances[k];
        const p = pct(val).toFixed(1);
        return `<div class="bar-row"><div style="display:flex;justify-content:space-between;gap:10px;"><strong>${label}</strong><span class="muted">${val.toFixed(4)} ${k === 'EURC' ? 'EURC' : 'USDC'} · ${p}%</span></div><div class="bar-track"><div class="bar-fill" style="width:${Math.max(p, total > 0 ? 1 : 0)}%"></div></div></div>`;
      }).join('')}
    </div>`;
}

function renderHoldingsList() {
  if (!exists('holdingsList')) return;
  const rows = [
    ['Native USDC', balances.native, 'Gas token', '18 decimals'],
    ['USDC', balances.USDC, 'ERC-20 interface', '6 decimals'],
    ['EURC', balances.EURC, 'Stablecoin', '6 decimals'],
  ];
  el('holdingsList').innerHTML = rows.map(([name, value, tag, meta]) => `
    <div class="holding-item">
      <div>
        <div style="font-weight:800">${name}</div>
        <div class="muted">${tag} · ${meta}</div>
      </div>
      <div><strong>${value.toFixed(4)}</strong></div>
      <div class="muted">${fmt.usd(value)}</div>
    </div>`).join('');
}

function renderActivityStats() {
  if (!exists('activityStats')) return;
  const total = balances.native + balances.USDC + balances.EURC;
  el('activityStats').innerHTML = `
    <div class="mini-stat"><div class="kicker">Wallet</div><div class="value">${address ? fmt.short(address) : 'Disconnected'}</div></div>
    <div class="mini-stat"><div class="kicker">Network</div><div class="value">${ARC.chainName}</div></div>
    <div class="mini-stat"><div class="kicker">Estimated value</div><div class="value">${fmt.usd(total)}</div></div>`;
}

function wireNavigation() {
  document.querySelectorAll('[data-nav]').forEach(link => {
    const view = link.dataset.nav;
    if (location.pathname.includes(`${view}.html`) || (view === 'dashboard' && location.pathname.endsWith('/') )) link.classList.add('active');
  });
}

function wireEvents() {
  if (exists('connectBtn')) el('connectBtn').addEventListener('click', connectWallet);
  if (exists('switchBtn')) el('switchBtn').addEventListener('click', addOrSwitchArc);
  if (exists('refreshBtn')) el('refreshBtn').addEventListener('click', refreshAll);
  if (exists('sendBtn')) el('sendBtn').addEventListener('click', sendToken);
  if (exists('fillMaxBtn')) el('fillMaxBtn').addEventListener('click', useMaxBalance);
  if (exists('tokenSelect')) el('tokenSelect').addEventListener('change', refreshQuotePanel);
  if (exists('walletPill')) {
    el('walletPill').addEventListener('click', () => { if (!address) return; setWalletMenu(!walletMenuOpen); });
  }
  if (exists('copyBtn')) el('copyBtn').addEventListener('click', async () => {
    if (!address) return;
    try { await navigator.clipboard.writeText(address); setStatus('Address copied.'); addActivity('Copied address', fmt.short(address)); setWalletMenu(false); }
    catch { alert('Could not copy address.'); }
  });
  if (exists('disconnectBtn')) el('disconnectBtn').addEventListener('click', () => {
    address = null; signer = null; provider = null; balances = { native: 0, USDC: 0, EURC: 0 };
    updateWalletUI(false);
    ['portfolioValue','nativeBalance','usdcBalance','eurcBalance'].forEach(id => exists(id) && (el(id).textContent = id === 'portfolioValue' ? '$0.00' : '0.0000 USDC'));
    if (exists('tokenList')) el('tokenList').innerHTML = '';
    if (exists('holdingsList')) el('holdingsList').innerHTML = '';
    setStatus('Disconnected.'); addActivity('Wallet disconnected'); setWalletMenu(false);
  });
  document.addEventListener('click', (event) => {
    const walletWrap = document.querySelector('.wallet-wrap');
    if (walletWrap && !walletWrap.contains(event.target)) setWalletMenu(false);
  });
  if (window.ethereum) {
    window.ethereum.on?.('accountsChanged', async (accounts) => {
      address = accounts?.[0] || null; updateWalletUI(!!address);
      if (address) { addActivity('Wallet changed', fmt.short(address)); await rebindProvider(); await refreshAll(); }
    });
    window.ethereum.on?.('chainChanged', async () => {
      const chainId = await getChainId().catch(() => null);
      if (chainId === ARC.chainIdDec) { if (exists('networkBanner')) el('networkBanner').style.display = 'none'; addActivity('Network changed', ARC.chainName); await rebindProvider(); if (address) await refreshAll(); }
      else { if (exists('networkBanner')) el('networkBanner').style.display = 'block'; addActivity('Network changed', 'Unsupported chain'); }
    });
  }
}

async function autoConnectIfApproved() {
  if (!window.ethereum) return;
  await ensureProvider();
  const accounts = await window.ethereum.request({ method: 'eth_accounts' }).catch(() => []);
  address = accounts?.[0] || null;
  if (address) {
    signer = await provider.getSigner();
    updateWalletUI(true);
  }
}

async function init() {
  wireNavigation();
  wireEvents();
  updateWalletUI(false);
  refreshQuotePanel();
  if (window.ethereum) {
    const chainId = await getChainId().catch(() => null);
    if (exists('networkBanner')) el('networkBanner').style.display = chainId === ARC.chainIdDec ? 'none' : 'block';
  } else if (exists('networkBanner')) {
    el('networkBanner').style.display = 'block';
    el('networkBanner').textContent = 'MetaMask is not installed. Install it to use ArcDesk.';
  }
  await autoConnectIfApproved();
  if (address) await refreshAll();
}

document.addEventListener('DOMContentLoaded', init);

window.ArcDesk = { ARC, TOKENS, balances, connectWallet, refreshAll, addActivity, fmt };
