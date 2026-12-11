// 🎁 Referral release: find the referred creator's first Supporter mint on Base, then walk claim → approve → pay → gifts.
// The steward gets a badge and one Release button; the referrer and the new creator get a ✨ For You card to claim.
import { isSplitReferral } from './canopy-referral-plan.mjs';
import { campaignRewards } from './first-project-settlement.mjs';

const MULTICALL3 = '0xcA11bde05977b3631167028862bE2a173976CA11';
const LOG_RPC = 'https://base-rpc.publicnode.com';
const SPAN = 40_000, MAX_SPANS = 150;
const OPEN = ['published', 'paused', 'closed'];
const lower = value => String(value || '').toLowerCase();
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Referred newcomers in claimable split offers that nobody has claimed for yet.
export function unclaimedReferrals(state, now = Date.now()) {
  const offers = (state?.campaigns || []).filter(c => isSplitReferral(c) && OPEN.includes(c.status) && now <= Date.parse(c.claimDeadline));
  return offers.flatMap(c => (state.members || [])
    .filter(m => m.campaignId === c.id && m.referrer && m.newcomer?.nextTokenId && m.wallet !== m.referrer &&
      !(state.claims || []).some(q => q.campaignId === c.id && q.subjectWallet === m.wallet))
    .map(m => ({ campaign: c, subject: lower(m.wallet), referrer: lower(m.referrer), newcomer: m.newcomer })));
}

// Where a recorded split claim stands. 'pending' means a payment is broadcast and waits for its receipt check.
export function claimStage(state, claim) {
  if (['submitted', 'needs-evidence'].includes(claim.status)) return 'review';
  if (claim.status === 'approved') return 'pay';
  if (claim.status === 'payment-pending') return 'pending';
  if (claim.status !== 'paid') return 'done';
  const items = campaignRewards(state, claim.id);
  if (items.some(i => ['approved', 'owed'].includes(i.status))) return 'rewards';
  return items.some(i => ['payment-pending', 'transfer-pending'].includes(i.status)) ? 'pending' : 'done';
}

// Everything still to release. `mints` maps `${campaignId}:${subject}` → { tokenId, mintTxHash }.
export function releaseQueue(state, mints, now = Date.now()) {
  const fresh = unclaimedReferrals(state, now).filter(r => mints.has(`${r.campaign.id}:${r.subject}`))
    .map(r => ({ ...r, stage: 'claim', mint: mints.get(`${r.campaign.id}:${r.subject}`) }));
  const claimed = (state?.claims || []).flatMap(claim => {
    const campaign = (state.campaigns || []).find(c => c.id === claim.campaignId);
    if (!isSplitReferral(campaign) || !OPEN.includes(campaign.status)) return [];
    let stage;
    try { stage = claimStage(state, claim); } catch { return []; }
    return stage === 'done' ? [] : [{ campaign, claim, stage, subject: lower(claim.subjectWallet), referrer: lower(claim.wallet),
      mint: { tokenId: claim.qualification?.tokenId, mintTxHash: claim.qualification?.mintTxHash } }];
  });
  return [...fresh, ...claimed];
}

// First series the newcomer minted after joining (the worker refuses any later one), and its mint transaction.
export async function findFirstMint({ ethers, provider, logProvider = provider, config, wallet, newcomer, storage }) {
  const me = lower(wallet), start = BigInt(newcomer.nextTokenId);
  const minter = new ethers.Interface(['function productCreator(uint256) view returns(address)',
    'event CreatorProjectLinked(uint256 indexed tokenId,address indexed creator,bytes32 indexed projectHash)']);
  const nft = new ethers.Contract(config.collectionAddress, ['function nextTokenId() view returns(uint256)'], provider);
  const next = await nft.nextTokenId(), end = next < start + 512n ? next : start + 512n;
  if (end <= start) return null;
  const ids = []; for (let id = start; id < end; id += 1n) ids.push(id);
  const multi = new ethers.Contract(MULTICALL3,
    ['function aggregate3((address target,bool allowFailure,bytes callData)[]) view returns((bool success,bytes returnData)[])'], provider);
  const rows = await multi.aggregate3(ids.map(id => ({ target: config.minterAddress, allowFailure: true,
    callData: minter.encodeFunctionData('productCreator', [id]) })));
  const index = rows.findIndex(r => r.success && lower(minter.decodeFunctionResult('productCreator', r.returnData)[0]) === me);
  if (index < 0) return null;
  const tokenId = ids[index].toString(), memo = `decentcanopy:referral-mint:${me}:${tokenId}`;
  const saved = storage?.getItem(memo);
  if (/^0x[0-9a-f]{64}$/.test(saved || '')) return { tokenId, mintTxHash: saved };
  const topics = [minter.getEvent('CreatorProjectLinked').topicHash, ethers.toBeHex(ids[index], 32), ethers.zeroPadValue(me, 32)];
  const head = await logProvider.getBlockNumber(), floor = Number(newcomer.blockNumber) || 0;
  for (let to = head, spans = 0; to >= floor && spans < MAX_SPANS; to -= SPAN, spans += 1) {
    const logs = await logProvider.getLogs({ address: config.minterAddress, topics, fromBlock: Math.max(floor, to - SPAN + 1), toBlock: to });
    const hit = logs.find(l => !l.removed);
    if (hit) {
      const mintTxHash = lower(hit.transactionHash);
      try { storage?.setItem(memo, mintTxHash); } catch {}
      return { tokenId, mintTxHash };
    }
  }
  return null;
}

