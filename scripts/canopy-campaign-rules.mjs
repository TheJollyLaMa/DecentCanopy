// Canopy pinner and Supporter referral campaigns: editor values, worker payloads, fund math and links.
// Adapted from TheJollyLaMa/DecentBusking js/pinner-campaign-editor.mjs at commit 0963fb7 (Apache-2.0; see
// scripts/vendor/busking/NOTICE). Payloads must match the shared promotions worker's save validators.
import { CANOPY_APPLICATION, CANOPY_PINNER_FUND, CANOPY_REFERRAL_FUND, CANOPY_REFERRAL_VERSION, PINNER_CAMPAIGN_VERSION,
  CAMPAIGN_ASSETS, pinnerCampaignAmounts, campaignRewardAmounts, pinnerCampaignFullDays, pinnerDefaultQualifyingDays,
  pinnerCampaignTerms, supporterReferralTerms, formatAssetUnits } from './vendor/busking/campaign-rules.mjs';
import { canopyWide, isSplitReferral, referralPrizes, creatorEthRemaining } from './canopy-referral-plan.mjs';

export { CAMPAIGN_ASSETS, formatAssetUnits };
const DAY = 86400000;
export const GIFT_ORDER = Object.freeze(['eth', 'usdc', 'ommm']);
// Test-sized defaults: 0.00003 ETH, 5¢ USDC, 1 Ommm per award.
export const DEFAULT_REWARD_UNITS = Object.freeze({ eth: '30000000000000', usdc: '50000', ommm: '1000000000000000000' });
export const RESERVING_STATUSES = Object.freeze(['published', 'paused', 'closed']);
export const CANOPY_CAMPAIGN_KINDS = Object.freeze({
  pinner: Object.freeze({ template: 'pinner', icon: '📌', fund: CANOPY_PINNER_FUND, version: PINNER_CAMPAIGN_VERSION,
    feature: 'canopyPinnerCampaign', title: 'Canopy Pinner Campaign', preset: 'canopy-pinners', awardLimit: 1000,
    criteria: 'Keep an admin-approved IPFS node pinning the DecentCanopy data catalogue. Finish the required full New York days, each with 20+ independent checks and 90% passing.' }),
  'supporter-referral': Object.freeze({ template: 'supporter-referral', icon: '🤝', fund: CANOPY_REFERRAL_FUND, version: CANOPY_REFERRAL_VERSION,
    feature: 'supporterReferral', title: 'Supporter Referral', preset: 'supporter-referral', awardLimit: 10000,
    criteria: 'Share your Canopy referral link. Each new creator who joins through it and mints their own approved Supporter series inside the offer window earns you one fixed reward after steward review.' }),
});

export function canopyCampaignKind(template) {
  const kind = CANOPY_CAMPAIGN_KINDS[template];
  if (!kind) throw new Error('Choose a Canopy pinner or Supporter referral campaign');
  return kind;
}
// A signed worker campaign that this module owns (First Project campaigns stay with first-project-campaigns.mjs).
export function isCanopyCampaign(campaign) {
  const kind = CANOPY_CAMPAIGN_KINDS[campaign?.template];
  return isSplitReferral(campaign) || !!kind && campaign.application === CANOPY_APPLICATION && campaign.qualificationVersion === kind.version && campaign.fund === kind.fund;
}
const fullDays = (startsAt, endsAt) => { try { return pinnerCampaignFullDays(startsAt, endsAt); } catch { return 0; } };

export function campaignEditorValues({ template, campaign = null, startsAt, now = Date.now() } = {}) {
  const kind = canopyCampaignKind(campaign?.template || template);
  const base = campaign || {};
  const rounded = Math.ceil(now / 900000) * 900000;
  const requested = Date.parse(startsAt || '');
  const start = campaign ? campaign.startsAt : new Date(Math.max(Number.isFinite(requested) ? requested : rounded, rounded)).toISOString();
  const end = campaign ? campaign.endsAt : new Date(Date.parse(start) + 7 * DAY).toISOString();
  const grace = campaign ? Math.max(0, Date.parse(campaign.claimDeadline) - Date.parse(campaign.endsAt)) : 7 * DAY;
  const asset = base.asset === 'usdc' ? 'usdc' : 'eth';
  const same = base.qualificationVersion === kind.version;
  const saved = Number(base.qualifyingDays);
  const keepDays = kind.template === 'pinner' && Number.isSafeInteger(saved) && saved >= 1 && saved <= fullDays(start, end);
  const suggested = pinnerDefaultQualifyingDays(start, end);
  return {
    template: kind.template,
    id: campaign?.status === 'draft' ? campaign.id : '',
    title: base.title || kind.title,
    startsAt: start, endsAt: end,
    claimDeadline: campaign?.claimDeadline || new Date(Date.parse(end) + grace).toISOString(),
    claimGraceMs: grace,
    qualifyingDays: keepDays ? saved : suggested,
    daysTouched: keepDays && saved !== suggested,
    maxAwards: Number(base.maxAwards) || 1,
    asset,
    rewardUnits: same && base.rewardUnits ? String(base.rewardUnits) : DEFAULT_REWARD_UNITS[asset],
    extras: same ? Object.fromEntries((base.extraRewards || []).map(x => [x.asset, String(x.rewardUnits)])) : {},
    supporter: base.supporterRewards?.[0] ? { ...base.supporterRewards[0] } : null,
  };
}

