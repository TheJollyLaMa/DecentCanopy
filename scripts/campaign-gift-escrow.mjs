// Canopy Supporter gifts locked in the shared ArtFi RewardNftEscrow until claims close.
// Adapted from TheJollyLaMa/DecentBusking js/campaign-management.mjs (activation "Escrow N 🎖") and
// js/supporter-payroll.mjs (escrow rows, release-first delivery) at 48130f8 (Apache-2.0; see scripts/vendor/busking/NOTICE).
import { NFT_ESCROW, depositEscrowLot, extendEscrowDeadline, nftEscrowReady, readEscrowLot, reclaimEscrowLot } from './vendor/busking/nft-escrow.mjs';
import { splitGiftCopies } from './vendor/busking/canopy-referral-split.mjs';
import { isSplitReferral } from './canopy-referral-plan.mjs';

const lower = s => String(s || '').toLowerCase();
export const giftKey = token => `${token.contract.toLowerCase()}:${token.tokenId}`;
const lotKey = (c, token) => `${c.id}:${giftKey(token)}`;
export const giftGateReady = features => nftEscrowReady(features) && features.canopyGiftEscrow === 'before-publish-v1' &&
  lower(features.nftEscrowAddress) === lower(NFT_ESCROW.address);

export function giftsStillPromised(c, token = c.supporterRewards[0]) {
  const key = giftKey(token);
  const delivered = (c.supporterToken?.deliveries || []).filter(d => d.tokenKey === key && d.status === 'delivered').length;
  const total = c.status === 'archived' ? c.supporterToken?.eligibleWallets?.length ?? 0 :
    isSplitReferral(c) ? splitGiftCopies(c) : c.maxAwards;
  return BigInt(Math.max(0, total - delivered));
}

export async function readGiftLots({ ethers, provider, features, campaigns, read = readEscrowLot }) {
  const lots = new Map();
  if (!nftEscrowReady(features)) return lots;
  await Promise.all(campaigns.flatMap(c => (c.supporterRewards || []).map(async token => {
    try { lots.set(lotKey(c, token), await read({ ethers, provider, id: c.id, token })); }
    catch (error) { lots.set(lotKey(c, token), { error: error.shortMessage || error.message }); }
  })));
  return lots;
}

// Credit only the matching offer's #79. The offer being amended can extend its own lot.
export function reservedCopies(campaigns, lots, token, owner, targetId) {
  const credits = new Map();
  for (const c of campaigns) {
    const lot = lots.get(lotKey(c, token));
    if (lot?.error) throw new Error(`Cannot verify #${token.tokenId} escrow: ${lot.error}`);
    if (lot?.accepted && lower(lot.depositor) === lower(owner) &&
        (c.id === targetId || lot.claimDeadline >= Date.parse(c.claimDeadline))) credits.set(c.id, lot.held);
  }
  return credits;
}

async function verifyPending(w, storage, key) {
  const pending = JSON.parse(storage.getItem(key) || 'null');
  if (!pending) return;
  if (!pending.hash) throw new Error('NFT broadcast unknown. Check wallet history before retrying.');
  const receipt = await w.provider.getTransactionReceipt(pending.hash);
  if (receipt?.status === 0) {
    storage.removeItem(key);
    throw new Error('Previous NFT transaction reverted; review and retry.');
  }
  if (receipt?.status !== 1) throw new Error(`NFT transaction ${pending.hash} pending. Do not resend.`);
  return pending;
}

