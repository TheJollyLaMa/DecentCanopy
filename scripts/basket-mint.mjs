// DecentBaskets v0.1 on Base (DecentMarket contracts/DecentBaskets.sol). No DOM or window globals:
// the Canopy relay imports the metadata rules from here too.
export const BASKETS = '0x435a9c0dB7234E31AF25cA4aDbEa86366C202E0b';
export const BASE_CHAIN_ID = 8453;
export const MAX_ASSETS = 32;
export const MAX_BASKET_BYTES = 16 * 1024;
export const STANDARDS = ['ERC-20', 'ERC-721', 'ERC-1155'];
export const BASKETS_ABI = [
  'function pack((uint8 kind,address token,uint256 id,uint256 amount)[] assets,string uri,uint256 price) returns (uint256 id)',
  'function paused() view returns (bool)',
  'event Packed(uint256 indexed basket,address indexed maker,string uri)',
  'event Price(uint256 indexed basket,address indexed seller,uint256 amount)',
];
export const APPROVAL_ABI = [
  'function isApprovedForAll(address,address) view returns (bool)',
  'function allowance(address,address) view returns (uint256)',
  'function setApprovalForAll(address,bool)',
  'function approve(address,uint256) returns (bool)',
];
const CID = /^(?:Qm[1-9A-HJ-NP-Za-km-z]{44}|baf[a-z2-7]{20,100})$/;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const UINT = /^(0|[1-9]\d{0,77})$/;
const IMAGE_DATA = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

// DecentAirdrop 67d5737: amounts are exact decimal strings, never JS numbers.
export function units(text, decimals) {
  text = String(text).trim();
  if (!/^\d{1,78}(\.\d{1,78})?$/.test(text)) throw Error('Use a positive decimal quantity.');
  const [whole, part = ''] = text.split('.');
  if (part.length > decimals) throw Error(decimals ? `Use at most ${decimals} decimal places.` : 'Use a whole number.');
  const amount = BigInt(whole + part.padEnd(decimals, '0'));
  if (!amount || amount >= 2n ** 256n) throw Error('Quantity is zero or too large.');
  return amount;
}

export function shownUnits(value, decimals = 0) {
  const text = BigInt(value).toString().padStart(decimals + 1, '0');
  if (!decimals) return text;
  const whole = text.slice(0, -decimals), part = text.slice(-decimals).replace(/0+$/, '');
  return part ? `${whole}.${part}` : whole;
}