export function canopyCampaignPayload(values) {
  const kind = canopyCampaignKind(values.template);
  for (const date of [values.startsAt, values.endsAt, values.claimDeadline]) {
    if (!Number.isFinite(Date.parse(date)) || !String(date).endsWith('Z')) throw new Error('Use explicit UTC campaign times');
  }
  if (!(Date.parse(values.startsAt) < Date.parse(values.endsAt))) throw new Error('End must be after start');
  if (Date.parse(values.claimDeadline) < Date.parse(values.endsAt)) throw new Error('Claims must close on or after the end');
  const pinner = kind.template === 'pinner';
  if (pinner) {
    const full = fullDays(values.startsAt, values.endsAt);
    if (!full) throw new Error('The timebox needs at least one full New York day');
    if (!Number.isSafeInteger(values.qualifyingDays) || values.qualifyingDays < 1 || values.qualifyingDays > full) {
      throw new Error(`Required days must be 1–${full} for this timebox`);
    }
  }
  const amountsFor = pinner ? pinnerCampaignAmounts : campaignRewardAmounts;
  const asset = values.asset === 'usdc' ? 'usdc' : 'eth';
  const amounts = amountsFor(values.rewardUnits, values.maxAwards, asset);
  const extraRewards = Object.entries(values.extras || {}).filter(([id]) => id !== asset && GIFT_ORDER.includes(id))
    .sort(([a], [b]) => GIFT_ORDER.indexOf(a) - GIFT_ORDER.indexOf(b))
    .map(([id, rewardUnits]) => ({ asset: id, ...amountsFor(rewardUnits, values.maxAwards, id) }));
  if (extraRewards.length > 2) throw new Error('Choose at most two extra bonus assets');
  const supporter = values.supporter;
  if (supporter && (!/^0x[0-9a-f]{40}$/i.test(supporter.contract || '') || !/^(?:0|[1-9]\d{0,77})$/.test(String(supporter.tokenId)))) {
    throw new Error('Choose a valid Base ERC-1155 Supporter token');
  }
  const campaign = { application: CANOPY_APPLICATION, template: kind.template,
    title: String(values.title || '').trim().slice(0, 100) || kind.title, criteria: kind.criteria,
    ...amounts, maxAwards: values.maxAwards, fund: kind.fund, asset, qualificationVersion: kind.version,
    ...(pinner ? { qualifyingDays: values.qualifyingDays } : {}),
    extraRewards,
    ...(supporter && { giftEscrow: true }),
    supporterRewards: supporter ? [{ chainId: 8453, contract: supporter.contract.toLowerCase(), tokenId: String(supporter.tokenId), quantity: 1 }] : [],
    curatedReferrers: [], startsAt: values.startsAt, endsAt: values.endsAt, claimDeadline: values.claimDeadline };
  return { ...campaign, terms: pinner ? pinnerCampaignTerms(campaign) : supporterReferralTerms(campaign) };
}

// Every asset a campaign pays per award, primary first.
export function campaignGifts(values) {
  const asset = values.asset === 'usdc' ? 'usdc' : 'eth';
  return GIFT_ORDER.filter(id => id === asset || values.extras?.[id] !== undefined)
    .map(id => ({ id, rewardUnits: id === asset ? values.rewardUnits : values.extras[id] }));
}
export function campaignBudget(values, id) {
  const gift = campaignGifts(values).find(g => g.id === id);
  if (!gift) return 0n;
  const amountsFor = values.template === 'pinner' ? pinnerCampaignAmounts : campaignRewardAmounts;
  try { return BigInt(amountsFor(gift.rewardUnits, values.maxAwards, id).budgetUnits); } catch { return 0n; }
}

