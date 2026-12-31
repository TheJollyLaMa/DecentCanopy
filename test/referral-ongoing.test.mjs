import test from 'node:test';
import assert from 'node:assert/strict';
import { canRefer, expansionCoverage, ongoingDates, splitReferralPayload } from '../scripts/canopy-referral-plan.mjs';
import { canopyCampaignEntries } from '../scripts/canopy-campaign-rules.mjs';
import { referralInvite, referralProgress } from '../scripts/canopy-campaigns.mjs';
import { inviteChoices } from '../scripts/canopy-inviter-card.mjs';
import { mountReferralOngoing, ongoingNeed, stewardCard, waitingList, waitingNewcomers } from '../scripts/referral-ongoing.mjs';
import { askPair, samePersonSignals } from '../scripts/same-person.mjs';
import { mountApprovalQueue } from '../scripts/project-approval-queue.mjs';

const owner = '0x807061df657a7697c04045da7d16d941861caabc', jose = '0xe4fa0660aa101c000afd65fec97aa7ec7a544533';
const bert = '0x476e2651bf97de8a26e4a05a9c8e00a6efa1390c', coi = '0x' + 'c0'.repeat(20), stranger = '0x' + '5a'.repeat(20);
const DAY = 86400000, NOW = Date.parse('2026-12-29T12:00:00Z'), ETH = '10000000000000000', HALF = '5000000000000000';
const features = { supporterReferralSplit: 'canopy-supporter-referral-v2' };
const index = { creators: [{ record: { wallet: bert } }, { record: { wallet: jose } }] };
// The live "Bring a Canopy creator" offer once it is ongoing: José curated, 0.01 + 0.005 ETH, a #79 each.
const wide = (over = {}, extra = {}) => ({ id: 'ongoing', status: 'published', paidUnits: '0', creatorPaidUnits: '0', remainingAwards: 1,
  ...splitReferralPayload({ title: 'Bring a Canopy creator', rewardUnits: ETH, creatorRewardUnits: HALF, maxAwards: 1,
    startsAt: '2026-12-28T16:45:00Z', endsAt: '2027-01-04T16:45:00Z', claimDeadline: '2027-01-11T16:45:00Z',
    curatedReferrers: [jose], referrerGift: true, canopyReferrers: true, ...over }), ...extra });

test('on an ongoing offer everyone on the Canopy refers through their own link without signing up', () => {
  const c = wide(), state = { features, campaigns: [c], claims: [],
    members: [{ campaignId: c.id, wallet: owner, referrer: '', enrollment: 'canopy-referrer' }] };
  assert.deepEqual([jose, bert, coi].map(w => canRefer(c, w, { index })), [true, true, false]);
  assert.equal(canRefer(c, owner, { members: state.members }), true, 'enrolled by the worker');
  assert.equal(canRefer(c, bert, { index: { creators: [...index.creators, { record: { wallet: bert.toUpperCase().replace('0X', '0x') } }] } }), false,
    'like the worker: exactly one published profile');
  assert.equal(canRefer(wide({ canopyReferrers: false }), bert, { index }), false, 'a curated offer stays curated');
  assert.equal(referralInvite(state, { campaignId: c.id, referrer: bert }, coi, NOW, index).problem, '', 'no "has not joined" for a creator');
  assert.match(referralInvite(state, { campaignId: c.id, referrer: stranger }, coi, NOW, index).problem, /isn’t on the Canopy yet/);
  assert.equal(referralInvite(state, { campaignId: c.id, referrer: stranger }, coi, NOW).problem, '', 'the worker decides until the index loads');
  assert.deepEqual(inviteChoices(state, { campaignId: c.id, referrer: bert }, coi, NOW), [bert, jose, owner]);
  assert.deepEqual(inviteChoices(state, { campaignId: c.id, referrer: bert }, bert, NOW), [jose, owner], 'never the viewer');
});

test('growing an ongoing offer funds this offer’s unpaid ETH and #79 copies, and a renewal keeps the claim gap', () => {
  const c = wide();
  assert.deepEqual(expansionCoverage(c, 1, { campaigns: [c], balanceUnits: 15000000000000000n, walletCopies: 2n }),
    { missingEth: 15000000000000000n, missingCopies: 2n, covered: false });
  const settled = { ...c, paidUnits: ETH, creatorPaidUnits: HALF,
    supporterToken: { deliveries: [1, 2].map(() => ({ status: 'delivered', tokenKey: `${c.supporterRewards[0].contract.toLowerCase()}:79` })) } };
  assert.deepEqual(expansionCoverage(settled, 1, { campaigns: [settled], balanceUnits: 0n, walletCopies: 2n }),
    { missingEth: 15000000000000000n, missingCopies: 0n, covered: false }, 'paid and delivered rewards are not reserved again');
  const dates = ongoingDates(c, Date.parse('2026-12-29T12:07:00Z'));
  assert.equal(dates.endsAt, '2027-12-29T12:15:00.000Z');
  assert.equal(Date.parse(dates.claimDeadline) - Date.parse(dates.endsAt), 7 * DAY);
  assert.deepEqual(ongoingDates(c, Date.parse('2025-01-01T00:00:00Z')), { endsAt: c.endsAt, claimDeadline: c.claimDeadline }, 'never shortens');
});

