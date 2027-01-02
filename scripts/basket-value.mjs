// What a DecentBaskets basket is worth to whoever is looking. No DOM or window: amounts are BigInt USDC units (6 decimals).
// DecentMarket contracts/DecentBaskets.sol buy(): fee = transferred[id] ? price / 10 : 0, so the maker's first sale is free.
// DecentMarket contracts/DecentSupporterListings_v0.1.sol _split(): a creator's own sale pays creatorSaleFeeBps;
// a holder's resale pays resaleFeeBps plus the creator's ERC-2981 royalty. Rounding remainders stay with the seller.
import { BASKETS } from './basket-mint.mjs';

export const BASKETS_DEPLOY_BLOCK = 78272784;
export const LISTING_FEES = { creatorSaleBps: 1000, resaleBps: 500 };
export const MULTICALL3 = '0xcA11bde05977b3631167028862bE2a173976CA11';
export const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
export const BASKET_READ_ABI = [
  'function nextId() view returns (uint256)',
  'function ownerOf(uint256) view returns (address)',
  'function tokenURI(uint256) view returns (string)',
  'function contents(uint256) view returns ((uint8 kind,address token,uint256 id,uint256 amount)[])',
  'function offers(uint256) view returns (address seller,uint256 price)',
  'function transferred(uint256) view returns (bool)',
  'event Packed(uint256 indexed basket,address indexed maker,string uri)',
  'event Sold(uint256 indexed basket,address indexed seller,address indexed buyer,uint256 price,uint256 royalty)',
];
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();

export const basketRoyalty = (price, transferred) => transferred ? price / 10n : 0n;
export const packedNet = (price, transferred) => price - basketRoyalty(price, transferred);

// One piece (or a stack of one ERC-1155 id) sold on its own through DecentSupporterListings.
export function pieceNet(gross, { creatorSale = false, royaltyBps = 0 } = {}, fees = LISTING_FEES) {
  const fee = gross * BigInt(creatorSale ? fees.creatorSaleBps : fees.resaleBps) / 10000n;
  const royalty = creatorSale ? 0n : gross * BigInt(royaltyBps) / 10000n;
  return { gross, fee, royalty, net: gross - fee - royalty };
}

// Display only: whole cents from 6-decimal USDC, rounded the seller-safe way
// ('up' for costs, fees and break-even; 'down' for prices and nets). The math above stays exact.
export function toCents(value, direction = 'down') {
  if (value === null || value === undefined) return value;
  const cent = 10_000n, floor = value - ((value % cent) + cent) % cent;
  return direction === 'up' && floor !== value ? floor + cent : floor;
}

// The lowest basket price whose net covers the cost.
export function breakEven(cost, transferred) {
  if (cost === null || cost === undefined) return null;
  if (!transferred || cost <= 0n) return cost;
  let price = (cost * 10n + 8n) / 9n;
  while (price > 0n && packedNet(price - 1n, true) >= cost) price--;
  return price;
}

// pieces: { amount, unitPrice (null when unknown), cash (USDC inside: no sale, no fee), creatorSale, royaltyBps }.
// One unknown price makes the total unknown; never a partial sum.
export function unpackedValue(pieces) {
  let gross = 0n, fees = 0n;
  const missing = [];
  for (const piece of pieces) {
    if (piece.unitPrice === null || piece.unitPrice === undefined) { missing.push(piece); continue; }
    const total = piece.unitPrice * BigInt(piece.amount);
    const sale = piece.cash ? { gross: total, fee: 0n, royalty: 0n } : pieceNet(total, piece);
    gross += sale.gross; fees += sale.fee + sale.royalty;
  }
  return missing.length ? { gross: null, fees: null, net: null, missing } : { gross, fees, net: gross - fees, missing };
}

// What the contents list at today, before any fee: the maker's cost basis for tokens packed from their own stock.
export function regularValue(pieces) {
  if (!pieces.length || pieces.some(p => p.unitPrice === null || p.unitPrice === undefined)) return null;
  return pieces.reduce((sum, p) => sum + p.unitPrice * BigInt(p.amount), 0n);
}

// Whose numbers these are. The next packed sale pays the 10% royalty unless the basket has never moved.
export function costBasis({ viewer, owner, maker, transferred, sales = [], listPrice = null, regular = null }) {
  const holder = !!viewer && same(viewer, owner);
  if (holder && !transferred && same(viewer, maker)) return { kind: 'maker', cost: regular, royaltyOnResale: false };
  if (holder) {
    const bought = sales.filter(s => same(s.buyer, viewer)).at(-1);
    return bought ? { kind: 'bought', cost: bought.price, royaltyOnResale: true } : { kind: 'gift', cost: null, royaltyOnResale: true };
  }
  return { kind: 'visitor', cost: listPrice, royaltyOnResale: true };
}

export function basketAdvice({ cost, packed, unpacked }) {
  if (cost === null || cost === undefined) return 'unknown';
  const sell = packed !== null && packed !== undefined && packed > cost;
  const unpack = unpacked !== null && unpacked !== undefined && unpacked > cost;
  if (unpack && (!sell || unpacked > packed)) return 'unpack';
  return sell ? 'sell' : 'hold';
}

