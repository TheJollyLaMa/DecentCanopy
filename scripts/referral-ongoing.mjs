// ♾ Ongoing Canopy referrals. Every creator on the Canopy finds their own 🔗 link in ✨ For You (no sign-up), and the
// steward gets an alert with one press that adds slots (topping up 🤝 dcanopy-referral only by what is missing) and
// renews the year before an ongoing offer runs dry. The producer pattern follows referral-release.mjs; the deposit
// follows canopy-campaign-editor.mjs deposit().
import { REFERRAL_FUND, canopyWide, canRefer, exactEth, expansionCoverage, ongoingDates, referralPrizes } from './canopy-referral-plan.mjs';
import { referralLink } from './canopy-campaign-rules.mjs';
import { referralStock } from './canopy-referral-manager.mjs';
import { contributeToFund } from './canopy-funds.mjs';
import { splitGiftCopies } from './vendor/busking/canopy-referral-split.mjs';
import { infoTip } from './vendor/busking/pinner-tip.mjs';

const DAY = 86400000, RENEW_WITHIN = 14 * DAY;
const LIVE = ['published', 'paused'];
const lower = value => String(value || '').toLowerCase();
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const tip = (lines, label) => `<span data-cc-tip="${esc(JSON.stringify(lines))}" data-cc-tip-label="${esc(label)}"></span>`;
const day = iso => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Newcomers who joined through a referrer and have not claimed yet: each needs a slot when they mint.
export function waitingNewcomers(state, c) {
  const claimed = new Set((state?.claims || []).filter(q => q.campaignId === c.id).map(q => q.subjectWallet));
  return (state?.members || []).filter(m => m.campaignId === c.id && m.referrer && m.wallet !== m.referrer && !claimed.has(m.wallet));
}

// What keeps an ongoing offer open: a slot for everyone waiting plus one for the next newcomer, and another year
// before it ends. Null when it needs nothing.
export function ongoingNeed(state, c, now = Date.now()) {
  if (!canopyWide(c) || !LIVE.includes(c.status) || !Number.isInteger(c.remainingAwards)) return null;
  const waiting = waitingNewcomers(state, c).length;
  const addSlots = Math.max(0, waiting + 1 - c.remainingAwards), renew = Date.parse(c.endsAt) - now < RENEW_WITHIN;
  if (!addSlots && !renew) return null;
  return { waiting, remaining: c.remainingAwards, addSlots, renew,
    ethUnits: (BigInt(c.rewardUnits) + BigInt(c.creatorRewardUnits)) * BigInt(addSlots), copies: splitGiftCopies({ ...c, maxAwards: addSlots }) };
}

export function stewardCard(c, need) {
  const label = [need.addSlots ? `⚸ Add ${plural(need.addSlots, 'slot')} · ${exactEth(need.ethUnits)}` : '', need.renew ? '♾ Renew a year' : '']
    .filter(Boolean).join(' · ');
  const facts = [need.addSlots ? `🎯 ${plural(need.remaining, 'slot')} left · 🌱 ${need.waiting} waiting` : '', need.renew ? `⏳ Ends ${day(c.endsAt)}` : '']
    .filter(Boolean).join(' · ');
  const lines = [...(need.addSlots ? ['🎯 One slot for each newcomer waiting, plus one free for the next',
    `⚸ Tops up 🤝 ${REFERRAL_FUND} only by what it is missing`, `🎁 Reserves ${need.copies} additional × #79`] : []),
  ...(need.renew ? ['♾ Keeps the offer open another year · claims keep their grace period'] : []), '🔒 Lock missing copies or extend escrow, then sign'];
  return `<article class="cc-card referral-ongoing"><header class="cc-card-head"><span class="cc-kind" aria-hidden="true">♾</span>
    <strong>${need.addSlots ? 'Referral slots are running out' : 'Ongoing referrals end soon'}</strong>${tip(lines, 'What this press does')}</header>
    <p class="cc-meta">${esc(c.title)} · ${esc(facts)}</p>
    <div class="rr-actions"><button type="button" class="toolbar-btn" data-referral-ongoing="${esc(c.id)}">${esc(label)}</button></div></article>`;
}

