import { NFT, SELLER, MINTER, filters, indexLog, forWallet, HASH } from './creator-history-index.mjs';
import { CREDIT, receiptActivity } from './creator-history-proofs.mjs';
import { SELLER_LISTINGS_ABI } from './vendor/market/supporter-listings.mjs';

const PUBLIC = 'https://base-rpc.publicnode.com', BASE = 'https://mainnet.base.org', ARCHIVE = 'https://base.gateway.tenderly.co';
const BAL = ['function balanceOfBatch(address[],uint256[]) view returns(uint256[])'];
export async function withBase(eth, read, urls = [BASE, ARCHIVE]) {
  let reason;
  for (const url of urls) {
    const req = new eth.FetchRequest(url); req.timeout = 6500;
    const provider = new eth.JsonRpcProvider(req, 8453, { staticNetwork: true, cacheTimeout: -1 });
    try {
      if (BigInt(await provider.send('eth_chainId', [])) !== 8453n) throw new Error('Wrong chain');
      return await read(provider, url);
    } catch (e) { reason = e; }
    finally { provider.destroy(); }
  }
  throw reason;
}

export async function releaseHints(wallet) {
  const resp = await fetch('data/creator-transfer-checkpoint.json', { signal: AbortSignal.timeout(7000) });
  if (!resp.ok) throw new Error('Release windows unavailable');
  const index = await resp.json();
  return { hints: forWallet(index, wallet), ranges: index.windows };
}

export function recentWindow(wallet, eth, until) {
  return withBase(eth, async (p, url) => {
    const through = until ?? (await p.getBlockNumber()) - 2;
    const from = Math.max(0, through - (url === PUBLIC ? 39999 : 499));
    const specs = filters(eth), topic = eth.zeroPadValue(wallet, 32);
    const query = { address: [NFT, SELLER, MINTER], fromBlock: from, toBlock: through };
    // Slots 2 & 3 cover incoming, outgoing, sidecar seller, and mint gift giver.
    const logs = await Promise.all([[topic, null], [null, topic]].map(slots => p.getLogs({ ...query,
      topics: [specs.flatMap(s => s.topic0), null, ...slots] })));
    const rows = new Map();
    for (const entries of logs) {
      if (entries.length > 512) throw new Error('Too many candidate logs');
      for (const l of entries) if (!l.removed) indexLog(rows, specs, l, l.blockNumber);
    }
    return { from, through, hints: [...rows.values()].filter(h => h.wallets.includes(wallet)) };
  }, [PUBLIC, ARCHIVE]);
}

export const WITHDRAWN = 'event Withdrawn(address indexed account,address indexed token,uint256 amount)';

// Unlike NFT transfers, credits include royalty-only and fee-only recipients.
// Scan contiguous windows backwards, stopping each asset at its last full withdrawal.
export function creditWindow(wallet, eth, through, owed) {
  const iface = new eth.Interface([CREDIT, WITHDRAWN]);
  const topics = [[iface.getEvent('Credited').topicHash, iface.getEvent('Withdrawn').topicHash], eth.zeroPadValue(wallet, 32)];
  return withBase(eth, async (provider, url) => {
    if (await provider.getBlockNumber() < through) throw Error('Credit history reader is behind the balance.');
    const span = url === PUBLIC ? 40000 : 500;
    const left = new Map(owed), closed = new Set(), hints = new Map(), waiting = new Map(), withdrawals = [];
    for (let end = through, page = 0; end >= 0 && page < 8; end -= span, page++) {
      const logs = await provider.getLogs({ address: SELLER, topics, fromBlock: Math.max(0,end-span+1), toBlock: end });
      if (logs.length > 512) throw Error('Too many Market credits.');
      for (const log of logs.sort((a,b) => b.blockNumber-a.blockNumber || b.index-a.index)) {
        if (log.removed || log.address.toLowerCase() !== SELLER || !HASH.test(log.transactionHash)) continue;
        const { name, args } = iface.parseLog(log), asset = args.token.toLowerCase();
        if (args.account.toLowerCase() !== wallet || !left.has(asset)) continue;
        if (name === 'Withdrawn') {
          closed.add(asset);
          withdrawals.push({ tx: log.transactionHash.toLowerCase(), block: log.blockNumber, asset, amount: args.amount });
          continue;
        }
        const tx = log.transactionHash.toLowerCase();
        hints.set(tx, { tx, block: log.blockNumber });
        if (!closed.has(asset)) {
          waiting.set(`${tx}:${log.index}`, { asset, amount: args.amount, block: log.blockNumber });
          left.set(asset, left.get(asset) - args.amount);
        }
      }
      if (hints.size >= 12 || ![...left].some(([asset, n]) => n > 0n && !closed.has(asset))) break;
    }
    return { hints: [...hints.values()].slice(0,12), waiting, left, withdrawals };
  }, [PUBLIC, ARCHIVE]);
}

