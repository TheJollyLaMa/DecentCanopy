import { routerPayout } from './vendor/busking/promotion-payout.mjs';
import { assertSplitTerms, isSplitReferral, splitReady } from './canopy-referral-plan.mjs';
import { CANOPY_REFERRAL_SPLIT } from './vendor/busking/canopy-referral-split.mjs';
import { NFT_ESCROW, NFT_ESCROW_ABI, nftEscrowId, nftEscrowReady, supporterWorkLabel } from './vendor/busking/nft-escrow.mjs';

export const FIRST_PROJECT_VERSION = 'canopy-first-project-v1';
export const FIRST_PROJECT_FUND = 'decentcanopy-promotionals';
export const REWARD_ASSETS = Object.freeze({
  usdc: Object.freeze({ id: 'usdc', address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', symbol: 'USDC', icon: '💵', decimals: 6 }),
  eth: Object.freeze({ id: 'eth', address: '0x0000000000000000000000000000000000000000', symbol: 'ETH', icon: 'Ξ', decimals: 18 }),
  ommm: Object.freeze({ id: 'ommm', address: '0xD3244Ac3552e983bdf2b9DD5c0FE51410447b778', symbol: 'Ommm', icon: '🕉', decimals: 18 }),
});
const NFT_ABI = [
  'function supportsInterface(bytes4) view returns(bool)',
  'function balanceOf(address,uint256) view returns(uint256)',
  'function safeTransferFrom(address,address,uint256,uint256,bytes)',
];
const reviewed = status => ['approved', 'payment-pending', 'paid'].includes(status);
const address = value => /^0x[0-9a-f]{40}$/i.test(value || '') && !/^0x0{40}$/i.test(value);
const hashPattern = /^0x[0-9a-f]{64}$/i;
const sameWallet = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();

// Each Canopy campaign kind settles from its own router fund. First Project bonus references keep the
// shared worker's original decentbusking gift prefix; pinner and referral gifts use decentcanopy.
export const CAMPAIGN_SETTLEMENT_KINDS = Object.freeze({
  'first-project': Object.freeze({ template: 'first-project', version: FIRST_PROJECT_VERSION, fund: FIRST_PROJECT_FUND,
    feature: 'firstProject', extraFeature: 'campaignExtraRewards', bonusKind: 'campaign-bonus', bonusAssets: ['eth', 'ommm'], giftPrefix: 'decentbusking', label: 'First Project' }),
  pinner: Object.freeze({ template: 'pinner', version: 'pinner-eth-v2', fund: 'dcanopy-pinners',
    feature: 'canopyPinnerCampaign', extraFeature: 'pinnerExtraRewards', bonusKind: 'pinner-bonus', bonusAssets: ['eth', 'usdc', 'ommm'], giftPrefix: 'decentcanopy', label: 'Canopy pinner' }),
  'supporter-referral': Object.freeze({ template: 'supporter-referral', version: 'canopy-supporter-referral-v1', fund: 'dcanopy-referral',
    feature: 'supporterReferral', extraFeature: 'campaignExtraRewards', bonusKind: 'campaign-bonus', bonusAssets: ['eth', 'usdc', 'ommm'], giftPrefix: 'decentcanopy', label: 'Supporter referral' }),
});
// The worker must advertise this campaign kind and the bonus asset (or Supporter gifts) before anything is sent.
export function rewardSupported(features, item) {
  const kind = CAMPAIGN_SETTLEMENT_KINDS[item?.template];
  if (item?.qualificationVersion === CANOPY_REFERRAL_SPLIT) return kind?.template === 'supporter-referral' &&
    splitReady(features) && (item.kind === 'bonus' ? features.campaignExtraRewards?.includes('eth') === true : features.campaignSupporterRewards === true);
  if (!kind || features?.[kind.feature] !== kind.version) return false;
  return item.kind === 'bonus' ? !!features[kind.extraFeature]?.includes(item.asset) : features.campaignSupporterRewards === true;
}
export function campaignSettlementKind(campaign) {
  const kind = CAMPAIGN_SETTLEMENT_KINDS[campaign?.template];
  if (isSplitReferral(campaign)) return { ...kind, version: CANOPY_REFERRAL_SPLIT, feature: 'supporterReferralSplit' };
  return kind && campaign.application === 'decentcanopy' && campaign.qualificationVersion === kind.version &&
    campaign.fund === kind.fund ? kind : null;
}

export function campaignRewards(state, claimId) {
  const claim = state?.claims?.find(item => item.id === claimId);
  const campaign = state?.campaigns?.find(item => item.id === claim?.campaignId);
  const kind = campaignSettlementKind(campaign);
  if (!claim || claim.application !== 'decentcanopy' || !kind || !address(claim.wallet)) return [];
  const earned = reviewed(claim.status) && ['published', 'paused', 'closed', 'archived'].includes(campaign.status);
  const split = isSplitReferral(campaign);
  if (split) {
    assertSplitTerms(campaign);
    if (!address(claim.subjectWallet) || sameWallet(claim.subjectWallet, claim.wallet) || claim.amountUnits !== campaign.rewardUnits) {
      throw new Error('The split claim has inconsistent recipients or referrer amount.');
    }
  }
  const recipient = split ? claim.subjectWallet : claim.wallet;
  const common = { campaignId: campaign.id, claimId, wallet: recipient.toLowerCase(), title: campaign.title, template: kind.template,
    ...(split ? { qualificationVersion: campaign.qualificationVersion } : {}) };
  const extras = split ? [{ asset: 'eth', rewardUnits: campaign.creatorRewardUnits }] : campaign.extraRewards || [];
  const bonuses = extras.map(extra => {
    const award = campaign.bonusAwards?.find(item => item.claimId === claimId && item.asset === extra.asset);
    if (!kind.bonusAssets.includes(extra.asset) || !split && extra.asset === campaign.asset || !/^[1-9]\d{0,29}$/.test(extra.rewardUnits) ||
        award && (award.id !== `${extra.asset}-${claimId}` || award.kind !== kind.bonusKind ||
          !sameWallet(award.wallet, recipient) || award.amountUnits !== extra.rewardUnits ||
          !['approved', 'payment-pending', 'paid'].includes(award.status))) {
      throw new Error('Campaign bonus does not match the reviewed claim and published terms');
    }
    return { ...common, kind: 'bonus', id: `${extra.asset}-${claimId}`, asset: extra.asset, amountUnits: extra.rewardUnits,
      status: !earned ? 'not-earned' : award?.status || 'unavailable',
      txHash: award?.txHash || '', lastRevertedHash: award?.lastRevertedHash || '' };
  });
  const giftRecipients = split && campaign.referrerGift ? [recipient, claim.wallet] : [recipient];
  const supporters = giftRecipients.flatMap(to => (campaign.supporterRewards || []).map(token => {
    if (token.chainId !== 8453 || !address(token.contract) || !/^(?:0|[1-9]\d{0,77})$/.test(token.tokenId) ||
        BigInt(token.tokenId) >= 2n ** 256n || token.quantity !== 1) throw new Error('Invalid Base Supporter reward');
    const id = `${token.contract.toLowerCase()}:${token.tokenId}`;
    const delivery = campaign.supporterToken?.deliveries?.find(item => sameWallet(item.wallet, to) && item.tokenKey === id);
    if (delivery && !['owed', 'transfer-pending', 'delivered'].includes(delivery.status)) throw new Error('Invalid Supporter delivery state');
    const eligible = campaign.supporterToken?.eligibleWallets?.some(wallet => sameWallet(wallet, to));
    return { ...common, wallet: to.toLowerCase(), kind: 'supporter', id, token,
      status: !earned ? 'not-earned' : !eligible ? 'unavailable' : delivery?.status || 'owed',
      txHash: delivery?.txHash || '', lastRevertedHash: delivery?.lastRevertedHash || '' };
  }));
  return [...bonuses, ...supporters];
}
export function firstProjectRewards(state, claimId) {
  return campaignRewards(state, claimId).filter(item => item.template === 'first-project');
}

export const rewardJournalKey = item =>
  `decentcanopy:first-project-${item.kind}:${item.campaignId}:${item.wallet}:${item.id}`;
export const rewardJournal = (storage, item) => readPaymentJournal(storage, rewardJournalKey(item));
export function readPaymentJournal(storage, key) {
  const raw = storage.getItem(key);
  if (!raw) return null;
  let saved;
  try { saved = JSON.parse(raw); }
  catch { throw new Error('Reward journal is unreadable; inspect wallet history and reconcile the transaction hash'); }
  if (!saved || !(hashPattern.test(saved.hash || '') || saved.status === 'awaiting-wallet' && !saved.hash)) {
    throw new Error('Reward journal is invalid; inspect wallet history before proceeding');
  }
  return saved;
}
function currentReward(state, item) {
  const current = campaignRewards(state, item.claimId).find(row => row.kind === item.kind && row.id === item.id && row.wallet === item.wallet);
  if (!current || current.campaignId !== item.campaignId || current.wallet !== item.wallet) {
    throw new Error('Reward is missing from the campaign; refresh and check wallet history before retrying');
  }
  return current;
}
async function assertOwner({ w, owner, settings }) {
  if (!address(owner) || !sameWallet(w.address, owner) || settings.chainId !== 8453 ||
      Number((await w.provider.getNetwork()).chainId) !== 8453) throw new Error('Connect the registered admin wallet on Base');
  await w.check();
}
function target(item) {
  return { campaignId: item.campaignId, wallet: item.wallet,
    ...(item.kind === 'bonus' ? { giftId: item.id } : { tokenKey: item.id }) };
}
function recordResult(next, item, hash, storage, status) {
  const updated = currentReward(next, item);
  const complete = ['paid', 'delivered'].includes(updated.status);
  const reverted = ['approved', 'owed'].includes(updated.status) && sameWallet(updated.lastRevertedHash, hash);
  if (complete && !sameWallet(updated.txHash, hash)) throw new Error('Worker returned a different receipt; do not send again');
  if (complete || reverted) storage.removeItem(rewardJournalKey(item));
  else if (['payment-pending', 'transfer-pending'].includes(updated.status) && sameWallet(updated.txHash, hash)) {
    storage.setItem(rewardJournalKey(item), JSON.stringify({ hash: updated.txHash }));
  } else throw new Error('Worker has not recorded this receipt; keep the hash and reconcile before retrying');
  status.textContent = complete ? `Reward ${updated.status} and verified on Base: ${hash}` :
    reverted ? `Reverted attempt verified: ${hash}. No reward delivered; review before retrying.` :
      `Reward pending: ${hash}. Do not send again; check its receipt after two confirmations.`;
  return { next, complete, reverted };
}

// The click that starts a send is the deliberate step; the wallet shows each transaction. No browser dialogs.
export async function enableFirstProjectRecipient({ w, settings, routerAbi, recipient, status }) {
  const router = new w.ethers.Contract(settings.routerAddress, routerAbi, w.signer);
  const existing = await router.contributors(recipient);
  if (existing.approved) return;
  const identity = existing.githubIdHash !== w.ethers.ZeroHash ? existing.githubIdHash : w.ethers.id(`promotions:${recipient}`);
  await router.setContributorApproved.staticCall(recipient, identity, true);
  await w.check();
  const tx = await router.setContributorApproved(recipient, identity, true);
  status.textContent = `Recipient enablement submitted: ${tx.hash}. This is not payment.`;
  const receipt = await tx.wait(2, 120000);
  if (receipt?.status !== 1) throw new Error(`Recipient enablement did not confirm: ${tx.hash}`);
  await w.check();
}

const rejectedInWallet = error => error?.code === 'ACTION_REJECTED' || error?.code === 4001;
// A journal that cannot be read counts as sent: never release a reservation when a broadcast is possible.
const hashed = (storage, key) => { try { return !!readPaymentJournal(storage, key)?.hash; } catch { return true; } };
const NO_BROADCAST = 'Wallet rejected the transaction before broadcast; no hash exists.';

// Rejecting the wallet prompt before any hash exists proves nothing was broadcast, so the worker's reservation is released
// right away; otherwise the payment would stay pending until someone found the manual release. True when the attempt ended that way.
export async function cancelledBeforeBroadcast({ error, prepared, storage, key, release, status, what }) {
  if (!rejectedInWallet(error) || hashed(storage, key)) return false;
  storage.removeItem(key);
  if (prepared) {
    try { await release(NO_BROADCAST); } catch (releaseError) {
      throw new Error(`Cancelled in your wallet and nothing was sent, but the reservation was not released (${releaseError.shortMessage || releaseError.message}). Use ↺ Release unsent in Payouts.`);
    }
  }
  status.textContent = `Cancelled in your wallet. Nothing was sent; ${what} is ready again.`;
  return true;
}

// Pays one approved claim from its fund: enable the recipient, reserve the payment with the worker, send, then verify the receipt.
// Cancelling in the wallet puts the claim back to approved at once.
export async function payClaim({ w, settings, routerAbi, claim, fund, asset, amountUnits, reference, key, storage, status, command }) {
  let reconciled, prepared = false;
  const paid = result => result.claims.find(c => c.id === claim.id)?.status === 'paid';
  try {
    await enableFirstProjectRecipient({ w, settings, routerAbi, recipient: claim.wallet, status });
    await routerPayout({ w, routerAddress: settings.routerAddress, routerAbi, fund, asset, recipientWallet: claim.wallet, amountUnits,
      reference, repository: 'TheJollyLaMa/DecentCanopy', key, storage, status, confirmationTimeout: 120000,
      prepare: async () => { const next = await command({ action: 'prepare-payment', claimId: claim.id }); prepared = true; return next; },
      reconcile: async txHash => {
        if (reconciled && paid(reconciled)) return reconciled;
        reconciled = await command({ action: 'reconcile', claimId: claim.id, txHash });
        return reconciled;
      },
      isPaid: paid });
  } catch (error) {
    const cancelled = await cancelledBeforeBroadcast({ error, prepared, storage, key, status, what: 'the payment',
      release: async reason => {
        const next = await command({ action: 'release-payment-preparation', claimId: claim.id, reason, confirmNoBroadcast: true });
        if (next.claims.find(c => c.id === claim.id)?.status !== 'approved') throw new Error('the worker kept the reservation');
      } });
    if (!cancelled) throw error;
  }
}

export async function sendFirstProjectReward(options) {
  const { state, item, w, owner, settings, routerAbi, command, storage, status } = options;
  await assertOwner(options);
  const reward = currentReward(state, item);
  const kind = CAMPAIGN_SETTLEMENT_KINDS[reward.template];
  const ready = reward.kind === 'bonus' ? 'approved' : 'owed';
  if (!rewardSupported(state.features, reward)) throw new Error('Deploy the compatible campaign worker before sending these rewards');
  if (reward.status !== ready) throw new Error('Reward is not ready; reconcile any pending attempt instead');
  if (rewardJournal(storage, reward)) throw new Error('A reward attempt is unresolved. Check wallet history; do not send again.');
  let last, prepared = false;
  const reconcile = async hash => {
    if (last?.complete || last?.reverted) return last.next;
    await w.check();
    const next = await command({ action: reward.kind === 'bonus' ? 'reconcile-gift' : 'reconcile-supporter', ...target(reward), txHash: hash });
    last = recordResult(next, reward, hash, storage, status);
    return next;
  };
  try {
    if (reward.kind === 'bonus') {
      await enableFirstProjectRecipient({ w, settings, routerAbi, recipient: reward.wallet, status });
      await routerPayout({ w, routerAddress: settings.routerAddress, routerAbi, fund: kind.fund,
        asset: REWARD_ASSETS[reward.asset], recipientWallet: reward.wallet, amountUnits: reward.amountUnits,
        // Bonus work references use the shared worker's gift protocol, not the base award's once-per-creator reference.
        reference: `${kind.giftPrefix}:promotions:v1:8453:${reward.campaignId}:${reward.wallet}:${reward.id}`,
        repository: 'TheJollyLaMa/DecentCanopy', key: rewardJournalKey(reward), storage, status, confirmationTimeout: 120000,
        prepare: async () => { const next = await command({ action: 'prepare-gift', ...target(reward) }); prepared = true; return next; },
        reconcile, isPaid: next => currentReward(next, reward).status === 'paid' });
    } else {
      // A copy locked in the campaign's NFT escrow is released first; otherwise it comes from admin inventory.
      const tokenId = BigInt(reward.token.tokenId), escrowId = nftEscrowId(w.ethers, 'campaign', reward.campaignId);
      let locked = 0n, escrow = null;
      if (nftEscrowReady(state.features)) {
        escrow = new w.ethers.Contract(NFT_ESCROW.address, NFT_ESCROW_ABI, w.signer);
        locked = await escrow.held(escrowId, reward.token.contract, tokenId);
      }
      let token, method, args;
      if (locked >= 1n) {
        [token, method] = [escrow, 'release'];
        args = [escrowId, reward.token.contract, tokenId, reward.wallet, 1n, w.ethers.id(supporterWorkLabel(reward.campaignId, reward.wallet, reward.id))];
      } else {
        if (state.campaigns.find(c => c.id === reward.campaignId)?.giftEscrow) {
          throw new Error('No verified NFT in this campaign escrow. Check the lot before sending.');
        }
        token = new w.ethers.Contract(reward.token.contract, NFT_ABI, w.signer);
        if (!await token.supportsInterface('0xd9b67a26') || await token.balanceOf(owner, tokenId) < 1n) {
          throw new Error('Admin must hold this Base ERC-1155 Supporter token or lock it in the campaign escrow; nothing is minted');
        }
        [method, args] = ['safeTransferFrom', [w.address, reward.wallet, tokenId, 1n, '0x']];
      }
      await token[method].staticCall(...args);
      await w.check();
      await command({ action: 'prepare-supporter', ...target(reward) });
      prepared = true;
      await w.check();
      storage.setItem(rewardJournalKey(reward), JSON.stringify({ status: 'awaiting-wallet' }));
      let tx;
      try { tx = await token[method](...args); } catch (error) {
        if (rejectedInWallet(error)) storage.removeItem(rewardJournalKey(reward));
        throw error;
      }
      try { storage.setItem(rewardJournalKey(reward), JSON.stringify({ hash: tx.hash })); }
      catch (error) { throw new Error(`Supporter sent as ${tx.hash}, but its journal failed: ${error.message}. Reconcile this hash; do not send again.`); }
      status.textContent = `Supporter pending: ${tx.hash}. Do not send again.`;
      await reconcile(tx.hash);
      if (!last.complete && !last.reverted) {
        await tx.wait(2, 120000);
        await w.check();
        await reconcile(tx.hash);
      }
    }
  } catch (error) {
    const cancelled = await cancelledBeforeBroadcast({ error, prepared, storage, key: rewardJournalKey(reward), status, what: 'the gift',
      release: async reason => {
        const next = await command({ action: reward.kind === 'bonus' ? 'release-gift-preparation' : 'release-supporter-preparation',
          ...target(reward), reason, confirmNoBroadcast: true });
        if (currentReward(next, reward).status !== ready) throw new Error('the worker kept the reservation');
      } });
    if (!cancelled) throw error;
  }
}

export async function reconcileFirstProjectReward(options) {
  const { state, item, command, storage, status, txHash = '' } = options;
  await assertOwner(options);
  const reward = currentReward(state, item);
  const hash = String(txHash.trim() || rewardJournal(storage, reward)?.hash || reward.txHash || '').trim();
  if (!hashPattern.test(hash)) throw new Error('Enter the Base transaction hash or review an unbroadcast attempt');
  const next = await command({ action: reward.kind === 'bonus' ? 'reconcile-gift' : 'reconcile-supporter',
    ...target(reward), txHash: hash });
  recordResult(next, reward, hash, storage, status);
}

export async function releaseFirstProjectReward(options) {
  const { state, item, command, storage, status, reason, confirmNoBroadcast } = options;
  await assertOwner(options);
  const reward = currentReward(state, item);
  if (!['payment-pending', 'transfer-pending'].includes(reward.status) ||
      reward.txHash || rewardJournal(storage, reward)?.hash || confirmNoBroadcast !== true || !reason?.trim()) {
    throw new Error('Release only an unbroadcast pending attempt after checking wallet history and recording a reason');
  }
  const next = await command({ action: reward.kind === 'bonus' ? 'release-gift-preparation' : 'release-supporter-preparation',
    ...target(reward), reason: reason.trim(), confirmNoBroadcast: true });
  if (currentReward(next, reward).status !== (reward.kind === 'bonus' ? 'approved' : 'owed')) {
    throw new Error('Worker did not release the pending attempt; do not send again');
  }
  storage.removeItem(rewardJournalKey(reward));
  status.textContent = 'Unbroadcast preparation released after wallet-history review. No reward was delivered.';
}
