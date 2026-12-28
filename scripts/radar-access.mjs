import { canopySupporters } from './canopy-emblems.mjs';
import { walletProvider } from './canopy-wallet.mjs';
import { holdsRadarToken, RADAR_TOKEN } from './radar.mjs';

const edition = canopySupporters.find(e => e.project === 'thejollylama/decentcanopy' && e.tokenId === RADAR_TOKEN);

async function readWallet(raw, me) {
  const eth = window.ethers;
  const provider = new eth.BrowserProvider(raw, 'any', { cacheTimeout: -1 });
  let timeout;
  try {
    const [held, accounts] = await Promise.race([
      Promise.all([holdsRadarToken(me, eth, provider), raw.request({ method: 'eth_accounts' })]),
      new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('Wallet read timed out.')), 12000); }),
    ]);
    if (accounts[0]?.toLowerCase() !== me) throw new Error('The selected account changed.');
    return held;
  } finally { clearTimeout(timeout); provider.destroy(); }
}

// Other maps only need the holder check for a published creator's private Radar reminders.
export function radarAccess(profile, changed) {
  const map = new URLSearchParams(location.search).get('canopy') === 'radar';
  const shell = document.querySelector('.spiral-shell'), gate = document.getElementById('radar-access');
  const status = gate.querySelector('[data-access-status]'), action = gate.querySelector('[data-access-action]');
  const offer = gate.querySelector('[data-access-offer]'), change = gate.querySelector('[data-access-switch]');
  const accounts = window.CanopyWalletAccounts;
  let holder = null, account, provider, generation = 0, lastRead = 0, waiting, resume, checkout, unmount;
  const address = () => window.decentCanopyWallet?.chainId === 8453 && window.decentCanopyWallet.address?.toLowerCase();
  const viewer = () => holder && holder === address() && provider === walletProvider() ? holder : null;

  function clearOffer() {
    unmount?.();
    unmount = null;
    offer.hidden = true;
  }
  function authorize(next) {
    const prior = holder;
    holder = next;
    if (map) {
      shell.inert = !next;
      shell.toggleAttribute('data-radar-locked', !next);
      if (next) {
        clearOffer();
        gate.close();
        resume?.();
        waiting = resume = null;
      }
    }
    if (prior !== next) changed();
  }
  function show(message, label, work) {
    if (!map) return;
    status.textContent = message;
    change.hidden = !window.decentCanopyWallet?.address;
    action.hidden = !work;
    action.textContent = label || '';
    action.onclick = work;
    if (!gate.open) gate.showModal();
  }
  async function connect(event) {
    const button = event.currentTarget, run = generation;
    button.disabled = true;
    status.textContent = 'Waiting for your wallet…';
    try {
      if (button === change) await accounts.selectAccount();
      else if (window.decentCanopyWallet?.address) {
        await walletProvider().request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x2105' }] });
        await accounts.refresh();
      } else {
        const choices = accounts.available();
        if (!choices.length) throw new Error('Enable a browser wallet or open Canopy in your wallet’s browser.');
        if (choices.length === 1) await accounts.useWallet(choices[0]);
        else {
          status.textContent = 'Choose the wallet that holds your Supporter.';
          document.getElementById('wallet-connect-button').click();
        }
      }
    } catch (error) {
      if (run === generation) status.textContent = error.shortMessage || error.message || 'Wallet request cancelled.';
    } finally { button.disabled = false; }
  }

  async function refresh() {
    const me = address(), raw = walletProvider(), run = ++generation;
    const switched = me !== account || raw !== provider;
    account = me;
    provider = raw;
    lastRead = Date.now();
    if (switched || !me) {
      clearOffer();
      authorize(null);
    }
    if (!map && (!me || !profile(me))) return;
    if (!window.decentCanopyWallet?.address) {
      const prompt = () => { if (run === generation) show('Connecting only checks ownership. No signature or payment.', 'Connect wallet', connect); };
      // Give the header's passive account restore a chance to finish before asking a returning holder to connect.
      if (raw && window.decentCanopyWallet === undefined) setTimeout(prompt, 1500);
      else prompt();
      return;
    }
    if (!me) return show('Switch networks to check your Supporter.', 'Switch to Base', connect);
    if (gate.open && !unmount) show('Checking Supporter #79 on Base…');
    try {
      const held = await readWallet(raw, me);
      if (run !== generation || raw !== walletProvider() || me !== address()) return;
      authorize(held ? me : null);
      if (held || !map) return;
    } catch (error) {
      if (run !== generation) return;
      console.warn('[Radar access]', error);
      clearOffer();
      authorize(null);
      return show('Couldn’t verify access on Base. Check your wallet and connection.', 'Check again', refresh);
    }
    show('This wallet doesn’t hold #79 yet.');
    if (unmount) return;
    try {
      if (!edition) throw new Error('No reviewed Canopy listing.');
      const { connectedEmblemCheckout } = await import('./canopy-emblem-checkout.mjs');
      if (run !== generation) return;
      checkout ||= connectedEmblemCheckout(gate);
      offer.hidden = false;
      unmount = checkout(edition);
    } catch (error) {
      if (run !== generation) return;
      console.warn('[Radar checkout]', error);
      clearOffer();
      show('Canopy checkout is unavailable. No purchase was started.', 'Try again', refresh);
    }
  }

  async function enter() {
    if (!map) throw new Error('Open the Radar map to explore discoveries.');
    if (!generation) await refresh();
    if (!viewer()) await (waiting ||= new Promise(resolve => { resume = resolve; }));
  }
  async function verify(me) {
    if (viewer() === me) await refresh();
    if (!me || viewer() !== me) throw new Error('Check your DecentCanopy Supporter #79 on Base before sharing.');
  }
  function leave(event) {
    event.preventDefault();
    const url = new URL(location.href);
    url.search = url.hash = '';
    location.replace(url);
  }
  if (map) {
    authorize(null);
    change.onclick = connect;
    gate.querySelector('[data-access-back]').onclick = leave;
    gate.oncancel = leave;
  } else window.addEventListener('decentcanopy:ready', refresh);
  window.addEventListener('decentcanopy:wallet-change', refresh);
  window.addEventListener('decentcanopy:purchase-confirmed', ({detail}) => {
    const me = address();
    if (!me || String(detail?.tokenId) !== RADAR_TOKEN || detail.buyer?.toLowerCase() !== me) return;
    void refresh();
    // Some wallets briefly serve the pre-receipt block.
    setTimeout(() => { if (address() === me && !viewer()) void refresh(); }, 3000);
  });
  const recheck = () => {
    if (!document.hidden && address() && (map || profile(address())) && Date.now() - lastRead > 5000) void refresh();
  };
  window.addEventListener('focus', recheck);
  window.addEventListener('pagehide', event => {
    if (event.persisted) { generation++; clearOffer(); authorize(null); }
  });
  window.addEventListener('pageshow', event => { if (event.persisted) void refresh(); });
  document.addEventListener('visibilitychange', recheck);
  setInterval(recheck, 60000);
  return { enter, viewer, verify };
}