const STEP = { claim: '🧾 File the claim', review: '👀 Approve', pay: '💸 Pay the referrer', rewards: '✦ Send the new creator’s gifts', pending: '🔎 Check receipts in Payouts' };
const ROADMAP = ['claim', 'review', 'pay', 'rewards'];

export function releaseCard(item, { person, steward }) {
  const at = ROADMAP.indexOf(item.stage);
  const canClaim = item.stage !== 'claim' || [item.referrer, item.subject].includes(lower(steward));
  const proof = item.mint?.mintTxHash ? `<a class="rr-link" href="https://basescan.org/tx/${esc(item.mint.mintTxHash)}" target="_blank" rel="noopener">✦ Supporter #${esc(item.mint.tokenId)} ↗</a>` : '';
  const steps = ROADMAP.map((s, i) => `<li class="${i < at ? 'done' : i === at ? 'current' : ''}">${STEP[s]}</li>`).join('');
  const action = item.stage === 'pending' ? `<p class="fp-muted">${STEP.pending} below</p>`
    : canClaim ? `<button type="button" class="toolbar-btn" data-referral-release="${esc(item.campaign.id)}|${esc(item.subject)}">🎁 Release</button>`
      : `<p class="fp-muted">⏳ Waiting for ${person(item.referrer)} or ${person(item.subject)} to tap Claim in their ✨ For You</p>`;
  return `<article class="cc-card referral-release"><div class="cc-card-head"><span aria-hidden="true">🎁</span>
    <strong>${person(item.subject)} minted · referred by ${person(item.referrer)}</strong></div>
    <p class="cc-meta">${esc(item.campaign.title)} ${proof}</p><ol class="rr-steps">${steps}</ol>${action}</article>`;
}

export function claimCard(item, me, { person }) {
  const other = me === item.subject ? item.referrer : item.subject;
  return `<article class="cc-card referral-claim"><div class="cc-card-head"><span aria-hidden="true">🎁</span>
    <strong>Your referral reward is ready</strong></div>
    <p>${me === item.subject ? 'Your first Supporter series' : `${person(other)}’s first Supporter series`} (#${esc(item.mint.tokenId)}) is minted. One tap files the claim for you both; a steward then releases the rewards.</p>
    <button type="button" class="toolbar-btn" data-referral-claim="${esc(item.campaign.id)}|${esc(item.subject)}">🎁 Claim</button></article>`;
}

