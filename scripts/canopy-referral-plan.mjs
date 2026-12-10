// Canopy adaptation of DecentBusking's campaign-management.mjs (7aa7780; vendor/busking/NOTICE).
import { CANOPY_REFERRAL_GIFT, CANOPY_REFERRAL_SPLIT, canopyEnsGiftConfig, supporterReferralSplitTerms, splitGiftCopies } from './vendor/busking/canopy-referral-split.mjs';
import { CAMPAIGN_ASSETS, campaignRewardAmounts, promotionMoney } from './vendor/busking/campaign-rules.mjs';

export const REFERRAL_FUND = 'dcanopy-referral';
export const CANOPY_GIFT = CANOPY_REFERRAL_GIFT;
export const isSplitReferral = c => c?.application === 'decentcanopy' && c.template === 'supporter-referral' &&
  c.fund === REFERRAL_FUND && c.qualificationVersion === CANOPY_REFERRAL_SPLIT;
export const splitReady = features => features?.supporterReferralSplit === CANOPY_REFERRAL_SPLIT;
export const exactEth = units => promotionMoney(units, CAMPAIGN_ASSETS.eth);
const wallet = /^0x[0-9a-f]{40}$/;
const nzWallet = w => wallet.test(w) && !/^0x0{40}$/.test(w);
const reserves = c => ['published', 'paused', 'closed'].includes(c.status);
export const canonicalGift = t => t?.chainId === 8453 && t.contract?.toLowerCase() === CANOPY_GIFT.contract &&
  t.tokenId === CANOPY_GIFT.tokenId && t.quantity === 1;
export const canRefer = (c, w) => !isSplitReferral(c) || !c.curatedReferrers?.length || c.curatedReferrers.includes(w);
export function referrerWallets(input) {
  const wallets = (Array.isArray(input) ? input : String(input || '').split(/[\s,;]+/)).filter(Boolean)
    .map(w => String(w).trim().toLowerCase());
  if (wallets.some(w => !nzWallet(w))) throw new Error('Use a full Base wallet address for each referrer.');
  if (new Set(wallets).size !== wallets.length) throw new Error('A referrer was entered twice.');
  return wallets;
}

export function splitReferralPayload({ title, rewardUnits, creatorRewardUnits, maxAwards, startsAt, endsAt, claimDeadline, curatedReferrers, referrerGift = false, ensNameGift = null }) {
  if (!title?.trim() || title.trim().length > 100) throw new Error('Enter a title of 1–100 characters.');
  if (![startsAt, endsAt, claimDeadline].every(v => typeof v === 'string' && v.endsWith('Z') && Number.isFinite(Date.parse(v))) ||
      Date.parse(startsAt) >= Date.parse(endsAt) || Date.parse(endsAt) > Date.parse(claimDeadline)) {
    throw new Error('The UTC start must precede the end. Claims must stay open at least until the end.');
  }
  const referrer = campaignRewardAmounts(rewardUnits, maxAwards, 'eth');
  const creator = campaignRewardAmounts(creatorRewardUnits, maxAwards, 'eth');
  const ens = ensNameGift ? canopyEnsGiftConfig(ensNameGift) : null;
  if (ensNameGift && !ens) throw new Error('Set a .eth name cap above 0 ETH.');
  const c = { application: 'decentcanopy', template: 'supporter-referral', qualificationVersion: CANOPY_REFERRAL_SPLIT,
    title: title.trim(), fund: REFERRAL_FUND, asset: 'eth', ...referrer, creatorRewardUnits: creator.rewardUnits,
    creatorBudgetUnits: creator.budgetUnits, maxAwards, curatedReferrers: referrerWallets(curatedReferrers),
    startsAt, endsAt, claimDeadline, extraRewards: [], supporterRewards: [{ ...CANOPY_GIFT }], ...(referrerGift ? { referrerGift: true } : {}),
    ...(ens ? { ensNameGift: ens } : {}),
    criteria: 'Join through your recorded inviter before publishing your first Canopy creator profile and project. Mint its first approved Supporter edition on Base inside the offer window; both participants are reviewed.' };
  return { ...c, terms: supporterReferralSplitTerms(c) };
}

