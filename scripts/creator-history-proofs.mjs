import { NFT, SELLER, ESCROW, MINTER, GIFT_ROUTER, HASH, TRANSFERS, PURCHASE, GIFT } from './creator-history-index.mjs';
import { SELLER_LISTINGS_ABI, CREATOR_USDC } from './vendor/market/supporter-listings.mjs';

const OFFICIAL = ['event Purchased(uint256 indexed listingId,address indexed buyer,uint256 amount,address indexed paymentToken,uint256 totalPaid)',
  'function listings(uint256) view returns(address nftContract,uint256 tokenId,uint256 priceETH,address priceToken,uint256 priceAmount,uint256 available,bool active,string note)'];
const ROUTED = 'event NftGiftSent(address indexed sender,address indexed recipient,bytes32 indexed contextId,address collection,uint8 standard,uint256 tokenId,uint256 amount,uint8 sourceKind,string contextRef)';
const lower = a => a.toLowerCase();
const market = a => a === SELLER || a === ESCROW;
const ZERO = `0x${'0'.repeat(40)}`;
export const CREDIT = 'event Credited(address indexed account,address indexed token,uint256 amount)';
const SETTLED = 'event SaleSettled(uint256 indexed listingId,uint256 sellerProceeds,address royaltyReceiver,uint256 royaltyAmount,address feeRecipient,uint256 platformFee)';
const baseKind = (from, to) => from === ZERO ? 'mint' : to === ZERO ? 'burn' : from === to ? 'self' :
  market(to) ? 'deposit' : market(from) ? 'withdrawal' : 'transfer';

// Facts are taken from one successful canonical receipt, never from an explorer
// label, historical asking price, transaction value, or current metadata.
export async function receiptActivity(tx, wallet, { provider, eth, head }) {
  if (!HASH.test(tx) || (await provider.getNetwork()).chainId !== 8453n) throw new Error('Base receipt required.');
  const r = await provider.getTransactionReceipt(tx);
  if (!r || r.status !== 1 || lower(r.hash) !== lower(tx) || r.blockNumber >= head ||
      r.logs.length > 1024 || !HASH.test(r.blockHash)) throw new Error('Receipt missing, reverted, oversized or unconfirmed.');
  const block = await provider.getBlock(r.blockNumber);
  if (block?.hash !== r.blockHash) throw new Error('Noncanonical receipt.');
  const ni = new eth.Interface(TRANSFERS), si = new eth.Interface([PURCHASE, SETTLED, CREDIT]), oi = new eth.Interface(OFFICIAL);
  const gi = new eth.Interface([GIFT]), ri = new eth.Interface([ROUTED]);
  const rows = [], events = [], credits = [];
  for (const l of [...r.logs].sort((a, b) => a.index - b.index)) {
    if (l.removed || !Number.isSafeInteger(l.index) || (l.blockHash && l.blockHash !== r.blockHash) ||
        (l.transactionHash && lower(l.transactionHash) !== lower(tx))) throw new Error('Inconsistent receipt log.');
    const address = lower(l.address);
    const iface = address === NFT ? ni : address === SELLER ? si : address === ESCROW ? oi :
      address === MINTER ? gi : address === GIFT_ROUTER ? ri : null;
    const e = iface?.parseLog(l);
    if (!e) continue;
    const { name, args: a } = e;
    if (address !== NFT) { events.push({ address, name, a, index: l.index }); continue; }
    const batch = name === 'TransferBatch';
    // Use positional arguments: ethers.Result reserves array methods such as `values`.
    const ids = batch ? a[3] : [a[3]], amounts = batch ? a[4] : [a[4]];
    if (ids.length !== amounts.length || ids.length > 256) throw new Error('Unusable transfer batch.');
    const from = lower(a.from), to = lower(a.to), operator = lower(a.operator);
    ids.forEach((id, part) => {
      if (amounts[part] > 0n) rows.push({ tx, block: r.blockNumber, timestamp: block.timestamp, index: l.index, part,
        from, to, operator, tokenId: String(id), quantity: String(amounts[part]), batch, kind: baseKind(from, to) });
    });
  }
  let unresolved = 0, listingChecks = 0;
  for (const [n, e] of events.entries()) {
    const { a, address } = e;
    if (e.name === 'Purchased') {
      const side = address === SELLER, buyer = lower(a.buyer), seller = side ? lower(a.seller) : null;
      const prior = side ? events.slice(Math.max(0,n-3), n) : [];
      if (buyer !== wallet && seller !== wallet && !prior.some(f => f.name === 'Credited' && lower(f.a.account) === wallet)) continue;
      const qty = side ? a.quantity : a.amount;
      // Both fixed contracts emit Purchased before a single ERC-1155 delivery.
      // Do not pair across purchases or substitute a batch of the same token.
      const stop = events.slice(n + 1).find(f => f.address === address && f.name === 'Purchased')?.index ?? Infinity;
      const d = rows.find(t => t.index > e.index && t.index < stop && t.from === address && t.operator === address);
      if (!d || d.batch || d.to !== buyer || d.quantity !== String(qty) || a.totalPaid <= 0n) continue;
      if (++listingChecks > 16) { unresolved++; continue; }
      const abi = side ? SELLER_LISTINGS_ABI : OFFICIAL, method = side ? 'getListing' : 'listings';
      const asset = lower(side ? a.payToken : a.paymentToken);
      let creator;
      try {
        const listing = await new eth.Contract(address, abi, provider)[method](a.listingId, { blockTag: r.blockNumber });
        if (side) creator = lower(listing.creator);
        if (lower(side ? listing.collection : listing.nftContract) !== NFT || String(listing.tokenId) !== d.tokenId ||
            (side ? lower(listing.seller) !== seller || lower(listing.payToken) !== asset :
              asset !== ZERO && lower(listing.priceToken) !== asset)) { unresolved++; continue; }
      } catch { unresolved++; continue; }
      Object.assign(d, { kind: 'purchase', buyer, seller, market: address, total: String(a.totalPaid), asset });
      const next = events[n+1];
      const split = side && next?.name === 'SaleSettled' && next.index === e.index + 1 &&
        next.index < d.index && next.a.listingId === a.listingId && next.a;
      if (split && split.sellerProceeds + split.royaltyAmount + split.platformFee === a.totalPaid) {
        d.split = { seller: String(split.sellerProceeds), royalty: String(split.royaltyAmount), agency: String(split.platformFee) };
        // DecentSupporterListings emits only nonzero credits, in this order,
        // immediately before Purchased. Equal shares can belong to one wallet.
        const parts = [
          [seller === creator ? 'creator' : 'resale', seller, split.sellerProceeds],
          ['royalty', lower(split.royaltyReceiver), split.royaltyAmount],
          ['fee', lower(split.feeRecipient), split.platformFee],
        ].filter(([, , amount]) => amount > 0n);
        if (split.royaltyAmount && (seller === creator || lower(split.royaltyReceiver) !== creator)) continue;
        const logs = prior.slice(-parts.length);
        if (!parts.every(([, account, amount], i) => {
          const log = logs[i];
          return log?.name === 'Credited' && log.index === e.index - parts.length + i &&
            lower(log.a.account) === account && lower(log.a.token) === asset && log.a.amount === amount;
        })) continue;
        parts.forEach(([role, account, amount], i) => {
          if (account === wallet) credits.push({ tx, block: d.block, index: logs[i].index, asset, amount, creator,
            role, tokenId: d.tokenId, quantity: d.quantity, timestamp: d.timestamp });
        });
      }
    } else if (address === MINTER || address === GIFT_ROUTER) {
      const mintGift = address === MINTER, recipient = lower(a.recipient), giver = lower(mintGift ? a.creator : a.sender);
      if ((giver !== wallet && recipient !== wallet) || a.amount <= 0n ||
          (!mintGift && (lower(a.collection) !== NFT || a.standard !== 1n))) continue;
      const d = rows.findLast(t => t.index < e.index && !t.batch && !t.giver && t.operator === address &&
        t.from === (mintGift ? ZERO : giver) && t.to === recipient && t.tokenId === String(a.tokenId) && t.quantity === String(a.amount));
      if (d) Object.assign(d, { kind: mintGift ? 'mint-gift' : 'gift', giver });
    }
  }
  if ((await provider.getBlock(r.blockNumber))?.hash !== r.blockHash) throw new Error('Receipt changed during verification.');
  return { rows: rows.filter(t => [t.from, t.to, t.seller, t.giver].includes(wallet)), credits, unresolved };
}

