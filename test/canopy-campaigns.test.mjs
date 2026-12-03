import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canopyCampaignPayload, campaignEditorValues, workerReady, fundAvailability, campaignNextStep, referralLink, parseReferralParams,
  claimPaymentReference, canopyCampaignEntries, isCanopyCampaign,
} from '../scripts/canopy-campaign-rules.mjs';
import { heldSupporters, savedDraftId } from '../scripts/canopy-campaign-editor.mjs';
import {
  campaignPhase, claimsOpen, canopyCampaigns, referralProgress, referralInvite, pinnerProgress, claimEvidence,
  storedInvite, rememberInvite, resolveInvite, landingInvite, INVITE_KEY,
} from '../scripts/canopy-campaigns.mjs';
import { inviteChoices, inviterCardMode, inviteePath, canCloseInviter, inviterInfoLines } from '../scripts/canopy-inviter-card.mjs';
import { canopyPayrollClaims, canopyPayrollActions } from '../scripts/campaign-payroll.mjs';

const A = '0x' + 'a1'.repeat(20), B = '0x' + 'b2'.repeat(20), C = '0x' + 'c3'.repeat(20), D = '0x' + 'd4'.repeat(20);
const TX = '0x' + 'ef'.repeat(32);
const NOW = Date.parse('2026-11-10T12:00:00.000Z');
const memory = () => ({ data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = String(v); }, removeItem(k) { delete this.data[k]; } });
const pinnerValues = (over = {}) => ({ template: 'pinner', title: 'Hold the Canopy', startsAt: '2026-11-02T05:00:00.000Z',
  endsAt: '2026-11-09T05:00:00.000Z', claimDeadline: '2026-11-16T05:00:00.000Z', qualifyingDays: 6, maxAwards: 1,
  asset: 'eth', rewardUnits: '30000000000000', extras: {}, supporter: null, ...over });
const offer = (template, over = {}) => ({ id: `${template}-1`, application: 'decentcanopy', template, status: 'published',
  qualificationVersion: template === 'pinner' ? 'pinner-eth-v2' : 'canopy-supporter-referral-v1',
  fund: template === 'pinner' ? 'dcanopy-pinners' : 'dcanopy-referral', title: template, asset: 'eth', rewardUnits: '30000000000000',
  maxAwards: 2, remainingAwards: 2, qualifyingDays: 3, version: 'terms-v1',
  startsAt: '2026-11-02T05:00:00.000Z', endsAt: '2026-11-20T05:00:00.000Z', claimDeadline: '2026-11-27T05:00:00.000Z', ...over });

test('Canopy Payroll selects its own claims, preserves approvals and follows unresolved bonuses after base payment', () => {
  const pinner = offer('pinner', { supporterRewards: [], extraRewards: [{ asset: 'usdc', rewardUnits: '50000' }],
    bonusAwards: [{ id: 'usdc-p1', kind: 'pinner-bonus', claimId: 'p1', wallet: A, asset: 'usdc', amountUnits: '50000', status: 'approved' }] });
  const first = { ...offer('pinner', { id: 'fp' }), template: 'first-project', qualificationVersion: 'canopy-first-project-v1', fund: 'decentcanopy-promotionals' };
  const state = { campaigns: [pinner, first, { ...pinner, id: 'busk', application: undefined }, { ...pinner, id: 'wrong', fund: 'dbusk-pinners' }],
    claims: [{ id: 'p1', campaignId: pinner.id, application: 'decentcanopy', wallet: A, status: 'approved' },
      { id: 'f1', campaignId: first.id, application: 'decentcanopy', wallet: B, status: 'submitted' },
      { id: 'b1', campaignId: 'busk', wallet: A, status: 'submitted' },
      { id: 'w1', campaignId: 'wrong', application: 'decentcanopy', wallet: A, status: 'approved' }] };
  assert.deepEqual(canopyPayrollClaims(state).map(({ claim }) => claim.id), ['p1', 'f1']);
  assert.deepEqual(canopyPayrollActions(state).map(({ claim }) => claim.id), ['p1', 'f1']);
  state.claims[0].status = 'paid';
  assert.equal(canopyPayrollActions(state).length, 2, 'base payment does not hide an owed bonus');
  pinner.bonusAwards[0].status = 'paid';
  assert.deepEqual(canopyPayrollActions(state).map(({ claim }) => claim.id), ['f1']);
});