// Optional independent index lookup. No API key, claims or explorer-provided prices.
// One address page, restricted again locally to the Base collection and wallet.
export async function indexedHints(wallet) {
  const url = new URL(`https://base.blockscout.com/api/v2/addresses/${wallet}/token-transfers`);
  url.searchParams.set('token', NFT);
  const r = await fetch(url, { signal: AbortSignal.timeout(6000), credentials: 'omit' });
  if (!r.ok) throw new Error(`Archive HTTP ${r.status}`);
  const result = await r.json();
  if (!Array.isArray(result.items) || result.items.length > 100) throw new Error('Unusable archive page');
  return result.items.filter(t => (t.token?.address_hash || t.token?.address)?.toLowerCase() === NFT &&
    [t.from?.hash?.toLowerCase(), t.to?.hash?.toLowerCase()].includes(wallet) && HASH.test(t.transaction_hash) &&
    Number.isSafeInteger(t.block_number)).map(t => ({ tx: t.transaction_hash.toLowerCase(), block: t.block_number }));
}

export async function verifyPage(hints, wallet, eth) {
  let pending = [...hints], rows = [], credits = [], unresolved = 0;
  for (const url of [BASE, ARCHIVE]) {
    if (!pending.length) break;
    try {
      await withBase(eth, async provider => {
        const head = await provider.getBlockNumber(), failed = [];
        // Small batches also bound pressure on public RPCs that reject large requests.
        for (let n = 0; n < pending.length; n += 4) {
          await Promise.all(pending.slice(n, n + 4).map(async h => {
            try {
              const proof = await receiptActivity(h.tx, wallet, { provider, eth, head });
              rows.push(...proof.rows); credits.push(...proof.credits); unresolved += proof.unresolved;
            } catch { failed.push(h); }
          }));
        }
        pending = failed;
      }, [url]);
    } catch { /* Try the other reader; failed receipts stay explicitly unknown. */ }
  }
  return { rows, credits, unavailable: pending, unresolved };
}

export async function activeListings(provider, eth, wallet, at) {
  const market = new eth.Contract(SELLER, SELLER_LISTINGS_ABI, provider);
  const ids = await market.sellerListingIds(wallet, at);
  if (ids.length > 64) throw new Error('Seller inventory exceeds bounded check');
  const result = [];
  for (let i = 0; i < ids.length; i += 8) {
    const chunk = ids.slice(i, i + 8);
    const listings = await Promise.all(chunk.map(id => market.getListing(id, at)));
    listings.forEach((l, j) => {
      if (l.active && l.quantity > 0n && l.collection.toLowerCase() === NFT && l.seller.toLowerCase() === wallet) {
        result.push({ id: String(chunk[j]), tokenId: String(l.tokenId), quantity: l.quantity, creator: l.creator.toLowerCase() });
      }
    });
  }
  return result;
}

export async function positionBalances(ids, wallet, tokens, shared, eth, lastEventBlock) {
  if (!ids.length) return { balances: new Map(), reserved: new Map() };
  return withBase(eth, async provider => {
    const latest = await provider.getBlockNumber();
    if (latest < lastEventBlock) throw new Error('Balance reader is behind history.');
    const observation = shared?.wallet === wallet && shared.observations?.find(o => o.chainId === 8453 &&
      o.contract.toLowerCase() === NFT && o.block >= lastEventBlock && o.block <= latest && latest - o.block <= 64);
    const block = observation?.block ?? latest, at = { blockTag: block }, balances = new Map();
    const known = new Set(tokens.filter(t => t.chainId === 8453 && t.contract.toLowerCase() === NFT).map(t => t.tokenId));
    for (const id of ids) if (observation && known.has(id)) {
      const held = shared.holdings.find(h => h.token.chainId === 8453 && h.token.contract.toLowerCase() === NFT && h.token.tokenId === id);
      balances.set(id, BigInt(held?.quantity || '0'));
    }
    const missing = ids.filter(id => !balances.has(id)), nft = new eth.Contract(NFT, BAL, provider);
    for (let n = 0; n < missing.length; n += 32) {
      const chunk = missing.slice(n, n + 32), values = await nft.balanceOfBatch(chunk.map(() => wallet), chunk, at);
      if (values.length !== chunk.length) throw new Error('Incomplete balance response.');
      chunk.forEach((id, i) => balances.set(id, values[i]));
    }
    let reserved = null;
    if ([...balances.values()].some(b => b === 0n)) {
      try {
        const listings = await activeListings(provider, eth, wallet, at); reserved = new Map();
        for (const l of listings) reserved.set(l.tokenId, (reserved.get(l.tokenId) || 0n) + l.quantity);
      } catch { /* Unknown custody is not no-longer-owned. */ }
    }
    return { balances, reserved, block };
  });
}