export async function lockGiftLots({ w, campaign, campaigns = [], features, owner, storage, onStep, tokens = campaign.supporterRewards }) {
  if (!tokens?.length) return;
  if (!giftGateReady(features)) throw new Error('The campaign service cannot verify Base NFT escrow yet. Refresh before activating.');
  if (lower(w.address) !== lower(owner)) throw new Error('Connect the Canopy steward on Base.');
  const { id } = campaign, deadline = Date.parse(campaign.claimDeadline);
  if (!id || !(deadline > Date.now())) throw new Error('Save a campaign with a future claim deadline before locking gifts.');
  const claimDeadline = new Date(Math.ceil(deadline / 1000) * 1000).toISOString();
  const read = async token => {
    const lot = await readEscrowLot({ ethers: w.ethers, provider: w.provider, id, token });
    if (!lot.accepted) throw new Error(`Supporter #${token.tokenId} is not accepted by the Base NFT escrow.`);
    if (lower(lot.depositor) !== lower(owner) && (lot.held || !/^0x0{40}$/i.test(lot.depositor))) {
      throw new Error('The campaign escrow belongs to a different depositor.');
    }
    return lot;
  };
  onStep('🔎 Checking the campaign’s NFT escrow on Base…');
  await w.check();
  const key = `decentcanopy:campaign-nft:${lower(owner)}:${id}`;
  const pending = await verifyPending(w, storage, key);
  if (pending) {
    const lot = await read(pending.token);
    if (lot.held < BigInt(pending.total) || lot.claimDeadline < pending.deadline) {
      throw new Error(`NFT receipt ${pending.hash} confirmed, but the lot is not verified yet. Do not resend.`);
    }
    storage.removeItem(key);
  }
  const plans = await Promise.all(tokens.map(async token => ({
    token, total: giftsStillPromised(campaign, token), lot: await read(token),
  })));
  // A deposit also extends the deadline for every token in this campaign.
  const deposits = plans.filter(p => p.total > p.lot.held);
  const extension = plans.find(p => p.total && p.lot.claimDeadline < deadline);
  // A successful transfer is not undone by a rejected publication. Protect older wallet-backed offers first.
  for (const { token, total, lot } of deposits) {
    const others = campaigns.filter(c => c.id !== id && c.application === 'decentcanopy' && c.status !== 'draft' &&
      c.supporterRewards?.some(t => giftKey(t) === giftKey(token)) && giftsStillPromised(c, token) > 0n);
    if (!others.length) continue;
    const lots = await readGiftLots({ ethers: w.ethers, provider: w.provider, features,
      campaigns: others.map(c => ({ ...c, supporterRewards: [token] })) });
    const credits = reservedCopies(others, lots, token, owner);
    const reserve = others.reduce((n, c) => {
      const missing = giftsStillPromised(c, token) - (credits.get(c.id) ?? 0n);
      return n + (missing > 0n ? missing : 0n);
    }, 0n);
    const nft = new w.ethers.Contract(token.contract, ['function balanceOf(address,uint256) view returns(uint256)'], w.provider);
    const short = reserve + total - lot.held - await nft.balanceOf(owner, token.tokenId);
    if (short > 0n) throw new Error(`Add ${short} × #${token.tokenId} to the wallet. ${reserve} already promised to other campaigns.`);
  }
  for (const { token, total, lot } of deposits.length ? deposits : extension ? [extension] : []) {
    const operation = { token, total: String(total), deadline };
    const options = { w, id, claimDeadline, onStep,
      onStage: () => storage.setItem(key, JSON.stringify(operation)),
      onBroadcast: hash => storage.setItem(key, JSON.stringify({ ...operation, hash })) };
    try {
      if (total > lot.held) await depositEscrowLot({ ...options, token, quantity: total - lot.held });
      else await extendEscrowDeadline(options);
    } catch (error) {
      if (['ACTION_REJECTED', 4001].includes(error.code) && !JSON.parse(storage.getItem(key) || 'null')?.hash) storage.removeItem(key);
      throw error;
    }
    await w.check();
    const confirmed = await read(token);
    if (confirmed.held < total || !(confirmed.claimDeadline >= deadline)) throw new Error('NFT transaction confirmed; waiting for Base to verify the lot. Retry this offer.');
    storage.removeItem(key);
  }
  await w.check();
}