test('pinner and referral payloads carry the Canopy fund, worker version and generated terms', () => {
  const pinner = canopyCampaignPayload(pinnerValues({ extras: { ommm: '1000000000000000000', usdc: '50000' } }));
  assert.equal(pinner.fund, 'dcanopy-pinners');
  assert.equal(pinner.qualificationVersion, 'pinner-eth-v2');
  assert.equal(pinner.qualifyingDays, 6);
  assert.equal(pinner.budgetUnits, '30000000000000');
  assert.deepEqual(pinner.extraRewards.map(x => x.asset), ['usdc', 'ommm'], 'extras follow gift order');
  assert.match(pinner.terms, /dcanopy-pinners/);
  assert.ok(isCanopyCampaign({ ...pinner, id: 'x' }));
  assert.throws(() => canopyCampaignPayload(pinnerValues({ qualifyingDays: 8 })), /Required days must be 1–7/);

  const referral = canopyCampaignPayload({ ...pinnerValues({ template: 'supporter-referral', maxAwards: 3 }),
    supporter: { contract: C.toUpperCase().replace('0X', '0x'), tokenId: '75' } });
  assert.equal(referral.fund, 'dcanopy-referral');
  assert.equal(referral.qualifyingDays, undefined);
  assert.deepEqual(referral.extraRewards, [], 'an empty list clears extras the worker stored on the draft');
  assert.equal(referral.budgetUnits, '90000000000000');
  assert.deepEqual(referral.supporterRewards, [{ chainId: 8453, contract: C, tokenId: '75', quantity: 1 }]);
  assert.match(referral.terms, /dcanopy-referral/);
});

test('editor defaults to the 0.00003 ETH test reward and never starts in the past', () => {
  const values = campaignEditorValues({ template: 'pinner', startsAt: '2020-01-01T00:00:00.000Z', now: NOW });
  assert.equal(values.rewardUnits, '30000000000000');
  assert.equal(values.asset, 'eth');
  assert.ok(Date.parse(values.startsAt) >= NOW);
});

test('worker readiness checks the kind version and each chosen asset list', () => {
  const features = { canopyPinnerCampaign: 'pinner-eth-v2', supporterReferral: 'canopy-supporter-referral-v1',
    pinnerCampaignAssets: ['eth', 'usdc'], pinnerExtraRewards: ['eth', 'usdc', 'ommm'], campaignExtraRewards: ['eth', 'usdc'], campaignSupporterRewards: true };
  assert.equal(workerReady(features, pinnerValues({ extras: { ommm: '1' } })), true);
  assert.equal(workerReady({ ...features, canopyPinnerCampaign: 'pinner-eth-v1' }, pinnerValues()), false);
  assert.equal(workerReady(features, pinnerValues({ template: 'supporter-referral', extras: { ommm: '1' } })), false);
  assert.equal(workerReady(features, pinnerValues({ template: 'supporter-referral', supporter: { contract: C, tokenId: '1' } })), true);
});

test('fund availability subtracts other live campaigns and reports the shortfall', () => {
  const campaigns = [
    { id: 'live', fund: 'dcanopy-pinners', status: 'published', asset: 'eth', budgetUnits: '60', paidUnits: '20',
      extraRewards: [{ asset: 'ommm', budgetUnits: '5' }] },
    { id: 'old', fund: 'dcanopy-pinners', status: 'archived', asset: 'eth', budgetUnits: '999' },
    { id: 'self', fund: 'dcanopy-pinners', status: 'draft', asset: 'eth', budgetUnits: '30' },
  ];
  assert.deepEqual(fundAvailability({ fund: 'dcanopy-pinners', balanceUnits: '70', campaigns, campaignId: 'self', needUnits: 50n }),
    { balance: 70n, others: 40n, free: 30n, shortfall: 20n });
  assert.equal(campaignNextStep({ fund: { exists: true, active: true }, shortfallText: '0.00002 ETH' }).step, 'fund');
  assert.equal(campaignNextStep({ fund: { exists: false } }).step, 'missing');
});

