import test from 'node:test';
import assert from 'node:assert/strict';
import { ethers } from '../relay/node_modules/ethers/lib.esm/index.js';
import { creditPairs } from '../scripts/deliver-sale-proceeds.mjs';
import { mountSaleInbox, PAYOUT_ABI, payoutHistory, readPayouts, savePayout } from '../scripts/supporter-payouts.mjs';
import { CREATOR_USDC } from '../scripts/vendor/market/supporter-listings.mjs';
import { NFT, SELLER, PURCHASE, TRANSFERS } from '../scripts/creator-history-index.mjs';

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

test('For You matches the exact wallet credit, not a similarly sized sale before withdrawal', async t => {
  const [seller, buyer, creator] = [1,2,3].map(n => ethers.toBeHex(n,20));
  const tx = ethers.id('two sales'), blockHash = ethers.id('block'), asset = CREATOR_USDC;
  const iface = new ethers.Interface([...PAYOUT_ABI, PURCHASE, ...TRANSFERS,
    'event SaleSettled(uint256 indexed listingId,uint256 sellerProceeds,address royaltyReceiver,uint256 royaltyAmount,address feeRecipient,uint256 platformFee)']);
  const logs = [];
  const emit = (name,args) => logs.push({ address: name === 'TransferSingle' ? NFT : SELLER, index:logs.length,
    blockNumber:95, blockHash, transactionHash:tx, ...iface.encodeEventLog(name,args) });
  emit('Credited',[creator,asset,1000000]);
  emit('Purchased',[5,buyer,creator,1,asset,1000000]);
  emit('SaleSettled',[5,1000000,ethers.ZeroAddress,0,creator,0]);
  emit('TransferSingle',[SELLER,SELLER,buyer,86,1]);
  emit('Withdrawn',[creator,asset,1000000]);
  emit('Credited',[seller,asset,9000000]);
  emit('Credited',[creator,asset,500000]);
  emit('Credited',[creator,asset,500000]);
  emit('Purchased',[6,buyer,seller,2,asset,10000000]);
  emit('SaleSettled',[6,9000000,creator,500000,creator,500000]);
  emit('TransferSingle',[SELLER,SELLER,buyer,87,2]);
  let receiptLogs = logs;
  const provider = { send:async ()=>'0x2105', getNetwork:async()=>({chainId:8453n}), getBlockNumber:async()=>100,
    getLogs:async ({topics})=>logs.filter(l=>topics[0].includes(l.topics[0]) && l.topics[1]===topics[1]),
    getBlock:async()=>({hash:blockHash,timestamp:1800000000}), destroy(){},
    getTransactionReceipt:async()=>({status:1,hash:tx,blockHash,blockNumber:95,logs:receiptLogs}) };
  const eth = {...ethers, FetchRequest:class {}, JsonRpcProvider: function(){return provider;}, Contract:class {
    owed = async (me,token)=> token!==asset ? 0n : me===seller ? 9000000n : 1000000n;
    productProject = async id=>ethers.id(`decent-project:${creator}:${id}`);
    getListing = async id=>({collection:NFT, seller:id===5n?creator:seller, creator, tokenId:id===5n?86n:87n, payToken:asset});
  }};
  let now = Date.now();
  t.mock.method(Date,'now',()=>now);
  const titles = Promise.withResolvers();
  const listeners = {}, win = { ethers:eth, setInterval(){}, dispatchEvent(){}, CustomEvent:class {},
    decentCanopyWallet:{address:creator,chainId:8453}, addEventListener:(key,fn)=>{listeners[key]=fn;},
    GTPData:{getProjects:()=>[{id:`decent-project:${creator}:87`,creatorProjectKey:'87',creatorCid:'public',
      creatorRecord:{wallet:creator},name:'My project'}]},
    CanopySupporterDNFTs:{load:()=>titles.promise} };
  const cards = async () => { await new Promise(resolve=>setImmediate(resolve)); return win.DecentForYouItems.get('sale-proceeds'); };
  mountSaleInbox({win, doc:{getElementById:()=>null,addEventListener(){}}});
  assert.match((await cards())[0].html,/Checking sale receipts/);
  now += 6000;
  listeners.focus();
  await cards();
  titles.resolve({tokens:[{chainId:8453,contract:NFT,tokenId:'87',name:'Good Name <Service>'}]});
  const [waiting,history] = await cards();
  assert.match(waiting.html,/Creator royalty · 0.5 USDC/);
  assert.match(waiting.html,/Market fee · 0.5 USDC/);
  assert.match(waiting.html,/My project · 2 × Good Name &lt;Service&gt; #87/);
  assert.match(waiting.html,/qualifying Market resale/);
  assert.doesNotMatch(waiting.html,/#86|You sold|not yet verified/);
  assert.match(history.html,/You sold your own edition.*#86/);
  assert.doesNotMatch(history.html,/data-payout/);
  // Proceeds lead For You; one receipts archive closes it, with the Base withdrawal dated.
  assert.equal(waiting.order, -10);
  assert.ok(history.key.startsWith(`sale:receipts:${creator}:${tx}`) && history.order === 100);
  assert.match(history.html,/Paid to your wallet[\s\S]*<strong>1 USDC<\/strong> · [^<]+<a[^>]+basescan\.org\/tx\/0x/);
  win.decentCanopyWallet.address = seller;
  listeners['decentcanopy:wallet-change']();
  const [resale] = await cards();
  assert.match(resale.html,/You resold a copy · 9 USDC.*List for sale/s);
  assert.ok(resale.html.includes(`https://basescan.org/tx/${tx}#eventlog`));
  receiptLogs = logs.filter(l=>l.index!==7);
  listeners['decentcanopy:wallet-change']();
  const [incomplete] = await cards();
  assert.match(incomplete.html,/Source not yet verified for 9 USDC/);
  assert.doesNotMatch(incomplete.html,/resold|#87/);
  assert.match(incomplete.html,/🎉 Collect 9 USDC 💰/);
});

test('an open inbox notices Market credits and withdrawals without a wallet change', async t => {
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

test('the receipts archive keeps this browser’s payouts and merges them with Base withdrawals by transaction', () => {
  const me = '0x' + '7'.repeat(40), usdc = CREATOR_USDC.toLowerCase(), a = '0x' + 'a'.repeat(64), b = '0x' + 'b'.repeat(64);
  const data = new Map(), storage = { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  savePayout(storage, me, { tx: a, asset: usdc, amount: '9000000', at: 2000 });
  savePayout(storage, me, { tx: b, asset: usdc, amount: '500000', at: 3000 });
  savePayout(storage, me, { tx: 'not a hash', asset: usdc, amount: '1', at: 4000 });
  assert.deepEqual(readPayouts(storage, me).map(r => r.tx), [b, a]);
  const merged = payoutHistory(readPayouts(storage, me), [{ tx: a, asset: usdc, amount: 8999999n, time: 1000 }, { tx: '0x' + 'c'.repeat(64), asset: usdc, amount: 1n, time: 500 }]);
  assert.deepEqual(merged.map(r => [r.tx[2], r.amount, r.time]), [['b', 500000n, 3000], ['a', 8999999n, 2000], ['c', 1n, 500]]);
});
