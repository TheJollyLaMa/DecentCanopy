import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { balanceBars, PRESETS } from '../scripts/canopy-fund-us.mjs';
import { CANOPY_FUNDS, contributeToFund, contributionUnits, formatFundUnits, journalKey, readCanopyFunds,
  resolvePendingContribution, ROUTER_FUND_ABI, SETTLEMENT_ROUTER, verifyFundReceipt } from '../scripts/canopy-funds.mjs';

const ethers = createRequire(import.meta.url)('../relay/node_modules/ethers');
const FUNDER = '0x1111111111111111111111111111111111111111';
const USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const HASH = `0x${'ab'.repeat(32)}`;
const routerIface = new ethers.Interface(ROUTER_FUND_ABI);
const memory = () => {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)), removeItem: key => data.delete(key), data };
};
const fundedLog = (slug, asset, amount, funder = FUNDER) => ({ address: SETTLEMENT_ROUTER,
  ...routerIface.encodeEventLog('FundFunded', [ethers.id(slug), asset, funder, amount]) });

test('Canopy funds cover campaigns and development with exact asset units', () => {
  assert.deepEqual(CANOPY_FUNDS.map(fund => fund.slug), ['dcanopy-pinners', 'dcanopy-referral', 'decentcanopy-promotionals', 'decentcanopy-repo-dev']);
  assert.equal(contributionUnits('0.00003', 'eth'), 30000000000000n);
  assert.equal(contributionUnits('1.5', 'usdc'), 1500000n);
  assert.equal(contributionUnits(PRESETS.ommm[0], 'ommm'), 108n * 10n ** 18n);
  for (const [value, asset] of [['0', 'eth'], ['1.1234567', 'usdc'], ['1e3', 'eth'], ['-1', 'usdc'], ['1', 'dai']]) {
    assert.throws(() => contributionUnits(value, asset), `${value} ${asset}`);
  }
  assert.equal(formatFundUnits('30000000000000', 'eth'), '0.00003 ETH');
  assert.equal(formatFundUnits('1', 'eth'), '0.000000000000000001 ETH');
  assert.equal(formatFundUnits('2500000', 'usdc'), '2.5 USDC');
});

test('the public development card funds the existing payroll allocation with an exact Base USDC approval', async () => {
  const payroll = createRequire(import.meta.url)('../payroll-assets.json');
  const { slug } = CANOPY_FUNDS.find(f => f.note.includes('canopyrepo-dev-fund'));
  const amount = 10_000_000n, calls = [], fundId = ethers.id(payroll.fundSlug);
  const token = new ethers.Interface(['event Transfer(address indexed from,address indexed to,uint256 value)']);
  const receipt = { status: 1, logs: [fundedLog(payroll.fundSlug, USDC, amount), { address: USDC,
    ...token.encodeEventLog('Transfer', [FUNDER, payroll.routerAddress, amount]) }] };
  const chain = fakeChain({ receipt });
  const router = new chain.ethers.Contract();
  router.fundToken = Object.assign(async (...args) => {
    calls.push(['deposit', ...args]);
    return { hash: HASH, wait: async () => receipt };
  }, { staticCall: async (...args) => calls.push(['simulate', ...args]) });
  const usdc = { balanceOf: async () => amount, allowance: async () => 0n, approve: async (...args) => {
    calls.push(['approve', ...args]);
    return { wait: async () => ({ status: 1 }) };
  } };
  chain.ethers.Contract = function (address) { return address === USDC ? usdc : router; };
  const options = { ethers: chain.ethers, signer: chain.signer, storage: memory(), slug, amountUnits: amount };
  await assert.rejects(contributeToFund({ ...options, assetId: 'eth' }), /Base USDC/);
  await contributeToFund({ ...options, assetId: 'usdc' });
  assert.deepEqual(calls, [['approve', payroll.routerAddress, amount], ['simulate', fundId, USDC, amount], ['deposit', fundId, USDC, amount]]);
});

test('balance bars compare each asset only with itself', () => {
  const [pinners, referral, promo] = balanceBars([
    { slug: 'dcanopy-pinners', balances: { eth: '30000000000000', usdc: '0', ommm: null } },
    { slug: 'dcanopy-referral', balances: { eth: '15000000000000', usdc: '5000000' } },
    { slug: 'decentcanopy-promotionals', balances: {} }]);
  assert.deepEqual(pinners.bars.map(bar => [bar.asset, bar.pct, bar.empty]), [['eth', 100, false], ['usdc', 0, true], ['ommm', 0, true]]);
  assert.deepEqual(referral.bars.map(bar => bar.pct), [50, 100, 0]);
  assert.ok(promo.bars.every(bar => bar.units === null && bar.empty));
});

