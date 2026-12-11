// 🏷 List Supporter editions already in the creator's wallet, e.g. a series minted with nothing set "For sale".
import { SELLER_LISTINGS_ABI, CREATOR_USDC } from './vendor/market/supporter-listings.mjs';

const MULTICALL3 = '0xcA11bde05977b3631167028862bE2a173976CA11';
const BASE_RPC = 'https://mainnet.base.org';
const NFT_ABI = ['function nextTokenId() view returns(uint256)', 'function balanceOf(address,uint256) view returns(uint256)',
  'function isApprovedForAll(address,address) view returns(bool)', 'function setApprovalForAll(address,bool)'];
const MINTER_ABI = ['function productCreator(uint256) view returns(address)', 'function productProject(uint256) view returns(bytes32)'];
const MAX_SCAN = 5000;

export function priceUnits(ethers, price) {
  const text = String(price ?? '').trim();
  if (!/^(?:0|[1-9]\d{0,12})(?:\.\d{1,6})?$/.test(text) || !(ethers.parseUnits(text, 6) > 0n)) throw Error('Enter a positive USDC price with at most six decimals.');
  return ethers.parseUnits(text, 6);
}

export function listQuantity(value, held) {
  const text = String(value ?? '').trim();
  if (!/^[1-9]\d{0,19}$/.test(text)) throw Error('Enter how many editions to list.');
  const n = BigInt(text);
  if (n > BigInt(held)) throw Error(`You hold ${held}; list at most that many.`);
  return n;
}

const MULTI_ABI = ['function aggregate3((address target,bool allowFailure,bytes callData)[]) view returns((bool success,bytes returnData)[])'];
const LISTING_ABI = [...SELLER_LISTINGS_ABI, 'function delist(uint256)'];
async function aggregate(ethers, provider, calls) {
  const multi = new ethers.Contract(MULTICALL3, MULTI_ABI, provider), out = [];
  for (let i = 0; i < calls.length; i += 400) out.push(...await multi.aggregate3(calls.slice(i, i + 400)));
  return out;
}
const decode = (iface, name, r) => r?.success ? iface.decodeFunctionResult(name, r.returnData)[0] : undefined;

// Every series this creator minted for the given projects, with what the wallet still holds (possibly 0).
export async function creatorTokens({ ethers, provider, config, wallet, projectKeys }) {
  const me = wallet.toLowerCase();
  const keys = new Map(projectKeys.map(key => [ethers.id(`decent-project:${me}:${key}`), key]));
  const nft = new ethers.Contract(config.collectionAddress, NFT_ABI, provider);
  const minter = new ethers.Interface(MINTER_ABI), coll = new ethers.Interface(NFT_ABI);
  const ids = Array.from({ length: Math.min(Number(await nft.nextTokenId()), MAX_SCAN) }, (_, i) => i);
  const creators = await aggregate(ethers, provider, ids.map(id =>
    ({ target: config.minterAddress, allowFailure: true, callData: minter.encodeFunctionData('productCreator', [id]) })));
  const theirs = ids.filter((id, i) => String(decode(minter, 'productCreator', creators[i]) || '').toLowerCase() === me);
  const rows = await aggregate(ethers, provider, theirs.flatMap(id => [
    { target: config.minterAddress, allowFailure: true, callData: minter.encodeFunctionData('productProject', [id]) },
    { target: config.collectionAddress, allowFailure: true, callData: coll.encodeFunctionData('balanceOf', [me, id]) }]));
  return theirs.map((tokenId, i) => ({ tokenId, projectKey: keys.get(decode(minter, 'productProject', rows[2 * i])),
    held: BigInt(decode(coll, 'balanceOf', rows[2 * i + 1]) ?? 0n) })).filter(r => r.projectKey);
}

export async function heldEditions({ ethers, provider, config, wallet, projectKey }) {
  return (await creatorTokens({ ethers, provider, config, wallet, projectKeys: [projectKey] }))
    .filter(r => r.held > 0n).map(({ tokenId, held }) => ({ tokenId, held }));
}