test('held Supporters and saved drafts are resolved from snapshots', () => {
  const snapshot = { tokens: [
    { chainId: 8453, contract: C, tokenId: '7', name: 'Bean Supporter DNFT' },
    { chainId: 8453, contract: C, tokenId: '12', name: 'Canopy' },
    { chainId: 1, contract: C, tokenId: '9' },
  ] };
  const held = heldSupporters(snapshot, new Map([[`${C}:7`, 2n], [`${C}:12`, 1n]]));
  assert.deepEqual(held.map(t => [t.tokenId, t.name, t.balance]), [['12', 'Canopy', '1'], ['7', 'Bean', '2']]);
  const payload = canopyCampaignPayload(pinnerValues());
  const drafts = [
    { id: 'older', status: 'draft', ...payload, createdAt: '2026-11-01T00:00:00Z' },
    { id: 'newer', status: 'draft', ...payload, startsAt: '2026-11-02T05:00:00Z', createdAt: '2026-11-01T01:00:00Z' },
    { id: 'live', status: 'published', ...payload, createdAt: '2026-11-01T02:00:00Z' },
  ];
  assert.equal(savedDraftId(drafts, payload), 'newer');
});

test('campaign phases follow the worker windows and claim deadline', () => {
  const c = offer('pinner');
  assert.equal(campaignPhase(c, Date.parse('2026-11-01T00:00:00Z')), 'upcoming');
  assert.equal(campaignPhase(c, NOW), 'open');
  assert.equal(campaignPhase(c, Date.parse('2026-11-21T00:00:00Z')), 'claims');
  assert.equal(campaignPhase({ ...c, status: 'closed' }, NOW), 'claims');
  assert.equal(campaignPhase(c, Date.parse('2026-11-28T00:00:00Z')), 'ended');
  assert.equal(campaignPhase({ ...c, status: 'paused' }, NOW), 'paused');
  assert.equal(claimsOpen({ ...c, status: 'paused' }, NOW), true);
  assert.equal(claimsOpen({ ...c, status: 'draft' }, NOW), false);
  assert.equal(claimsOpen({ ...c, status: 'paused' }, Date.parse('2026-11-28T00:00:00Z')), false, 'deadline still applies when paused');
  assert.deepEqual(canopyCampaigns({ campaigns: [c, { ...c, id: 'fp', template: 'first-project' }] }).map(x => x.id), ['pinner-1']);
});

test('referral progress separates referees, referrers and held rewards', () => {
  const state = {
    members: [
      { campaignId: 'supporter-referral-1', wallet: A, referrer: '', joinedAt: '2026-11-03T00:00:00Z' },
      { campaignId: 'supporter-referral-1', wallet: B, referrer: A, joinedAt: '2026-11-04T00:00:00Z' },
      { campaignId: 'supporter-referral-1', wallet: C, referrer: A, joinedAt: '2026-11-05T00:00:00Z' },
    ],
    claims: [{ id: 'k1', campaignId: 'supporter-referral-1', wallet: A, subjectWallet: B, status: 'approved' }],
  };
  const referrer = referralProgress(state, 'supporter-referral-1', A.toUpperCase().replace('0X', '0x'));
  assert.equal(referrer.role, 'referrer');
  assert.deepEqual(referrer.referred.map(r => [r.wallet, r.claim?.id || null]), [[B, 'k1'], [C, null]]);
  assert.equal(referrer.earned, 1);
  const referee = referralProgress(state, 'supporter-referral-1', C);
  assert.deepEqual([referee.role, referee.referrer, referee.eligibleReferee], ['referee', A, true]);
  assert.equal(referralProgress(state, 'supporter-referral-1', B).eligibleReferee, false, 'one claim per referred creator');
  assert.equal(referralProgress(state, 'supporter-referral-1', D).role, 'none');
});