export function linkCard(c, { link, referred, earned, person }) {
  const list = referred.map(r => `<li class="cc-referred">${person(r.wallet)}<small>${r.claim ? '✦ minted' : '🌱 joined'}</small></li>`).join('');
  return `<article class="cc-card referral-ongoing"><header class="cc-card-head"><span class="cc-kind" aria-hidden="true">🔗</span>
    <strong>Bring a creator to the Canopy</strong>${tip(['🌳 You’re on the Canopy, so this link is yours · no sign-up',
    '🌱 A new creator opens it, connects, then publishes a first project', '✦ When they mint their first Supporter series, you both earn',
    '🔁 Once they’re on the Canopy, they get their own link too'], 'How your referral link works')}</header>
    <ul class="fp-rewards cc-rewards">${referralPrizes(c).map(s => `<li class="fp-reward">${esc(s)}</li>`).join('')}</ul>
    <div class="cc-row cc-link"><label class="fp-compact">🔗<span class="sr-only">My referral link</span><input readonly value="${esc(link)}" data-ro-link></label>
      <button type="button" class="fp-icon-btn" data-ro-copy aria-label="Copy my referral link">📋</button></div>
    <p class="cc-meta">♾ Ongoing · 🤝 ${referred.length} referred · 🎁 ${earned} earned${c.remainingAwards === 0 ? ' · ⏳ slots refill soon' : ''}</p>
    ${list ? `<ul class="cc-referred-list">${list}</ul>` : ''}</article>`;
}