export function mountReferralRelease({ win = window, doc = document, root, api, config, person, notice, run, pay, sendReward }) {
  const store = win.DecentForYouItems ||= new Map();
  const mints = new Map();
  let reading = null;
  const viewer = () => lower(win.decentCanopyWallet?.address);
  const steward = () => lower(api.owner());
  function badge(count) {
    const target = doc.getElementById('admin-tree-button');
    if (!target) return;
    let node = target.querySelector(':scope > .referral-badge');
    if (!node && !count) return;
    if (!node) { node = doc.createElement('span'); node.className = 'approval-badge referral-badge'; node.setAttribute('role', 'status'); target.append(node); }
    node.textContent = `🎁${count}`; node.hidden = !count;
    node.setAttribute('aria-label', `${count} referral reward${count === 1 ? '' : 's'} ready to release`);
  }
  function render() {
    const state = api.state(), me = viewer(), isSteward = !!me && me === steward();
    const queue = state ? releaseQueue(state, mints) : [];
    if (root) root.innerHTML = isSteward && queue.length ? `<h4>🎁 Referral rewards to release</h4>${queue.map(i => releaseCard(i, { person, steward: me })).join('')}` : '';
    badge(isSteward ? queue.filter(i => i.stage !== 'pending').length : 0);
    const mine = queue.filter(i => i.stage === 'claim' && me && [i.referrer, i.subject].includes(me));
    store.set('referral-claim', mine.map(i => ({ wallet: me, key: `referral-claim:${i.campaign.id}:${i.subject}`,
      html: claimCard(i, me, { person }), ping: '🎁 Your referral reward is ready ✨' })));
    win.dispatchEvent(new win.CustomEvent('decentcanopy:for-you-items'));
  }
  async function detect() {
    const state = api.state(), me = viewer(), ethers = win.ethers;
    if (!state || !ethers || !config()) return render();
    const todo = unclaimedReferrals(state).filter(r => me === steward() || [r.referrer, r.subject].includes(me))
      .filter(r => !mints.has(`${r.campaign.id}:${r.subject}`));
    if (!todo.length || reading) return render();
    reading = (async () => {
      const provider = new ethers.JsonRpcProvider('https://mainnet.base.org', 8453, { staticNetwork: true });
      const logProvider = new ethers.JsonRpcProvider(LOG_RPC, 8453, { staticNetwork: true });
      try {
        for (const r of todo) {
          try {
            const found = await findFirstMint({ ethers, provider, logProvider, config: config(), wallet: r.subject, newcomer: r.newcomer, storage: win.localStorage });
            if (found) mints.set(`${r.campaign.id}:${r.subject}`, found);
          } catch (error) { console.warn('[Canopy referral release]', error); }
        }
      } finally { provider.destroy(); logProvider.destroy(); reading = null; render(); }
    })();
    return reading;
  }
  const itemFor = (campaignId, subject) => releaseQueue(api.state(), mints).find(i => i.campaign.id === campaignId && i.subject === subject);
  async function claim(campaignId, subject) {
    const item = itemFor(campaignId, subject);
    if (item?.stage !== 'claim') throw new Error('Nothing to claim here; ↻ refresh');
    await api.refresh();
    await api.command({ action: 'claim', campaignId, mintTxHash: item.mint.mintTxHash, subjectWallet: subject });
  }
  // Each step opens its own wallet prompt. Stop as soon as a step makes no progress (cancelled or failed).
  async function release(campaignId, subject) {
    for (let guard = 0; guard < 8; guard += 1) {
      const item = itemFor(campaignId, subject);
      if (!item || item.stage === 'pending') break;
      const before = `${item.stage}:${item.claim?.status}:${item.claim ? JSON.stringify(campaignRewards(api.state(), item.claim.id).map(i => i.status)) : ''}`;
      notice(`🎁 ${STEP[item.stage]}…`);
      if (item.stage === 'claim') await claim(campaignId, subject);
      else if (item.stage === 'review') {
        await api.refresh();
        await api.command({ action: 'review', claimId: item.claim.id, decision: 'approved', confirmParticipantReview: true,
          reason: `Released from the 🎁 referral card after checking Supporter #${item.mint.tokenId} (mint ${item.mint.mintTxHash}) on Base.` });
      } else if (item.stage === 'pay') await pay(item.claim);
      else if (item.stage === 'rewards') {
        const reward = campaignRewards(api.state(), item.claim.id).find(i => ['approved', 'owed'].includes(i.status));
        await sendReward(reward);
      }
      await api.refresh();
      const after = itemFor(campaignId, subject);
      const now = after ? `${after.stage}:${after.claim?.status}:${after.claim ? JSON.stringify(campaignRewards(api.state(), after.claim.id).map(i => i.status)) : ''}` : 'done';
      if (now === before) break;
    }
    const left = itemFor(campaignId, subject);
    notice(!left ? '🎉 Referral released · everyone is paid' : left.stage === 'pending' ? '⏳ Sent · check the receipt below' : `Next: ${STEP[left.stage]}`);
  }
  doc.addEventListener('click', event => {
    const button = event.target.closest('[data-referral-release], [data-referral-claim]');
    if (!button || button.disabled) return;
    const [campaignId, subject] = (button.dataset.referralRelease || button.dataset.referralClaim).split('|');
    button.disabled = true;
    void run(async () => {
      if (button.dataset.referralRelease) await release(campaignId, subject);
      else { await claim(campaignId, subject); notice('🧾 Claimed · a steward releases the rewards.'); }
    }).finally(() => { button.disabled = false; render(); });
  });
  win.addEventListener('decentcanopy:wallet-change', () => void detect());
  return { detect, render };
}
