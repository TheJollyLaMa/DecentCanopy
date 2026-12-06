import test from 'node:test';
import assert from 'node:assert/strict';
import { ethers } from '../relay/node_modules/ethers/lib.esm/index.js';
import { NFT, SELLER, ESCROW, MINTER, GIFT_ROUTER, TRANSFERS, GIFT, PURCHASE, filters, indexLog, forWallet } from '../scripts/creator-history-index.mjs';
import { payment, positionFacts, receiptActivity } from '../scripts/creator-history-proofs.mjs';
import { activityTitle } from '../scripts/creator-trade-history.mjs';
import { recipientOffer } from '../scripts/creator-history-reoffer.mjs';

const wallet = `0x${'11'.repeat(20)}`, buyer = `0x${'22'.repeat(20)}`, issuer = `0x${'33'.repeat(20)}`;
const hash = ethers.id('history tx'), blockHash = ethers.id('history block'), zero = ethers.ZeroAddress;
const usdc = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const log = (address, abi, name, args, index) => ({
  ...new ethers.Interface(abi).encodeEventLog(name, args), address, index, transactionHash: hash, blockHash,
});
const single = (op, from, to, id, value, i) => log(NFT, TRANSFERS, 'TransferSingle', [op, from, to, id, value], i);
const batch = (op, from, to, ids, values, i) => log(NFT, TRANSFERS, 'TransferBatch', [op, from, to, ids, values], i);
const purchased = () => log(SELLER, [PURCHASE], 'Purchased', [77n, buyer, wallet, 2n, usdc, 2250000n], 1);
const official = 'event Purchased(uint256 indexed listingId,address indexed buyer,uint256 amount,address indexed paymentToken,uint256 totalPaid)';
const routed = 'event NftGiftSent(address indexed sender,address indexed recipient,bytes32 indexed contextId,address collection,uint8 standard,uint256 tokenId,uint256 amount,uint8 sourceKind,string contextRef)';
function read(logs, who = wallet, change = {}) {
  const receipt = { hash, blockHash, blockNumber: 15, status: 1, logs, ...change.receipt };
  const provider = {
    getNetwork: async () => ({ chainId: 8453n }), getTransactionReceipt: async () => receipt,
    getBlock: async () => ({ hash: change.canonical ?? blockHash, timestamp: 1000 }),
  };
  class Contract {
    getListing = async () => ({ collection: NFT, seller: wallet, creator: issuer, tokenId: 19n, payToken: usdc, ...change.listing });
    listings = async () => ({ nftContract: NFT, tokenId: 19n, priceToken: usdc, ...change.listing });
  }
  return receiptActivity(hash, who, { provider, eth: { ...ethers, Contract }, head: change.head ?? 22 });
}
test('receipt attributes the actual secondary seller and total, not issuer, latest asking price or unit price', async () => {
  const logs = [purchased(), single(SELLER, SELLER, buyer, 19n, 2n, 3)];
  const [sale] = (await read(logs)).rows;
  assert.equal(sale.seller, wallet); assert.equal(sale.buyer, buyer); assert.equal(sale.quantity, '2');
  assert.equal(payment(sale, ethers), '2.25 USDC total');
  assert.equal(activityTitle(sale, wallet), 'Sold'); assert.equal(activityTitle(sale, buyer), 'Bought');
  assert.equal((await read(logs, issuer)).rows.length, 0);
  for (const change of [{ tokenId: 20n }, { seller: issuer }, { payToken: zero }, { collection: issuer }]) {
    assert.equal((await read(logs, wallet, { listing: change })).rows.length, 0);
  }
  for (const change of [{ canonical: hash }, { head: 15 }, { receipt: { status: 0 } }, { receipt: { hash: blockHash } }]) {
    await assert.rejects(read(logs, wallet, change));
  }
});
test('official escrow purchase does not manufacture a seller; wrong/batch/preceding deliveries never prove a price', async () => {
  const p = log(ESCROW, [official], 'Purchased', [1n, buyer, 2n, zero, 3n], 2);
  const good = single(ESCROW, ESCROW, buyer, 19n, 2n, 3);
  const [sale] = (await read([good, p], buyer)).rows;
  assert.equal(sale.kind, 'purchase'); assert.equal(sale.seller, null); assert.equal(sale.total, '3');
  for (const d of [ { ...good, index: 1 }, batch(ESCROW, ESCROW, buyer, [19n], [2n], 3),
    single(issuer, ESCROW, buyer, 19n, 2n, 3), single(ESCROW, ESCROW, buyer, 19n, 1n, 3) ]) {
    const [r] = (await read([p, d], buyer)).rows;
    assert.equal(r.kind, 'withdrawal'); assert.equal(payment(r, ethers), '');
  }
  assert.equal((await read([{ ...p, address: issuer }, good], buyer)).rows[0].kind, 'withdrawal');
});
test('batch ids keep quantities; escrow, burn, mint, transfer and verified gifts stay distinct', async () => {
  const raw = [batch(wallet, wallet, buyer, [19n, 20n, 99n], [4n, 3n, 0n], 0),
    single(wallet, wallet, ESCROW, 20n, 1n, 1), single(wallet, wallet, zero, 20n, 1n, 2),
    single(MINTER, zero, wallet, 21n, 9n, 3), single(MINTER, zero, buyer, 21n, 1n, 4),
    log(MINTER, [GIFT], 'CreatorEditionsGifted', [21n, wallet, buyer, 1n], 5),
    single(GIFT_ROUTER, wallet, buyer, 22n, 1n, 6),
    log(GIFT_ROUTER, [routed], 'NftGiftSent', [wallet,buyer,blockHash,NFT,1n,22n,1n,0n,''], 7)];
  const r = (await read(raw)).rows;
  assert.deepEqual(r.map(t => t.kind), ['transfer','transfer','deposit','burn','mint','mint-gift','gift']);
  assert.deepEqual(r.slice(0,2).map(t => [t.batch,t.tokenId,t.quantity]), [[true,'19','4'],[true,'20','3']]);
  assert.equal((await read(raw.slice(0,5), buyer)).rows.at(-1).kind,'mint');
});
test('zero wallet balance alone is not an exit or sufficient for repurchase', async () => {
  const rows = (await read([single(wallet, wallet, buyer, 19n, 1n, 1)])).rows;
  const facts = (b, r, rr = rows) => positionFacts(rr, wallet, new Map(b == null ? [] : [['19', b]]), r).get('19');
  assert.equal(facts(2n, null).state, 'held'); assert.equal(facts(null, new Map()).state, 'unknown');
  assert.equal(facts(0n, null).state, 'unknown-custody'); assert.equal(facts(0n, new Map([['19', 1n]])).state, 'listed');
  assert.equal(facts(0n, new Map(), [...rows, { ...rows[0], kind:'deposit', to:ESCROW }]).state,'escrow');
  assert.equal(facts(0n, new Map()).recipient,buyer);
  assert.equal(facts(0n, new Map(), [{ ...rows[0], kind:'burn',to:zero }]).recipient,null);
});
test('filter and dedupe both sides of ERC-1155 and market-seller discovery, never trust unscoped archive rows', () => {
  const m = new Map(), specs = filters(ethers);
  for (const l of [single(wallet, buyer, issuer, 19n, 2n, 1), purchased(), purchased()]) indexLog(m,specs,l,17);
  const hints = [...m.values()], i = { version:1, chainId:8453, collection:NFT, windows:[{from:10,through:20,blockHash}], hints };
  assert.equal(hints.length,1); for (const who of [wallet,buyer,issuer]) assert.equal(forWallet(i,who)[0].tx,hash);
  assert.equal(forWallet({...i,windows:[]},wallet).length,0);
  assert.throws(() => forWallet({...i,chainId:10},wallet));
});
test('repurchase requires a verified recipient-controlled exact listing, supported buyer, signed profile and freshness', async () => {
  const fact = { state:'former', recipient:buyer, exit:{to:buyer,tokenId:'19'} };
  const check = async (listing = {}, row = {}, result = {}) => recipientOffer(fact, ethers, {
    listings: async w => { assert.equal(w,buyer); return [{id:'7',tokenId:'19',creator:buyer,...listing}]; },
    inventory: async w => { assert.equal(w,buyer); return { record:{wallet:w},expiresAt:Date.now()+10000,
      rows:[{listingId:'7',tokenId:'19',source:'Creator project listing',collection:NFT,minter:MINTER,market:SELLER,...row}],...result }; },
  });
  assert.equal((await check()).seller,buyer);
  for (const args of [[{tokenId:'20'}],[{creator:issuer}],[{}, {listingId:'8'}],[{}, {source:'Official collection escrow'}],
    [{},{},{record:{wallet:issuer}}],[{},{},{expiresAt:1}]]) assert.equal((await check(...args)).row,undefined);
});
