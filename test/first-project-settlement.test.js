const test = require('node:test');
const assert = require('node:assert/strict');
const ethers = require('../relay/node_modules/ethers');

async function fixture(split) {
  const api = await import('../scripts/first-project-settlement.mjs');
  const owner = '0x' + '11'.repeat(20), wallet = '0x' + '22'.repeat(20);
  const contract = split?.supporterRewards[0].contract || '0x' + '33'.repeat(20), routerAddress = '0x' + '44'.repeat(20);
  const hash = '0x' + 'ab'.repeat(32), claimId = 'claim-1';
  const campaign = {
    id: 'campaign-1', application: 'decentcanopy', template: 'first-project',
    qualificationVersion: api.FIRST_PROJECT_VERSION, fund: api.FIRST_PROJECT_FUND, title: 'First Project', status: 'published',
    extraRewards: [{ asset: 'eth', rewardUnits: '2000000000000000' }, { asset: 'ommm', rewardUnits: '250000000000000000000' }],
    supporterRewards: [{ chainId: 8453, contract, tokenId: '75', quantity: 1 }],
    supporterToken: { eligibleWallets: [wallet], deliveries: [] },
  };
  if (split) Object.assign(campaign, split);
  campaign.bonusAwards = (split ? [{ asset: 'eth', rewardUnits: split.creatorRewardUnits }] : campaign.extraRewards).map(extra => ({
    id: `${extra.asset}-${claimId}`, claimId, kind: 'campaign-bonus', asset: extra.asset,
    amountUnits: extra.rewardUnits, wallet, status: 'approved',
  }));
  const state = {
    features: { firstProject: api.FIRST_PROJECT_VERSION, campaignExtraRewards: ['eth', 'usdc', 'ommm'], campaignSupporterRewards: true },
    campaigns: [campaign], claims: [{ id: claimId, campaignId: campaign.id, application: 'decentcanopy', wallet, status: 'approved' }],
  };
  if (split) {
    state.features.supporterReferralSplit = split.qualificationVersion;
    Object.assign(state.claims[0], { subjectWallet: wallet, wallet: '0x' + '55'.repeat(20), amountUnits: split.rewardUnits });
  }
  const f = { api, state, campaign, hash, claimId, writes: [], commands: [], journal: new Map(),
    confirmed: false, pending: false, reverted: false, recipientApproved: true };
  const tx = () => ({ hash: f.hash, wait: async () => { if (!f.pending) f.confirmed = true; return { status: 1 }; } });
  const method = name => Object.assign(async (...args) => {
    if (f.rejectWallet) throw Object.assign(new Error('Wallet rejected'), { code: 4001 });
    f.writes.push({ name, args });
    if (name === 'enable') f.recipientApproved = true;
    return tx();
  }, { staticCall: async () => true });
  const router = {
    completedWorkReferences: async () => false, PAYROLL_ROLE: async () => ethers.ZeroHash, hasRole: async () => true,
    paused: async () => false, approvedAssets: async () => true,
    contributors: async () => ({ approved: f.recipientApproved, githubIdHash: ethers.id('existing-identity') }),
    setContributorApproved: method('enable'), funds: async () => ({ exists: true, active: true }),
    fundBalances: async () => 10n ** 30n, payout: method('payout'),
  };
  const token = { supportsInterface: async () => !f.not1155, balanceOf: async () => f.noStock ? 0n : 12n,
    safeTransferFrom: method('transfer') };
  const w = { address: owner, provider: { getNetwork: async () => ({ chainId: f.wrongChain ? 10n : 8453n }) },
    signer: {}, check: async () => { if (f.walletChanged) throw new Error('Wallet changed'); },
    ethers: { ...ethers, Contract: function (at) {
      if (at === routerAddress) return router;
      if (at === contract) return token;
      if (f.escrow && at === f.escrow.address) return f.escrow;
      throw new Error(`Unexpected contract ${at}`);
    } },
  };
  const command = async command => {
    f.commands.push(command);
    if (f.commandError) throw new Error(f.commandError);
    if (f.failRelease && command.action.startsWith('release')) throw new Error('Worker unavailable');
    if (f.reconcileRejected && command.action.startsWith('reconcile')) throw Object.assign(new Error('Signature rejected'), { code: 4001 });
    const nft = command.action.includes('supporter');
    let reward = nft ? campaign.supporterToken.deliveries.find(item => item.tokenKey === command.tokenKey)
      : campaign.bonusAwards.find(item => item.id === command.giftId);
    if (command.action.startsWith('prepare')) {
      if (nft && !reward) campaign.supporterToken.deliveries.push(reward = { wallet, tokenKey: command.tokenKey });
      reward.status = nft ? 'transfer-pending' : 'payment-pending';
    } else if (command.action.startsWith('reconcile')) {
      if (f.badReceipt) throw new Error('Wrong recipient or asset in receipt');
      if (['paid', 'delivered'].includes(reward.status)) throw new Error('Receipt already reconciled');
      reward.txHash = command.txHash;
      if (f.reverted) {
        reward.status = nft ? 'owed' : 'approved';
        reward.lastRevertedHash = command.txHash;
        reward.txHash = '';
      } else reward.status = f.confirmed ? nft ? 'delivered' : 'paid' : nft ? 'transfer-pending' : 'payment-pending';
    } else if (command.action.startsWith('release')) reward.status = nft ? 'owed' : 'approved';
    return structuredClone(state);
  };
  f.options = {
    state, owner, w, settings: { chainId: 8453, routerAddress }, routerAbi: [], command,
    storage: {
      getItem: key => f.journal.get(key) || null,
      setItem: (key, value) => {
        if (f.journalFails && JSON.parse(value).hash) throw new Error('Storage unavailable');
        f.journal.set(key, value);
      },
      removeItem: key => f.journal.delete(key),
    },
    status: { textContent: '' },
  };
  f.optionsFor = id => ({ ...f.options, item: api.campaignRewards(state, claimId)
    .find(item => item.asset === id || item.kind === id) });
  return f;
}