export function assertSplitTerms(c) {
  if (!isSplitReferral(c) || c.terms !== supporterReferralSplitTerms(c)) {
    throw new Error('The published split or the new creator’s #79 gift does not match the supported terms.');
  }
}

export function referralPrizes(c) {
  if (isSplitReferral(c)) {
    assertSplitTerms(c);
    const ens = c.ensNameGift ? ' + 🪪 .eth name' : '';
    return [`Referrer: ${exactEth(c.rewardUnits)}${c.referrerGift ? ` + 1 DecentCanopy #79${ens}` : ''}`, `New creator: ${exactEth(c.creatorRewardUnits)} + 1 DecentCanopy #79${ens}`];
  }
  const parts = [{ asset: c.asset, rewardUnits: c.rewardUnits }, ...(c.extraRewards || [])]
    .map(x => promotionMoney(x.rewardUnits, CAMPAIGN_ASSETS[x.asset]));
  return [`Referrer: ${[...parts, ...(c.supporterRewards || []).map(t => `Supporter #${t.tokenId}`)].join(' + ')}`,
    'New creator: no direct award'];
}

const units = n => {
  if (!/^\d{1,78}$/.test(String(n ?? ''))) throw new Error('Campaign reserve or inventory data is unavailable.');
  return BigInt(n);
};
const owed = (budget, paid) => {
  const amount = units(budget) - units(paid);
  if (amount < 0n) throw new Error('Campaign payments exceed the recorded allocation.');
  return amount;
};
export function creatorEthRemaining(c) {
  const paid = (c.bonusAwards || []).filter(a => a.asset === 'eth' && a.status === 'paid')
    .reduce((n, a) => n + units(a.amountUnits), 0n);
  return owed(c.creatorBudgetUnits, paid);
}

// Match the worker's wallet-stock reserve. Mixed-asset-v2 only delivers from its own escrow.
export function splitCoverage(proposed, { campaigns, balanceUnits, walletCopies, excludeId }) {
  assertSplitTerms(proposed);
  if (!Array.isArray(campaigns)) throw new Error('Campaign commitments are unavailable.');
  let otherEth = 0n, otherCopies = 0n;
  for (const c of campaigns.filter(c => c.id !== excludeId && (reserves(c) || c.status === 'archived'))) {
    if (c.fund === REFERRAL_FUND && c.status === 'archived') {
      otherEth += (c.bonusAwards || []).filter(a => a.asset === 'eth' && a.status !== 'paid')
        .reduce((n, a) => n + units(a.amountUnits), 0n);
    } else if (c.fund === REFERRAL_FUND) {
      if (c.asset === 'eth') otherEth += owed(c.budgetUnits, c.paidUnits);
      if (isSplitReferral(c)) otherEth += creatorEthRemaining(c);
      else {
        const extra = c.extraRewards?.find(x => x.asset === 'eth');
        if (extra) otherEth += owed(extra.budgetUnits, (c.bonusAwards || []).filter(a => a.asset === 'eth' && a.status === 'paid')
          .reduce((n, a) => n + units(a.amountUnits), 0n));
      }
    }
    if (c.settlementVersion !== 'mixed-asset-v2' && c.supporterRewards?.some(canonicalGift)) {
      const delivered = (c.supporterToken?.deliveries || []).filter(d => d.status === 'delivered' && d.tokenKey === `${CANOPY_GIFT.contract}:79`).length;
      const promised = c.status === 'archived' ? c.supporterToken?.eligibleWallets?.length : isSplitReferral(c) ? splitGiftCopies(c) : c.maxAwards;
      otherCopies += owed(promised, delivered);
    }
  }
  const needed = units(proposed.budgetUnits) + units(proposed.creatorBudgetUnits);
  const free = (n, reserved) => units(n) > reserved ? units(n) - reserved : 0n;
  const freeEth = free(balanceUnits, otherEth), freeCopies = free(walletCopies, otherCopies);
  const missingEth = free(needed + otherEth, balanceUnits), missingCopies = free(BigInt(splitGiftCopies(proposed)) + otherCopies, walletCopies);
  return { needed, otherEth, otherCopies, freeEth, freeCopies, missingEth, missingCopies, covered: !missingEth && !missingCopies };
}
