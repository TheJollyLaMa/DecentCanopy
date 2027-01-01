(function () {
  'use strict';

  const BASE_CHAIN_ID = 8453;
  const BACKUP_MANIFEST_URL = 'https://raw.githubusercontent.com/TheJollyLaMa/DecentCanopy/main/data/ipfs-backup.json';
  const SITE_MANIFEST_URL = 'https://raw.githubusercontent.com/TheJollyLaMa/DecentCanopy/main/ipfs-site.json';
  const SITE_CID = /^baf[a-z2-7]{20,100}$/;
  // Resolved against this script, so the orb shares primary-ens.mjs and its lookup cache with the page's modules.
  const ENS_MODULE = new URL('primary-ens.mjs', document.currentScript?.src || new URL('scripts/', location.href)).href;
  const WALLET_APPS_MODULE = new URL('wallet-app-links.mjs', document.currentScript?.src || new URL('scripts/', location.href)).href;
  const ensNames = new Map();
  const providerKey = 'decentcanopy:wallet-provider';
  // EIP-6963 icons must be data URIs; only raster or SVG images are shown, and only through <img>.
  const WALLET_ICON = /^data:image\/(?:png|svg\+xml|webp|jpeg|gif)[;,]/i;
  const announced = [];
  let active, detach, preferred = '', discovering = false, restored = false;
  let wallet = null, walletRead = 0;
  try { preferred = sessionStorage.getItem(providerKey) || ''; }
  catch (error) { console.warn('[Canopy wallet] Cannot read wallet preference', error); }

  // Adapted from DecentBusking js/wallet.js (fa14492, Apache-2.0; see vendor/busking/NOTICE).
  function available() {
    const options = [...announced];
    const injected = window.ethereum;
    const legacy = Array.isArray(injected?.providers) && injected.providers.length ? injected.providers : [injected];
    for (const provider of legacy) {
      if (typeof provider?.request !== 'function' || options.some(item => item.provider === provider) ||
          (provider.isAmbire && options.some(isAmbireEntry))) continue;
      const name = provider.isAmbire ? 'Ambire' : provider.isRainbow ? 'Rainbow' : provider.isMetaMask ? 'MetaMask' : 'Browser wallet';
      options.push({ provider, name, rdns: '', icon: '' });
    }
    return options;
  }

  function isAmbireEntry(entry) {
    return /^com\.ambire[.-]/.test(entry.rdns);
  }

  // The browser's default wallet among the options. Ambire returns a fresh window.ethereum proxy on every read, so identity can't match it to its announcement.
  function injectedEntry(options) {
    const injected = window.ethereum;
    if (typeof injected?.request !== 'function') return null;
    const same = options.find(entry => entry.provider === injected);
    if (same || !injected.isAmbire) return same || null;
    const ambire = options.filter(isAmbireEntry);
    return ambire.length === 1 ? ambire[0] : null;
  }

  function announce({ detail }) {
    const { info, provider } = detail || {};
    if (typeof provider?.request !== 'function' || typeof info?.uuid !== 'string' || !info.uuid ||
        typeof info.name !== 'string' || !info.name.trim() ||
        announced.some(entry => entry.provider === provider || entry.uuid === info.uuid)) return;
    const icon = typeof info.icon === 'string' && info.icon.length < 200000 && WALLET_ICON.test(info.icon) ? info.icon : '';
    announced.push({ provider, uuid: info.uuid, name: info.name.trim(), rdns: typeof info.rdns === 'string' ? info.rdns : '', icon });
    if (!active && !discovering) restoreProvider();
    else if (restored && !wallet) void adoptLinkedWallet();
    paintWalletIcons();
    window.dispatchEvent(new Event('decentcanopy:wallet-options'));
  }

  function restoreProvider() {
    const options = available();
    const matches = options.filter(entry => entry.rdns === preferred);
    const provider = preferred ? (matches.length === 1 && matches[0].provider) :
      (injectedEntry(options)?.provider || (window.ethereum?.request ? window.ethereum : options[0]?.provider));
    if (provider) {
      watch(provider);
      syncWalletState().then(adoptLinkedWallet, error => showWalletMessage(`Could not read wallet state: ${error.message}`));
    } else paintWallet();
  }

  // Silent check, no popup: has this person already connected this wallet to Canopy?
  function sharesAccount(entry) {
    return Promise.race([
      entry.provider.request({ method: 'eth_accounts' }).then(accounts => Array.isArray(accounts) && accounts.length > 0),
      new Promise(resolve => setTimeout(resolve, 1500, false)),
    ]).catch(() => false);
  }

  // Not connected through the browser's default wallet: adopt the one other wallet already connected to Canopy (e.g. Ambire beside MetaMask).
  async function adoptLinkedWallet() {
    restored = true;
    if (wallet || preferred) return;
    const read = walletRead, others = available().filter(entry => entry.provider !== active);
    const shared = await Promise.all(others.map(sharesAccount));
    const linked = others.filter((entry, index) => shared[index]);
    if (linked.length !== 1 || wallet || read !== walletRead) return;
    const next = await readAccount(linked[0].provider).catch(() => null);
    if (!next || wallet || read !== walletRead) return;
    watch(linked[0].provider);
    publishWalletState(next);
  }

  // The wallet this person uses: this tab's last choice, else the one already connected to Canopy, else the browser's default.
  async function detectWallet(options) {
    const remembered = options.filter(entry => preferred && entry.rdns === preferred);
    if (remembered.length === 1) return remembered[0];
    const shared = await Promise.all(options.map(sharesAccount));
    const linked = options.filter((entry, index) => shared[index]);
    if (linked.length === 1) return linked[0];
    const injected = injectedEntry(options);
    return injected && (!linked.length || linked.includes(injected)) ? injected : null;
  }

  function shortAddress(address) {
    return address ? `${address.slice(0, 6)}…${address.slice(-4)}` : '';
  }

  // Wallet artwork shows the selected wallet's own icon (Ambire, MetaMask, …); each image's original asset is the fallback.
  function paintWalletIcons(root = document) {
    const icon = available().find(option => option.provider === active)?.icon;
    root.querySelectorAll('img[data-wallet-icon]').forEach(img => {
      img.dataset.walletIcon ||= img.getAttribute('src') || '';
      const src = icon || img.dataset.walletIcon;
      if (img.getAttribute('src') !== src) img.src = src;
    });
  }

  function walletChoice(button, entry) {
    button.classList.add('wallet-choice');
    button.replaceChildren();
    if (entry.icon) button.append(Object.assign(new Image(24, 24), { src: entry.icon, alt: '', referrerPolicy: 'no-referrer' }));
    button.append(Object.assign(document.createElement('span'), { textContent: entry.name }));
  }

  function paintWallet() {
    paintWalletIcons();
    const button = document.getElementById('wallet-connect-button');
    const label = document.getElementById('wallet-button-label');
    const address = document.getElementById('wallet-address-label');
    if (!button || !label || !address) return false;

    const name = wallet ? ensNames.get(wallet.address.toLowerCase()) : '';
    button.classList.toggle('connected', Boolean(wallet));
    label.hidden = Boolean(wallet);
    address.textContent = wallet
      ? `${name || shortAddress(wallet.address)} · ${wallet.chainId === BASE_CHAIN_ID ? 'Base' : `Chain ${wallet.chainId}`}`
      : 'Not connected';
    address.title = wallet ? wallet.address : 'No wallet connected';
    button.setAttribute('aria-label', wallet
      ? `Wallet connected: ${name ? `${name}, ` : ''}${wallet.address}`
      : 'Connect wallet');
    return true;
  }

  // Shows the wallet's primary ENS name once found (ethers checks it resolves back to the wallet); until then, the short address.
  async function showEnsName(address) {
    const key = address.toLowerCase();
    try {
      const { ensNameOf } = await import(ENS_MODULE);
      const name = await ensNameOf(window, key);
      if (!name) return;
      ensNames.set(key, name);
      if (wallet?.address.toLowerCase() === key) paintWallet();
    } catch (error) {
      console.warn('[Canopy wallet ENS]', error);
    }
  }

  function publishWalletState(nextWallet) {
    wallet = nextWallet;
    window.decentCanopyWallet = nextWallet;
    window.dispatchEvent(new CustomEvent('decentcanopy:wallet-change', { detail: nextWallet }));
    if (paintWallet() && nextWallet && !ensNames.has(nextWallet.address.toLowerCase())) void showEnsName(nextWallet.address);
  }

  function showWalletMessage(message) {
    const status = document.getElementById('wallet-status-message');
    if (status) status.textContent = message;
  }

  function viewingFromIpfs() {
    const host = window.location.hostname;
    return /\.ipfs\./.test(host) || window.location.pathname.startsWith('/ipfs/') || window.location.protocol === 'ipfs:';
  }

  // The IPFS orb opens the Pinner Canopy directly; these publish the latest site and backup CIDs for its hub card.
  async function loadIpfsSiteStatus() {
    try {
      const response = await fetch(`${SITE_MANIFEST_URL}?t=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) return;
      const manifest = await response.json();
      if (!SITE_CID.test(manifest.cid || '')) return;
      window.decentCanopyIpfsSite = { cid: manifest.cid, latest: window.location.href.includes(manifest.cid), fromIpfs: viewingFromIpfs() };
      window.dispatchEvent(new CustomEvent('decentcanopy:ipfs-site', { detail: window.decentCanopyIpfsSite }));
    } catch {
      // The site pin link is optional; the backup link still shows.
    }
  }

  async function loadIpfsBackupStatus() {
    const stateLabel = document.getElementById('ipfs-state-label');
    const label = text => { if (stateLabel) stateLabel.textContent = text; };
    try {
      const manifestUrl = ['localhost', '127.0.0.1'].includes(window.location.hostname)
        ? 'data/ipfs-backup.json'
        : BACKUP_MANIFEST_URL;
      const response = await fetch(`${manifestUrl}?t=${Date.now()}`, { cache: 'no-store' });
      if (response.status === 404) return label('not pinned');
      if (!response.ok) throw new Error(`Backup manifest request failed with HTTP ${response.status}.`);
      const manifest = await response.json();
      if (manifest.status === 'not-yet-pinned') return label('not pinned');
      if (typeof manifest.cid !== 'string' || !/^[A-Za-z0-9]{20,120}$/.test(manifest.cid)) {
        throw new Error('The backup manifest does not contain a valid content identifier.');
      }
      const date = new Date(manifest.pinnedAt);
      if (Number.isNaN(date.getTime())) throw new Error('The backup manifest has an invalid pin date.');
      label('pinned');
      const button = document.getElementById('ipfs-status-button');
      if (button) button.title = `Pinner Canopy · data backed up ${date.toLocaleString()}`;
      window.decentCanopyIpfsManifest = manifest;
      window.dispatchEvent(new CustomEvent('decentcanopy:ipfs-manifest', { detail: manifest }));
    } catch {
      label('unavailable');
    }
  }

  async function readAccount(provider) {
    const [accounts, chainHex] = await Promise.all([
      provider.request({ method: 'eth_accounts' }),
      provider.request({ method: 'eth_chainId' }),
    ]);
    if (!Array.isArray(accounts) || (accounts.length && !/^0x[0-9a-f]{40}$/i.test(accounts[0])) ||
        !Number.isSafeInteger(Number(chainHex)) || Number(chainHex) <= 0) throw new Error('Invalid wallet response.');
    return accounts[0] ? { address: accounts[0], chainId: Number(chainHex) } : null;
  }

  async function syncWalletState() {
    const read = ++walletRead;
    if (!active) {
      publishWalletState(null);
      return;
    }
    const next = await readAccount(active);
    if (read === walletRead) publishWalletState(next);
  }

  function watch(provider) {
    ++walletRead;
    detach?.();
    active = provider;
    const refresh = () => {
      if (active !== provider) return;
      syncWalletState().catch(error => showWalletMessage(`Could not refresh wallet: ${error.message}`));
    };
    const accountsChanged = accounts => {
      if (active !== provider || wallet && accounts?.[0]?.toLowerCase() === wallet.address.toLowerCase()) return;
      if (wallet) publishWalletState(null);
      refresh();
    };
    // A same-account network switch must not close an ENS step or interrupt an in-flight signature.
    const chainChanged = hex => {
      const chainId = Number(hex);
      if (active !== provider || wallet?.chainId === chainId) return;
      if (wallet && Number.isSafeInteger(chainId)) publishWalletState({ ...wallet, chainId });
      refresh();
    };
    const disconnect = () => {
      if (active !== provider) return;
      ++walletRead;
      publishWalletState(null);
    };
    provider.on?.('accountsChanged', accountsChanged);
    provider.on?.('chainChanged', chainChanged);
    provider.on?.('disconnect', disconnect);
    detach = () => {
      provider.removeListener?.('accountsChanged', accountsChanged);
      provider.removeListener?.('chainChanged', chainChanged);
      provider.removeListener?.('disconnect', disconnect);
    };
  }

  async function useWallet(entry, expected = '', { passive = false, signal } = {}) {
    const { provider, rdns } = entry;
    const previous = active, address = wallet?.address;
    if (!passive) {
      const accounts = await provider.request({ method: 'eth_accounts' });
      if (signal?.aborted) return;
      if (!accounts?.length) await provider.request({ method: 'eth_requestAccounts' });
      else if (expected && accounts[0].toLowerCase() !== expected) {
        await provider.request({ method: 'wallet_requestPermissions', params: [{ eth_accounts: {} }] });
      }
    }
    const next = await readAccount(provider);
    if (signal?.aborted || active !== previous) return;
    if (passive && (wallet?.address !== address || !expected || next?.address.toLowerCase() !== expected)) return;
    if (!next) throw new Error('Unlock your wallet and connect an account.');
    if (expected && next.address.toLowerCase() !== expected) throw new Error(`Select ${shortAddress(expected)} in ${entry.name} and try again.`);
    preferred = rdns;
    try {
      if (preferred) sessionStorage.setItem(providerKey, preferred);
      else sessionStorage.removeItem(providerKey);
    } catch (error) { console.warn('[Canopy wallet] Cannot remember wallet choice', error); }
    if (active !== provider) watch(provider);
    else ++walletRead;
    publishWalletState(next);
  }

  async function connectWallet() {
    const button = document.getElementById('wallet-connect-button');
    const options = available();
    if (!options.length) {
      // Phones get one-press links that reopen this exact page in a wallet app; desktops get an install hint.
      showWalletMessage('');
      try {
        const { walletAppRow } = await import(WALLET_APPS_MODULE);
        document.getElementById('wallet-status-message')?.replaceChildren(walletAppRow(document));
      } catch (error) {
        console.warn('[Canopy wallet] Wallet app links unavailable', error);
        showWalletMessage('No browser wallet found. Install or enable one, then reload.');
      }
      return;
    }
    if (button) button.disabled = true;
    showWalletMessage('');
    try {
      if (options.length === 1) await useWallet(options[0]);
      else {
        const picker = document.getElementById('canopy-wallet-picker');
        const group = picker.querySelector('[data-wallet-options]');
        const status = picker.querySelector('[role="status"]');
        const lifetime = new AbortController();
        const current = wallet ? options.find(entry => entry.provider === active) : null;
        let attempt = null;
        picker.addEventListener('close', () => lifetime.abort(), { once: true });
        status.textContent = '';
        group.inert = false;
        // Other wallets stay pressable while one connects; the newest press wins and a stale answer is ignored.
        const connectWith = async (entry, choice, detected = false) => {
          if (choice.getAttribute('aria-busy') === 'true') return;
          attempt?.abort();
          const run = attempt = new AbortController();
          lifetime.signal.addEventListener('abort', () => run.abort(), { once: true });
          group.querySelectorAll('button').forEach(item => item.setAttribute('aria-busy', String(item === choice)));
          status.textContent = detected ? `🔎 ${entry.name} detected · connecting… · or pick another wallet` : `Connecting to ${entry.name}…`;
          try {
            await useWallet(entry, '', { signal: run.signal });
            if (!run.signal.aborted) picker.close();
          } catch (error) {
            if (!run.signal.aborted) {
              status.textContent = error.code === 4001 ? `✋ ${entry.name} cancelled · pick a wallet` : error.message || 'Wallet connection cancelled.';
              choice.setAttribute('aria-busy', 'false');
            }
          }
        };
        const choices = options.map(entry => {
          const choice = document.createElement('button');
          choice.type = 'button';
          choice.className = 'toolbar-btn';
          walletChoice(choice, entry);
          if (entry === current) choice.append(Object.assign(document.createElement('small'), { className: 'wallet-choice-mark', textContent: '✓ connected' }));
          choice.onclick = () => connectWith(entry, choice);
          return choice;
        });
        group.replaceChildren(...choices);
        picker.showModal();
        // Not connected yet: one press starts the wallet this person already uses.
        const detected = current ? null : await detectWallet(options);
        if (detected && !attempt && !lifetime.signal.aborted) void connectWith(detected, choices[options.indexOf(detected)], true);
      }
    } catch (error) {
      showWalletMessage(`Wallet connection failed: ${error.message || 'request rejected'}`);
    } finally {
      if (button) button.disabled = false;
    }
  }

  async function selectAccount() {
    if (!active?.request) throw new Error('Enable your browser wallet to connect an account.');
    if (wallet) {
      await active.request({ method: 'wallet_requestPermissions', params: [{ eth_accounts: {} }] });
    } else {
      await active.request({ method: 'eth_requestAccounts' });
    }
    await syncWalletState();
  }
  window.CanopyWalletAccounts = { selectAccount, available, useWallet, walletChoice, paintIcons: paintWalletIcons,
    refresh: syncWalletState, get provider() { return active; } };

  function linePathsWithTrees(scene) {
    if (!scene) return;
    const trails = scene.querySelector('.canopy-trails');
    const trees = scene.querySelectorAll('.header-forest .forest-tree');
    if (!trails || !trees.length) return;

    const paths = trails.querySelectorAll('path');
    if (!paths.length) return;
    const viewBox = trails.viewBox.baseVal;
    trees.forEach((tree, index) => {
      const path = paths[index % paths.length];
      const fraction = trees.length === 1 ? 0.5 : 0.14 + 0.72 * index / (trees.length - 1);
      const point = path.getPointAtLength(path.getTotalLength() * fraction);
      tree.style.left = `${100 * (point.x - viewBox.x) / viewBox.width}%`;
      tree.style.top = `${100 * (point.y - viewBox.y) / viewBox.height}%`;
    });
  }

  function animateCanopyCritters(header, dialog) {
    if (!header) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const animations = [];
    const movement = {
      squirrel: { speed: 95, pause: 0.9, lift: 9, bounce: 4 },
      fox: { speed: 75, pause: 1.3, lift: 0, bounce: 2 },
      bird: { speed: 130, pause: 1.6, lift: 14, bounce: 2 },
      butterfly: { speed: 55, pause: 0.7, lift: 8, bounce: 5 },
      owl: { speed: 85, pause: 2.8, lift: 10, bounce: 1 },
    };

    function refreshRoutes() {
      animations.splice(0).forEach(animation => animation.cancel());
      if (dialog && !dialog.open) return;
      header.querySelectorAll('.canopy-critter, .dock-critter').forEach((critter, index) => {
        const dock = critter.closest('.header-control-dock');
        const container = dock || header.querySelector('.canopy-critters');
        const trees = [...(dock || header).querySelectorAll(dock ? '.dock-tree' : '.forest-tree')];
        const bounds = container.getBoundingClientRect();
        const size = { width: critter.offsetWidth, height: critter.offsetHeight };
        const points = trees.map(tree => {
          const rect = tree.getBoundingClientRect();
          return {
            x: rect.left + rect.width / 2 - bounds.left - size.width / 2,
            y: Math.max(1, rect.top + rect.height * 0.35 - bounds.top - size.height / 2),
          };
        }).sort((a, b) => a.x - b.x);
        if (points.length < 2) return;
        const species = Object.keys(movement).find(name => critter.classList.contains(`critter-${name}`)
          || critter.classList.contains(`dock-critter-${name}`));
        const profile = movement[species];
        const route = [...points, ...points.slice(1, -1).reverse(), points[0]];
        const frames = [];
        let elapsed = 0;
        function addFrame(point, tilt = 0, facing = 1) {
          frames.push({
            transform: `translate(${point.x}px, ${point.y}px) rotate(${tilt}deg) scaleX(${facing})`,
            offset: elapsed,
          });
        }
        route.slice(0, -1).forEach((start, step) => {
          const end = route[step + 1];
          const facing = end.x >= start.x ? 1 : -1;
          addFrame(start, 0, facing);
          elapsed += profile.pause;
          addFrame(start, 0, facing);
          const travel = Math.max(0.7, Math.hypot(end.x - start.x, end.y - start.y) / profile.speed);
          for (let sample = 1; sample <= 16; sample++) {
            const t = sample / 16;
            const arc = Math.sin(Math.PI * t);
            const bounce = Math.sin(t * Math.PI * (species === 'butterfly' ? 6 : 8));
            elapsed += travel / 16;
            addFrame({
              x: start.x + (end.x - start.x) * t,
              y: Math.max(1, start.y + (end.y - start.y) * t
                - arc * profile.lift - Math.abs(bounce) * profile.bounce * arc),
            }, bounce * arc * (species === 'butterfly' ? 12 : 4), facing);
          }
        });
        frames.push({ ...frames[0], offset: elapsed });
        frames.forEach(frame => { frame.offset /= elapsed; });
        critter.style.transform = frames[0].transform;
        if (reducedMotion.matches) return;
        const animation = critter.animate(frames, {
          duration: elapsed * 1000,
          iterations: Infinity,
          easing: 'linear',
        });
        animation.currentTime = elapsed * 1000 * index / 9;
        animations.push(animation);
      });
    }

    new ResizeObserver(refreshRoutes).observe(header);
    reducedMotion.addEventListener('change', refreshRoutes);
    refreshRoutes();
    return refreshRoutes;
  }

  function init() {
    const walletButton = document.getElementById('wallet-connect-button');
    const ipfsButton = document.getElementById('ipfs-status-button');
    const aboutButton = document.getElementById('decent-head-about-button');
    const aboutDialog = document.getElementById('canopy-about-dialog');

    const header = document.querySelector('.decent-head');
    if (header) {
      const publishHeight = () => document.documentElement.style.setProperty(
        '--decent-head-height', `${Math.ceil(header.getBoundingClientRect().height)}px`);
      publishHeight();
      if ('ResizeObserver' in window) new ResizeObserver(publishHeight).observe(header);
      else window.addEventListener('resize', publishHeight);
    }
    const aboutScene = document.querySelector('.about-forest-scene');
    const sprite = aboutScene?.querySelector('video');
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    function syncSprite() {
      if (!sprite) return;
      if (!aboutDialog.open || motion.matches || document.hidden) sprite.pause();
      else sprite.play().catch(error => {
        if (error.name !== 'AbortError') console.warn('[Canopy About animation]', error);
      });
    }
    motion.addEventListener('change', syncSprite);
    document.addEventListener('visibilitychange', syncSprite);
    linePathsWithTrees(header);
    linePathsWithTrees(aboutScene);
    animateCanopyCritters(header);
    const refreshAboutRoutes = animateCanopyCritters(aboutScene, aboutDialog);
    loadIpfsBackupStatus();
    loadIpfsSiteStatus();
    walletButton?.addEventListener('click', connectWallet);
    aboutButton?.addEventListener('click', () => {
      aboutDialog?.showModal();
      syncSprite();
      refreshAboutRoutes?.();
    });
    aboutDialog?.addEventListener('close', () => { syncSprite(); refreshAboutRoutes?.(); });
    aboutDialog?.addEventListener('animationend', event => {
      if (event.target === aboutDialog && event.animationName === 'canopy-dialog-in') refreshAboutRoutes?.();
    });
    aboutDialog?.addEventListener('click', event => {
      if (event.target === aboutDialog) aboutDialog.close();
    });
    ipfsButton?.addEventListener('click', () => window.dispatchEvent(new CustomEvent('decentcanopy:pinners-open')));

    window.addEventListener('eip6963:announceProvider', announce);
    discovering = true;
    window.dispatchEvent(new Event('eip6963:requestProvider'));
    discovering = false;
    restoreProvider();

    window.addEventListener('decentcanopy:supporter-purchased', () => {
      syncWalletState().catch(error => {
        console.error('[Canopy purchase wallet refresh]', error);
        showWalletMessage(`Purchase confirmed, but wallet display could not refresh: ${error.message || 'provider error'}`);
      });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
}());