test('review and worker eligibility determine owed rows; missing awards are not invented', async () => {
  const f = await fixture();
  assert.deepEqual(f.api.firstProjectRewards(f.state, f.claimId).map(item => item.status), ['approved', 'approved', 'owed']);
  f.campaign.bonusAwards = [];
  f.campaign.supporterToken.eligibleWallets = [];
  assert.deepEqual(f.api.firstProjectRewards(f.state, f.claimId).map(item => item.status), ['unavailable', 'unavailable', 'unavailable']);
  f.state.claims[0].status = 'submitted';
  assert.ok(f.api.firstProjectRewards(f.state, f.claimId).every(item => item.status === 'not-earned'));
  f.state.claims[0].application = 'decentbusking';
  assert.deepEqual(f.api.firstProjectRewards(f.state, f.claimId), []);
});

test('ETH and Ommm bonuses use their own asset, exact units and the worker gift reference', async () => {
  for (const asset of ['eth', 'ommm']) {
    const f = await fixture(), options = f.optionsFor(asset);
    await f.api.sendFirstProjectReward(options);
    const { args } = f.writes.find(item => item.name === 'payout');
    assert.equal(args[0], ethers.id('decentcanopy-promotionals'));
    assert.equal(args[1], f.api.REWARD_ASSETS[asset].address);
    assert.equal(args[2], options.item.wallet);
    assert.equal(args[3], BigInt(options.item.amountUnits));
    assert.equal(args[4], ethers.id(`decentbusking:promotions:v1:8453:campaign-1:${options.item.wallet}:${asset}-${f.claimId}`));
    assert.equal(args[5], ethers.id('TheJollyLaMa/DecentCanopy'));
    assert.equal(f.commands[0].action, 'prepare-gift');
    assert.ok(f.commands.every(command => command.giftId === `${asset}-${f.claimId}`));
    assert.equal(f.journal.size, 0);
    assert.match(options.status.textContent, /paid and verified/);
    assert.equal(f.state.claims[0].status, 'approved', 'bonus must not mark the base reward paid');
  }
});

test('Supporter delivery transfers one existing token from the admin and confirms via worker', async () => {
  const f = await fixture(), options = f.optionsFor('supporter');
  await f.api.sendFirstProjectReward(options);
  assert.deepEqual(f.writes, [{ name: 'transfer', args: [options.owner, options.item.wallet, 75n, 1n, '0x'] }]);
  assert.equal(f.commands[0].action, 'prepare-supporter');
  assert.ok(f.commands.every(command => command.tokenKey === options.item.id));
  assert.equal(f.journal.size, 0);
  assert.match(options.status.textContent, /delivered and verified/);
});

