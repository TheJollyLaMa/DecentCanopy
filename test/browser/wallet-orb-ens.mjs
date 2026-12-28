// The header wallet orb shows the connected wallet's primary ENS name without a "Wallet connected" line, keeps it across chain changes and ignores stale lookups.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../../', import.meta.url), origin = 'https://canopy.test';
const site = await readFile(new URL('index.html', root), 'utf8');
const start = site.indexOf('<button id="wallet-connect-button"'), orb = site.slice(start, site.indexOf('</div>', start));
const pickerAt = site.indexOf('<dialog id="canopy-wallet-picker"'), picker = site.slice(pickerAt, site.indexOf('</dialog>', pickerAt) + 9);
const [named, slow, plain] = ['a', '5', 'b'].map(c => `0x${c.repeat(40)}`);
const browser = await chromium.launch();
try {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(account => {
    const handlers = {};
    window.wallet = { accounts: [account], chain: '0x2105', emit: (event, value) => handlers[event](value) };
    window.ethereum = { on: (event, fn) => { handlers[event] = fn; },
      request: async ({ method }) => method === 'eth_chainId' ? window.wallet.chain : window.wallet.accounts };
  }, named);
  const serve = tab => tab.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: `${orb}${picker}<script src="/ethers.js"></script><script>
      const names = { '${named}': ['steward.eth', 0], '${slow}': ['slow.eth', 400] };
      window.ethers = { ...window.ethers, JsonRpcProvider: class { constructor() { return { destroy() {}, lookupAddress: async wallet => {
        const [name = null, wait = 0] = names[wallet] || []; await new Promise(done => setTimeout(done, wait)); return name; } }; } } };
      </script><script src="/scripts/decent-head.js?v=test"></script>` });
    const file = url.pathname === '/ethers.js' ? 'relay/node_modules/ethers/dist/ethers.umd.min.js' : url.pathname.slice(1);
    await route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: await readFile(new URL(file, root)) });
  });
  await serve(page);
  const label = page.locator('#wallet-address-label'), prompt = page.locator('#wallet-button-label');
  const shows = text => page.waitForFunction(text => document.getElementById('wallet-address-label').textContent === text, text);
  const switchTo = async (account, text) => {
    await page.evaluate(account => { window.wallet.accounts = [account]; window.wallet.emit('accountsChanged', [account]); }, account);
    await shows(text);
  };
  await page.goto(origin);
  await shows('steward.eth · Base');
  assert.equal(await prompt.isHidden(), true, 'a connected orb shows only its name line');
  assert.equal(await label.getAttribute('title'), named);
  assert.match(await page.locator('#wallet-connect-button').getAttribute('aria-label'), /steward\.eth, 0xa{40}$/);
  // Switching to Ethereum for ENS steps keeps the name on screen in the same frame.
  assert.equal(await page.evaluate(() => {
    window.wallet.chain = '0x1'; window.wallet.emit('chainChanged', '0x1');
    return document.getElementById('wallet-address-label').textContent;
  }), 'steward.eth · Chain 1');
  await switchTo(slow, '0x5555…5555 · Chain 1');
  await switchTo(plain, '0xbbbb…bbbb · Chain 1');
  await page.waitForTimeout(600);
  assert.equal(await label.textContent(), '0xbbbb…bbbb · Chain 1', 'a late name for the previous wallet must not label this one');
  await switchTo(slow, 'slow.eth · Chain 1');
  await page.evaluate(() => { window.wallet.accounts = []; window.wallet.emit('accountsChanged', []); });
  await shows('Not connected');
  assert.equal(await prompt.isVisible(), true, 'the Connect wallet prompt returns after disconnecting');
  assert.equal(await prompt.textContent(), 'Connect wallet');
  // EIP-6963 wallets (e.g. Ambire) put their own icon on the wallet artwork; non-image icons are ignored.
  const ambire = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=';
  const icon = () => page.locator('#wallet-connect-button img').getAttribute('src');
  assert.equal(await icon(), 'assets/metamask-logo.png', 'a wallet without an announced icon keeps the default artwork');
  await page.evaluate(icon => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: {
    info: { uuid: 'ambire', name: 'Ambire', rdns: 'com.ambire', icon }, provider: window.ethereum } })), ambire);
  assert.equal(await icon(), ambire);
  await page.evaluate(async () => {
    const other = { request: async ({ method }) => method === 'eth_chainId' ? '0x2105' : [`0x${'c'.repeat(40)}`] };
    window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: {
      info: { uuid: 'other', name: 'Other', rdns: 'example.other', icon: 'https://example.com/wallet.svg' }, provider: other } }));
    await window.CanopyWalletAccounts.useWallet(window.CanopyWalletAccounts.available().find(entry => entry.name === 'Other'));
  });
  await shows('0xcccc…cccc · Base');
  assert.equal(await icon(), 'assets/metamask-logo.png', 'switching to a wallet with a non-image icon restores the default artwork');
  assert.deepEqual(errors, []);

  // Ambire beside a default MetaMask: the wallet already connected to Canopy is adopted silently, else one press starts the detected wallet.
  const [mmAddress, ambAddress] = ['e', 'd'].map(c => `0x${c.repeat(40)}`);
  const twoWallets = ({ mmAddress, ambAddress, ambire }) => {
    const linked = new URLSearchParams(location.search).get('linked');
    const make = (key, address) => {
      const wallet = { accounts: linked === key ? [address] : [], hold: false, reject: false, answer: null, on() {}, removeListener() {},
        request: async ({ method }) => {
          if (method === 'eth_chainId') return '0x2105';
          if (method === 'eth_accounts') return wallet.accounts;
          if (method !== 'eth_requestAccounts') throw new Error(`Unexpected ${method}`);
          if (wallet.reject) throw Object.assign(new Error('User rejected the request.'), { code: 4001 });
          if (wallet.hold) await new Promise(done => { wallet.answer = done; });
          return (wallet.accounts = [address]);
        } };
      return wallet;
    };
    window.mm = make('mm', mmAddress);
    window.amb = make('amb', ambAddress);
    window.ethereum = window.mm;
    window.addEventListener('eip6963:requestProvider', () => {
      for (const [uuid, name, rdns, icon, provider] of [['mm', 'MetaMask', 'io.metamask', '', window.mm], ['amb', 'Ambire', 'com.ambire.wallet', ambire, window.amb]]) {
        window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: { info: { uuid, name, rdns, icon }, provider } }));
      }
    });
  };
  const tab = await browser.newPage();
  tab.on('pageerror', error => errors.push(error.message));
  await serve(tab);
  await tab.addInitScript(twoWallets, { mmAddress, ambAddress, ambire });
  const tabShows = text => tab.waitForFunction(text => document.getElementById('wallet-address-label').textContent === text, text);
  const chooser = tab.locator('#canopy-wallet-picker'), status = chooser.locator('[role="status"]');
  const choice = name => chooser.locator('button.wallet-choice', { hasText: name });
  await tab.goto(`${origin}/?linked=amb`);
  await tabShows('0xdddd…dddd · Base');
  assert.equal(await tab.locator('#wallet-connect-button img').getAttribute('src'), ambire, 'the adopted Ambire shows its own icon');
  await tab.locator('#wallet-connect-button').click();
  await chooser.waitFor();
  assert.equal(await choice('Ambire').locator('.wallet-choice-mark').textContent(), '✓ connected');
  assert.equal(await choice('Ambire').locator('img').getAttribute('src'), ambire);
  assert.equal(await status.textContent(), '', 'a connected wallet is not reconnected; the chooser only offers a switch');
  await tab.keyboard.press('Escape');

  const fresh = await browser.newPage();
  fresh.on('pageerror', error => errors.push(error.message));
  await serve(fresh);
  await fresh.addInitScript(twoWallets, { mmAddress, ambAddress, ambire });
  await fresh.goto(origin);
  const freshShows = text => fresh.waitForFunction(text => document.getElementById('wallet-address-label').textContent === text, text);
  const box = fresh.locator('#canopy-wallet-picker'), line = box.locator('[role="status"]');
  const pick = name => box.locator('button.wallet-choice', { hasText: name });
  await freshShows('Not connected');
  await fresh.evaluate(() => { window.mm.hold = true; });
  await fresh.locator('#wallet-connect-button').click();
  await fresh.waitForFunction(() => document.querySelector('#canopy-wallet-picker [role="status"]').textContent.startsWith('🔎'));
  assert.equal(await line.textContent(), '🔎 MetaMask detected · connecting… · or pick another wallet', 'the browser default starts at once');
  assert.equal(await pick('MetaMask').getAttribute('aria-busy'), 'true');
  await pick('Ambire').click();
  await freshShows('0xdddd…dddd · Base');
  assert.equal(await box.isVisible(), false, 'the chooser closes once the chosen wallet connects');
  await fresh.evaluate(() => window.mm.answer());
  await fresh.waitForTimeout(150);
  assert.equal(await fresh.locator('#wallet-address-label').textContent(), '0xdddd…dddd · Base', 'the abandoned MetaMask answer is ignored');
  await fresh.reload();
  await freshShows('Not connected');
  await fresh.evaluate(() => { window.amb.reject = true; });
  await fresh.locator('#wallet-connect-button').click();
  await fresh.waitForFunction(() => document.querySelector('#canopy-wallet-picker [role="status"]').textContent.startsWith('✋'));
  assert.equal(await line.textContent(), '✋ Ambire cancelled · pick a wallet', 'this tab remembers Ambire; a cancel leaves the choices open');
  assert.equal(await box.isVisible(), true);

  // Ambire alone: its window.ethereum is a fresh proxy on every read, yet it is one wallet that connects in one press.
  const solo = await browser.newPage();
  solo.on('pageerror', error => errors.push(error.message));
  await serve(solo);
  await solo.addInitScript(({ ambAddress, ambire }) => {
    const wallet = { isAmbire: true, isMetaMask: true, accounts: [], on() {}, removeListener() {},
      request: async ({ method }) => method === 'eth_chainId' ? '0x1' : method === 'eth_requestAccounts' ? (wallet.accounts = [ambAddress]) : wallet.accounts };
    Object.defineProperty(window, 'ethereum', { configurable: true, get: () => new Proxy(wallet, {}) });
    window.addEventListener('eip6963:requestProvider', () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', {
      detail: { info: { uuid: 'amb', name: 'Ambire', rdns: 'com.ambire.wallet', icon: ambire }, provider: wallet } })));
  }, { ambAddress, ambire });
  await solo.goto(origin);
  await solo.waitForFunction(() => document.getElementById('wallet-address-label').textContent === 'Not connected');
  assert.deepEqual(await solo.evaluate(() => window.CanopyWalletAccounts.available().map(entry => entry.name)), ['Ambire']);
  assert.equal(await solo.locator('#wallet-connect-button img').getAttribute('src'), ambire, 'the default wallet is matched to its announcement');
  await solo.locator('#wallet-connect-button').click();
  await solo.waitForFunction(() => document.getElementById('wallet-address-label').textContent === '0xdddd…dddd · Chain 1');
  assert.equal(await solo.locator('#canopy-wallet-picker').isVisible(), false, 'a single wallet connects without a chooser');
  assert.deepEqual(errors, []);
  console.log('Passed: wallet orb shows only the primary ENS name line, keeps it across chain changes, ignores stale lookups, keeps unnamed wallets short, brings back Connect wallet, shows the selected wallet\'s own icon, detects the wallet in use and treats Ambire\'s proxy as one wallet.');
} finally {
  await browser.close();
}
