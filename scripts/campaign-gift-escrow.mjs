// Canopy pinner Supporter gifts locked in the shared ArtFi RewardNftEscrow until claims close.
// Adapted from TheJollyLaMa/DecentBusking js/campaign-management.mjs (activation "Escrow N 🎖") and
// js/supporter-payroll.mjs (escrow rows, release-first delivery) at 48130f8 (Apache-2.0; see scripts/vendor/busking/NOTICE).
import { nftEscrowReady, readEscrowLot } from './vendor/busking/nft-escrow.mjs';

export const giftKey = token => `${token.contract.toLowerCase()}:${token.tokenId}`;
// Pinner gifts are one copy per award, so the lot size is exactly the award cap minus deliveries.
export const giftEscrowCampaign = (features, c) => nftEscrowReady(features) && c?.template === 'pinner' &&
  ['published', 'paused', 'closed'].includes(c.status) && c.supporterRewards?.length === 1;

export function giftsStillPromised(c) {
  const key = giftKey(c.supporterRewards[0]);
  const delivered = (c.supporterToken?.deliveries || []).filter(d => d.tokenKey === key && d.status === 'delivered').length;
  return BigInt(Math.max(0, Number(c.maxAwards || 0) - delivered));
}

export async function readGiftLots({ ethers, provider, features, campaigns, read = readEscrowLot }) {
  const lots = new Map();
  await Promise.all(campaigns.filter(c => giftEscrowCampaign(features, c)).map(async c => {
    try { lots.set(c.id, await read({ ethers, provider, id: c.id, token: c.supporterRewards[0] })); }
    catch (error) { lots.set(c.id, { error: error.shortMessage || error.message }); }
  }));
  return lots;
}

// One status line and at most one action: lock the shortfall while claims are open, reclaim leftovers after.
export function giftLotView(c, lot, now = Date.now()) {
  if (!lot) return null;
  const label = `✦ #${c.supporterRewards[0].tokenId}`;
  if (lot.error) return { text: `🔒 ${label} · escrow unreadable (${lot.error})`, action: null };
  if (!lot.accepted) return { text: `${label} · sent from the admin wallet (collection not allowlisted for escrow)`, action: null };
  const held = BigInt(lot.held), promised = giftsStillPromised(c);
  if (now >= (lot.claimDeadline || Date.parse(c.claimDeadline))) {
    return { text: `🔒 ${label} · ${held} left in escrow · claims closed`, action: held > 0n ? { kind: 'reclaim', quantity: held } : null };
  }
  const missing = promised > held ? promised - held : 0n;
  return { text: `🔒 ${label} · ${held}/${promised} locked in escrow`,
    action: missing > 0n && ['published', 'paused'].includes(c.status) ? { kind: 'lock', quantity: missing } : null };
}
