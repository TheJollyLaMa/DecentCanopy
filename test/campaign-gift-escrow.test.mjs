import test from 'node:test';
import assert from 'node:assert/strict';
import { AbiCoder, id, ZeroAddress } from '../relay/node_modules/ethers/lib.esm/index.js';
import { giftLotView, giftsStillPromised, readGiftLots, reservedCopies, withGiftEscrow } from '../scripts/campaign-gift-escrow.mjs';
import { NFT_ESCROW } from '../scripts/vendor/busking/nft-escrow.mjs';

const DNFT = '0xe63ec9f8228720baac2fd528c0a6d06b3dc5439b';
const features = { nftEscrow: NFT_ESCROW.version, nftEscrowAddress: NFT_ESCROW.address, canopyGiftEscrow: 'before-publish-v1' };
const pins = (extra = {}) => ({ id: 'cdafdecf', template: 'pinner', status: 'published', maxAwards: 3, claimDeadline: '2027-01-15T05:00:00.000Z',
  supporterRewards: [{ chainId: 8453, contract: DNFT, tokenId: '73', quantity: 1 }], supporterToken: { deliveries: [] }, ...extra });
const open = Date.parse('2026-12-29T19:00:00Z'), after = Date.parse('2027-01-16T00:00:00Z');
const lot = (held, extra = {}) => ({ held: BigInt(held), accepted: true, claimDeadline: Date.parse('2027-01-15T05:00:00Z'), ...extra });

test('an unlocked pinner gift offers one press to lock exactly the copies still promised', () => {
  assert.deepEqual(giftLotView(pins(), lot(0), open), { text: '🔒 ✦ #73 · 0/3 locked in escrow', action: { kind: 'lock', quantity: 3n } });
  const oneSent = pins({ supporterToken: { deliveries: [{ tokenKey: `${DNFT}:73`, status: 'delivered' }, { tokenKey: `${DNFT}:73`, status: 'transfer-pending' }] } });
  assert.equal(giftsStillPromised(oneSent), 2n);
  assert.deepEqual(giftLotView(oneSent, lot(2), open), { text: '🔒 ✦ #73 · 2/2 locked in escrow', action: null });
  assert.equal(giftLotView(pins({ status: 'closed' }), lot(1), open).action, null);
});

test('after claims close leftovers can be reclaimed; unreadable or non-allowlisted lots never offer a lock', () => {
  assert.deepEqual(giftLotView(pins(), lot(2), after).action, { kind: 'reclaim', quantity: 2n });
  assert.equal(giftLotView(pins(), lot(0), after).action, null);
  assert.equal(giftLotView(pins(), lot(0, { accepted: false }), open).action, null);
  assert.match(giftLotView(pins(), { error: 'timeout' }, open).text, /escrow unreadable \(timeout\)/);
});

test('draft and referral lots stay accessible for retries and reclaim; read errors are not zero', async () => {
  const seen = [];
  const read = async ({ id }) => { seen.push(id); if (id === 'bad') throw new Error('rpc down'); return lot(1); };
  const campaigns = [pins(), pins({ id: 'bad' }), pins({ id: 'draft', status: 'draft' }), pins({ id: 'ref', template: 'supporter-referral' })];
  const lots = await readGiftLots({ features, campaigns, read });
  assert.deepEqual(seen.sort(), ['bad', 'cdafdecf', 'draft', 'ref']);
  assert.deepEqual(lots.get(`bad:${DNFT}:73`), { error: 'rpc down' });
  assert.equal((await readGiftLots({ features: {}, campaigns, read })).size, 0);
});

const owner = `0x${'12'.repeat(20)}`;
const future = days => new Date(Date.now() + days * 86400000).toISOString();
function activation(extra = {}) {
  const c = pins({ application: 'decentcanopy', status: 'draft', endsAt: future(3), claimDeadline: future(5), ...extra });
  const calls = [], copies = new Map(), journal = new Map();
  const storage = { getItem: k => journal.get(k), setItem: (k, v) => journal.set(k, v), removeItem: k => journal.delete(k) };
  const info = { depositor: ZeroAddress, claimDeadline: 0 };
  const method = send => Object.assign(send, { staticCall: async () => {} });
  const escrow = { escrows: async () => info, tokenKind: async () => 1,
    held: async (key, contract, token) => {
      assert.equal(contract, DNFT);
      if (key === id('decentbusking:campaign:older')) return 0n;
      assert.equal(key, id(`decentbusking:campaign:${c.id}`));
      calls.push(`read ${token}`); return copies.get(token) ?? 0n;
    },
    extendClaimDeadline: method(async (key, deadline) => {
      calls.push('extend'); info.claimDeadline = deadline;
      return { hash: id('extended'), wait: async () => ({ status: 1 }) };
    }) };
  const nft = { balanceOf: async () => 20n, safeTransferFrom: method(async (from, to, token, amount, data) => {
    assert.equal(from, owner); assert.equal(to, NFT_ESCROW.address);
    const [key, deadline] = AbiCoder.defaultAbiCoder().decode(['bytes32','uint64'], data);
    assert.equal(key, id(`decentbusking:campaign:${c.id}`));
    calls.push(`deposit ${amount} #${token}`);
    return { hash: id(token), wait: async () => {
      calls.push('confirmed'); info.depositor = owner; info.claimDeadline = deadline;
      copies.set(token, (copies.get(token) ?? 0n) + amount); return { status: 1 };
    } };
  }) };
  const w = { address: owner, provider: {}, check: async () => {}, ethers: { AbiCoder, id,
    Contract: class { constructor(address) { return address === NFT_ESCROW.address ? escrow : nft; } } } };
  const opts = { w, storage, owner, state: { campaigns: [c], features }, onStep: () => {},
    input: { action: 'status', campaignId: c.id, status: 'published' }, submit: async () => calls.push('publish') };
  return { c, calls, copies, escrow, nft, info, journal, opts, run: patch => withGiftEscrow({ ...opts, ...patch }) };
}

