// DecentBaskets on the map: woven basket coins in a maker's orbit and the basket's value card.
import { BASKETS, STANDARDS, shownUnits } from './basket-mint.mjs';
import { MULTICALL3, USDC, readBaskets, basketValue, costBasis, regularValue, toCents } from './basket-value.mjs';
import { NFT } from './supporter-connections.mjs';
import { canopySupporters } from './canopy-emblems.mjs';
import { element, flipArt } from './creator-sale-card.mjs';
import { showArt } from './supporter-art.mjs';
import { onBase, readOrbit } from './creator-sale-inventory.mjs';
import { walletHtml } from './wallet-display.mjs';

const basketArt = new URL('../assets/creator-canopy/logos/decent-baskets.webp', import.meta.url).href;
const GATEWAYS = ['https://gateway.pinata.cloud/ipfs/', 'https://ipfs.io/ipfs/'];
const LIFETIME = 60_000;
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
const usdc = (value, round = 'down') => value === null || value === undefined ? '—' : `${shownUnits(toCents(value, round), 6)} USDC`;
const mediaUrl = value => window.CanopySupporterModel?.mediaUrl?.(value) ||
  (typeof value === 'string' && value.startsWith('ipfs://') ? `https://ipfs.io/ipfs/${value.slice(7)}` : /^https:\/\//.test(value || '') ? value : '');
const viewerWallet = () => String(window.decentCanopyWallet?.address || '').toLowerCase();

// Woven body and handle drawn over the token thumbnails, so they peek out above the rim.
const WEAVE = `<svg class="basket-weave" viewBox="0 0 44 44" aria-hidden="true" focusable="false">
  <path d="M11 21C11 5.5 33 5.5 33 21" fill="none" stroke="#f3c77a" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M5 21H39L34.6 39.2Q34.1 41 32.3 41H11.7Q9.9 41 9.4 39.2Z" fill="#a8652a" stroke="#ffd58a" stroke-width="1.1"/>
  <g fill="none" stroke="#6b3a14" stroke-width="1.2"><path d="M7.2 27H36.8M8.6 32.5H35.4M10 38H34"/></g>
  <g fill="none" stroke="#f0c27a" stroke-width="1.6" stroke-dasharray="2.6 2.9">
    <path d="M12 23.5L13.6 40"/><path d="M17.3 23.5L18.2 40" stroke-dashoffset="2.75"/><path d="M22 23.5V40"/>
    <path d="M26.7 23.5L25.8 40" stroke-dashoffset="2.75"/><path d="M32 23.5L30.4 40"/></g>
  <rect x="3" y="18.2" width="38" height="4.8" rx="2.4" fill="#ffcf7d" stroke="#7a4518" stroke-width=".8"/>
</svg>`;

async function publicJson(url) {
  if (window.CanopyPublicSource?.fetchJSON) return window.CanopyPublicSource.fetchJSON(url, { timeoutMs: 12000, maxBytes: 64 * 1024 });
  const response = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  return response.json();
}
const metadataCache = new Map();
function basketFile(uri) {
  const cid = /^ipfs:\/\/([A-Za-z0-9]{40,120})$/.exec(uri || '')?.[1];
  if (!cid) return Promise.resolve(null);
  if (!metadataCache.has(cid)) metadataCache.set(cid, (async () => {
    for (const gateway of GATEWAYS) {
      try {
        const file = await publicJson(gateway + cid);
        if (file && typeof file === 'object' && !Array.isArray(file)) return file;
      } catch { /* try the next public gateway */ }
    }
    metadataCache.delete(cid);
    return null;
  })());
  return metadataCache.get(cid);
}
async function supporterCatalog() {
  const catalog = new Map(canopySupporters.map(item => [item.tokenId, { title: `${item.name} ${item.version || ''}`.trim(), art: [item.icon] }]));
  const snap = await window.CanopySupporterDNFTs?.load?.().catch(() => null);
  for (const t of snap?.tokens || []) {
    if (t.chainId !== 8453 || !same(t.contract, NFT)) continue;
    const had = catalog.get(t.tokenId), front = mediaUrl(t.image);
    catalog.set(t.tokenId, { title: t.name || had?.title || '', art: [...(front ? [front] : []), ...(had?.art || [])] });
  }
  return catalog;
}

// Names, faces and token art for the map. Reads are public; an unreadable file keeps the on-chain facts.
async function decorate(baskets) {
  const catalog = await supporterCatalog();
  return Promise.all(baskets.map(async b => {
    const file = await basketFile(b.uri);
    const listed = Array.isArray(file?.properties?.assets) ? file.properties.assets : [];
    return { ...b, name: typeof file?.name === 'string' && file.name.trim() ? file.name.trim().slice(0, 80) : `Basket #${b.id}`,
      front: [mediaUrl(file?.image)].filter(Boolean), back: [mediaUrl(file?.properties?.back_image)].filter(Boolean),
      contents: b.contents.map(c => {
        const supporter = c.kind === 2 && same(c.token, NFT), known = supporter ? catalog.get(c.id) : null;
        const named = listed.find(a => same(a.contract, c.token) && String(a.token_id) === c.id)?.name;
        return { ...c, art: known?.art || [], title: (typeof named === 'string' && named.slice(0, 120)) || known?.title ||
          (supporter ? `Supporter #${c.id}` : c.kind === 0 && same(c.token, USDC) ? 'USDC' : `${STANDARDS[c.kind]} #${c.id}`) };
      }) };
  }));
}

let shared = null, eventLog = null;
export function forgetBaskets() { shared = null; }
async function liveBaskets() {
  const { rows } = await onBase(async ({ ethers, provider, blockTag }) => {
    const result = await readBaskets({ ethers, provider, blockTag, logs: eventLog });
    if (result.logs) eventLog = result.logs;
    return result.baskets;
  });
  return rows;
}
// Every live basket on Base, shared by all orbits for a minute.
export function mapBaskets(read = liveBaskets) {
  if (shared && shared.expiresAt > Date.now()) return shared.promise;
  const entry = { expiresAt: Infinity };
  entry.promise = read().then(decorate).then(list => { entry.expiresAt = Date.now() + LIFETIME; return list; },
    error => { if (shared === entry) shared = null; throw error; });
  shared = entry;
  return entry.promise;
}

function thumb(urls) {
  const img = element('img');
  img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.referrerPolicy = 'no-referrer'; img.draggable = false;
  return showArt(img, urls);
}
export function basketCoin(basket) {
  const coin = element('button', '', 'creator-sale-coin basket-coin');
  coin.dataset.key = `basket:${basket.id}`; coin.dataset.basket = basket.id;
  coin.setAttribute('aria-haspopup', 'dialog');
  const peek = element('i', '', 'basket-peek');
  for (const piece of basket.contents.filter(c => c.art.length).slice(0, 3)) peek.append(thumb(piece.art));
  coin.append(peek);
  coin.insertAdjacentHTML('beforeend', WEAVE);
  paintCoin(coin, basket);
  return coin;
}
export function paintCoin(coin, basket) {
  const count = basket.contents.length;
  coin.title = `🧺 ${basket.name} · basket #${basket.id} · ${count} token${count === 1 ? '' : 's'} inside · ${basket.listPrice === null ? 'not listed' : usdc(basket.listPrice)}`;
  coin.setAttribute('aria-label', `Basket: ${coin.title.slice(3)}`);
  coin.toggleAttribute('data-listed', basket.listPrice !== null);
}

// Creator royalty and lowest current creator listing for each Supporter token inside.
async function livePieces(basket) {
  const supporter = basket.contents.filter(c => c.kind === 2 && same(c.token, NFT));
  const royalties = new Map();
  if (supporter.length) {
    const { rows } = await onBase(async ({ ethers, provider, blockTag }) => {
      const nft = new ethers.Interface(['function royaltyInfo(uint256,uint256) view returns (address,uint256)']);
      const multi = new ethers.Contract(MULTICALL3, ['function aggregate3((address target,bool allowFailure,bytes callData)[]) payable returns ((bool success,bytes returnData)[])'], provider);
      const result = await multi.aggregate3.staticCall(supporter.map(c => [NFT, true, nft.encodeFunctionData('royaltyInfo', [c.id, 10000n])]), { blockTag });
      return result.map(r => r.success ? nft.decodeFunctionResult('royaltyInfo', r.returnData) : null);
    });
    supporter.forEach((c, i) => { if (rows[i]) royalties.set(c.id, { creator: rows[i][0].toLowerCase(), royaltyBps: Number(rows[i][1]) }); });
  }
  const books = new Map(await Promise.all([...new Set([...royalties.values()].map(r => r.creator))]
    .map(async wallet => [wallet, await readOrbit(wallet).then(r => r.rows, () => null)])));
  return basket.contents.map(c => {
    if (c.kind === 0 && same(c.token, USDC)) return { ...c, cash: true, unitPrice: 1n };
    if (!(c.kind === 2 && same(c.token, NFT))) return { ...c, unitPrice: null, reason: 'Canopy prices Supporter tokens and USDC so far.' };
    const royalty = royalties.get(c.id), rows = royalty && books.get(royalty.creator);
    if (!royalty) return { ...c, unitPrice: null, reason: 'Its creator royalty could not be read on Base.' };
    if (!rows) return { ...c, ...royalty, unitPrice: null, reason: 'Its creator’s listings could not be read right now.' };
    const prices = rows.filter(r => r.tokenId === c.id && same(r.collection, NFT) && Number(r.decimals) === 6 && r.symbol === 'USDC')
      .map(r => BigInt(r.priceUnits));
    const low = prices.reduce((min, p) => min === null || p < min ? p : min, null);
    return { ...c, ...royalty, unitPrice: low, reason: low === null ? 'Its creator has no current listing for it.' : '' };
  });
}

let popovers = 0;
function info(label, html) {
  const id = `basket-d-${++popovers}`;
  return `<button type="button" class="basket-i" popovertarget="${id}" aria-label="${esc(label)}">ⓘ</button>` +
    `<span popover id="${id}" class="basket-pop" role="note"><strong>${esc(label)}</strong>${html}</span>`;
}
function person(wallet, viewer) {
  if (!wallet) return '—';
  if (same(wallet, viewer)) return 'you';
  const name = window.DecentCreators?.publicRecords?.().find(r => same(r.wallet, wallet))?.name;
  return name ? esc(name) : `<span data-ens="${esc(wallet)}">${walletHtml(wallet)}</span>`;
}
const MATH = `<span>🧺 <b>Sold packed</b>: the price, less the 10% DecentAgency royalty. The maker’s first sale pays none.</span>
  <span>📦 <b>Unpacked</b>: each piece at its creator’s current listing, less the Market fee: 10% when you made it, otherwise 5% plus the creator’s royalty.</span>
  <span>⚖️ <b>Break-even</b>: the lowest basket price whose net covers your cost.</span>
  <span>A row turns green only when its net beats the cost. Base gas is extra, and listings can change.</span>
  <span>Amounts show whole cents: nets and prices round down; costs, fees and break-even round up.</span>`;
const COST = {
  maker: ['🧑‍🎨', 'Regular value of what you packed', 'You packed these from your own stock, so the cost is what they list for today, not what you paid. Your first sale of the basket pays no royalty.'],
  bought: ['💳', 'What you paid', 'The price of your DecentBaskets purchase on Base.'],
  gift: ['💳', 'What you paid', 'This basket reached you without a DecentBaskets sale, so Canopy has no price to compare.'],
  visitor: ['💳', 'If you buy now', 'The current list price. Reselling it packed would then pay the 10% royalty.'],
};
function advice(kind, basis, value) {
  const { cost, packed, unpacked, breakEven } = value;
  if (kind === 'unknown') return ['—', 'No cost to compare yet', basis === 'visitor' ? 'It is not listed, so there is no price to weigh.' : 'Canopy needs a cost and current prices to advise.'];
  if (basis === 'visitor') return kind === 'unpack'
    ? ['📦', 'Buy and unpack', `The pieces net ${usdc(unpacked.net)}, more than the ${usdc(cost, 'up')} price.`]
    : ['⏳', 'Wait', `At ${usdc(cost, 'up')}, neither reselling nor unpacking returns a profit.`];
  if (kind === 'sell') return ['🟢', 'Sell packed', `At ${usdc(packed.gross)} you keep ${usdc(packed.net)}, above your ${usdc(cost, 'up')}.`];
  if (kind === 'unpack') return ['📦', 'Unpack', `The pieces net ${usdc(unpacked.net)}, above your ${usdc(cost, 'up')}.`];
  return ['⏳', 'Hold', `Neither way beats ${usdc(cost, 'up')} yet. Break-even is ${usdc(breakEven, 'up')}.`];
}

let open = null;
// basket: an entry from mapBaskets(). pieces: reads each content's creator, royalty and listing price.
export function openBasket(basket, opener, { pieces = livePieces } = {}) {
  open?.close();
  const dialog = open = element('dialog', '', 'creator-sale-dialog basket-detail');
  const title = element('h2'), close = element('button', '×', 'sale-close'), header = element('header');
  title.id = `basket-detail-${basket.id}`; title.textContent = `🧺 ${basket.name}`;
  dialog.setAttribute('aria-labelledby', title.id);
  close.setAttribute('aria-label', 'Close basket'); close.onclick = () => dialog.close();
  header.append(title, close);
  const who = element('p', '', 'basket-who'), top = element('div', '', 'basket-detail-top'), icons = element('section', '', 'basket-icons');
  const value = element('section', '', 'basket-value');
  value.setAttribute('aria-live', 'polite');
  top.append(flipArt(basket.name, basket.front.length ? basket.front : [basketArt], basket.back, false), icons);
  dialog.append(header, who, top, value);
  let facts = null, failed = false;

  function paint() {
    const viewer = viewerWallet(), count = basket.contents.length;
    who.innerHTML = `<span class="basket-who-id">#${esc(basket.id)}</span> <span>🧑‍🎨 Made by ${person(basket.maker, viewer)}</span>
      <span>👛 Held by ${person(basket.owner, viewer)}</span>
      <a href="https://basescan.org/nft/${BASKETS}/${esc(basket.id)}" target="_blank" rel="noopener noreferrer">🔗 BaseScan</a>`;
    const rows = facts || basket.contents.map(c => ({ ...c, unitPrice: failed ? null : undefined }));
    icons.innerHTML = `<h3>🧺 Inside <small>${count} token${count === 1 ? '' : 's'}</small></h3><ul></ul>`;
    icons.querySelector('ul').append(...rows.map(piece => {
      const li = element('li'), face = element('span', '', 'basket-icon');
      if (piece.art.length) face.append(thumb(piece.art)); else face.textContent = `#${piece.id}`;
      const amount = piece.kind === 0 ? shownUnits(piece.amount, same(piece.token, USDC) ? 6 : 0) : String(piece.amount);
      li.title = `${piece.title} · #${piece.id}`;
      li.append(face);
      li.insertAdjacentHTML('beforeend', `<b>×${esc(amount)}</b><small>${esc(piece.title)}</small>` +
        `<span class="basket-icon-price">${piece.unitPrice === undefined ? '…' : piece.unitPrice === null
          ? `— ${info(`${piece.title}: no price`, esc(failed ? 'Base prices could not be read right now.' : piece.reason))}`
          : piece.cash ? usdc(piece.amount) : usdc(piece.unitPrice * BigInt(piece.amount))}</span>`);
      return li;
    }));
    paintValue(viewer);
    for (const node of dialog.querySelectorAll('[data-ens]')) import('./primary-ens.mjs').then(m => m.ensNameOf(window, node.dataset.ens))
      .then(name => { if (name && node.isConnected) node.textContent = name; }).catch(() => {});
  }
  function paintValue(viewer) {
    const pending = !facts && !failed;
    const pieces = (facts || basket.contents.map(c => ({ ...c, unitPrice: null })))
      .map(p => ({ ...p, creatorSale: !!viewer && same(viewer, p.creator) }));
    const basis = costBasis({ viewer, owner: basket.owner, maker: basket.maker, transferred: basket.transferred, sales: basket.sales,
      listPrice: basket.listPrice, regular: facts ? regularValue(pieces) : null });
    const result = basketValue({ listPrice: basket.listPrice, basis, pieces });
    const [icon, label, note] = COST[basis.kind];
    const unread = 'Base prices could not be read right now.';
    const sale = basis.kind === 'bought' && basket.sales.filter(s => same(s.buyer, viewer)).at(-1);
    const row = (key, head, html, green) => `<tr data-row="${key}"${green ? ' class="is-profit"' : ''}><th scope="row">${head}</th>${html}</tr>`;
    const money = part => `<td>${usdc(part.gross)}</td><td>${part.fees ? `−${shownUnits(toCents(part.fees, 'up'), 6)}` : '0'}</td><td><b>${usdc(part.net)}</b></td>`;
    const makerPending = basis.kind === 'maker' && pending;
    const cost = makerPending ? '…' : basis.cost !== null ? usdc(basis.cost, 'up') : `— ${info(label, basis.kind !== 'maker' ? esc(note)
      : failed ? unread : 'Some pieces have no current price, so their regular value is unknown.')}`;
    const packed = result.packed ? money(result.packed) : `<td colspan="3">— ${info('Not listed', 'The basket has no current price, so there is no packed sale to weigh.')}</td>`;
    const missing = result.unpacked.missing.length;
    const unpacked = pending ? '<td colspan="3">…</td>' : failed ? `<td colspan="3">— ${info('Prices unavailable', unread)}</td>`
      : missing ? `<td colspan="3">— ${info('Missing prices', `${missing} of ${pieces.length} piece${pieces.length === 1 ? ' has' : 's have'} no current price, so Canopy does not add up a partial total.`)}</td>`
      : money(result.unpacked);
    const breakEven = result.breakEven !== null ? usdc(result.breakEven, 'up') : makerPending ? '…' : '—';
    const hint = facts && advice(result.advice, basis.kind, result);
    value.innerHTML = `<h3>💰 Value ${info('How Canopy works out the value', MATH)}</h3>
      ${failed ? `<p class="basket-value-state" role="alert">⚠️ ${unread} <button type="button" class="toolbar-btn" data-retry>↻ Check again</button></p>`
        : pending ? '<p class="basket-value-state">⏳ Checking Base prices…</p>' : ''}
      <table class="basket-value-table"><caption class="sr-only">Basket value</caption>
        <thead><tr><th scope="col"><span class="sr-only">Row</span></th><th scope="col">💵 Price</th><th scope="col">✂️ Fees</th><th scope="col">🪙 You get</th></tr></thead>
        <tbody>
          ${row('cost', `${icon} ${esc(label)} ${info(label, esc(note))}`, `<td colspan="3">${cost}${sale ? ` <a href="https://basescan.org/tx/${esc(sale.hash)}" target="_blank" rel="noopener noreferrer">tx ↗</a>` : ''}</td>`)}
          ${row('list', '🏷️ List price', `<td colspan="3">${basket.listPrice === null ? `Not listed ${info('Not listed', 'The holder has not set a DecentBaskets price.')}` : usdc(basket.listPrice)}</td>`)}
          ${row('packed', '🧺 Sell packed', packed, result.green.packed)}
          ${row('unpacked', '📦 Unpack &amp; sell pieces', unpacked, facts && result.green.unpacked)}
          ${row('break-even', '⚖️ Break-even price', `<td colspan="3">${breakEven}</td>`)}
        </tbody></table>
      ${hint ? `<p class="basket-advice" data-advice="${result.advice}"><span aria-hidden="true">${hint[0]}</span> <strong>${esc(hint[1])}</strong> <span>${esc(hint[2])}</span> ${info('Why this hint', MATH)}</p>` : ''}`;
    value.querySelector('[data-retry]')?.addEventListener('click', load);
  }
  async function load() {
    failed = false; facts = null; paint();
    try { facts = await pieces(basket); }
    catch (error) { console.warn('[DecentBaskets value]', error); failed = true; }
    if (dialog.isConnected) paint();
  }
  const rewallet = () => dialog.open && paint();
  window.addEventListener('decentcanopy:wallet-change', rewallet);
  dialog.addEventListener('close', () => {
    window.removeEventListener('decentcanopy:wallet-change', rewallet);
    if (open === dialog) open = null;
    dialog.remove();
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  });
  document.body.append(dialog);
  dialog.showModal();
  void load();
  return dialog;
}
