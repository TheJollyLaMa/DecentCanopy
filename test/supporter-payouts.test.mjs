import test from 'node:test';
import assert from 'node:assert/strict';
import { ethers } from '../relay/node_modules/ethers/lib.esm/index.js';
import { creditPairs } from '../scripts/deliver-sale-proceeds.mjs';
import { PAYOUT_ABI } from '../scripts/supporter-payouts.mjs';
import { CREATOR_USDC } from '../scripts/vendor/market/supporter-listings.mjs';
import { SELLER } from '../scripts/supporter-connections.mjs';

test('a resale nominates only credited accounts and assets at the pinned Market, never a lookalike or withdrawal', () => {
  const iface = new ethers.Interface(PAYOUT_ABI), accounts = [1,2,3].map(n => ethers.getAddress(ethers.toBeHex(n,20)));
  const log = (event, i, amount) => ({ address: SELLER, ...iface.encodeEventLog(event,[accounts[i], CREATOR_USDC, amount]) });
  const first = log('Credited',0,9972000n);
  assert.deepEqual(creditPairs({ logs: [first, log('Credited',1,554000n), log('Credited',2,554000n),
    log('Withdrawn',0,9972000n), {...first,address:accounts[0]}, {...first,removed:true}] }), accounts.map(a => [a,CREATOR_USDC]));
});

test('unwithdrawn sale money keeps For You lit after it is seen; ordinary seen cards go quiet', async () => {
  const { forYouSignal } = await import('../scripts/for-you-signal.mjs');
  const proceeds = { key: 'proceeds:me:usdc:9000000', waiting: true, ping: '💰 9 USDC from sales · tap to withdraw' };
  const sale = { key: 'sale:0xabc:0', ping: 'You sold a Supporter edition' };
  const giftKey = g => g.key, seen = new Set([proceeds.key, sale.key]);
  const lateReceipt = forYouSignal({ extras: [proceeds, sale], seen: new Set([proceeds.key]), giftKey });
  assert.deepEqual(lateReceipt, { count: 2, unseen: [sale.key], lit: true, ping: proceeds.ping });
  assert.equal(forYouSignal({ extras: [sale], giftKey }).ping, sale.ping);
  assert.deepEqual(forYouSignal({ extras: [proceeds, sale], seen, giftKey }), { count: 1, unseen: [], lit: true, ping: proceeds.ping });
  assert.deepEqual(forYouSignal({ extras: [sale], seen, giftKey }), { count: 0, unseen: [], lit: false, ping: '🎁 A gift is waiting for you ✨' });
  const fresh = forYouSignal({ gifts: [{ key: 'ens' }], extras: [proceeds, { key: 'new', ping: 'New' }], seen, giftKey });
  assert.equal(fresh.count, 3);
  assert.equal(fresh.ping, '🎁 A gift is waiting for you ✨');
  assert.equal(forYouSignal({ extras: [proceeds, { key: 'new', ping: 'New' }], seen, giftKey }).ping, 'New');
});

test('an open inbox notices Market credits and withdrawals without a wallet change', async t => {
  const { mountSaleInbox } = await import('../scripts/supporter-payouts.mjs');
  const me = ethers.getAddress(ethers.toBeHex(7, 20)).toLowerCase();
  let owed = 0n, offline = false, reads = 0, poll;
  const provider = { send: async () => '0x2105', getBlockNumber: async () => 100, getLogs: async () => [], destroy() {} };
  const eth = { ...ethers, FetchRequest: class {}, JsonRpcProvider: function () { return provider; },
    Contract: function () { return { owed: async (_, token) => {
      reads++;
      if (offline) throw Error('offline');
      return token === CREATOR_USDC ? owed : 0n;
    } }; } };
  const events = [], listeners = {};
  const win = { ethers: eth, decentCanopyWallet: { address: me, chainId: 8453 }, CustomEvent: class { constructor(type) { this.type = type; } },
    setInterval: fn => { poll = fn; },
    dispatchEvent: e => events.push(e.type), addEventListener: (type, fn) => { listeners[type] = fn; } };
  const doc = { getElementById: () => null, addEventListener: win.addEventListener, hidden: false };
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const settle = () => new Promise(resolve => setImmediate(resolve));
  mountSaleInbox({ win, doc });
  await settle();
  assert.deepEqual(win.DecentForYouItems.get('sale-proceeds'), []);
  owed = 9000000n;
  now += 60000;
  doc.hidden = true;
  const before = reads;
  poll();
  assert.equal(reads, before);
  doc.hidden = false;
  listeners.visibilitychange();
  await settle();
  const [item] = win.DecentForYouItems.get('sale-proceeds');
  assert.equal(item.waiting, true);
  assert.equal(item.ping, '💰 9 USDC from sales · tap to withdraw');
  const published = events.length;
  now += 60000;
  poll();
  await settle();
  assert.equal(events.length, published);
  offline = true;
  now += 60000;
  poll();
  await settle();
  const stale = win.DecentForYouItems.get('sale-proceeds');
  assert.match(stale[0].html, /last known balance/);
  assert.ok(stale.includes(item));
  offline = false;
  owed = 0n;
  now += 60000;
  poll();
  await settle();
  assert.deepEqual(win.DecentForYouItems.get('sale-proceeds'), []);
});