test('referral invites explain worker join rules before anyone signs', () => {
  const c = offer('supporter-referral');
  const state = { campaigns: [c], members: [{ campaignId: c.id, wallet: A, referrer: '' }, { campaignId: 'pinner-1', wallet: C, referrer: '' }],
    inviters: [{ wallet: D, referrer: B }] };
  const invite = { campaignId: c.id, referrer: A };
  assert.equal(referralInvite(state, invite, B, NOW).problem, '');
  assert.equal(referralInvite(state, invite, '', NOW).problem, '', 'disconnected visitors still see who invited them');
  assert.match(referralInvite(state, invite, A, NOW).problem, /own link/);
  assert.match(referralInvite(state, invite, C, NOW).problem, /new to Canopy/);
  assert.match(referralInvite(state, { campaignId: c.id, referrer: B }, D, NOW).problem, /has not joined/);
  assert.match(referralInvite({ ...state, members: [...state.members, { campaignId: c.id, wallet: B, referrer: '' }] },
    { campaignId: c.id, referrer: A }, D, NOW).problem, /different inviter/);
  assert.match(referralInvite(state, invite, B, Date.parse('2026-11-21T00:00:00Z')).problem, /joining is closed/);
  assert.match(referralInvite(state, { campaignId: 'missing', referrer: A }, B, NOW).problem, /not live/);
  assert.equal(referralInvite(state, null, B, NOW), null);
});

test('inviter card chips list the offer’s referrers with the link’s referrer first', () => {
  const c = offer('supporter-referral');
  const state = { campaigns: [c, offer('pinner')], members: [
    { campaignId: c.id, wallet: A, referrer: '', joinedAt: '2026-11-03T00:00:00Z' },
    { campaignId: c.id, wallet: B, referrer: '', joinedAt: '2026-11-04T00:00:00Z' },
    { campaignId: c.id, wallet: C, referrer: A, joinedAt: '2026-11-05T00:00:00Z' },
    { campaignId: 'pinner-1', wallet: D, referrer: '', joinedAt: '2026-11-01T00:00:00Z' },
  ] };
  assert.deepEqual(inviteChoices(state, { campaignId: c.id, referrer: B.toUpperCase().replace('0X', '0x') }, '', NOW), [B, A]);
  assert.deepEqual(inviteChoices(state, { campaignId: c.id, referrer: A }, A, NOW), [B], 'never the viewer');
  assert.deepEqual(inviteChoices(state, { campaignId: c.id, referrer: A }, A, NOW, { includeSelf: true }), [A, B], 'a referrer previews their own chip');
  assert.deepEqual(inviteChoices(state, { campaignId: c.id, referrer: C }, '', NOW), [C, A, B], 'a referee may share their own link');
  assert.deepEqual(inviteChoices(state, { campaignId: c.id, referrer: D }, '', NOW), [A, B], 'other offers’ members are not chips');
  assert.deepEqual(inviteChoices(state, { campaignId: c.id, referrer: A }, '', Date.parse('2026-11-21T00:00:00Z')), [], 'closed');
  assert.deepEqual(inviteChoices(state, { campaignId: 'pinner-1', referrer: D }, '', NOW), [], 'referral offers only');
  assert.deepEqual(inviteChoices(null, { campaignId: c.id, referrer: A }, '', NOW), []);
});

test('inviter card asks newcomers, shows referees their path and lets referrers preview it', () => {
  const c = offer('supporter-referral');
  const state = { campaigns: [c], members: [{ campaignId: c.id, wallet: A, referrer: '' }, { campaignId: c.id, wallet: B, referrer: A }],
    claims: [] };
  const invite = { campaignId: c.id, referrer: A };
  assert.deepEqual([D, '', B, A].map(viewer => inviterCardMode(state, invite, viewer)), ['ask', 'ask', 'path', 'preview']);
  assert.equal(inviterCardMode(state, { campaignId: c.id, referrer: D }, D), 'preview', 'opening your own link before joining');
  assert.equal(inviterCardMode(state, null, D), 'none');
  const states = (published, claim) => {
    const journey = inviteePath({ ...state, claims: claim ? [{ campaignId: c.id, wallet: A, subjectWallet: B, status: claim }] : [] },
      c.id, B, published);
    assert.equal(journey.referrer, A);
    return journey.steps.map(step => `${step.key}:${step.state}`).join(' ');
  };
  assert.equal(states(false), 'publish:current approve:todo mint:todo earn:todo');
  assert.equal(states(true), 'publish:done approve:waiting mint:current earn:todo');
  assert.equal(states(true, 'submitted'), 'publish:done approve:done mint:done earn:waiting');
  assert.equal(states(true, 'paid'), 'publish:done approve:done mint:done earn:done');
  assert.equal(states(true, 'rejected'), 'publish:done approve:waiting mint:current earn:todo', 'a rejected mint can be resubmitted');
});

