// Campaign amount, New York day and terms rules shared with the DecentBusking promotions worker.
// Adapted from TheJollyLaMa/DecentBusking js/promotions.mjs and js/payroll-week.mjs at commit 0963fb7
// (Apache-2.0; see NOTICE). Kept byte-compatible with the worker so drafts validate the same way.
export const PAYROLL_TIME_ZONE = 'America/New_York';
export const CANOPY_APPLICATION = 'decentcanopy';
export const CANOPY_REFERRAL_FUND = 'dcanopy-referral';
export const CANOPY_PINNER_FUND = 'dcanopy-pinners';
export const CANOPY_REFERRAL_VERSION = 'canopy-supporter-referral-v1';
export const PINNER_CAMPAIGN_VERSION = 'pinner-eth-v2';
export const PINNER_DEFAULT_DAY_SHARE = 0.9;
export const CAMPAIGN_ASSETS = Object.freeze({
  usdc: Object.freeze({ id: 'usdc', address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', decimals: 6, symbol: 'USDC', icon: '💵' }),
  eth: Object.freeze({ id: 'eth', address: '0x0000000000000000000000000000000000000000', decimals: 18, symbol: 'ETH', icon: 'Ξ' }),
  // Shared Ommm v1 on Base (DLang public/dlang/ommm-deployment.json).
  ommm: Object.freeze({ id: 'ommm', address: '0xD3244Ac3552e983bdf2b9DD5c0FE51410447b778', decimals: 18, symbol: 'Ommm', icon: '🕉' }),
});
const MAX_CAMPAIGN_REWARD = { eth: 100n * 10n ** 18n, usdc: 100000n * 10n ** 6n, ommm: 10000000n * 10n ** 18n };
const PINNER_REWARD_LIMIT_TEXT = { eth: 'Set a positive ETH bonus of at most 100 ETH',
  usdc: 'Set a positive USDC bonus of at most 100,000 USDC', ommm: 'Set a positive Ommm bonus of at most 10,000,000 Ommm' };

const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: PAYROLL_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
function parts(epoch) {
  return Object.fromEntries(formatter.formatToParts(new Date(epoch)).filter(part => part.type !== 'literal').map(part => [part.type, Number(part.value)]));
}
export function newYorkDay(epoch) {
  const { year, month, day } = parts(epoch);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
function midnight(civil) {
  const target = civil.getTime();
  let epoch = target;
  for (let attempt = 0; attempt < 4; attempt++) {
    const local = parts(epoch);
    const displayed = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second);
    const next = epoch + target - displayed;
    if (next === epoch) return epoch;
    epoch = next;
  }
  throw new Error('Could not resolve New York midnight');
}
export function newYorkDayPeriod(day) {
  const date = new Date(`${day}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '') || !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== day) throw new Error('Invalid New York calendar day');
  const end = new Date(date);
  end.setUTCDate(end.getUTCDate() + 1);
  return { day, startAt: new Date(midnight(date)).toISOString(), endAt: new Date(midnight(end)).toISOString() };
}

// Compact display: $12.50 for USDC, Ξ0.0025 for ETH, Ommm 1,000 for Ommm.
export function formatAssetUnits(value, asset = CAMPAIGN_ASSETS.usdc) {
  const amount = BigInt(value || 0);
  const scale = 10n ** BigInt(asset.decimals);
  const whole = amount / scale;
  if (asset.id === 'usdc') {
    const cents = String((amount % scale) / 10000n).padStart(2, '0');
    return `$${whole.toLocaleString('en-US')}${cents === '00' ? '' : `.${cents}`}`;
  }
  const fraction = String(amount % scale).padStart(asset.decimals, '0')
    .slice(0, asset.id === 'ommm' ? 18 : 6).replace(/0+$/, '');
  if (asset.id === 'ommm') return `Ommm ${whole.toLocaleString('en-US')}${fraction ? `.${fraction}` : ''}`;
  return `Ξ${whole}${fraction ? `.${fraction}` : ''}`;
}
export function parseAssetAmount(value, asset = CAMPAIGN_ASSETS.usdc) {
  const places = asset.id === 'ommm' ? 18 : asset.id === 'usdc' ? 2 : 6;
  const match = new RegExp(`^${asset.id === 'ommm' ? '(?:Ommm)?' : '[$Ξ]?'}\\s*(\\d{1,9})(?:\\.(\\d{1,${places}}))?$`).exec(String(value).trim());
  if (!match) return null;
  const scale = 10n ** BigInt(asset.decimals);
  return (BigInt(match[1]) * scale + BigInt((match[2] || '').padEnd(asset.decimals, '0'))).toString();
}
export function promotionMoney(value, asset = CAMPAIGN_ASSETS.usdc) {
  if (asset.id === 'eth' || asset.id === 'ommm') {
    const units = BigInt(value);
    const fraction = (units % 10n ** 18n).toString().padStart(18, '0').replace(/0+$/, '');
    return `${units / 10n ** 18n}${fraction ? `.${fraction}` : ''} ${asset.symbol}`;
  }
  const amount = BigInt(value);
  const fraction = String(amount % 1000000n).padStart(6, '0').replace(/0+$/, '').padEnd(2, '0');
  return `${amount / 1000000n}.${fraction} USDC`;
}

export function pinnerCampaignAmounts(rewardUnits, maxAwards, asset = 'eth') {
  const id = asset === 'usdc' || asset === 'ommm' ? asset : 'eth';
  if (!/^[1-9]\d{0,29}$/.test(String(rewardUnits ?? '')) || BigInt(rewardUnits) > MAX_CAMPAIGN_REWARD[id]) {
    throw new Error(PINNER_REWARD_LIMIT_TEXT[id]);
  }
  if (!Number.isSafeInteger(maxAwards) || maxAwards < 1 || maxAwards > 1000) throw new Error('Award cap must be 1–1000');
  return campaignRewardAmounts(rewardUnits, maxAwards, id);
}
export function campaignRewardAmounts(rewardUnits, maxAwards, asset = 'eth') {
  const id = asset === 'usdc' || asset === 'ommm' ? asset : 'eth';
  if (!/^[1-9]\d{0,29}$/.test(String(rewardUnits ?? '')) || BigInt(rewardUnits) > MAX_CAMPAIGN_REWARD[id]) {
    throw new Error(`Set a positive ${id.toUpperCase()} reward within the supported campaign limit`);
  }
  if (!Number.isSafeInteger(maxAwards) || maxAwards < 1 || maxAwards > 10000) throw new Error('Award cap must be 1–10000');
  return { rewardUnits: String(rewardUnits), budgetUnits: (BigInt(rewardUnits) * BigInt(maxAwards)).toString() };
}
export function campaignExtraRewards(campaign) {
  const list = campaign?.extraRewards ?? [];
  if (!Array.isArray(list) || list.length > 2) throw new Error('Choose at most two extra bonus assets');
  const seen = new Set([campaign.asset === 'usdc' ? 'usdc' : 'eth']);
  return list.map(item => {
    const asset = String(item?.asset || '');
    if (!CAMPAIGN_ASSETS[asset] || seen.has(asset)) throw new Error('Each bonus asset can be chosen once');
    seen.add(asset);
    const amounts = campaignRewardAmounts(item.rewardUnits, campaign.maxAwards, asset);
    if (item.budgetUnits !== undefined && String(item.budgetUnits) !== amounts.budgetUnits) throw new Error('Extra bonus budget must equal bonus × award cap');
    return { asset, ...amounts };
  });
}

function pinnerCampaignDayPeriods(startsAt, endsAt) {
  let period = newYorkDayPeriod(newYorkDay(Date.parse(startsAt)));
  const days = [];
  for (let count = 0; Date.parse(period.endAt) <= Date.parse(endsAt); count++) {
    if (count > 366) throw new Error('Pinning campaign timebox cannot exceed 366 days');
    if (Date.parse(period.startAt) >= Date.parse(startsAt)) days.push(period);
    period = newYorkDayPeriod(newYorkDay(Date.parse(period.endAt)));
  }
  return days;
}
export function pinnerCampaignFullDays(startsAt, endsAt) { return pinnerCampaignDayPeriods(startsAt, endsAt).length; }
// Suggested required days: about 90% of the campaign's full New York days, at least one.
export function pinnerDefaultQualifyingDays(startsAt, endsAt, share = PINNER_DEFAULT_DAY_SHARE) {
  let full = 0;
  try { full = pinnerCampaignFullDays(startsAt, endsAt); } catch { return 1; }
  return Math.max(1, Math.min(full, Math.ceil(full * share - 1e-9)));
}
// A pinner only counts full New York days that start after joining, so the join day never counts.
// `joinBy` is the latest join time that still leaves `qualifyingDays` countable days.
export function pinnerCampaignWindow(startsAt, endsAt, qualifyingDays, joinedAt = null) {
  const days = pinnerCampaignDayPeriods(startsAt, endsAt);
  const from = joinedAt ? Date.parse(joinedAt) : -Infinity;
  const countable = days.filter(period => Date.parse(period.startAt) >= from).length;
  return { fullDays: days.length, countableDays: countable, qualifyingDays,
    firstDayAt: days.find(period => Date.parse(period.startAt) >= from)?.startAt || null,
    joinBy: days.length >= qualifyingDays ? days[days.length - qualifyingDays].startAt : null,
    reachable: countable >= qualifyingDays };
}

const supporterList = campaign => Array.isArray(campaign.supporterRewards) ? campaign.supporterRewards : [];
const fixedRewardText = (campaign, per = 'participant') => campaign.asset === 'usdc'
  ? `${promotionMoney(campaign.rewardUnits, CAMPAIGN_ASSETS.usdc)} per approved ${per}. The USDC amount is fixed.`
  : `${promotionMoney(campaign.rewardUnits, CAMPAIGN_ASSETS.eth)} per approved ${per}. The ETH amount is fixed; any USD value shown is a live estimate that moves with the market and is not promised.`;
const extraRewardText = (extras, per = 'participant') => extras.length
  ? ` Plus ${extras.map(x => promotionMoney(x.rewardUnits, CAMPAIGN_ASSETS[x.asset])).join(' and ')} per approved ${per}; these amounts are also fixed.` : '';
const nftGiftText = (nft, escrow, recipient = 'approved winner') => nft.length
  ? `NFT gifts: ${nft.map(token => `${token.contract} #${token.tokenId}`).join(', ')}, one each per ${recipient}, ${escrow ? 'locked in Base escrow before activation and released after review' : 'separately delivered from admin inventory'}.`
  : 'No NFT gift is promised.';
export function pinnerCampaignTerms(campaign) {
  const nft = supporterList(campaign);
  const extras = campaignExtraRewards(campaign);
  return `${campaign.maxAwards} bonuses maximum, first to complete ${campaign.qualifyingDays} qualifying full New York calendar days after joining and inside the offer window; days need not be consecutive. Each day requires at least 20 independent checks that your admin-approved IPFS node serves DecentCanopy data, with 90% availability. Completion time, then registration time, then wallet address break ties; one bonus per published Canopy creator profile per campaign. ${fixedRewardText(campaign)}${extraRewardText(extras)} ${nftGiftText(nft, campaign.giftEscrow)} These campaign bonuses come from ${CANOPY_PINNER_FUND}; Canopy pinning has no separate weekly pool. Funds are earmarked, not escrowed; evidence, disputes and owner-signed Payroll are required. Wallet, daily stats, evidence and receipts are public on IPFS; no private data.`;
}
export function supporterReferralTerms(campaign) {
  const nft = supporterList(campaign);
  return `${campaign.maxAwards} referral rewards maximum. A referral counts once, for the referrer the new creator registered with, when that creator joins this offer through the referral link and then mints their own approved Supporter series through the DecentCanopy creator minter on Base inside the offer window. Each referred creator counts once across all promotions. ${fixedRewardText(campaign, 'referral')}${extraRewardText(campaignExtraRewards(campaign), 'referral')} ${nftGiftText(nft, campaign.giftEscrow, 'rewarded referrer')} Rewards come from ${CANOPY_REFERRAL_FUND}. Wallets do not prove unique people: the steward reviews each referral before approval. Funds are earmarked, not escrowed; evidence, disputes and owner-signed Payroll are required. Wallets, mint receipts and payments are public on IPFS and Base; no private data.`;
}