// Both signed clients use this path, including Resume and every referral amendment.
export async function withGiftEscrow({ input, state, w, owner, storage, onStep, submit }) {
  const expanding = input.action === 'expand-canopy-referral';
  if (!expanding && !(input.action === 'status' && input.status === 'published')) return submit();
  const c = state.campaigns.find(item => item.id === input.campaignId);
  if (!c || (input.revision !== undefined && input.revision !== state.revision)) throw new Error('Campaign changed. Refresh and review it again.');
  if (!c.supporterRewards?.length) return submit();
  const campaign = expanding ? { ...c, maxAwards: c.maxAwards + input.addSlots, claimDeadline: input.claimDeadline ?? c.claimDeadline } : c;
  if (!expanding && !(Date.parse(c.endsAt) > Date.now())) throw new Error('The campaign has ended. Review the dates.');
  try { await lockGiftLots({ w, campaign, campaigns: state.campaigns, features: state.features, owner, storage, onStep }); }
  catch (error) {
    throw new Error(`${expanding ? 'Offer unchanged' : 'Not activated'} · ${error.shortMessage || error.message} Confirmed locks carry over on retry.`);
  }
  onStep(`🔒 NFTs verified · ✍️ Sign to ${expanding ? 'update the offer' : 'activate'}`);
  try { return await submit(); }
  catch (error) {
    throw new Error(`${error.shortMessage || error.message} Campaign change not confirmed. Gifts stay locked; check this offer and retry to reuse them.`);
  }
}

// One status line and at most one action: lock the shortfall while claims are open, reclaim leftovers after.
export function giftLotView(c, lot, now = Date.now(), token = c.supporterRewards[0]) {
  if (!lot) return null;
  const label = `✦ #${token.tokenId}`;
  if (lot.error) return { text: `🔒 ${label} · escrow unreadable (${lot.error})`, action: null };
  const held = BigInt(lot.held), promised = giftsStillPromised(c, token);
  if (now >= (lot.claimDeadline || Date.parse(c.claimDeadline)) && (['draft', 'archived'].includes(c.status) || now >= Date.parse(c.claimDeadline))) {
    return { text: `🔒 ${label} · ${held} left in escrow · claims closed`, action: held > 0n ? { kind: 'reclaim', quantity: held } : null };
  }
  if (!lot.accepted) return { text: `${label} · collection not accepted by escrow`, action: null };
  const missing = promised > held ? promised - held : 0n;
  return { text: `🔒 ${label} · ${held}/${promised} locked in escrow`,
    action: missing > 0n && ['published', 'paused'].includes(c.status) ? { kind: 'lock', quantity: missing } : null };
}

export function giftLotLines(c, lots, escape, isOwner) {
  return (c.supporterRewards || []).map(token => {
    const lot = giftLotView(c, lots.get(lotKey(c, token)), Date.now(), token);
    if (!lot) return '';
    const act = lot.action;
    return `<p class="cc-meta" data-cc-gift-lot>${escape(lot.text)}${act ? ` <button type="button" class="toolbar-btn" data-cc-gift-lot="${act.kind}" data-cc-id="${escape(c.id)}" data-cc-token="${escape(giftKey(token))}" ${isOwner ? '' : 'disabled'}>${act.kind === 'lock' ? `🔒 Lock ${act.quantity}` : `↩ Reclaim ${act.quantity}`}</button>` : ''}</p>`;
  }).join('');
}

export async function manageGiftLot({ w, campaign, state, owner, storage, onStep, button }) {
  const token = campaign?.supporterRewards?.find(t => giftKey(t) === button.dataset.ccToken);
  if (!token || lower(w.address) !== lower(owner)) throw new Error('Reload the campaign with the steward wallet on Base.');
  const lot = await readEscrowLot({ ethers: w.ethers, provider: w.provider, id: campaign.id, token });
  const act = giftLotView(campaign, lot, Date.now(), token)?.action;
  if (act?.kind !== button.dataset.ccGiftLot) throw new Error('The escrow changed on Base; review the card again.');
  if (act.kind === 'lock') await lockGiftLots({ w, campaign, campaigns: state.campaigns, features: state.features, owner, storage, onStep, tokens: [token] });
  else await reclaimEscrowLot({ w, id: campaign.id, token, quantity: act.quantity, onStep });
  onStep(`${act.kind === 'lock' ? '🔒 Locked' : '↩ Reclaimed'} ${act.quantity} × ✦ #${token.tokenId}.`);
}