test('a gift locked in the campaign NFT escrow is released from it with the worker workRef, else the wallet sends', async () => {
  const { NFT_ESCROW, nftEscrowId, supporterWorkLabel } = await import('../scripts/vendor/busking/nft-escrow.mjs');
  const f = await fixture(), options = f.optionsFor('supporter'), reward = options.item;
  f.state.features.nftEscrow = NFT_ESCROW.version;
  let held = 1n;
  f.escrow = { address: NFT_ESCROW.address, held: async () => held, release: Object.assign(async (...args) => {
    f.writes.push({ name: 'release', args });
    return { hash: f.hash, wait: async () => { f.confirmed = true; return { status: 1 }; } };
  }, { staticCall: async () => true }) };
  await f.api.sendFirstProjectReward(options);
  assert.deepEqual(f.writes, [{ name: 'release', args: [nftEscrowId(ethers, 'campaign', f.campaign.id), reward.token.contract, 75n,
    reward.wallet, 1n, ethers.id(supporterWorkLabel(f.campaign.id, reward.wallet, reward.id))] }]);
  assert.match(options.status.textContent, /delivered and verified/);

  const g = await fixture(), empty = g.optionsFor('supporter');
  g.state.features.nftEscrow = NFT_ESCROW.version;
  g.escrow = { ...f.escrow, held: async () => 0n };
  await g.api.sendFirstProjectReward(empty);
  assert.deepEqual(g.writes.map(w => w.name), ['transfer']);

  const h = await fixture();
  h.state.features.nftEscrow = NFT_ESCROW.version;
  h.campaign.giftEscrow = true;
  h.escrow = g.escrow;
  await assert.rejects(h.api.sendFirstProjectReward(h.optionsFor('supporter')), /No verified NFT/);
  h.escrow.held = async () => { throw new Error('Escrow offline'); };
  await assert.rejects(h.api.sendFirstProjectReward(h.optionsFor('supporter')), /Escrow offline/);
  assert.deepEqual(h.writes, []);
});

test('split Canopy Payroll routes the second ETH and #79 to the new creator without paying the referrer leg', async () => {
  const { splitReferralPayload } = await import('../scripts/canopy-referral-plan.mjs');
  const f = await fixture(splitReferralPayload({ title: 'Fixture only', rewardUnits: '12', creatorRewardUnits: '31', maxAwards: 2,
    startsAt: '2026-12-01T12:00:00Z', endsAt: '2026-12-08T12:00:00Z', claimDeadline: '2026-12-15T12:00:00Z' }));
  const claim = f.state.claims[0], subject = claim.subjectWallet;
  await f.api.sendFirstProjectReward(f.optionsFor('eth'));
  const {args} = f.writes[0];
  assert.deepEqual(args.slice(0, 5), [ethers.id('dcanopy-referral'), ethers.ZeroAddress, subject, 31n,
    ethers.id(`decentcanopy:promotions:v1:8453:${claim.campaignId}:${subject}:eth-${claim.id}`)]);
  assert.equal(f.optionsFor('supporter').item.status, 'owed');
  const cashReceipt = f.hash;
  f.hash = '0x' + 'cd'.repeat(32);
  const { NFT_ESCROW, nftEscrowId, supporterWorkLabel } = await import('../scripts/vendor/busking/nft-escrow.mjs');
  f.state.features.nftEscrow = NFT_ESCROW.version;
  f.escrow = { address: NFT_ESCROW.address, held: async () => 2n, release: Object.assign(async (...args) => {
    f.writes.push({ name: 'release', args });
    return { hash: f.hash, wait: async () => ({ status: 1 }) };
  }, { staticCall: async () => true }) };
  await f.api.sendFirstProjectReward(f.optionsFor('supporter'));
  const token = f.campaign.supporterRewards[0];
  assert.deepEqual(f.writes[1], { name: 'release', args: [nftEscrowId(ethers, 'campaign', claim.campaignId), token.contract, 79n, subject, 1n,
    ethers.id(supporterWorkLabel(claim.campaignId, subject, `${token.contract}:79`))] });
  assert.deepEqual(f.api.campaignRewards(f.state, claim.id).map(x => [x.status, x.txHash]), [['paid', cashReceipt], ['delivered', f.hash]]);
  assert.equal(claim.status, 'approved');
  assert.ok(f.commands.every(c => c.wallet === subject));
  assert.equal(f.journal.size, 0);
});

