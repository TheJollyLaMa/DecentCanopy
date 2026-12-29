import test from 'node:test';
import assert from 'node:assert/strict';
import { giftLotView, giftsStillPromised, readGiftLots } from '../scripts/campaign-gift-escrow.mjs';

const DNFT = '0xe63ec9f8228720baac2fd528c0a6d06b3dc5439b';
const features = { nftEscrow: 'reward-nft-escrow-v1' };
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

test('only escrow-ready live pinner campaigns are read, and a failed read is kept as an error, not zero', async () => {
  const seen = [];
  const read = async ({ id }) => { seen.push(id); if (id === 'bad') throw new Error('rpc down'); return lot(1); };
  const campaigns = [pins(), pins({ id: 'bad' }), pins({ id: 'draft', status: 'draft' }), pins({ id: 'ref', template: 'supporter-referral' })];
  const lots = await readGiftLots({ features, campaigns, read });
  assert.deepEqual(seen.sort(), ['bad', 'cdafdecf']);
  assert.deepEqual(lots.get('bad'), { error: 'rpc down' });
  assert.equal((await readGiftLots({ features: {}, campaigns, read })).size, 0);
});
