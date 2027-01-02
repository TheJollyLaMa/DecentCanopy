import test from 'node:test';
import assert from 'node:assert/strict';
import { ethers } from '../relay/node_modules/ethers/lib.esm/index.js';
import { BASKET_READ_ABI, MULTICALL3, USDC, basketValue, breakEven, costBasis, packedNet, pieceNet, readBaskets, regularValue,
  toCents, unpackedValue } from '../scripts/basket-value.mjs';
import { BASKETS } from '../scripts/basket-mint.mjs';

const usdc = n => BigInt(Math.round(n * 1e6));
const steward = '0x807061df657a7697c04045da7d16d941861caabc', gns = '0x476e2651bf97de8a26e4a05a9c8e00a6efa1390c';
const buyer = '0x' + '12'.repeat(20), nft = '0xe63ec9f8228720baac2fd528c0a6d06b3dc5439b';
// Basket #2 as packed on Base: four Supporter tokens, three by its maker.
const inside = [['75', 100, steward, 500], ['77', 10, steward, 500], ['79', 10, steward, 500], ['87', 1, gns, 300]]
  .map(([id, price, creator, royaltyBps]) => ({ kind: 2, token: nft, id, amount: 1n, unitPrice: usdc(price), creator, royaltyBps }));
const seen = (viewer, pieces = inside) => pieces.map(p => ({ ...p, creatorSale: p.creator === viewer }));

test('a packed sale pays the 10% royalty only once the basket has moved, and break-even covers it', () => {
  assert.equal(packedNet(usdc(108), false), usdc(108));
  assert.equal(packedNet(usdc(108), true), usdc(97.2));
  assert.equal(breakEven(usdc(108), false), usdc(108));
  assert.equal(breakEven(usdc(108), true), 119_999_999n);
  assert.ok(packedNet(119_999_999n, true) >= usdc(108) && packedNet(119_999_998n, true) < usdc(108));
  assert.equal(breakEven(null, true), null);
});

test('shown amounts are whole cents: break-even and costs round up, nets round down, exact math unchanged', () => {
  assert.equal(toCents(breakEven(usdc(108), true), 'up'), usdc(120));
  assert.equal(packedNet(toCents(119_999_999n, 'up'), true) >= usdc(108), true);
  assert.equal(toCents(usdc(108.923456), 'down'), usdc(108.92));
  assert.equal(toCents(usdc(108.920001), 'up'), usdc(108.93));
  assert.equal(toCents(usdc(97.2), 'down'), usdc(97.2));
  assert.equal(toCents(usdc(97.2), 'up'), usdc(97.2));
  assert.equal(toCents(-5n, 'down'), -10_000n);
  assert.equal(toCents(null, 'up'), null);
});

test('a piece sold alone pays 10% when its creator sells, otherwise 5% plus the creator royalty', () => {
  assert.deepEqual(pieceNet(usdc(100), { creatorSale: true, royaltyBps: 500 }), { gross: usdc(100), fee: usdc(10), royalty: 0n, net: usdc(90) });
  assert.deepEqual(pieceNet(usdc(1), { royaltyBps: 300 }), { gross: usdc(1), fee: usdc(0.05), royalty: usdc(0.03), net: usdc(0.92) });
  assert.equal(unpackedValue([{ amount: 5n, cash: true, unitPrice: 1n }]).net, 5n);
  const missing = unpackedValue([inside[0], { ...inside[1], unitPrice: null }]);
  assert.equal(missing.net, null);
  assert.equal(missing.missing.length, 1);
  assert.equal(regularValue([inside[0], { ...inside[1], unitPrice: null }]), null);
  assert.equal(regularValue(inside), usdc(121));
});

test('the maker weighs the regular value of what was packed; neither way beats it, so hold', () => {
  const pieces = seen(steward), basis = costBasis({ viewer: steward, owner: steward, maker: steward, transferred: false,
    listPrice: usdc(108), regular: regularValue(pieces) });
  assert.deepEqual(basis, { kind: 'maker', cost: usdc(121), royaltyOnResale: false });
  const value = basketValue({ listPrice: usdc(108), basis, pieces });
  assert.deepEqual(value.packed, { gross: usdc(108), fees: 0n, net: usdc(108) });
  assert.equal(value.unpacked.net, usdc(108.92));
  assert.deepEqual(value.green, { packed: false, unpacked: false });
  assert.equal(value.breakEven, usdc(121));
  assert.equal(value.advice, 'hold');
});

test('a visitor pays the list price; unpacking nets more after fees and royalties, so only that row is green', () => {
  const basis = costBasis({ viewer: buyer, owner: steward, maker: steward, transferred: false, listPrice: usdc(108) });
  assert.deepEqual(basis, { kind: 'visitor', cost: usdc(108), royaltyOnResale: true });
  const value = basketValue({ listPrice: usdc(108), basis, pieces: seen(buyer) });
  assert.equal(value.packed.net, usdc(97.2));
  assert.equal(value.unpacked.net, usdc(108.92));
  assert.deepEqual(value.green, { packed: false, unpacked: true });
  assert.equal(value.breakEven, 119_999_999n);
  assert.equal(value.advice, 'unpack');
});