// Everything the value table shows. A row is green only when its net beats the cost.
export function basketValue({ listPrice = null, basis, pieces }) {
  const cost = basis.cost ?? null;
  const packed = listPrice === null ? null : { gross: listPrice, fees: basketRoyalty(listPrice, basis.royaltyOnResale),
    net: packedNet(listPrice, basis.royaltyOnResale) };
  const unpacked = unpackedValue(pieces);
  const beats = net => cost !== null && net !== null && net !== undefined && net > cost;
  return { cost, basis: basis.kind, packed, unpacked, breakEven: breakEven(cost, basis.royaltyOnResale),
    green: { packed: beats(packed?.net), unpacked: beats(unpacked.net) },
    advice: basketAdvice({ cost, packed: packed?.net ?? null, unpacked: unpacked.net }) };
}

// Every live basket in one Multicall3 round trip. Logs are read only for baskets that have moved:
// an unmoved basket's maker is its holder. blockTag is a block number at or below the RPC head.
export async function readBaskets({ ethers, provider, blockTag, fromBlock = BASKETS_DEPLOY_BLOCK, maxIds = 256, chunk = 20000, logs = null }) {
  const iface = new ethers.Interface(BASKET_READ_ABI);
  const multi = new ethers.Contract(MULTICALL3, ['function aggregate3((address target,bool allowFailure,bytes callData)[]) payable returns ((bool success,bytes returnData)[])'], provider);
  const call = (name, args = []) => [BASKETS, true, iface.encodeFunctionData(name, args)];
  const [head] = await multi.aggregate3.staticCall([call('nextId')], { blockTag });
  if (!head.success) throw Error('DecentBaskets is unavailable on this Base RPC.');
  const next = Number(iface.decodeFunctionResult('nextId', head.returnData)[0]);
  const ids = [];
  for (let id = Math.max(1, next - maxIds); id < next; id++) ids.push(id);
  const names = ['ownerOf', 'tokenURI', 'contents', 'offers', 'transferred'], results = [];
  for (let i = 0; i < ids.length; i += 20) {
    const batch = ids.slice(i, i + 20).flatMap(id => names.map(name => call(name, [id])));
    results.push(...await multi.aggregate3.staticCall(batch, { blockTag }));
  }
  const baskets = ids.flatMap((id, i) => {
    const part = results.slice(i * names.length, (i + 1) * names.length);
    // An unpacked basket is burned: ownerOf reverts and it leaves the map.
    if (!part[0].success || part.some(r => !r.success)) return [];
    const [owner] = iface.decodeFunctionResult('ownerOf', part[0].returnData);
    const [uri] = iface.decodeFunctionResult('tokenURI', part[1].returnData);
    const [assets] = iface.decodeFunctionResult('contents', part[2].returnData);
    const [seller, price] = iface.decodeFunctionResult('offers', part[3].returnData);
    const [transferred] = iface.decodeFunctionResult('transferred', part[4].returnData);
    const holder = owner.toLowerCase();
    return [{ id: String(id), owner: holder, uri, transferred, maker: transferred ? null : holder, sales: [],
      listPrice: price > 0n && same(seller, holder) ? price : null,
      contents: assets.map(a => ({ kind: Number(a.kind), token: a.token.toLowerCase(), id: String(a.id), amount: a.amount })) }];
  });
  if (!baskets.some(b => b.transferred)) return { baskets, block: blockTag, logs };
  const events = await basketEvents({ provider, iface, blockTag, fromBlock, chunk, logs });
  for (const b of baskets) {
    b.maker = events.makers[b.id] || null;
    b.sales = events.sales.filter(s => s.basket === b.id);
  }
  return { baskets, block: blockTag, logs: events };
}

// Packed and Sold since the deploy block, resumed from a previous scan's cursor.
async function basketEvents({ provider, iface, blockTag, fromBlock, chunk, logs }) {
  const found = { to: fromBlock - 1, makers: { ...(logs?.makers || {}) }, sales: [...(logs?.sales || [])] };
  if (Number.isSafeInteger(logs?.to) && logs.to >= fromBlock) found.to = logs.to;
  const topics = [[iface.getEvent('Packed').topicHash, iface.getEvent('Sold').topicHash]];
  for (let start = found.to + 1; start <= blockTag; start += chunk) {
    const end = Math.min(blockTag, start + chunk - 1);
    for (const log of await provider.getLogs({ address: BASKETS, topics, fromBlock: start, toBlock: end })) {
      const event = iface.parseLog(log);
      const basket = String(event.args.basket);
      if (event.name === 'Packed') found.makers[basket] = event.args.maker.toLowerCase();
      else found.sales.push({ basket, seller: event.args.seller.toLowerCase(), buyer: event.args.buyer.toLowerCase(),
        price: event.args.price, royalty: event.args.royalty, block: log.blockNumber, hash: log.transactionHash });
    }
    found.to = end;
  }
  return found;
}