export function payment(t, eth) {
  if (t.kind !== 'purchase') return '';
  if (t.asset === ZERO || t.asset === CREATOR_USDC.toLowerCase()) {
    const native = t.asset === ZERO;
    return `${eth.formatUnits(t.total, native ? 18 : 6).replace(/\.0$/, '')} ${native ? 'ETH' : 'USDC'} total`;
  }
  return `${t.total} base units of ${t.asset} total`;
}

export function positionFacts(rows, wallet, balances, reserved) {
  const byId = new Map();
  for (const t of rows) {
    const history = byId.get(t.tokenId) || []; history.push(t); byId.set(t.tokenId, history);
  }
  const facts = new Map();
  for (const [id, history] of byId) {
    const bal = balances.get(id), listed = reserved?.get(id) || 0n;
    const exits = history.filter(t => t.kind === 'purchase' ? t.seller === wallet && t.buyer !== wallet :
      ['gift', 'transfer', 'burn'].includes(t.kind) && t.from === wallet && t.to !== wallet);
    exits.sort((a, b) => b.block - a.block || b.index - a.index);
    const exit = exits[0];
    const state = bal == null ? 'unknown' : bal > 0n ? 'held' : listed > 0n ? 'listed' :
      history.some(t => t.kind === 'deposit' && t.to === ESCROW) ? 'escrow' :
      !reserved ? 'unknown-custody' : exit ? 'former' : 'zero';
    facts.set(id, { state, bal, listed, exit,
      recipient: state === 'former' && exit.to !== ZERO && !market(exit.to) ? exit.to : null });
  }
  return facts;
}