test('one unreadable fund does not hide the other balances', async () => {
  const router = {
    funds: async id => {
      if (id === ethers.id('dcanopy-referral')) throw new Error('rpc down');
      return { exists: true, active: true, metadataUri: 'ipfs://x' };
    },
    fundBalances: async (id, asset) => asset === ethers.ZeroAddress ? 30000000000000n : 0n,
  };
  const funds = await readCanopyFunds({ ethers, router });
  assert.equal(funds[0].balances.eth, '30000000000000');
  assert.equal(funds[1].error, 'rpc down');
  assert.equal(funds[2].balances.usdc, '0');
});

test('receipt proof requires the exact fund, asset, sender, amount and token transfer', () => {
  const amount = 30000000000000n;
  const receipt = { status: 1, logs: [fundedLog('dcanopy-pinners', ethers.ZeroAddress, amount)] };
  assert.equal(verifyFundReceipt({ receipt, slug: 'dcanopy-pinners', assetId: 'eth', funder: FUNDER, amountUnits: amount, ethers }), true);
  assert.throws(() => verifyFundReceipt({ receipt, slug: 'dcanopy-referral', assetId: 'eth', funder: FUNDER, amountUnits: amount, ethers }));
  assert.throws(() => verifyFundReceipt({ receipt, slug: 'dcanopy-pinners', assetId: 'eth', funder: FUNDER, amountUnits: amount + 1n, ethers }));
  const usdc = { status: 1, logs: [fundedLog('dcanopy-pinners', USDC, 1000000n)] };
  assert.throws(() => verifyFundReceipt({ receipt: usdc, slug: 'dcanopy-pinners', assetId: 'usdc', funder: FUNDER, amountUnits: 1000000n, ethers }),
    /Receipt does not prove/, 'a token contribution also needs the matching Transfer into the router');
});

function fakeChain({ receipt, sendError, waitError } = {}) {
  const calls = [];
  const amount = 30000000000000n;
  const settled = receipt ?? { status: 1, logs: [fundedLog('dcanopy-pinners', ethers.ZeroAddress, amount)] };
  const router = {
    paused: async () => false, funds: async () => ({ exists: true, active: true }), approvedAssets: async () => true,
    fundNative: Object.assign(async (id, options) => {
      calls.push(['send', id, options.value]);
      if (sendError) throw sendError;
      return { hash: HASH, nonce: 7, wait: async () => { if (waitError) throw waitError; return settled; } };
    }, { staticCall: async (id, options) => calls.push(['simulate', id, options.value]) }),
  };
  const signer = { getAddress: async () => FUNDER, provider: { getNetwork: async () => ({ chainId: 8453n }), getCode: async () => '0x60',
    getBalance: async () => 10n ** 18n, getTransactionReceipt: async () => settled } };
  return { calls, amount, signer, ethers: { ...ethers, Contract: function () { return router; } } };
}

test('ETH contributions simulate first and journal the broadcast until the receipt is proven', async () => {
  const chain = fakeChain(), storage = memory();
  const result = await contributeToFund({ ethers: chain.ethers, signer: chain.signer, slug: 'dcanopy-pinners', assetId: 'eth',
    amountUnits: chain.amount, storage, onBroadcast: () => assert.equal(JSON.parse(storage.getItem(journalKey(FUNDER))).txHash, HASH) });
  assert.equal(result.txHash, HASH);
  assert.deepEqual(chain.calls.map(call => call[0]), ['simulate', 'send']);
  assert.equal(storage.getItem(journalKey(FUNDER)), null, 'a proven contribution clears its journal');
});

