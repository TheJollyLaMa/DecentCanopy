import { NFT, SELLER, ESCROW } from './supporter-connections.mjs';

export { NFT, SELLER, ESCROW };
export const MINTER = '0x3e62ef3e204799ffd658b37b32ff8a359c0af4ad';
export const GIFT_ROUTER = '0xf774e24cda0732fa57b167a57d30204842df30dd';
export const HASH = /^0x[0-9a-f]{64}$/i;
export const ADDR = /^0x[0-9a-f]{40}$/i;
export const TRANSFERS = [
  'event TransferSingle(address indexed operator,address indexed from,address indexed to,uint256 id,uint256 value)',
  'event TransferBatch(address indexed operator,address indexed from,address indexed to,uint256[] ids,uint256[] amounts)',
];
export const PURCHASE = 'event Purchased(uint256 indexed listingId,address indexed buyer,address indexed seller,uint256 quantity,address payToken,uint256 totalPaid)';
export const GIFT = 'event CreatorEditionsGifted(uint256 indexed tokenId,address indexed creator,address indexed recipient,uint256 amount)';
export function filters(eth) {
  const i = new eth.Interface([...TRANSFERS, PURCHASE, GIFT]);
  return [[NFT, ['TransferSingle', 'TransferBatch']], [SELLER, ['Purchased']], [MINTER, ['CreatorEditionsGifted']]]
    .map(([address, names]) => ({ address: [address], topic0: names.map(n => i.getEvent(n).topicHash) }));
}
export function indexLog(rows, specs, log, block) {
  const topic = log.topics;
  if (!HASH.test(log.transactionHash) || !Array.isArray(topic) || !specs.some(s =>
    s.address.includes(log.address?.toLowerCase()) && s.topic0.includes(topic[0]))) return;
  // The indexed buyer/seller are slots 2/3 on Purchased, as are the actual
  // from/to on ERC-1155 and creator/recipient on the sidecar's gift.
  if (![topic[2], topic[3]].every(t => /^0x0{24}[a-f\d]{40}$/i.test(t))) return;
  const tx = log.transactionHash.toLowerCase();
  const row = rows.get(tx) || { block, tx, wallets: [] };
  for (const t of topic.slice(2, 4)) {
    const wallet = `0x${t.slice(-40).toLowerCase()}`;
    if (wallet !== `0x${'0'.repeat(40)}` && !row.wallets.includes(wallet)) row.wallets.push(wallet);
  }
  rows.set(tx, row);
}

export function forWallet(index, wallet) {
  if (index?.version !== 1 || index.chainId !== 8453 || index.collection !== NFT ||
      !Array.isArray(index.windows) || index.windows.length > 64 || !Array.isArray(index.hints) ||
      index.hints.length > 10000) throw new Error('Unrecognized history checkpoint.');
  return index.hints.filter(h => HASH.test(h.tx) && Number.isSafeInteger(h.block) &&
    index.windows.some(w => Number.isSafeInteger(w.from) && Number.isSafeInteger(w.through) &&
      HASH.test(w.blockHash) && h.block >= w.from && h.block <= w.through) &&
    h.wallets?.includes(wallet)).map(({ tx, block }) => ({ tx, block }));
}