test('recipient enablement preserves identity and is its own wallet step before the payout, with no browser dialog', async () => {
  const f = await fixture();
  f.recipientApproved = false;
  await f.api.sendFirstProjectReward(f.optionsFor('eth'));
  assert.deepEqual(f.writes.map(write => write.name), ['enable', 'payout']);
  assert.deepEqual(f.writes[0].args, [f.state.claims[0].wallet, ethers.id('existing-identity'), true]);
  assert.match(f.options.status.textContent, /paid and verified/);
  const g = await fixture();
  g.recipientApproved = false;
  g.rejectWallet = true;
  await g.api.sendFirstProjectReward(g.optionsFor('ommm'));
  assert.equal(g.writes.length, 0);
  assert.equal(g.commands.length, 0, 'nothing was reserved, so there is nothing to release');
  assert.match(g.options.status.textContent, /Cancelled in your wallet/);
});

test('owner, network, review, stock and worker checks stop writes', async () => {
  for (const setup of [
    f => { f.options.w.address = f.state.claims[0].wallet; },
    f => { f.wrongChain = true; }, f => { f.walletChanged = true; },
    f => { f.noStock = true; }, f => { f.not1155 = true; },
    f => { f.state.claims[0].status = 'submitted'; },
    f => { f.state.features.campaignSupporterRewards = false; },
    f => { f.commandError = 'Promotions changed; refresh'; },
  ]) {
    const f = await fixture();
    setup(f);
    await assert.rejects(f.api.sendFirstProjectReward(f.optionsFor('supporter')));
    assert.equal(f.writes.length, 0);
  }
});

test('pending rewards survive reload, reject resend/release with a hash and reconcile once', async () => {
  for (const asset of ['eth', 'supporter']) {
    const f = await fixture(), options = f.optionsFor(asset);
    f.pending = true;
    await f.api.sendFirstProjectReward(options);
    assert.equal(f.api.rewardJournal(options.storage, options.item).hash, f.hash);
    await assert.rejects(f.api.sendFirstProjectReward(f.optionsFor(asset)), /not ready/);
    await assert.rejects(f.api.releaseFirstProjectReward({
      ...f.optionsFor(asset), reason: 'Inspected wallet', confirmNoBroadcast: true,
    }), /unbroadcast/);
    f.confirmed = true;
    await f.api.reconcileFirstProjectReward(f.optionsFor(asset));
    assert.equal(f.journal.size, 0);
    assert.equal(f.writes.length, 1);
    const g = await fixture();
    g.confirmed = true;
    await g.api.sendFirstProjectReward(g.optionsFor(asset));
    assert.equal(g.commands.filter(command => command.action.startsWith('reconcile')).length, 1);
  }
});

test('wrong receipts and journal failures never report delivery or permit duplicate sends', async () => {
  for (const failure of ['badReceipt', 'journalFails']) {
    const f = await fixture(), options = f.optionsFor('supporter');
    f[failure] = true;
    await assert.rejects(f.api.sendFirstProjectReward(options), failure === 'journalFails' ? /Supporter sent as 0x.*journal failed/ : /Wrong recipient/);
    assert.equal(f.writes.length, 1);
    assert.equal(f.journal.size, 1);
    await assert.rejects(f.api.sendFirstProjectReward(f.optionsFor('supporter')), /not ready/);
  }
});

test('rejecting the wallet prompt releases the reservation at once, for ETH, Ommm and Supporter gifts', async () => {
  for (const asset of ['eth', 'ommm', 'supporter']) {
    const f = await fixture(), options = f.optionsFor(asset), nft = asset === 'supporter';
    f.rejectWallet = true;
    await f.api.sendFirstProjectReward(options);
    assert.equal(f.writes.length, 0);
    assert.deepEqual(f.commands.map(command => command.action), nft ? ['prepare-supporter', 'release-supporter-preparation'] : ['prepare-gift', 'release-gift-preparation']);
    const release = f.commands[1];
    assert.equal(release.confirmNoBroadcast, true);
    assert.match(release.reason, /before broadcast/);
    assert.equal(f.optionsFor(asset).item.status, nft ? 'owed' : 'approved');
    assert.equal(f.journal.size, 0);
    assert.match(options.status.textContent, /Cancelled in your wallet/);
    f.rejectWallet = false;
    await f.api.sendFirstProjectReward(f.optionsFor(asset));
    assert.equal(f.writes.length, 1, 'the released gift can be sent again');
    assert.match(options.status.textContent, nft ? /delivered and verified/ : /paid and verified/);
  }
});

