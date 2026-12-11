// Who has held each Supporter edition: a checkpointed index of ERC-1155 transfer recipients on Base.
// CI advances data/supporter-holders.json; the browser tops it up a little. Same checkpoint pattern as supporter-connections.mjs.
export const START = 52000000; // The collection's first transfer is block 52,055,484.
export const COLLECTION = '0xe63ec9f8228720baac2fd528c0a6d06b3dc5439b';
const CHUNK = 40000;
const TRANSFERS = ['event TransferSingle(address indexed operator,address indexed from,address indexed to,uint256 id,uint256 value)',
  'event TransferBatch(address indexed operator,address indexed from,address indexed to,uint256[] ids,uint256[] values)'];
const ZERO = `0x${'0'.repeat(40)}`;
const WALLET = /^0x[0-9a-f]{40}$/;
const lower = value => String(value || '').toLowerCase();
const hashOK = value => /^0x[\da-f]{64}$/i.test(value);

// holders: [tokenId, wallet, block] rows, one per wallet that ever received a token, in the order they first did.
// platform: contracts and the Agency gift wallet; they carry editions for people but are never supporters.
export const emptyHolders = () => ({ version: 1, chainId: 8453, collection: COLLECTION, from: START, through: START - 1,
  blockHash: null, platform: [], holders: [] });

export function checkHolders(index) {
  const row = value => Array.isArray(value) && /^\d+$/.test(String(value[0])) && WALLET.test(value[1]) && Number.isSafeInteger(value[2]);
  if (index?.version !== 1 || index.chainId !== 8453 || lower(index.collection) !== COLLECTION || index.from !== START ||
      !Number.isSafeInteger(index.through) || index.through < START - 1 || !Array.isArray(index.platform) || !index.platform.every(a => WALLET.test(a)) ||
      !Array.isArray(index.holders) || !index.holders.every(row)) throw new Error('Invalid supporter holder index');
  return index;
}

// Recipients of TransferSingle and TransferBatch logs. Burns are not holders.
export function transferRows(logs, eth) {
  const iface = new eth.Interface(TRANSFERS), rows = [];
  for (const log of logs) {
    if (log.removed) continue;
    const parsed = iface.parseLog({ topics: log.topics, data: log.data });
    const to = lower(parsed?.args.to);
    if (!parsed || to === ZERO) continue;
    const batch = parsed.name === 'TransferBatch', ids = batch ? parsed.args.ids : [parsed.args.id];
    const amounts = batch ? parsed.args[4] : [parsed.args.value];
    ids.forEach((id, i) => { if (amounts[i] > 0n) rows.push({ id: id.toString(), to, block: Number(log.blockNumber) }); });
  }
  return rows;
}
export function addHolders(holders, rows) {
  const next = holders.slice(), seen = new Set(next.map(([id, wallet]) => `${id}:${wallet}`));
  for (const { id, to, block } of rows) if (!seen.has(`${id}:${to}`)) { seen.add(`${id}:${to}`); next.push([id, to, block]); }
  return next;
}

// Appends what happened since the checkpoint.
export async function advanceHolders(index, provider, eth, maxChunks) {
  checkHolders(index);
  if ((await provider.getNetwork()).chainId !== 8453n) throw new Error('Expected Base');
  if (index.through >= START && (!hashOK(index.blockHash) || (await provider.getBlock(index.through))?.hash !== index.blockHash)) {
    throw new Error('Supporter holder checkpoint is not canonical; rebuild from the start block.');
  }
  const head = await provider.getBlockNumber() - 2;
  if (head < index.through) throw new Error('Base reader is behind the supporter holder index.');
  const topics = new eth.Interface(TRANSFERS);
  const filter = [topics.getEvent('TransferSingle').topicHash, topics.getEvent('TransferBatch').topicHash];
  let holders = index.holders, through = index.through, blockHash = index.blockHash;
  for (let i = 0; through < head && i < maxChunks; i++) {
    const to = Math.min(through + CHUNK, head);
    const anchor = await provider.getBlock(to);
    const logs = await provider.getLogs({ address: COLLECTION, topics: [filter], fromBlock: through + 1, toBlock: to });
    if (!anchor || (await provider.getBlock(to))?.hash !== anchor.hash) throw new Error('Base changed during holder discovery.');
    holders = addHolders(holders, transferRows(logs, eth));
    through = to; blockHash = anchor.hash;
  }
  return { ...index, through, blockHash, holders };
}

// Addresses that hold editions on behalf of others: the Agency's contracts (ledger inventory), the sale contracts, and the gift wallet.
export function platformList({ inventory = {}, config = {}, giftRecipient = '' } = {}) {
  const found = [...(inventory.links || []).map(link => link.address), config.collectionAddress, config.minterAddress, config.listingsAddress, giftRecipient];
  return [...new Set(found.map(lower).filter(address => WALLET.test(address)))].sort();
}

// Wallets that held any of `tokenIds`, earliest first, without platform addresses or the `exclude`d ones (the creator).
export function supportersOf(index, tokenIds, exclude = []) {
  const wanted = new Set(tokenIds.map(String)), skip = new Set([ZERO, ...index.platform, ...exclude.map(lower)]), seen = new Set();
  return index.holders.filter(([id]) => wanted.has(id)).sort((a, b) => a[2] - b[2]).map(([, wallet]) => wallet)
    .filter(wallet => !skip.has(wallet) && !seen.has(wallet) && seen.add(wallet));
}
