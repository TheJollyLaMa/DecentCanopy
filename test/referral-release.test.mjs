import test from 'node:test';
import assert from 'node:assert/strict';
import { REFERRAL_FUND } from '../scripts/canopy-referral-plan.mjs';
import { CANOPY_REFERRAL_SPLIT } from '../scripts/vendor/busking/canopy-referral-split.mjs';
import { unclaimedReferrals, releaseQueue, releaseCard } from '../scripts/referral-release.mjs';

const jolly = '0x807061df657a7697c04045da7d16d941861caabc', vac = '0x405bb3cdf23833bb27bad6629b7cd4f01688235f';
const campaign = { id: 'c1', title: 'Seed Referral Campaign', application: 'decentcanopy', template: 'supporter-referral', fund: REFERRAL_FUND,
  qualificationVersion: CANOPY_REFERRAL_SPLIT, status: 'published', claimDeadline: '2026-12-20T13:00:00Z' };
const member = { campaignId: 'c1', wallet: vac, referrer: jolly, newcomer: { nextTokenId: '83', blockNumber: 67492362 } };
const now = Date.parse('2026-12-12T00:00:00Z');
const mint = { tokenId: '85', mintTxHash: '0xc3ce26c9140b8f792041648a36d0a59dc315756eb8dc3cfd6136d83235d68ad2' };

test('a referred newcomer with a detected first mint is queued to claim until someone claims', () => {
  const state = { campaigns: [campaign], members: [member, { ...member, wallet: jolly, referrer: '' }], claims: [] };
  assert.deepEqual(unclaimedReferrals(state, now).map(r => r.subject), [vac]);
  assert.equal(releaseQueue(state, new Map(), now).length, 0);
  const [item] = releaseQueue(state, new Map([[`c1:${vac}`, mint]]), now);
  assert.equal(item.stage, 'claim');
  assert.match(releaseCard(item, { person: w => w.slice(0, 6), steward: jolly }), /#85[\s\S]*data-referral-release="c1\|0x405b/);
  assert.match(releaseCard(item, { person: w => w.slice(0, 6), steward: '0x' + '1'.repeat(40) }), /Waiting for/);
  assert.equal(unclaimedReferrals(state, Date.parse('2026-12-21T00:00:00Z')).length, 0);
});

test('claims move from review to pay and leave the queue once paid with nothing owed', () => {
  const base = { campaigns: [campaign], members: [member] };
  const at = status => releaseQueue({ ...base, claims: [{ id: 'q1', campaignId: 'c1', wallet: jolly, subjectWallet: vac, status }] }, new Map(), now);
  assert.equal(at('submitted')[0].stage, 'review');
  assert.equal(at('approved')[0].stage, 'pay');
  assert.equal(at('payment-pending')[0].stage, 'pending');
  assert.equal(at('rejected').length, 0);
  assert.equal(unclaimedReferrals({ ...base, claims: [{ campaignId: 'c1', subjectWallet: vac, status: 'submitted' }] }, now).length, 0);
});