test('inviter selection persists unless the offer cannot be used or it is a preview', () => {
  const ready = { state: {}, loading: false, closed: false, choices: 1, problem: '', walletAvailable: true };
  assert.equal(canCloseInviter(ready), false);
  assert.equal(canCloseInviter({ ...ready, loading: true, state: null }), false);
  for (const change of [{ preview: true }, { state: null }, { closed: true }, { choices: 0 },
    { problem: 'Already joined' }, { walletAvailable: false }]) {
    assert.equal(canCloseInviter({ ...ready, ...change }), true);
  }
});

test('inviter information reflects each offer’s reward and published terms', () => {
  const first = offer('supporter-referral', { asset: 'usdc', rewardUnits: '1250000', terms: 'First offer terms' });
  const second = offer('supporter-referral', { asset: 'eth', rewardUnits: '4000000000000000', terms: 'Different offer terms' });
  const lines = c => inviterInfoLines(c).join('\n');
  assert.match(lines(first), /1\.25 USDC/);
  assert.match(lines(first), /First offer terms/);
  assert.match(lines(second), /0\.004 ETH/);
  assert.match(lines(second), /Different offer terms/);
  assert.doesNotMatch(lines(second), /First offer terms|1\.25 USDC/);
  assert.doesNotMatch(lines(second), /Joining accepts/);
});

test('invite links survive the session and round-trip through the URL', () => {
  const link = referralLink('supporter-referral-1', A, 'https://thejollylama.github.io/DecentCanopy/?x=1#map');
  assert.equal(link, `https://thejollylama.github.io/DecentCanopy/?canopyReferral=supporter-referral-1&ref=${A}`);
  const storage = memory();
  assert.deepEqual(rememberInvite(storage, new URL(link).search), { campaignId: 'supporter-referral-1', referrer: A });
  assert.ok(storage.getItem(INVITE_KEY));
  assert.deepEqual(storedInvite(storage), { campaignId: 'supporter-referral-1', referrer: A });
  assert.equal(parseReferralParams('?canopyReferral=bad id'), null);
  storage.setItem(INVITE_KEY, '{broken');
  assert.equal(storedInvite(storage), null);
});

test('a pending referral resumes without overriding explicit campaign or mint links', () => {
  const invite = { campaignId: 'ref', referrer: A };
  assert.equal(landingInvite(null, invite, new URLSearchParams()), invite);
  assert.equal(landingInvite(null, invite, new URLSearchParams('canopyCampaign=other')), null);
  assert.equal(landingInvite(null, invite, new URLSearchParams('mintTxHash=abc')), null);
  assert.equal(landingInvite(invite, invite, new URLSearchParams('canopyCampaign=other')), invite);
  assert.equal(landingInvite(null, null, new URLSearchParams()), null);
});

test('ENS invite links resolve to the inviter wallet before anyone joins', async () => {
  const base = 'https://thejollylama.github.io/DecentCanopy/';
  assert.equal(referralLink('supporter-referral-1', A, base, 'TheJollyLaMa.eth'), `${base}?canopyReferral=supporter-referral-1&ref=thejollylama.eth`);
  assert.equal(referralLink('supporter-referral-1', A, base, 'not a name'), `${base}?canopyReferral=supporter-referral-1&ref=${A}`);
  assert.deepEqual(parseReferralParams('?canopyReferral=c1&ref=x.eth?y'), { campaignId: 'c1', referrer: '' });
  const storage = memory();
  const invite = rememberInvite(storage, '?canopyReferral=supporter-referral-1&ref=TheJollyLaMa.eth');
  assert.deepEqual(invite, { campaignId: 'supporter-referral-1', referrer: '', referrerName: 'thejollylama.eth' });
  assert.deepEqual(storedInvite(storage), invite, 'an unresolved name survives the session');
  const asked = [];
  const resolved = await resolveInvite(storage, invite, async name => { asked.push(name); return B.toUpperCase().replace('0X', '0x'); });
  assert.deepEqual(asked, ['thejollylama.eth']);
  assert.deepEqual(resolved, { campaignId: 'supporter-referral-1', referrer: B });
  assert.deepEqual(storedInvite(storage), resolved);
  const missing = await resolveInvite(memory(), invite, async () => { throw new Error('rpc down'); });
  assert.equal(missing, invite);
  const c = offer('supporter-referral');
  assert.match(referralInvite({ campaigns: [c], members: [] }, { ...missing, campaignId: c.id }, D, NOW).problem, /thejollylama\.eth · no wallet found/);
});