// This seller's active Market listings for the given token ids.
export async function activeListings({ ethers, provider, config, wallet, tokenIds }) {
  const market = new ethers.Contract(config.listingsAddress, LISTING_ABI, provider), iface = market.interface;
  const ids = await market.sellerListingIds(wallet), wanted = new Set(tokenIds.map(String));
  const rows = await aggregate(ethers, provider, ids.map(id =>
    ({ target: config.listingsAddress, allowFailure: true, callData: iface.encodeFunctionData('getListing', [id]) })));
  return ids.map((id, i) => ({ id, l: decode(iface, 'getListing', rows[i]) }))
    .filter(({ l }) => l?.active && l.quantity > 0n && String(l.collection).toLowerCase() === config.collectionAddress.toLowerCase() &&
      String(l.seller).toLowerCase() === wallet.toLowerCase() && wanted.has(String(l.tokenId)))
    .map(({ id, l }) => ({ listingId: id.toString(), tokenId: Number(l.tokenId), quantity: l.quantity, unitPrice: l.unitPrice,
      usdc: String(l.payToken).toLowerCase() === CREATOR_USDC.toLowerCase() }));
}

// Held series with no active listing that the creator has not waved off: the For You nudge.
export function unlistedHeld(tokens, listings, dismissed = new Set()) {
  const listed = new Set(listings.map(l => String(l.tokenId)));
  return tokens.filter(t => t.held > 0n && !listed.has(String(t.tokenId)) && !dismissed.has(String(t.tokenId)));
}

async function signerFor(owner) {
  const ethers = window.ethers, raw = window.ethereum, current = window.decentCanopyWallet;
  if (!raw || current?.address?.toLowerCase() !== owner || current.chainId !== 8453) throw Error('Connect this project’s creator wallet on Base.');
  const provider = new ethers.BrowserProvider(raw, 'any');
  const signer = await provider.getSigner(owner);
  const check = async () => {
    const [accounts, chain] = await Promise.all([raw.request({ method: 'eth_accounts' }), raw.request({ method: 'eth_chainId' })]);
    if (accounts?.[0]?.toLowerCase() !== owner || Number(chain) !== 8453) throw Error('Switch back to the creator wallet on Base.');
  };
  await check();
  return { signer, check };
}

export async function listHeld({ ethers = window.ethers, config, owner, tokenId, quantity, unitPrice, notice = () => {} }) {
  const { signer, check } = await signerFor(owner);
  const nft = new ethers.Contract(config.collectionAddress, NFT_ABI, signer);
  const market = new ethers.Contract(config.listingsAddress, LISTING_ABI, signer);
  if (await market.paused()) throw Error('The Market is paused right now.');
  if (!await market.allowedCollection(config.collectionAddress)) throw Error('This collection is not open on the Market.');
  if (!await nft.isApprovedForAll(owner, config.listingsAddress)) {
    notice('① Allow the Market to hold your listed editions…');
    await check();
    await (await nft.setApprovalForAll(config.listingsAddress, true)).wait(1);
  }
  notice('② Confirm the listing…');
  await check();
  await market.list.staticCall(config.collectionAddress, tokenId, quantity, CREATOR_USDC, unitPrice);
  const tx = await market.list(config.collectionAddress, tokenId, quantity, CREATOR_USDC, unitPrice);
  await tx.wait(1);
  return tx.hash;
}

export async function delistListing({ ethers = window.ethers, config, owner, listingId, notice = () => {} }) {
  const { signer, check } = await signerFor(owner);
  const market = new ethers.Contract(config.listingsAddress, LISTING_ABI, signer);
  notice('Confirm the delisting… your editions come back to your wallet.');
  await check();
  await market.delist.staticCall(listingId);
  const tx = await market.delist(listingId);
  await tx.wait(1);
  return tx.hash;
}

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const receipt = hash => `<a class="list-held-link" href="https://basescan.org/tx/${esc(hash)}" target="_blank" rel="noopener">receipt ↗</a>`;