test('a failed automatic release points at the manual release, which still needs a reason; verified reverts clear the journal', async () => {
  for (const asset of ['ommm', 'supporter']) {
    const f = await fixture(), options = f.optionsFor(asset);
    f.rejectWallet = true;
    f.failRelease = true;
    await assert.rejects(f.api.sendFirstProjectReward(options), /reservation was not released.*Release unsent/);
    assert.equal(f.writes.length, 0);
    assert.equal(f.journal.size, 0);
    f.failRelease = false;
    await assert.rejects(f.api.releaseFirstProjectReward({ ...f.optionsFor(asset), confirmNoBroadcast: true }), /recording a reason/);
    await f.api.releaseFirstProjectReward({ ...f.optionsFor(asset), confirmNoBroadcast: true, reason: 'Wallet rejected; no broadcast in history' });
    assert.equal(f.optionsFor(asset).item.status, asset === 'supporter' ? 'owed' : 'approved');
    assert.equal(f.journal.size, 0);
    f.rejectWallet = false;
    f.pending = true;
    await f.api.sendFirstProjectReward(f.optionsFor(asset));
    f.reverted = true;
    await f.api.reconcileFirstProjectReward(f.optionsFor(asset));
    assert.equal(f.journal.size, 0);
    assert.match(f.options.status.textContent, /Reverted attempt verified/);
  }
});

test('a rejection after the transaction hash is known is never released', async () => {
  for (const asset of ['eth', 'supporter']) {
    const f = await fixture();
    f.reconcileRejected = true;
    await assert.rejects(f.api.sendFirstProjectReward(f.optionsFor(asset)), /Signature rejected/);
    assert.equal(f.writes.length, 1);
    assert.equal(f.api.rewardJournal(f.options.storage, f.optionsFor(asset).item).hash, f.hash);
    assert.ok(!f.commands.some(command => command.action.startsWith('release')));
  }
});

test('cancelling a claim payout in the wallet puts the claim back to approved; a paid one clears its journal', async () => {
  const f = await fixture(), claim = { id: 'claim-9', wallet: f.state.claims[0].wallet, status: 'approved' }, calls = [];
  const command = async next => {
    calls.push(next);
    if (next.action === 'prepare-payment') claim.status = 'payment-pending';
    else if (next.action === 'release-payment-preparation') { if (f.failRelease) throw new Error('Worker unavailable'); claim.status = 'approved'; }
    else if (next.action === 'reconcile') claim.status = 'paid';
    return { claims: [structuredClone(claim)] };
  };
  const pay = () => f.api.payClaim({ w: f.options.w, settings: f.options.settings, routerAbi: [], claim, fund: f.api.FIRST_PROJECT_FUND,
    asset: f.api.REWARD_ASSETS.eth, amountUnits: '10000000000000000', reference: 'decentcanopy:test:claim-9', key: 'pay-claim-9',
    storage: f.options.storage, status: f.options.status, command });
  f.rejectWallet = true;
  await pay();
  assert.deepEqual(calls.map(next => next.action), ['prepare-payment', 'release-payment-preparation']);
  assert.equal(calls[1].confirmNoBroadcast, true);
  assert.equal(claim.status, 'approved');
  assert.equal(f.journal.size, 0);
  assert.match(f.options.status.textContent, /Cancelled in your wallet/);
  f.failRelease = true;
  calls.length = 0;
  await assert.rejects(pay(), /reservation was not released/);
  f.failRelease = false;
  f.rejectWallet = false;
  f.recipientApproved = false;
  await pay();
  assert.deepEqual(f.writes.map(write => write.name), ['enable', 'payout']);
  assert.equal(claim.status, 'paid');
  assert.equal(f.journal.size, 0);
});