test('the steward is alerted to keep a slot free for the next newcomer and to renew, and the calendar marks it ongoing', () => {
  const c = wide(), state = { campaigns: [c], members: [{ campaignId: c.id, wallet: bert, referrer: jose },
    { campaignId: c.id, wallet: owner, referrer: '', enrollment: 'canopy-referrer' }], claims: [] };
  assert.deepEqual(waitingNewcomers(state, c).map(m => m.wallet), [bert]);
  assert.deepEqual(ongoingNeed(state, c, NOW), { waiting: 1, remaining: 1, addSlots: 1, renew: true, ethUnits: 15000000000000000n, copies: 2 });
  assert.match(stewardCard(c, ongoingNeed(state, c, NOW)), /⚸ Add 1 slot · 0\.015 ETH · ♾ Renew a year/);
  state.claims.push({ campaignId: c.id, wallet: jose, subjectWallet: bert, status: 'submitted' });
  assert.deepEqual(ongoingNeed(state, { ...c, remainingAwards: 0 }, NOW), { waiting: 0, remaining: 0, addSlots: 1, renew: true,
    ethUnits: 15000000000000000n, copies: 2 });
  const far = wide({ endsAt: '2027-12-29T16:45:00Z', claimDeadline: '2028-01-05T16:45:00Z' });
  assert.equal(ongoingNeed(state, far, NOW), null, 'a free slot and a year left need nothing');
  assert.equal(ongoingNeed(state, wide({ canopyReferrers: false }, { remainingAwards: 0 }), NOW), null, 'curated offers are not ongoing');
  const [entry] = canopyCampaignEntries([far]);
  assert.equal(entry.title, 'Bring a Canopy creator · ♾ ongoing');
  assert.match(entry.details[0], /^♾ Ongoing · anyone on the Canopy refers/);
  assert.equal(canopyCampaignEntries([wide({ canopyReferrers: false })])[0].title, 'Bring a Canopy creator · signed offer');
});