test('pinner progress shows signed day stats only to the signed viewer', () => {
  const c = offer('pinner');
  const stats = { campaignId: c.id, template: 'pinner', completedDays: 3, eligible: true, rank: 1 };
  const state = { campaigns: [c], members: [{ campaignId: c.id, wallet: A }], claims: [], viewerWallet: A, participantStats: [stats] };
  const mine = pinnerProgress(state, c, A, NOW);
  assert.deepEqual([mine.enrolled, mine.done, mine.need, mine.rank, mine.canClaim], [true, 3, 3, 1, true]);
  const other = pinnerProgress({ ...state, viewerWallet: B }, c, A, NOW);
  assert.deepEqual([other.enrolled, other.signed, other.stats, other.canClaim], [true, false, null, false]);
  const claimed = pinnerProgress({ ...state, claims: [{ id: 'p1', campaignId: c.id, wallet: A, status: 'submitted' }] }, c, A, NOW);
  assert.equal(claimed.canClaim, false);
  assert.equal(claimed.claim.id, 'p1');
});

test('claim evidence links the referred creator, mint and verified days', () => {
  assert.deepEqual(claimEvidence({ subjectWallet: B, qualification: { mintTxHash: TX, tokenId: '88' } }).map(l => [l.icon, l.text, l.href]), [
    ['🌱', `Referred ${B.slice(0, 6)}…${B.slice(-4)}`, `https://basescan.org/address/${B}`],
    ['✦', 'Supporter #88 mint', `https://basescan.org/tx/${TX}`],
  ]);
  assert.deepEqual(claimEvidence({ qualification: { days: ['a', 'b'], completedAt: '2026-11-08T05:00:00Z' } }).map(l => l.text),
    ['2 verified days · done 2026-11-08']);
  assert.deepEqual(claimEvidence({ qualification: { mintTxHash: 'nope' } }), []);
});

test('payment references are unique per campaign, referrer and referred creator', () => {
  assert.equal(claimPaymentReference({ campaignId: 'supporter-referral-1', wallet: A.toUpperCase().replace('0X', '0x'), subjectWallet: B }),
    `decentcanopy:promotions:v1:8453:supporter-referral-1:${A}:${B}`);
  assert.equal(claimPaymentReference({ campaignId: 'pinner-1', wallet: A }), `decentcanopy:promotions:v1:8453:pinner-1:${A}`);
  assert.throws(() => claimPaymentReference({ campaignId: 'pinner-1', wallet: 'nope' }), /Invalid/);
});

test('signed Canopy campaigns become iconned DCal entries with award progress', () => {
  const entries = canopyCampaignEntries([
    offer('pinner', { remainingAwards: 1 }), offer('supporter-referral', { status: 'draft', id: 'ref-draft' }),
    offer('pinner', { id: 'gone', status: 'archived' }), { ...offer('pinner', { id: 'fp' }), template: 'first-project' },
  ]);
  assert.deepEqual(entries.map(e => [e.id, e.icon, e.status, e.campaignId]), [
    ['worker:pinner-1', '📌', 'published', 'pinner-1'], ['worker:ref-draft', '🤝', 'draft', 'ref-draft']]);
  assert.equal(entries[0].progress.label, '1 of 2 awards reserved · 1 left');
  assert.match(entries[0].details[0], /^📌 Pin Canopy data 3 full days → Ξ0\.00003 · first 2/);
  assert.match(canopyCampaignEntries([offer('pinner', { qualifyingDays: 1 })])[0].details[0], /data 1 full day → /);
});