export const ipfsUri = value => {
  const cid = String(value || '').replace(/^ipfs:\/\//, '').replace(/^https:\/\/[^/]+\/ipfs\//, '').split(/[/?#]/)[0];
  if (!CID.test(cid)) throw Error('A public IPFS CID is required.');
  return `ipfs://${cid}`;
};

// The rows pack() takes, in base units. Rejects what the contract would revert on and anything above the wallet balance.
export function assetRows(items) {
  if (!Array.isArray(items) || !items.length) throw Error('Add at least one token to your basket.');
  if (items.length > MAX_ASSETS) throw Error(`A basket holds at most ${MAX_ASSETS} assets.`);
  const seen = new Map();
  return items.map(item => {
    const kind = Number(item.kind), token = String(item.token || '').toLowerCase(), id = String(item.id ?? ''), amount = String(item.amount ?? '');
    if (!STANDARDS[kind] || !ADDRESS.test(token) || /^0x0{40}$/.test(token) || !UINT.test(id) || !UINT.test(amount) || BigInt(amount) >= 2n ** 256n)
      throw Error('Check each token contract, ID and amount.');
    if (kind === 0 && id !== '0') throw Error('ERC-20 rows use token ID 0.');
    if (!BigInt(amount)) throw Error('Each amount must be at least 1.');
    if (kind === 1 && amount !== '1') throw Error('An ERC-721 token is packed one at a time.');
    if (item.held !== undefined && BigInt(amount) > BigInt(item.held)) throw Error(`Only ${shownUnits(item.held, item.decimals || 0)} of ${item.title || `#${id}`} in your wallet.`);
    const prior = seen.get(token);
    if (prior && (prior.kind !== kind || prior.ids.has(id))) throw Error('Each token appears once. Change its amount instead.');
    if (prior) prior.ids.add(id); else seen.set(token, { kind, ids: new Set([id]) });
    return [kind, token, BigInt(id), BigInt(amount)];
  });
}

// Which approvals pack() still needs. state[token] holds the on-chain reads: approvedForAll (721/1155) or allowance (ERC-20).
export function approvalsNeeded(rows, state = {}) {
  const need = new Map();
  for (const [kind, token, , amount] of rows) {
    const had = need.get(token) || { token, kind, amount: 0n };
    had.amount += amount;
    need.set(token, had);
  }
  return [...need.values()].flatMap(({ token, kind, amount }) => {
    const read = state[token] || {};
    if (kind === 0) return BigInt(read.allowance ?? 0) >= amount ? [] : [{ token, kind, method: 'approve', amount }];
    return read.approvedForAll ? [] : [{ token, kind, method: 'setApprovalForAll' }];
  });
}

export function basketSaveMessage({ owner, origin, issuedAt, digest }) {
  return `DecentCanopy public basket save v1\nSave this basket file to public IPFS. This does not mint or transfer anything.\nMaker: ${owner}\nChain: Base (8453)\nOrigin: ${origin}\nBasket hash: ${digest}\nIssued at: ${issuedAt}`;
}

export function basketMetadata({ name, description = '', image, back = '', maker, rows, titles = [] }) {
  name = String(name || '').trim();
  if (!name || name.length > 80) throw Error('Name your basket (up to 80 characters).');
  description = String(description || '').trim();
  if (description.length > 1000) throw Error('Keep the description under 1,000 characters.');
  const assets = rows.map(([kind, token, id, amount], i) => ({ standard: STANDARDS[kind], contract: token, token_id: String(id),
    amount: String(amount), ...(titles[i] ? { name: String(titles[i]).slice(0, 120) } : {}) }));
  const bytes = JSON.stringify({ name, description: description || `A DecentBaskets bundle of ${assets.length} asset${assets.length === 1 ? '' : 's'} on Base.`,
    image: ipfsUri(image), external_url: 'https://decentagency.space/go/thejollylama/decentbaskets/',
    attributes: [{ trait_type: 'assets', value: assets.length }, { trait_type: 'chain', value: 'Base' }],
    properties: { format: 'decent-basket', version: 1, chain_id: BASE_CHAIN_ID, contract: BASKETS, maker: String(maker).toLowerCase(),
      ...(back ? { back_image: ipfsUri(back) } : {}), assets } });
  if (new TextEncoder().encode(bytes).length > MAX_BASKET_BYTES) throw Error('The basket file is too large. Shorten the description or titles.');
  return bytes;
}

// The relay pins only files the widget could have built for this maker.
export function validateBasketMetadata(text, owner) {
  let file;
  try { file = JSON.parse(text); } catch { throw Error('Invalid basket file.'); }
  const p = file?.properties;
  if (!p || p.format !== 'decent-basket' || p.version !== 1 || p.chain_id !== BASE_CHAIN_ID || !same(p.contract, BASKETS) || !same(p.maker, owner) ||
      !Array.isArray(p.assets) || !p.assets.length || p.assets.length > MAX_ASSETS) throw Error('Only a DecentBaskets file from this maker can be saved.');
  const rows = assetRows(p.assets.map(a => ({ kind: STANDARDS.indexOf(a.standard), token: a.contract, id: a.token_id, amount: a.amount })));
  if (basketMetadata({ name: file.name, description: file.description, image: file.image, back: p.back_image, maker: owner, rows,
    titles: p.assets.map(a => a.name) }) !== text) throw Error('Only the reviewed basket file can be saved.');
  return file;
}

export const draftKey = owner => `decentcanopy:basket-draft:${String(owner).toLowerCase()}`;

export function draftFile({ owner, name = '', description = '', image = '', back = '', items = [], price = '' }) {
  return { format: 'decent-basket-draft', version: 2, chainId: BASE_CHAIN_ID, maker: String(owner).toLowerCase(), name, description,
    image, back_image: back, assets: items.map(({ kind, token, id, amount, decimals = 0, title = '', art = '' }) =>
      ({ kind, token, id, amount, decimals, ...(title ? { title } : {}), ...(art ? { art } : {}) })), price, savedAt: new Date().toISOString() };
}

// Accepts the autosave and the downloaded v1 file (DecentCanopy before the mint flow). Images stay data URLs until minted.
export function restoreDraft(value, owner) {
  let d = value;
  if (typeof d === 'string') { try { d = JSON.parse(d); } catch { throw Error('That file is not a basket draft.'); } }
  if (d?.format !== 'decent-basket-draft' || ![1, 2].includes(d.version) || d.chainId !== BASE_CHAIN_ID) throw Error('That file is not a Base basket draft.');
  if (!same(d.maker, owner)) throw Error('That draft belongs to another wallet. Connect its maker to continue it.');
  const image = v => (v === undefined || v === null || v === '' ? '' : typeof v === 'string' && IMAGE_DATA.test(v) && v.length < 6_000_000 ? v : null);
  const front = image(d.image), back = image(d.back_image);
  if (front === null || back === null) throw Error('The draft artwork is not a PNG, JPEG, WebP or GIF image.');
  if (!Array.isArray(d.assets) || d.assets.length > MAX_ASSETS) throw Error('The draft has too many assets.');
  const items = d.assets.map(a => {
    const decimals = Number(a?.decimals ?? 0);
    if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) throw Error('The draft has an invalid token.');
    const item = { kind: Number(a.kind), token: String(a.token || '').toLowerCase(), id: String(a.id ?? ''), amount: String(a.amount ?? ''), decimals,
      title: typeof a.title === 'string' ? a.title.slice(0, 120) : '', art: typeof a.art === 'string' && /^https:\/\//.test(a.art) ? a.art.slice(0, 2048) : '' };
    assetRows([item]);
    return item;
  });
  if (items.length) assetRows(items);
  let price = typeof d.price === 'string' ? d.price.trim() : '';
  if (d.version === 1 && d.priceUSDCUnits && d.priceUSDCUnits !== '0') {
    if (!UINT.test(String(d.priceUSDCUnits))) throw Error('The draft price is invalid.');
    price = shownUnits(d.priceUSDCUnits, 6);
  }
  if (!/^\d{1,12}(\.\d{1,6})?$/.test(price)) price = '';
  return { name: typeof d.name === 'string' ? d.name.slice(0, 80) : '', description: typeof d.description === 'string' ? d.description.slice(0, 1000) : '',
    image: front, back, items, price };
}

const rejected = error => error?.code === 4001 || error?.code === 'ACTION_REJECTED' || error?.info?.error?.code === 4001 || error?.error?.code === 4001;
const reason = error => error?.reason || error?.shortMessage || error?.info?.error?.message || error?.message || 'unknown error';

// One press: pin → approvals still missing → pack → read the basket id from Packed. onStep(step, state, detail).
export async function mintBasket({ ethers, provider, signer, owner, rows, pin, price = 0n, fees = async () => ({}), check = async () => {}, confirmations = 1 }, onStep = () => {}) {
  owner = owner.toLowerCase();
  const baskets = new ethers.Contract(BASKETS, BASKETS_ABI, provider), iface = new ethers.Interface(BASKETS_ABI);
  if (await baskets.paused()) throw Error('DecentBaskets is paused on Base right now. Nothing was minted.');
  const send = async (to, data, label) => {
    await check();
    let gas;
    try { gas = await provider.estimateGas({ from: owner, to, data }); }
    catch (error) {
      if (/insufficient funds/i.test(reason(error))) throw Error(`Not enough Base ETH for ${label} gas. Nothing was minted.`);
      throw Error(`Base would reject ${label}: ${reason(error)}. Nothing was minted.`);
    }
    const quote = await fees().catch(() => ({}));
    let tx;
    try { tx = await signer.sendTransaction({ to, data, chainId: BASE_CHAIN_ID, gasLimit: gas * 120n / 100n, ...quote }); }
    catch (error) { throw Error(rejected(error) ? `You declined ${label} in your wallet. Nothing was minted.` : `${label} was not sent: ${reason(error)}`); }
    onStep(label === 'the pack' ? 'pack' : 'approve', 'sent', tx.hash);
    const receipt = await tx.wait(confirmations).catch(() => null);
    if (!receipt || receipt.status !== 1) throw Error(`${label[0].toUpperCase()}${label.slice(1)} was not confirmed on Base (${tx.hash}). Check BaseScan before trying again.`);
    return receipt;
  };

  onStep('pin', 'active');
  const uri = ipfsUri(await pin());
  onStep('pin', 'done', uri);

  onStep('approve', 'active');
  const state = {};
  for (const token of new Set(rows.map(r => r[1]))) {
    const kind = rows.find(r => r[1] === token)[0], c = new ethers.Contract(token, APPROVAL_ABI, provider);
    state[token] = kind === 0 ? { allowance: await c.allowance(owner, BASKETS) } : { approvedForAll: await c.isApprovedForAll(owner, BASKETS) };
  }
  const approvals = approvalsNeeded(rows, state), tokenIface = new ethers.Interface(APPROVAL_ABI);
  for (const a of approvals) {
    onStep('approve', 'wallet', a);
    await send(a.token, a.method === 'approve' ? tokenIface.encodeFunctionData('approve', [BASKETS, a.amount])
      : tokenIface.encodeFunctionData('setApprovalForAll', [BASKETS, true]), 'the approval');
  }
  onStep('approve', approvals.length ? 'done' : 'skipped', approvals.length);

  onStep('pack', 'wallet');
  const receipt = await send(BASKETS, iface.encodeFunctionData('pack', [rows, uri, price]), 'the pack');
  onStep('pack', 'done', receipt.hash);

  onStep('confirm', 'active');
  let id = null, listed = null;
  for (const log of receipt.logs || []) {
    if (!same(log.address, BASKETS)) continue;
    let event;
    try { event = iface.parseLog(log); } catch { continue; }
    if (event?.name === 'Packed' && same(event.args.maker, owner)) id = event.args.basket;
    if (event?.name === 'Price') listed = event.args.amount;
  }
  if (id === null) throw Error(`The transaction confirmed, but no basket was found in it. Check BaseScan: ${receipt.hash}`);
  onStep('confirm', 'done', String(id));
  return { id: String(id), hash: receipt.hash, uri, listed: listed === null ? null : String(listed), approvals: approvals.length };
}