// Free fund balance for one asset after other live campaigns' unpaid budgets and extra bonuses in the same fund.
export function fundAvailability({ fund, balanceUnits, campaigns = [], campaignId = '', asset = 'eth', needUnits = 0n }) {
  const others = campaigns.filter(c => c.fund === fund && c.id !== campaignId && RESERVING_STATUSES.includes(c.status))
    .reduce((sum, c) => {
      const primary = (c.asset || 'usdc') === asset ? BigInt(c.budgetUnits || 0) - BigInt(c.paidUnits || 0) : 0n;
      const extra = (c.extraRewards || []).find(x => x.asset === asset);
      const paid = (c.bonusAwards || []).filter(a => a.asset === asset && a.status === 'paid').reduce((n, a) => n + BigInt(a.amountUnits), 0n);
      return sum + (primary > 0n ? primary : 0n) + (extra ? BigInt(extra.budgetUnits) - paid : 0n) +
        (asset === 'eth' && isSplitReferral(c) ? creatorEthRemaining(c) : 0n);
    }, 0n);
  const balance = BigInt(balanceUnits || 0);
  const free = balance > others ? balance - others : 0n;
  const need = BigInt(needUnits);
  return { balance, others, free, shortfall: need > free ? need - free : 0n };
}

// The worker must advertise the campaign version and accept every chosen asset.
export function workerReady(features, values) {
  const kind = canopyCampaignKind(values.template);
  if (features?.[kind.feature] !== kind.version) return false;
  const extras = campaignGifts(values).filter(g => g.id !== values.asset).map(g => g.id);
  if (kind.template === 'pinner') {
    return (values.asset === 'eth' || features.pinnerCampaignAssets?.includes(values.asset)) &&
      extras.every(id => features.pinnerExtraRewards?.includes(id));
  }
  return extras.every(id => features.campaignExtraRewards?.includes(id)) &&
    (!values.supporter || features.campaignSupporterRewards === true);
}

// One progressive action: fund any shortfall and activate, or sign and activate.
export function campaignNextStep({ valid = true, ready = true, fund = null, shortfallText = '' } = {}) {
  if (!valid || !ready) return { step: 'blocked', label: '▶ Activate' };
  if (!fund) return { step: 'blocked', label: '⏳ Checking fund…' };
  if (fund.error) return { step: 'blocked', label: '▶ Activate' };
  if (!fund.exists || !fund.active) return { step: 'missing', label: '⚸ Fund unavailable' };
  if (shortfallText) return { step: 'fund', label: `▶ Fund ${shortfallText} & Activate` };
  return { step: 'activate', label: '▶ Sign & Activate' };
}

const WALLET = /^0x[0-9a-f]{40}$/i;
const CAMPAIGN_ID = /^[a-zA-Z0-9-]{1,80}$/;
// Lowercase .eth names (emoji labels allowed); the browser normalizes and resolves them on Ethereum mainnet.
const ENS_NAME = /^(?:[^\s./?#&=%-][^\s./?#&=%]*\.)+eth$/u;
export const isEnsName = name => typeof name === 'string' && name.length <= 255 && ENS_NAME.test(name);
/** Shares `ref=<name>.eth` when the referrer has a primary ENS name, otherwise their wallet. */
export function referralLink(campaignId, wallet, base, ensName = '') {
  if (!CAMPAIGN_ID.test(campaignId || '') || !WALLET.test(wallet || '')) throw new Error('Join the referral campaign first');
  const url = new URL(base);
  url.search = '';
  url.hash = '';
  url.searchParams.set('canopyReferral', campaignId);
  const name = String(ensName || '').toLowerCase();
  url.searchParams.set('ref', isEnsName(name) ? name : wallet.toLowerCase());
  return url.href;
}
/** The newcomer a referrer named for an invite (`for=`): one line, at most 60 characters, no control characters or `<>`. */
export function inviteName(value) {
  const name = String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f<>]/g, ' ').replace(/\s+/g, ' ').trim();
  return name.slice(0, 60).replace(/[\ud800-\udbff]$/, '').trim();
}
/** Adds `&for=<name>` to a referral link; an empty name leaves the link as it is. */
export function namedInvite(link, name) {
  const who = inviteName(name), url = new URL(link);
  if (url.searchParams.has('for')) url.searchParams.delete('for');
  const search = url.search.replace(/^\?/, '');
  if (who) url.search = `${search ? `${search}&` : ''}for=${encodeURIComponent(who)}`;
  return url.href;
}
/** `referrer` is a wallet; an ENS `ref` arrives as `referrerName` and still needs resolving. A named invite adds `invitedAs`. */
export function parseReferralParams(search) {
  const params = new URLSearchParams(search);
  const campaignId = params.get('canopyReferral') || '', ref = (params.get('ref') || '').trim().toLowerCase();
  if (!CAMPAIGN_ID.test(campaignId)) return null;
  const invitedAs = inviteName(params.get('for')), named = invitedAs ? { invitedAs } : {};
  if (WALLET.test(ref)) return { campaignId, referrer: ref, ...named };
  return isEnsName(ref) ? { campaignId, referrer: '', referrerName: ref, ...named } : { campaignId, referrer: '', ...named };
}