test('🔗 same-person signals: ✅ confirmed first, ❓ hints for the steward, and a newcomer counted with a first join waits for nothing', () => {
  const gus = '0x' + 'a1'.repeat(20), coiB = '0x' + 'b2'.repeat(20), other = '0x' + 'd4'.repeat(20);
  const c = wide({}, { remainingAwards: 1 });
  const rec = (wallet, over = {}) => ({ record: { wallet, name: '', ...over } });
  const kinds = (state, idx, w) => samePersonSignals(state, idx, w).map(r => [r.kind, r.confirmed, r.wallet || '']);
  // The real case: two waiting newcomers in one offer with one slot; the later one said "not me" on a shared browser.
  const state = { features, campaigns: [c], claims: [], profileLinks: {}, members: [
    { campaignId: c.id, wallet: gus, referrer: bert, joinedAt: '2026-12-29T10:00:00Z' },
    { campaignId: c.id, wallet: coiB, referrer: jose, joinedAt: '2026-12-31T10:00:00Z', sharedBrowser: true, invitedAs: 'Gustavito' }] };
  const idx = { creators: [rec(gus, { name: 'Gustavito', website: 'https://regengoodroots.org' }), rec(coiB, { name: 'Coi', website: 'https://www.growecosystems.com/' })] };
  assert.deepEqual(kinds(state, idx, coiB), [['shared-browser', false, ''], ['invited-as', false, ''], ['slots', false, '']]);
  assert.equal(samePersonSignals(state, idx, coiB).at(-1).text, '2 newcomers wait for 1 slot');
  assert.deepEqual(askPair(state, idx, gus, c.id), { campaignId: c.id, wallet: coiB, other: gus }, 'the later join is asked about the first');
  const html = waitingList(state, idx, c, { person: w => `<b>${w.slice(0, 6)}</b>` });
  assert.equal(html.match(/data-same-ask=/g).length, 1, 'one Ask button, on the later join');
  assert.match(html, /data-same-ask="ongoing\|0xb2b2b2b2[0-9a-f]{32}\|0xa1a1a1a1/);
  assert.match(html, /❓[\s\S]*🖥[\s\S]*shared browser[\s\S]*data-cc-tip=/);
  assert.deepEqual(kinds({ ...state, members: [state.members[0], { ...state.members[1], invitedAs: ' coi ' }] }, idx, coiB).map(k => k[0]),
    ['shared-browser', 'slots'], 'a name that matches the creator is no hint');

  // Shared site, avatar and ENS with another creator; a shared platform host alone is not a hint.
  const look = { creators: [rec(gus, { website: 'https://growecosystems.com/about', avatar: 'https://gw.io/ipfs/QmAvatar', projects: [{ ens: 'groweco.eth' }] }),
    rec(coiB, { website: 'https://github.com/coi', avatar: 'ipfs://QmAvatar', projects: [{ website: 'https://growecosystems.com', ens: 'GROWECO.eth' }] }),
    rec(other, { website: 'https://github.com/someone-else' })] };
  assert.deepEqual(kinds({ ...state, members: [] }, look, coiB), [['website', false, gus], ['avatar', false, gus], ['ens', false, gus]]);
  const alone = { ...state, members: [state.members[1]] };
  assert.equal(askPair(alone, look, coiB, c.id), null, 'the worker only links members of one offer');
  assert.deepEqual(askPair({ ...alone, members: [...alone.members, { campaignId: c.id, wallet: gus, referrer: '', enrollment: 'canopy-referrer' }] }, look, coiB, c.id),
    { campaignId: c.id, wallet: coiB, other: gus }, 'a hint about another member of the offer');

  // ✅ confirmed: a profile link, a "not me" answer, and "that's me" (which also leaves the waiting list and the slot count).
  const linked = { ...state, profileLinks: { [coiB]: { recordWallet: gus, currentWallet: coiB } } };
  assert.deepEqual(kinds(linked, look, coiB).slice(0, 1), [['linked', true, gus]]);
  assert.ok(!kinds(linked, look, coiB).some(k => ['website', 'avatar', 'ens'].includes(k[0])), 'confirmed, so no hints about the same wallet');
  const asked = { ...state, members: [state.members[0], { ...state.members[1], sameAsk: { wallet: gus, at: '2027-01-01T00:00:00Z' } }] };
  assert.ok(kinds(asked, idx, coiB).some(k => k[0] === 'asked' && !k[1] && k[2] === gus));
  assert.equal(askPair(asked, idx, gus, c.id), null, 'asked once');
  const no = { ...asked, members: [state.members[0], { ...asked.members[1], sameAnswer: { wallet: gus, answer: 'no', at: '2027-01-02T00:00:00Z' } }] };
  assert.deepEqual(kinds(no, idx, coiB)[0], ['said-not', true, gus]);
  assert.ok(!kinds(no, idx, coiB).some(k => k[0] === 'asked'), 'answered');
  const counted = { ...state, members: [state.members[0], { ...state.members[1], sameAs: { wallet: gus, at: '2027-01-02T00:00:00Z' } }] };
  assert.deepEqual(kinds(counted, idx, coiB), [['same-as', true, gus], ['shared-browser', false, ''], ['invited-as', false, '']]);
  assert.deepEqual(waitingNewcomers(counted, c).map(m => m.wallet), [gus]);
  assert.equal(ongoingNeed(counted, c, NOW)?.waiting, 1);
  assert.match(waitingList(counted, idx, c, { person: w => w.slice(0, 6) }), /is-counted[\s\S]*✅ counted with 0xa1a1/);
});

// A stand-in page with the worker, wallet and fund: enough to run the For You cards and the steward's one press.
function page({ balanceUnits, walletCopies }) {
  const now = Date.now(), at = ms => new Date(Math.floor(ms / 60000) * 60000).toISOString();
  const span = { startsAt: at(now - DAY), endsAt: at(now + 6 * DAY), claimDeadline: at(now + 13 * DAY) };
  const state = { campaigns: [wide(span)], members: [{ campaignId: 'ongoing', wallet: bert, referrer: jose }], claims: [] };
  const calls = [], notes = [], clicks = [], host = { kids: [], append(node) { this.kids.push(node); },
    querySelector(selector) { return this.kids.find(k => k.className.split(' ').includes(selector.split('.').pop())) || null; } };
  const doc = { addEventListener: (type, fn) => clicks.push(fn), getElementById: () => host,
    createElement: () => ({ setAttribute() {}, className: '', textContent: '', hidden: false }) };
  const win = { DecentForYouItems: new Map(), decentCanopyWallet: { address: owner, chainId: 8453 }, localStorage: {},
    location: { href: 'https://thejollylama.github.io/DecentCanopy/?x=1' }, addEventListener() {},
    dispatchEvent: event => event.type === 'decentcanopy:funds-changed' && calls.push('funds-changed'),
    CustomEvent: class { constructor(type) { this.type = type; } } };
  const root = { innerHTML: '', querySelectorAll: () => [] }, w = { ethers: {}, signer: {}, check: async () => calls.push('check') };
  const api = { state: () => state, owner: () => owner, wallet: async () => w, refresh: async () => calls.push('refresh'),
    command: async command => {
      calls.push(command);
      const c = state.campaigns[0];
      state.campaigns = [wide({ ...span, maxAwards: c.maxAwards + command.addSlots, ...command.endsAt && { endsAt: command.endsAt, claimDeadline: command.claimDeadline } },
        { remainingAwards: c.remainingAwards + command.addSlots })];
    } };
  const mounted = mountReferralOngoing({ win, doc, root, api, person: x => `<b>${x.slice(0, 6)}</b>`, progress: referralProgress,
    creators: async () => index, notice: text => notes.push(text), run: work => work().catch(error => notes.push(error.message)),
    stock: async () => ({ balanceUnits, walletCopies }), deposit: async ({ slug, amountUnits }) => calls.push(`deposit ${amountUnits} to ${slug}`) });
  const items = source => win.DecentForYouItems.get(source) || [];
  const as = async wallet => { win.decentCanopyWallet = { address: wallet, chainId: 8453 }; mounted.render(); await new Promise(r => setTimeout(r, 0)); };
  const press = async () => {
    await clicks[0]({ target: { closest: () => ({ disabled: false, dataset: { referralOngoing: 'ongoing' }, hasAttribute: () => false }) } });
    await new Promise(r => setTimeout(r, 5));
  };
  return { state, calls, notes, root, host, items, as, press, doc, win };
}

test('✨ For You gives each Canopy creator their own link, and the steward one press that tops up only what is missing', async () => {
  const p = page({ balanceUnits: 15000000000000000n, walletCopies: 4n });
  await p.as(owner);
  assert.match(p.root.innerHTML, /⚸ Add 1 slot · 0\.015 ETH · ♾ Renew a year/);
  assert.equal(p.host.kids[0].textContent, '♾1');
  assert.deepEqual(p.items('referral-ongoing').map(i => [i.wallet, i.ping]), [[owner, '♾ Referral slots are running out ✨']]);
  assert.equal(p.items('referral-link').length, 0, 'the steward is not on this test Canopy');
  await p.as(bert);
  assert.equal(p.items('referral-ongoing').length, 0);
  const [link] = p.items('referral-link');
  assert.match(link.html, /canopyReferral=ongoing&amp;ref=0x476e2651/);
  assert.match(link.link, /canopyReferral=ongoing&ref=0x476e2651/, '🔳 QR codes reuse this link for "add my referral"');
  assert.equal(link.ping, '🔗 Your own referral link is ready ✨', 'a referee refers once their profile is published');
  await p.as(jose);
  assert.match(p.items('referral-link')[0].html, /🤝 1 referred[\s\S]*<b>0x476e<\/b><small>🌱 joined/);
  assert.equal(p.items('referral-link')[0].ping, '🤝 A creator joined through your link ✨');
  await p.as(stranger);
  assert.deepEqual([p.items('referral-ongoing').length, p.items('referral-link').length], [0, 0]);

  await p.as(owner);
  await p.press();
  const [deposit, check, funds, refresh, command] = p.calls;
  assert.deepEqual([deposit, check, funds, refresh], ['deposit 15000000000000000 to dcanopy-referral', 'check', 'funds-changed', 'refresh']);
  assert.deepEqual(Object.keys(command), ['action', 'campaignId', 'addSlots', 'endsAt', 'claimDeadline']);
  assert.equal(command.addSlots, 1);
  assert.ok(Date.parse(command.endsAt) > Date.now() + 364 * DAY, 'renewed for a year');
  assert.match(p.notes.at(-1), /^✅ Bring a Canopy creator · 🎯 2 slots open · ♾ until/);
  assert.equal(p.root.innerHTML, '', 'the alert clears once a slot is free again');
  assert.equal(p.host.kids[0].hidden, true);
});

test('a steward short of #79 copies is told before any deposit or signature', async () => {
  const p = page({ balanceUnits: 30000000000000000n, walletCopies: 2n });
  await p.as(owner);
  await p.press();
  assert.deepEqual(p.calls, []);
  assert.match(p.notes.at(-1), /needs 2 more DecentCanopy #79/);
});

test('an empty ⚸ approval queue leaves the ♾ badge on the admin tree alone', async () => {
  const p = page({ balanceUnits: 0n, walletCopies: 0n });
  await p.as(owner);
  mountApprovalQueue({ doc: p.doc, win: p.win, viewer: () => owner, steward: () => owner, fetchIndex: async () => index }).render();
  assert.deepEqual(p.host.kids.map(k => [k.className, k.textContent, k.hidden]), [['approval-badge referral-ongoing-badge', '♾1', false]]);
});
