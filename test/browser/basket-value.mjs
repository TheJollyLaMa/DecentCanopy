// DecentBaskets on the creator map: a woven basket coin in the maker's orbit and its value card.
// Every request is intercepted: no public RPC, wallet or IPFS gateway. Run with the same PLAYWRIGHT_MODULE as the other browser tests.
// BASKET_SHOTS=<folder> saves screenshots of the orbit and the card.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../../', import.meta.url), base = 'https://canopy.test', shots = process.env.BASKET_SHOTS;
const types = { css: 'text/css', json: 'application/json', webp: 'image/webp', png: 'image/png', gif: 'image/gif', js: 'text/javascript', mjs: 'text/javascript' };
const steward = '0x807061df657a7697c04045da7d16d941861caabc', gns = '0x476e2651bf97de8a26e4a05a9c8e00a6efa1390c';
const NFT = '0xe63ec9f8228720baac2fd528c0a6d06b3dc5439b', USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const cid = c => 'bafkrei' + c.repeat(52);
const art = { [cid('f')]: 'assets/creator-canopy/logos/decent-baskets.webp', [cid('b')]: 'assets/ens-projects/decentcanopy-avatar.webp',
  [cid('g')]: 'assets/ens-projects/decentmarket-avatar.webp' };
const files = {
  [cid('m')]: { name: 'Decent Pipeline 2026-2027', image: `ipfs://${cid('f')}`, properties: { back_image: `ipfs://${cid('b')}`,
    assets: [{ contract: NFT, token_id: '75', name: 'DecentBusking Supporter' }, { contract: NFT, token_id: '87', name: 'Good Name Service Supporter' }] } },
  [cid('n')]: { name: 'Odds and ends', image: `ipfs://${cid('f')}` },
};
const inventory = `
export const forgetInventory = () => {};
export async function onBase(read) {
  if (window.mock.fail) throw Error('Base RPC unavailable');
  return { rows: await read({ ethers: window.ethers, provider: window.mock.provider, blockTag: 100 }), block: 100, expiresAt: Date.now() + 60000 };
}
export async function readOrbit(wallet) {
  window.mock.reads.push(wallet);
  return { rows: window.mock.listings.filter(r => r.issuer === wallet), resales: [], expiresAt: Date.now() + 60000 };
}`;
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 760, height: 640 } });
  page.setDefaultTimeout(8000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url()), path = url.pathname;
    const ipfs = /^\/ipfs\/(\w+)$/.exec(path)?.[1];
    if (ipfs && ['gateway.pinata.cloud', 'ipfs.io'].includes(url.hostname)) {
      if (files[ipfs]) return route.fulfill({ json: files[ipfs] });
      if (art[ipfs]) return route.fulfill({ path: fileURLToPath(new URL(art[ipfs], root)), contentType: 'image/webp' });
    }
    if (url.origin !== base) return route.abort();
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta name="viewport" content="width=device-width">
      <link rel="stylesheet" href="/styles/spiral.css"><link rel="stylesheet" href="/styles/creators.css"><link rel="stylesheet" href="/styles/supporter-dnfts.css">
      <script src="/ethers.js"></script><body style="margin:0;background:#06120e">
      <div id="wrap" style="position:relative;width:700px;height:560px;overflow:hidden"><canvas width="700" height="560" tabindex="0"></canvas></div>` });
    if (path === '/scripts/creator-sale-inventory.mjs') return route.fulfill({ contentType: 'text/javascript', body: inventory });
    const file = path === '/ethers.js' ? 'relay/node_modules/ethers/dist/ethers.umd.min.js' : path.slice(1);
    return route.fulfill({ path: fileURLToPath(new URL(file, root)), contentType: types[file.split('.').at(-1)] || 'application/octet-stream' });
  });
  await page.goto(base);
  await page.evaluate(async ({ steward, gns, NFT, USDC, uris }) => {
    const eth = window.ethers, one = n => String(BigInt(n) * 1_000_000n);
    const nft = new eth.Interface(['function royaltyInfo(uint256,uint256) view returns (address,uint256)']);
    const multi = new eth.Interface(['function aggregate3((address target,bool allowFailure,bytes callData)[]) payable returns ((bool success,bytes returnData)[])']);
    const royalty = { 75: [steward, 500n], 77: [steward, 500n], 79: [steward, 500n], 87: [gns, 300n] };
    const listing = (issuer, tokenId, price) => ({ issuer, seller: issuer, tokenId, collection: NFT, decimals: 6, symbol: 'USDC', priceUnits: one(price) });
    window.mock = { fail: false, reads: [], basketReads: 0,
      listings: [listing(steward, '75', 100), listing(steward, '77', 10), listing(steward, '79', 10), listing(steward, '79', 12), listing(gns, '87', 1)],
      provider: { async call(tx) {
        const [calls] = multi.decodeFunctionData('aggregate3', tx.data);
        return multi.encodeFunctionResult('aggregate3', [calls.map(([, , data]) => {
          const r = royalty[String(nft.parseTransaction({ data }).args[0])];
          return r ? [true, nft.encodeFunctionResult('royaltyInfo', r)] : [false, '0x'];
        })]);
      } } };
    window.CanopySupporterDNFTs = { load: async () => ({ tokens: [{ chainId: 8453, contract: NFT, tokenId: '87', name: 'GNS Supporter', image: 'ipfs://' + uris.g }] }) };
    const piece = (id, amount = 1n) => ({ kind: 2, token: NFT, id, amount });
    const raw = [
      { id: '2', owner: steward, maker: steward, uri: `ipfs://${uris.m}`, transferred: false, sales: [], listPrice: 108_000_000n,
        contents: [piece('75'), piece('77'), piece('79'), piece('87')] },
      { id: '3', owner: steward, maker: steward, uri: `ipfs://${uris.n}`, transferred: false, sales: [], listPrice: null,
        contents: [{ kind: 0, token: USDC, id: '0', amount: 5_000_000n }, { kind: 1, token: '0x' + '99'.repeat(20), id: '4', amount: 1n }] },
      { id: '4', owner: gns, maker: gns, uri: '', transferred: false, sales: [], listPrice: null, contents: [piece('87')] },
    ];
    const { createSaleOrbits } = await import('/scripts/creator-sale-orbits.mjs');
    const { mapBaskets } = await import('/scripts/basket-detail.mjs');
    const wrap = document.getElementById('wrap');
    const sync = createSaleOrbits(wrap, async () => ({ rows: [], resales: [], expiresAt: Date.now() + 60000 }), () => {},
      () => mapBaskets(async () => { window.mock.basketReads++; return raw; }));
    const editions = ['70', '71'].map(id => ({ id: `supporter-edition:8453:${NFT}:${id}`, name: `Edition ${id}`, image: `assets/ens-projects/${id === '70' ? 'decenthead' : 'decentmarket'}-avatar.webp` }));
    window.place = (hovered = false) => sync([{ node: { id: `decent-creator:${steward}`, kind: 'creator', creatorCid: 'public', creatorRecord: { wallet: steward }, name: 'TheJollyLaMa' },
      x: 350, y: 260, radius: 22, hovered, editions, badge: { x: 350, y: 300 }, width: 700, height: 560 }]);
    window.place();
  }, { steward, gns, NFT, USDC, uris: { m: cid('m'), n: cid('n'), g: cid('g') } });

  // The maker's baskets orbit beside its editions; another maker's basket stays with that maker.
  const coins = page.locator('.basket-coin');
  await coins.first().waitFor({ state: 'attached' });
  assert.equal(await coins.count(), 2);
  assert.deepEqual(await coins.evaluateAll(c => c.map(b => b.dataset.basket)), ['2', '3']);
  assert.match(await coins.first().getAttribute('title'), /🧺 Decent Pipeline 2026-2027 · basket #2 · 4 tokens inside · 108 USDC/);
  assert.match(await coins.nth(1).getAttribute('title'), /not listed/);
  assert.ok(await coins.first().locator('svg.basket-weave').count(), 'drawn as a woven basket');
  assert.equal(await page.locator('.creator-sale-orbit').getAttribute('data-count'), '2');
  await page.evaluate(() => window.place(true));
  await page.waitForFunction(() => [...document.querySelectorAll('.basket-coin')].every(c => c.getBoundingClientRect().width === 44));
  await page.waitForFunction(() => [...document.querySelectorAll('.basket-coin')[0].querySelectorAll('.basket-peek img')].filter(i => i.complete && i.naturalWidth).length === 3);
  const box = await coins.first().boundingBox(), peek = await coins.first().locator('.basket-peek img').first().boundingBox();
  assert.ok(peek.y < box.y + box.height / 2 && peek.width < box.width / 2, 'tiny token faces peek over the rim');
  if (shots) await page.screenshot({ path: `${shots}/basket-orbit.png`, clip: { x: 200, y: 110, width: 300, height: 260 } });

  // Visitor: the list price is the cost; only unpacking beats it after fees and royalties.
  const row = name => page.locator(`.basket-detail [data-row="${name}"]`);
  await coins.first().click();
  const dialog = page.locator('.basket-detail');
  await dialog.getByRole('heading', { name: '🧺 Decent Pipeline 2026-2027' }).waitFor();
  await row('unpacked').filter({ hasText: '108.92 USDC' }).waitFor();
  assert.match(await row('cost').textContent(), /If you buy now.*108 USDC/);
  assert.match(await row('list').textContent(), /108 USDC/);
  assert.match(await row('packed').textContent(), /108 USDC\s*−10\.8\s*97\.2 USDC/);
  assert.match(await row('unpacked').textContent(), /121 USDC\s*−12\.08\s*108\.92 USDC/);
  assert.match(await row('break-even').textContent(), /price\s*120 USDC$/);
  assert.deepEqual(await page.locator('.basket-detail tr.is-profit').evaluateAll(r => r.map(x => x.dataset.row)), ['unpacked']);
  assert.match(await dialog.locator('.basket-advice').textContent(), /📦\s*Buy and unpack/);
  assert.deepEqual(await dialog.locator('.basket-icons li').evaluateAll(l => l.map(li => [li.querySelector('b').textContent, li.querySelector('.basket-icon-price').textContent.trim()])),
    [['×1', '100 USDC'], ['×1', '10 USDC'], ['×1', '10 USDC'], ['×1', '1 USDC']]);
  assert.equal(await dialog.locator('.basket-icons li').nth(3).locator('small').textContent(), 'Good Name Service Supporter');
  await page.waitForFunction(() => [...document.querySelectorAll('.basket-icon img')].every(i => i.complete && i.naturalWidth));
  assert.equal(await dialog.locator('.shelf-flip').getAttribute('aria-pressed'), 'false');
  await dialog.locator('.shelf-flip').click();
  assert.equal(await dialog.locator('.shelf-flip').getAttribute('aria-pressed'), 'true', 'the basket token flips to its back');
  await dialog.getByRole('button', { name: 'How Canopy works out the value' }).click();
  assert.match(await page.locator('.basket-pop:popover-open').textContent(), /maker’s first sale pays none/);
  await page.keyboard.press('Escape');
  const link = dialog.getByRole('link', { name: /BaseScan/ });
  assert.equal(await link.getAttribute('href'), 'https://basescan.org/nft/0x435a9c0dB7234E31AF25cA4aDbEa86366C202E0b/2');
  assert.notEqual(await link.evaluate(a => getComputedStyle(a).color), 'rgb(0, 0, 238)', 'links are styled, never default blue');
  assert.match(await dialog.locator('.basket-who').textContent(), /Made by 0x8070.*aabc/);
  if (shots) await dialog.locator('.basket-value').screenshot({ path: `${shots}/basket-visitor-value.png` });

  // The maker: cost is the regular value of what was packed, the first sale pays no royalty, nothing beats it, so hold.
  await page.evaluate(steward => { window.decentCanopyWallet = { address: steward, chainId: 8453 }; dispatchEvent(new Event('decentcanopy:wallet-change')); }, steward);
  await row('cost').filter({ hasText: 'Regular value of what you packed' }).waitFor();
  assert.match(await row('cost').textContent(), /121 USDC/);
  assert.match(await row('packed').textContent(), /108 USDC\s*0\s*108 USDC/);
  assert.match(await row('unpacked').textContent(), /121 USDC\s*−12\.08\s*108\.92 USDC/);
  assert.match(await row('break-even').textContent(), /121 USDC/);
  assert.equal(await page.locator('.basket-detail tr.is-profit').count(), 0, 'no green row without profit');
  assert.match(await dialog.locator('.basket-advice').textContent(), /⏳\s*Hold/);
  assert.match(await dialog.locator('.basket-who').textContent(), /Held by you/);
  if (shots) await dialog.locator('.basket-value').screenshot({ path: `${shots}/basket-maker-value.png` });
  await page.setViewportSize({ width: 320, height: 700 });
  assert.ok(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth + 1), 'no sideways scroll on a phone');
  await page.setViewportSize({ width: 760, height: 640 });
  await dialog.getByRole('button', { name: 'Close basket' }).click();
  await dialog.waitFor({ state: 'detached' });
  assert.ok(await coins.first().evaluate(c => c === document.activeElement), 'focus returns to the basket');

  // Base unreadable: nothing is invented, and one press checks again.
  await page.evaluate(() => { window.mock.fail = true; });
  await coins.first().click();
  await dialog.locator('.basket-value-state[role=alert]').filter({ hasText: 'Base prices could not be read right now.' }).waitFor();
  assert.match(await row('unpacked').textContent(), /—/);
  assert.equal(await dialog.locator('.basket-advice').count(), 0);
  await page.evaluate(() => { window.mock.fail = false; });
  await dialog.getByRole('button', { name: '↻ Check again' }).click();
  await row('unpacked').filter({ hasText: '108.92 USDC' }).waitFor();
  await dialog.getByRole('button', { name: 'Close basket' }).click();

  // Not listed, with a token Canopy cannot price: "—" with a reason, never a partial total.
  await page.evaluate(() => window.place(true));
  await coins.nth(1).click();
  await dialog.getByRole('heading', { name: '🧺 Odds and ends' }).waitFor();
  await dialog.locator('.basket-advice').waitFor();
  assert.match(await row('list').textContent(), /Not listed/);
  assert.match(await row('packed').textContent(), /—/);
  assert.match(await row('unpacked').textContent(), /—/);
  assert.match(await row('cost').textContent(), /—/);
  const [cash, unknown] = await dialog.locator('.basket-icon-price').evaluateAll(p => p.map(x => x.textContent.trim()));
  assert.equal(cash, '5 USDC');
  assert.ok(unknown.startsWith('— ⓘ'), unknown);
  await dialog.locator('.basket-icons .basket-i').click();
  assert.match(await page.locator('.basket-pop:popover-open').textContent(), /Supporter tokens and USDC/);
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });

  // The gallery behind the Editions badge lists baskets too, for touch and crowded maps.
  await page.locator('.creator-sale-badge').click();
  await page.locator('.sale-gallery').getByRole('button', { name: '🧺 Decent Pipeline 2026-2027' }).click();
  await dialog.getByRole('heading', { name: '🧺 Decent Pipeline 2026-2027' }).waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  await page.keyboard.press('Escape');

  // After a mint: the basket list is read again and the new coin pulses in an open ring.
  const before = await page.evaluate(() => window.mock.basketReads);
  await page.evaluate(() => { window.place(false); dispatchEvent(new CustomEvent('decentcanopy:baskets-changed', { detail: { maker: '0x807061DF657A7697c04045dA7d16D941861cAABc', id: '3' } })); });
  await page.locator('.basket-coin.is-new[data-basket="3"]').waitFor();
  assert.ok(await page.locator('.creator-sale-orbit').evaluate(o => o.classList.contains('expanded')), 'the ring opens on the new basket');
  assert.equal(await page.evaluate(() => window.mock.basketReads), before + 1);
  assert.deepEqual(errors, []);
  console.log('PASS: woven basket coins orbit their maker with peeking token faces; value card for visitor and maker (green only on profit), RPC retry, unlisted and unpriced states, gallery entry and post-mint spotlight.');
} finally { await browser.close(); }