test('a buyer’s cost is the latest Sold price to them; a gift or unlisted basket has no number to invent', () => {
  const sales = [{ buyer, price: usdc(90) }, { buyer: steward, price: usdc(95) }, { buyer, price: usdc(100) }];
  const bought = costBasis({ viewer: buyer, owner: buyer, maker: steward, transferred: true, sales });
  assert.deepEqual(bought, { kind: 'bought', cost: usdc(100), royaltyOnResale: true });
  const value = basketValue({ listPrice: usdc(130), basis: bought, pieces: seen(buyer) });
  assert.equal(value.packed.net, usdc(117));
  assert.deepEqual(value.green, { packed: true, unpacked: true });
  assert.equal(value.advice, 'sell');
  const gift = costBasis({ viewer: buyer, owner: buyer, maker: steward, transferred: true, sales: [] });
  assert.equal(gift.kind, 'gift');
  assert.equal(basketValue({ listPrice: usdc(130), basis: gift, pieces: seen(buyer) }).advice, 'unknown');
  const unlisted = costBasis({ viewer: '', owner: steward, maker: steward, transferred: false, listPrice: null });
  const none = basketValue({ listPrice: null, basis: unlisted, pieces: [{ ...inside[0], unitPrice: null }] });
  assert.deepEqual([none.packed, none.unpacked.net, none.breakEven, none.advice], [null, null, null, 'unknown']);
});

test('readBaskets reads live baskets in one Multicall, skips burned ones and scans logs only for moved ones', async () => {
  const iface = new ethers.Interface(BASKET_READ_ABI);
  const multi = new ethers.Interface(['function aggregate3((address target,bool allowFailure,bytes callData)[]) payable returns ((bool success,bytes returnData)[])']);
  const assets = [[2, nft, 75n, 1n], [0, USDC, 0n, 5_000_000n]];
  let moved = false, logCalls = 0;
  const chain = {
    nextId: () => [4n],
    ownerOf: id => id === 1n ? null : [id === 3n && moved ? buyer : steward],
    tokenURI: id => id === 1n ? null : [`ipfs://basket${id}`],
    contents: id => id === 1n ? null : [assets],
    offers: id => id === 2n ? [steward, usdc(108)] : [steward, usdc(50)],
    transferred: id => [id === 3n && moved],
  };
  const provider = {
    async call(tx) {
      assert.equal(tx.to.toLowerCase(), MULTICALL3.toLowerCase());
      assert.equal(tx.blockTag, 500);
      const [calls] = multi.decodeFunctionData('aggregate3', tx.data);
      return multi.encodeFunctionResult('aggregate3', [calls.map(([target, , data]) => {
        assert.equal(target, BASKETS);
        const call = iface.parseTransaction({ data }), out = chain[call.name](...call.args);
        return out ? [true, iface.encodeFunctionResult(call.name, out)] : [false, '0x'];
      })]);
    },
    async getLogs({ fromBlock, toBlock }) {
      logCalls++;
      assert.ok(toBlock <= 500 && fromBlock <= toBlock);
      if (fromBlock > 400 || toBlock < 400) return [];
      const log = (name, args, hash) => ({ ...iface.encodeEventLog(name, args), blockNumber: 400, transactionHash: hash });
      return [log('Packed', [3n, steward, 'ipfs://basket3'], '0xaa'), log('Sold', [3n, steward, buyer, usdc(60), 0n], '0xbb')];
    },
  };
  const first = await readBaskets({ ethers, provider, blockTag: 500, fromBlock: 300, chunk: 100 });
  assert.equal(logCalls, 0);
  assert.deepEqual(first.baskets.map(b => [b.id, b.owner, b.maker, b.listPrice]), [['2', steward, steward, usdc(108)], ['3', steward, steward, usdc(50)]]);
  assert.deepEqual(first.baskets[0].contents, [{ kind: 2, token: nft, id: '75', amount: 1n }, { kind: 0, token: USDC, id: '0', amount: 5_000_000n }]);
  moved = true;
  const second = await readBaskets({ ethers, provider, blockTag: 500, fromBlock: 300, chunk: 100 });
  const sold = second.baskets.find(b => b.id === '3');
  assert.deepEqual([sold.owner, sold.maker, sold.transferred, sold.listPrice], [buyer, steward, true, null]);
  assert.deepEqual(sold.sales.map(s => [s.buyer, s.price, s.hash]), [[buyer, usdc(60), '0xbb']]);
  assert.equal(second.logs.to, 500);
  assert.equal(logCalls, 3);
  await readBaskets({ ethers, provider, blockTag: 500, fromBlock: 300, chunk: 100, logs: second.logs });
  assert.equal(logCalls, 3);
});