test('corrupt browser journals block sends but an explicit verified receipt can recover them', async () => {
  const f = await fixture(), options = f.optionsFor('supporter');
  const key = f.api.rewardJournalKey(options.item);
  f.journal.set(key, '{broken');
  await assert.rejects(f.api.sendFirstProjectReward(options), /journal is unreadable/);
  assert.equal(f.writes.length, 0);
  f.campaign.supporterToken.deliveries.push({ wallet: options.item.wallet, tokenKey: options.item.id, status: 'transfer-pending' });
  f.confirmed = true;
  await f.api.reconcileFirstProjectReward({ ...options, txHash: f.hash });
  assert.equal(f.journal.size, 0);
});

test('Canopy signs the shared worker protocol and explicitly clears optional rewards in drafts', async () => {
  const { firstProjectAuthorization, firstProjectDraft } = await import('../scripts/first-project-campaigns.mjs');
  const wallet = ethers.Wallet.createRandom();
  const command = { revision: 4, action: 'prepare-gift', campaignId: 'campaign-1', giftId: 'eth-claim-1', wallet: wallet.address };
  const issuedAt = '2026-11-30T12:00:00Z';
  const expected = ['DecentCanopy Promotions authorization v1', `Wallet: ${wallet.address.toLowerCase()}`,
    'Origin: https://canopy.example', `Issued: ${issuedAt}`, `Command: ${JSON.stringify(command)}`].join('\n');
  const signature = await wallet.signMessage(firstProjectAuthorization({ address: wallet.address, origin: 'https://canopy.example', issuedAt, command }));
  assert.equal(ethers.verifyMessage(expected, signature), wallet.address);
  const draft = firstProjectDraft('2026-11-01T00:00:00Z', '2026-11-02T00:00:00Z', '2026-11-03T00:00:00Z');
  assert.deepEqual(draft.extraRewards, []);
  assert.deepEqual(draft.supporterRewards, []);
});

test('pinner and referral rewards need their own worker version and extra-reward list', async () => {
  const { rewardSupported } = await import('../scripts/first-project-settlement.mjs');
  const features = { canopyPinnerCampaign: 'pinner-eth-v2', supporterReferral: 'canopy-supporter-referral-v1',
    pinnerExtraRewards: ['usdc'], campaignExtraRewards: ['ommm'], campaignSupporterRewards: true };
  assert.equal(rewardSupported(features, { template: 'pinner', kind: 'bonus', asset: 'usdc' }), true);
  assert.equal(rewardSupported(features, { template: 'pinner', kind: 'bonus', asset: 'ommm' }), false, 'pinners use pinnerExtraRewards');
  assert.equal(rewardSupported(features, { template: 'supporter-referral', kind: 'bonus', asset: 'ommm' }), true);
  assert.equal(rewardSupported(features, { template: 'supporter-referral', kind: 'supporter' }), true);
  assert.equal(rewardSupported({ ...features, supporterReferral: 'old' }, { template: 'supporter-referral', kind: 'bonus', asset: 'ommm' }), false);
  assert.equal(rewardSupported(features, { template: 'unknown', kind: 'bonus', asset: 'eth' }), false);
});

test('approved pinner bonuses use the worker pinner-bonus award kind', async () => {
  const { campaignRewards } = await import('../scripts/first-project-settlement.mjs');
  const wallet = '0x' + '22'.repeat(20);
  const campaign = { id: 'pin-1', application: 'decentcanopy', template: 'pinner', qualificationVersion: 'pinner-eth-v2',
    fund: 'dcanopy-pinners', title: 'Hold the Canopy', status: 'published', asset: 'eth',
    extraRewards: [{ asset: 'usdc', rewardUnits: '50000', budgetUnits: '50000' }],
    bonusAwards: [{ id: 'usdc-k1', claimId: 'k1', kind: 'pinner-bonus', asset: 'usdc', amountUnits: '50000', wallet, status: 'approved' }] };
  const state = { campaigns: [campaign], claims: [{ id: 'k1', campaignId: 'pin-1', application: 'decentcanopy', wallet, status: 'approved' }] };
  assert.deepEqual(campaignRewards(state, 'k1').map(r => [r.kind, r.asset, r.status]), [['bonus', 'usdc', 'approved']]);
  campaign.bonusAwards[0].kind = 'campaign-bonus';
  assert.throws(() => campaignRewards(state, 'k1'), /does not match/);
});