export function heldCard(row) {
  return `<form class="list-held" data-list-held="${row.tokenId}" data-held="${row.held}">
    <strong>🏷 #${row.tokenId} · ${row.held} in your wallet</strong>
    <label>How many<input name="quantity" inputmode="numeric" value="${row.held}"></label>
    <label>USDC each<input name="price" inputmode="decimal" placeholder="5"></label>
    <button type="submit" class="toolbar-btn">List for sale</button>
    <small role="status" data-list-status>The Market keeps 10% of each sale.</small></form>`;
}

export function listedCard(l, ethers) {
  const price = l.usdc ? `${ethers.formatUnits(l.unitPrice, 6)} USDC` : `${ethers.formatEther(l.unitPrice)} ETH`;
  return `<div class="list-held listed" data-listed="${esc(l.listingId)}">
    <strong>✅ #${l.tokenId} · ${l.quantity} on sale · ${esc(price)} each</strong>
    <button type="button" class="toolbar-btn" data-delist="${esc(l.listingId)}">✕ Delist</button>
    <small role="status" data-list-status>Delisting returns the unsold editions to your wallet.</small></div>`;
}

export async function saleConfig() {
  const response = await fetch('community-rewards.json', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw Error('Sale configuration unavailable.');
  return (await response.json()).firstProject;
}

async function readCreator({ ethers, config, wallet, projectKeys }) {
  const provider = new ethers.JsonRpcProvider(BASE_RPC, 8453, { staticNetwork: true });
  try {
    const tokens = await creatorTokens({ ethers, provider, config, wallet, projectKeys });
    const listings = tokens.length ? await activeListings({ ethers, provider, config, wallet, tokenIds: tokens.map(t => t.tokenId) }) : [];
    return { tokens, listings };
  } finally { provider.destroy(); }
}

// One handler for every list/delist control inside `root` (project panel or ✨ For You).
function wireSaleControls(root, ctx) {
  const ethers = window.ethers;
  const changed = () => { window.dispatchEvent(new CustomEvent('decentcanopy:listings-changed', { detail: { wallet: ctx.owner } })); ctx.after(); };
  root.addEventListener('submit', event => {
    const form = event.target.closest('[data-list-held]');
    if (!form) return;
    event.preventDefault();
    const status = form.querySelector('[data-list-status]'), button = form.querySelector('button[type="submit"]');
    void (async () => {
      button.disabled = true;
      try {
        const quantity = listQuantity(form.quantity.value, form.dataset.held), unitPrice = priceUnits(ethers, form.price.value);
        const hash = await listHeld({ config: ctx.config, owner: ctx.owner, tokenId: Number(form.dataset.listHeld), quantity, unitPrice, notice: text => { status.textContent = text; } });
        status.innerHTML = `✓ Listed ${quantity} · ${receipt(hash)}`;
        changed();
      } catch (error) {
        status.textContent = error?.shortMessage || error?.message || 'Listing failed.';
        button.disabled = false;
      }
    })();
  });
  root.addEventListener('click', event => {
    const button = event.target.closest('[data-delist]');
    if (!button || button.disabled) return;
    const status = button.parentElement.querySelector('[data-list-status]');
    void (async () => {
      button.disabled = true;
      try {
        const hash = await delistListing({ config: ctx.config, owner: ctx.owner, listingId: button.dataset.delist, notice: text => { status.textContent = text; } });
        status.innerHTML = `✓ Delisted · back in your wallet · ${receipt(hash)}`;
        changed();
      } catch (error) {
        status.textContent = error?.shortMessage || error?.message || 'Delisting failed.';
        button.disabled = false;
      }
    })();
  });
}

export async function mountListHeld(target, { wallet, projectKey, onListed = () => {} }) {
  const owner = wallet.toLowerCase(), ethers = window.ethers;
  if (!target || !ethers || window.decentCanopyWallet?.address?.toLowerCase() !== owner) return;
  const config = await saleConfig();
  const { tokens, listings } = await readCreator({ ethers, config, wallet: owner, projectKeys: [projectKey] });
  if (!target.isConnected) return;
  target.innerHTML = listings.map(l => listedCard(l, ethers)).join('') + tokens.filter(t => t.held > 0n).map(heldCard).join('');
  wireSaleControls(target, { config, owner, after: onListed });
}

// ✨ For You: a one-time nudge when a creator holds editions with nothing on sale (e.g. minted with For sale 0).
const dismissKey = me => `decentcanopy:list-nudge-dismissed:${me}`;
const dismissedFor = me => { try { return new Set(JSON.parse(localStorage.getItem(dismissKey(me)) || '[]')); } catch { return new Set(); } };

export function nudgeCard(t, projectName) {
  return `<article class="cc-card list-nudge" data-list-nudge="${t.tokenId}"><div class="cc-card-head"><span aria-hidden="true">🏷</span>
    <strong>Put ${esc(projectName)} Supporters on sale</strong></div>
    <p>Your series #${t.tokenId} is minted, but none are for sale yet. Listing some funds your project.</p>
    ${heldCard(t)}
    <p class="fp-muted">📍 Next time: your project panel → Supporters → 🏷 List for sale.</p>
    <button type="button" class="mint-quiet" data-list-nudge-dismiss="${t.tokenId}">Not now</button></article>`;
}

export function mountListNudge({ win = window, doc = document } = {}) {
  const store = win.DecentForYouItems ||= new Map();
  let config = null, reading = 0;
  const publish = items => { store.set('list-nudge', items); win.dispatchEvent(new win.CustomEvent('decentcanopy:for-you-items')); };
  async function refresh() {
    const me = String(win.decentCanopyWallet?.address || '').toLowerCase(), run = ++reading;
    if (!/^0x[0-9a-f]{40}$/.test(me) || !win.ethers) return publish([]);
    try {
      config ||= await saleConfig();
      const index = await (await fetch('data/decent-creators.json', { signal: AbortSignal.timeout(15000) })).json();
      const projects = (index.creators || []).find(c => String(c.record?.wallet || '').toLowerCase() === me)?.record?.projects || [];
      const keys = projects.map(p => p.key).filter(k => /^[a-zA-Z0-9_-]{1,50}$/.test(k || ''));
      if (!keys.length) return publish([]);
      const { tokens, listings } = await readCreator({ ethers: win.ethers, config, wallet: me, projectKeys: keys });
      if (run !== reading) return;
      publish(unlistedHeld(tokens, listings, dismissedFor(me)).map(t => ({ wallet: me, key: `list-nudge:${me}:${t.tokenId}`,
        html: nudgeCard(t, projects.find(p => p.key === t.projectKey)?.name || 'your project'), ping: '🏷 Your Supporters are ready to list ✨' })));
    } catch (error) { console.warn('[Canopy list nudge]', error); }
  }
  const forYou = doc.getElementById('canopy-for-you');
  if (forYou) {
    wireSaleControls(forYou, { get config() { return config; }, get owner() { return String(win.decentCanopyWallet?.address || '').toLowerCase(); },
      after: () => win.setTimeout(refresh, 4000) });
    forYou.addEventListener('click', event => {
      const id = event.target.closest('[data-list-nudge-dismiss]')?.dataset.listNudgeDismiss, me = String(win.decentCanopyWallet?.address || '').toLowerCase();
      if (!id || !me) return;
      try { localStorage.setItem(dismissKey(me), JSON.stringify([...dismissedFor(me), id].slice(-50))); } catch {}
      void refresh();
    });
  }
  win.addEventListener('decentcanopy:wallet-change', () => void refresh());
  win.addEventListener('decentcanopy:listings-changed', () => win.setTimeout(refresh, 4000));
  void refresh();
  return { refresh };
}