export function mountReferralOngoing({ win = window, doc = document, root, api, person, progress, linkName = () => '', creators, notice, run,
  stock = referralStock, deposit = contributeToFund }) {
  const store = win.DecentForYouItems ||= new Map();
  let index = null, asked = false;
  const viewer = () => { const w = win.decentCanopyWallet; return w?.address && w.chainId === 8453 ? lower(w.address) : ''; };
  const offers = () => (api.state()?.campaigns || []).filter(canopyWide);
  function badge(count) {
    const target = doc.getElementById('admin-tree-button');
    if (!target) return;
    let node = target.querySelector(':scope > .referral-ongoing-badge');
    if (!node && !count) return;
    if (!node) { node = doc.createElement('span'); node.className = 'approval-badge referral-ongoing-badge'; node.setAttribute('role', 'status'); target.append(node); }
    node.textContent = `♾${count}`; node.hidden = !count;
    node.setAttribute('aria-label', `${count} ongoing referral offer${count === 1 ? '' : 's'} need slots or renewal`);
  }
  function render() {
    const state = api.state(), me = viewer(), steward = !!me && me === lower(api.owner()), now = Date.now();
    if (!asked && me && offers().length && creators) {
      asked = true;
      void creators().then(found => { if (found) { index = found; render(); } else asked = false; });
    }
    const alerts = steward ? offers().map(c => ({ c, need: ongoingNeed(state, c, now) })).filter(a => a.need) : [];
    if (root) {
      root.innerHTML = alerts.map(a => stewardCard(a.c, a.need)).join('');
      root.querySelectorAll('[data-cc-tip]').forEach(slot => {
        try { slot.replaceWith(infoTip(doc, JSON.parse(slot.dataset.ccTip), slot.dataset.ccTipLabel)); } catch { slot.remove(); }
      });
    }
    badge(alerts.length);
    store.set('referral-ongoing', alerts.map(({ c, need }) => ({ wallet: me, key: `referral-ongoing:${c.id}:${c.maxAwards}:${need.waiting}:${need.renew}`,
      html: stewardCard(c, need), ping: need.addSlots ? '♾ Referral slots are running out ✨' : '♾ Ongoing referrals end soon ✨' })));
    const links = !me ? [] : offers().filter(c => c.status === 'published' && now >= Date.parse(c.startsAt) && now < Date.parse(c.endsAt) &&
      canRefer(c, me, { index, members: state?.members || [] })).flatMap(c => {
      try {
        const r = progress(state, c.id, me);
        const link = referralLink(c.id, me, win.location.href, linkName(me));
        const html = linkCard(c, { link, referred: r.referred, earned: r.earned, person });
        // `link` also feeds 🔳 creator QR codes (creator-qr.mjs) for their optional "add my referral".
        return [{ wallet: me, key: `referral-link:${c.id}:${r.referred.length}:${r.earned}`, html, link,
          ping: r.referred.length ? '🤝 A creator joined through your link ✨' : '🔗 Your own referral link is ready ✨' }];
      } catch (error) { console.warn('[Canopy ongoing referral]', error); return []; }
    });
    store.set('referral-link', links);
    win.dispatchEvent(new win.CustomEvent('decentcanopy:for-you-items'));
  }
  // One press: read the fund and #79 stock, deposit only what is missing, then sign one expansion.
  async function grow(campaignId) {
    const before = api.state()?.campaigns?.find(c => c.id === campaignId), need = before && ongoingNeed(api.state(), before);
    if (!need) return notice('♾ Nothing to add · ↻ refresh');
    if (need.addSlots) {
      notice('🔎 Checking the referral fund and your #79 stock…');
      const plan = expansionCoverage(before, need.addSlots, { campaigns: api.state().campaigns, ...await stock(api, campaignId) });
      if (plan.missingCopies) throw new Error(`🎁 Your wallet needs ${plan.missingCopies} more DecentCanopy #79 · add them, then press again`);
      if (plan.missingEth) {
        notice(`⚸ Topping up ${exactEth(plan.missingEth)}…`);
        const w = await api.wallet();
        await deposit({ ethers: w.ethers, signer: w.signer, slug: REFERRAL_FUND, assetId: 'eth', amountUnits: plan.missingEth.toString(),
          storage: win.localStorage, onStep: text => notice(`✍️ ${text}`), onBroadcast: () => notice('⏳ Depositing on Base…') });
        await w.check();
        win.dispatchEvent(new win.CustomEvent('decentcanopy:funds-changed', { detail: { slug: REFERRAL_FUND, assetId: 'eth' } }));
      }
    }
    await api.refresh();
    const c = api.state().campaigns.find(x => x.id === campaignId);
    if (!c || c.maxAwards !== before.maxAwards || c.endsAt !== before.endsAt || c.status !== before.status) throw new Error('The offer changed · press again');
    const dates = need.renew ? ongoingDates(c) : null;
    notice('🔒 Checking the NFT reserve…');
    await api.command({ action: 'expand-canopy-referral', campaignId, addSlots: need.addSlots,
      ...(dates && dates.endsAt !== c.endsAt ? dates : {}) });
    const after = api.state().campaigns.find(x => x.id === campaignId);
    notice(`✅ ${after.title} · 🎯 ${plural(after.remainingAwards ?? need.addSlots, 'slot')} open · ♾ until ${day(after.endsAt)}`);
  }
  doc.addEventListener('click', event => {
    const button = event.target.closest('button[data-referral-ongoing], button[data-ro-copy]');
    if (!button || button.disabled) return;
    if (button.hasAttribute('data-ro-copy')) {
      const input = button.closest('.cc-link').querySelector('[data-ro-link]');
      win.navigator.clipboard.writeText(input.value).then(() => notice('🔗 Link copied · share it with a new creator.'),
        () => { input.select(); notice('Select and copy the link.'); });
      return;
    }
    button.disabled = true;
    void run(() => grow(button.dataset.referralOngoing)).finally(() => { button.disabled = false; render(); });
  });
  win.addEventListener('decentcanopy:canopy-campaigns', render);
  win.addEventListener('decentcanopy:wallet-change', render);
  return { render };
}