test('an unresolved contribution blocks a second send until checked', async () => {
  const lost = fakeChain({ receipt: { status: 1, logs: [] } }), storage = memory();
  await assert.rejects(contributeToFund({ ethers: lost.ethers, signer: lost.signer, slug: 'dcanopy-pinners', assetId: 'eth', amountUnits: lost.amount, storage }),
    /Receipt does not prove/);
  const chain = fakeChain();
  await assert.rejects(contributeToFund({ ethers: chain.ethers, signer: chain.signer, slug: 'dcanopy-pinners', assetId: 'eth', amountUnits: chain.amount, storage }),
    /unresolved/);
  assert.deepEqual(chain.calls, [], 'nothing is simulated or sent while an earlier broadcast is unresolved');
  const resolved = await resolvePendingContribution({ ethers, signer: chain.signer, storage });
  assert.equal(resolved.stage, 'confirmed');
  assert.equal(storage.getItem(journalKey(FUNDER)), null);
});

test('a wallet rejection clears the journal; a pending receipt keeps it', async () => {
  const rejected = fakeChain({ sendError: Object.assign(new Error('user rejected'), { code: 'ACTION_REJECTED' }) }), storage = memory();
  await assert.rejects(contributeToFund({ ethers: rejected.ethers, signer: rejected.signer, slug: 'dcanopy-pinners', assetId: 'eth',
    amountUnits: rejected.amount, storage }), /user rejected/);
  assert.equal(storage.getItem(journalKey(FUNDER)), null);
  storage.setItem(journalKey(FUNDER), JSON.stringify({ slug: 'dcanopy-pinners', assetId: 'eth', amountUnits: '1', txHash: HASH }));
  const pending = { ...rejected.signer, provider: { ...rejected.signer.provider, getTransactionReceipt: async () => null, getTransaction: async () => ({ hash: HASH }) } };
  assert.equal((await resolvePendingContribution({ ethers, signer: pending, storage })).stage, 'pending');
  assert.ok(storage.getItem(journalKey(FUNDER)));
  storage.setItem(journalKey(FUNDER), JSON.stringify({ slug: 'dcanopy-pinners', assetId: 'eth', amountUnits: '1', txHash: null }));
  await assert.rejects(resolvePendingContribution({ ethers, signer: pending, storage }), /Broadcast status is unknown/);
});

test('a sped-up contribution is proven by its replacement; a cancelled one clears the journal', async () => {
  const SPED = `0x${'cd'.repeat(32)}`, storage = memory();
  const proof = { status: 1, hash: SPED, logs: [fundedLog('dcanopy-pinners', ethers.ZeroAddress, 30000000000000n)] };
  const repriced = fakeChain({ waitError: Object.assign(new Error('transaction was replaced'),
    { code: 'TRANSACTION_REPLACED', cancelled: false, reason: 'repriced', replacement: { hash: SPED }, receipt: proof }) });
  const result = await contributeToFund({ ethers: repriced.ethers, signer: repriced.signer, slug: 'dcanopy-pinners', assetId: 'eth',
    amountUnits: repriced.amount, storage });
  assert.equal(result.txHash, SPED);
  assert.equal(storage.getItem(journalKey(FUNDER)), null);
  const cancelled = fakeChain({ waitError: Object.assign(new Error('transaction was replaced'),
    { code: 'TRANSACTION_REPLACED', cancelled: true, reason: 'cancelled', replacement: { hash: SPED }, receipt: { status: 1, logs: [] } }) });
  await assert.rejects(contributeToFund({ ethers: cancelled.ethers, signer: cancelled.signer, slug: 'dcanopy-pinners', assetId: 'eth',
    amountUnits: cancelled.amount, storage }), /cancelled or replaced/);
  assert.equal(storage.getItem(journalKey(FUNDER)), null, 'a cancelled contribution never locks the wallet');
});

test('a journaled hash whose nonce was spent elsewhere resolves as replaced; an unseen one can be cleared', async () => {
  const storage = memory(), chain = fakeChain();
  const gone = nonce => ({ ...chain.signer, provider: { ...chain.signer.provider, getTransactionReceipt: async () => null,
    getTransaction: async () => null, getTransactionCount: async () => nonce } });
  storage.setItem(journalKey(FUNDER), JSON.stringify({ slug: 'dcanopy-pinners', assetId: 'eth', amountUnits: '1', txHash: HASH, nonce: 7 }));
  assert.equal((await resolvePendingContribution({ ethers, signer: gone(7), storage })).stage, 'missing');
  assert.ok(storage.getItem(journalKey(FUNDER)), 'an unseen hash with an unspent nonce stays journaled');
  assert.equal((await resolvePendingContribution({ ethers, signer: gone(8), storage })).stage, 'replaced');
  assert.equal(storage.getItem(journalKey(FUNDER)), null);
});