// Worker payment references: once per campaign, referrer and referred creator.
export function claimPaymentReference(claim) {
  if (!CAMPAIGN_ID.test(claim?.campaignId || '') || !WALLET.test(claim?.wallet || '')) throw new Error('Invalid campaign claim');
  if (claim.subjectWallet && !WALLET.test(claim.subjectWallet)) throw new Error('Invalid referred wallet');
  return `decentcanopy:promotions:v1:8453:${claim.campaignId}:${claim.wallet.toLowerCase()}` +
    `${claim.subjectWallet ? `:${claim.subjectWallet.toLowerCase()}` : ''}`;
}

export function campaignMoney(units, assetId) {
  const asset = CAMPAIGN_ASSETS[assetId];
  if (!asset || !/^\d{1,78}$/.test(String(units ?? ''))) return '—';
  return formatAssetUnits(units, asset);
}

// Signed worker campaigns as read-only DCal entries with their icon, detail lines and award progress.
export function buskingCampaignEntries(campaigns = []) {
  const statuses = { draft: 'draft', published: 'published', paused: 'tentative', closed: 'published' };
  return campaigns.filter(c => (!c.application || c.application === 'decentbusking') && statuses[c.status] &&
    c.id && c.title && Date.parse(c.startsAt) < Date.parse(c.endsAt)).map(c => {
    const url = new URL('https://thejollylama.github.io/DecentBusking/');
    url.searchParams.set(c.template === 'pinner' ? 'pinning' : 'promotion', c.template === 'pinner' ? '1' : c.id);
    return { id: `busking:${c.id}`, campaignId: c.id, kind: 'campaign', template: c.template,
      icon: c.template === 'pinner' ? '📌' : '🎸', source: 'busking',
      title: `${c.title} · DecentBusking`, status: statuses[c.status], workerStatus: c.status,
      startUtc: c.startsAt, endUtc: c.endsAt, claimDeadlineUtc: c.claimDeadline, link: url.href,
      details: ['DecentBusking campaign · participation, rewards and payments stay in DecentBusking.'] };
  });
}

export function canopyCampaignEntries(campaigns = []) {
  const map = { draft: 'draft', published: 'published', paused: 'tentative', closed: 'published' };
  return campaigns.filter(c => isCanopyCampaign(c) && map[c.status] &&
    Date.parse(c.startsAt) < Date.parse(c.endsAt)).map(c => {
    const kind = CANOPY_CAMPAIGN_KINDS[c.template];
    const max = Number(c.maxAwards) || 0;
    const remaining = Number.isInteger(c.remainingAwards) ? c.remainingAwards : null;
    const gifts = [campaignMoney(c.rewardUnits, c.asset), ...(c.extraRewards || []).map(x => campaignMoney(x.rewardUnits, x.asset)),
      ...(c.supporterRewards || []).map(t => `✦ Supporter #${t.tokenId}`)].join(' + ');
    const details = kind.template === 'pinner'
      ? [`📌 Pin Canopy data ${c.qualifyingDays} full day${Number(c.qualifyingDays) === 1 ? '' : 's'} → ${gifts} · first ${max}.`,
        `🏦 From ${c.fund} · earmarked on Base, not escrowed.`,
        '① Publish your creator profile · ② run an approved IPFS node · ③ stay 90%+ available · ④ steward review → Payroll.']
      : isSplitReferral(c) ? [...(canopyWide(c) ? ['♾ Ongoing · anyone on the Canopy refers with their own link · no sign-up'] : []), ...referralPrizes(c),
        `First Canopy profile, first project and first approved mint · up to ${max} reviewed referrals.`,
        'Join through your recorded referrer before publishing. Prior Busking participation is allowed. Gifts and payouts settle separately on Base.']
      : [`🤝 Refer a creator who mints a Supporter series → ${gifts} to the referrer · up to ${max}.`,
        `🏦 From ${c.fund} · earmarked on Base, not escrowed.`,
        '① Join · ② share your link · ③ they join + mint · ④ claim · ⑤ steward review → Payroll.'];
    return { id: `worker:${c.id}`, campaignId: c.id, kind: 'campaign', template: kind.template, icon: kind.icon, source: 'worker',
      title: `${c.title} · ${canopyWide(c) ? '♾ ongoing' : 'signed offer'}`, status: map[c.status], workerStatus: c.status,
      startUtc: c.startsAt, endUtc: c.endsAt, claimDeadlineUtc: c.claimDeadline, description: '', link: '', details,
      ...(remaining === null || !max ? {} : { progress: { value: max - remaining, max,
        label: `${max - remaining} of ${max} awards reserved · ${remaining} left` } }) };
  });
}