test('activation verifies the confirmed shortfall before signing; a cancelled signature reuses the same draft', async () => {
  const f = activation();
  f.copies.set('73', 1n); f.info.depositor = owner;
  await assert.rejects(f.run({ submit: async () => { throw new Error('Declined'); } }), /stay locked/);
  await f.run();
  assert.deepEqual(f.calls, ['read 73', 'deposit 2 #73', 'confirmed', 'read 73', 'read 73', 'publish']);
  assert.equal(f.journal.size, 0);
  const plain = activation({ supporterRewards: [] });
  await plain.run(); assert.deepEqual(plain.calls, ['publish']);
});

test('rejected, pending or unverified transfers and unavailable escrow never reach publication', async () => {
  const f = activation();
  await assert.rejects(f.run({ state: { campaigns: [f.c], features: {} } }), /cannot verify/);
  f.info.depositor = DNFT; await assert.rejects(f.run(), /different depositor/);
  f.info.depositor = ZeroAddress;
  const send = f.nft.safeTransferFrom;
  f.nft.safeTransferFrom = Object.assign(async () => { throw Object.assign(new Error('Declined'), { code: 4001 }); }, send);
  await assert.rejects(f.run(), /Declined/); assert.equal(f.journal.size, 0);
  f.nft.safeTransferFrom = send;
  f.escrow.held = async () => 0n;
  await assert.rejects(f.run(), /waiting for Base/);
  f.opts.w.provider.getTransactionReceipt = async () => null;
  await assert.rejects(f.run(), /pending/);
  assert.deepEqual(f.calls, ['read 73', 'read 73', 'deposit 3 #73', 'confirmed']);
});

test('resume locks every token separately and expansion doubles split slots, subtracts deliveries, then extends without redeposit', async () => {
  const a = activation({ status: 'paused', template: 'first-project', maxAwards: 12,
    supporterRewards: ['73','79'].map(tokenId => ({ ...pins().supporterRewards[0], tokenId })) });
  await a.run();
  assert.deepEqual(a.calls.filter(s => s.startsWith('deposit')), ['deposit 12 #73', 'deposit 12 #79']);
  const f = activation({ template: 'supporter-referral', status: 'published', fund: 'dcanopy-referral',
    qualificationVersion: 'canopy-supporter-referral-v2', referrerGift: true,
    supporterRewards: [{ ...pins().supporterRewards[0], tokenId: '79' }],
    supporterToken: { deliveries: [{ tokenKey: `${DNFT}:79`, status: 'delivered' }] } });
  const input = { action: 'expand-canopy-referral', campaignId: f.c.id, addSlots: 1 };
  await f.run({ input });
  await f.run({ input: { ...input, claimDeadline: future(10) } });
  assert.deepEqual(f.calls, ['read 79', 'deposit 7 #79', 'confirmed', 'read 79', 'publish', 'read 79', 'extend', 'read 79', 'publish']);
});

test('inventory credit requires the right steward and deadline on each other offer', async () => {
  const campaigns = ['good', 'late', 'foreign'].map(id => pins({ id }));
  const lots = await readGiftLots({ features, campaigns, read: async ({ id }) => lot(3, {
    depositor: id === 'foreign' ? DNFT : owner, ...(id === 'late' && { claimDeadline: 1 }) }) });
  assert.deepEqual([...reservedCopies(campaigns, lots, campaigns[0].supporterRewards[0], owner)], [['good', 3n]]);
});

test('a new deposit cannot spend the last copies owed by an older wallet-backed campaign', async () => {
  const f = activation();
  f.opts.state.campaigns.push({ ...f.c, id: 'older', status: 'published', maxAwards: 18 });
  await assert.rejects(f.run(), /Add 1 × #73/);
  assert.deepEqual(f.calls, ['read 73']);
});
