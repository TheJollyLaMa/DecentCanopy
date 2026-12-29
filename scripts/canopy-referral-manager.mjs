// Published-offer rows, explicit fund top-ups and a prospective editor, adapted from
// DecentBusking's campaign-management.mjs and referral-campaign-editor.mjs at 7aa7780.
import { splitGiftCopies } from './vendor/busking/canopy-referral-split.mjs';
import { CANOPY_GIFT, REFERRAL_FUND, canopyWideReady, exactEth, expansionCoverage, isSplitReferral, ongoingDates, referralPrizes, splitCoverage, splitReady, splitReferralPayload } from './canopy-referral-plan.mjs';
import { giftGateReady, giftKey, readGiftLots, reservedCopies } from './campaign-gift-escrow.mjs';
import { contributionUnits, ROUTER_FUND_ABI, SETTLEMENT_ROUTER } from './canopy-funds.mjs';
import { CAMPAIGN_ASSETS, promotionMoney } from './vendor/busking/campaign-rules.mjs';
import { ENS_GIFT_DEFAULT_CAP_ETH, ENS_GIFT_MIN_LENGTH, checkEnsGiftName, ensGiftEthText, ensGiftReady, ENS_STATUS } from './canopy-ens-gift.mjs';
import { infoTip } from './vendor/busking/pinner-tip.mjs';

const DAY = 86400000;
const iso = ms => new Date(ms).toISOString();
const short = w => `${w.slice(0, 6)}…${w.slice(-4)}`;
const dateText = v => new Date(v).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const signedFields = c => JSON.stringify([c.title, c.criteria, c.terms, c.asset, c.rewardUnits, c.budgetUnits, c.creatorRewardUnits,
  c.creatorBudgetUnits, c.maxAwards, c.startsAt, c.endsAt, c.claimDeadline, [...(c.curatedReferrers || [])].sort(), !!c.referrerGift,
  c.ensNameGift ? [c.ensNameGift.capAsset, c.ensNameGift.capUnits, c.ensNameGift.minLength] : null, !!c.canopyReferrers]);
const TOKEN_ABI = ['function supportsInterface(bytes4) view returns(bool)', 'function balanceOf(address,uint256) view returns(uint256)'];
let current;

// The referral fund's spendable ETH (its allocation, capped by what the router holds) and the steward's #79 stock.
export async function referralStock(api, targetId) {
  const w = await api.wallet();
  if (!api.isAdmin()) throw new Error('Connect the steward on Base to check gift stock.');
  const { features, campaigns } = api.state();
  if (!giftGateReady(features)) throw new Error('The campaign service cannot verify NFT escrow yet.');
  const offers = campaigns.filter(c => c.application === 'decentcanopy' && (c.status !== 'draft' || c.id === targetId) &&
    c.supporterRewards?.some(t => giftKey(t) === giftKey(CANOPY_GIFT))).map(c => ({ ...c, supporterRewards: [CANOPY_GIFT] }));
  const tag = { blockTag: await w.provider.getBlockNumber() };
  const router = new w.ethers.Contract(SETTLEMENT_ROUTER, ROUTER_FUND_ABI, w.provider);
  const nft = new w.ethers.Contract(CANOPY_GIFT.contract, TOKEN_ABI, w.provider);
  const fid = w.ethers.id(REFERRAL_FUND), native = CAMPAIGN_ASSETS.eth.address;
  const [fund, paused, allowed, erc1155, allocated, actual, walletCopies, lots] = await Promise.all([
    router.funds(fid, tag), router.paused(tag), router.approvedAssets(native, tag), nft.supportsInterface('0xd9b67a26', tag),
    router.fundBalances(fid, native, tag), w.provider.getBalance(SETTLEMENT_ROUTER, tag.blockTag), nft.balanceOf(w.address, CANOPY_GIFT.tokenId, tag),
    readGiftLots({ ethers: w.ethers, provider: w.provider, features, campaigns: offers }),
  ]);
  await w.check();
  if (!fund.exists || !fund.active || paused || !allowed || !erc1155) throw new Error('The Base referral fund or the #79 collection is not available.');
  return { balanceUnits: allocated < actual ? allocated : actual, walletCopies,
    locked: reservedCopies(offers, lots, CANOPY_GIFT, w.address, targetId) };
}

async function coverage(api, state, draft) {
  return splitCoverage(draft, { campaigns: state.campaigns, ...await referralStock(api, draft.id), excludeId: draft.id });
}

export function openReferralManager({ api, doc = document, campaign = null, startsAt, payouts, people = [] }) {
  if (current?.open) current.close();
  const win = doc.defaultView;
  const el = (tag, css, text) => { const e = doc.createElement(tag); if (css) e.className = css; if (text != null) e.textContent = text; return e; };
  const dialog = el('dialog', 'canopy-campaign-blob cc-manager'), head = el('header', 'rc-head'), title = el('h3', 'rc-title');
  dialog.setAttribute('aria-label', 'Manage Canopy creator referral');
  const body = el('div', 'rc-rows'), status = el('p', 'rc-status'), footer = el('footer', 'rc-foot');
  status.setAttribute('role', 'status');
  let busy = false, snapshot = api.state(), source = campaign, uncertain = false;
  const say = (s = '', error = false) => { status.textContent = s; status.dataset.tone = error ? 'error' : ''; };
  const button = (text, fn, cls = 'rc-pill') => {
    const b = el('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  };
  const action = fn => async () => {
    if (busy) return;
    busy = true; say(); dialog.setAttribute('aria-busy', 'true'); body.inert = footer.inert = true;
    try {
      if (!api.isAdmin()) throw new Error('Connect the steward wallet on Base.');
      await api.withBusy(fn);
    } catch (e) { say(e.shortMessage || e.message, true); }
    finally { busy = false; dialog.removeAttribute('aria-busy'); body.inert = footer.inert = false; }
  };
  const close = button('✕', () => { if (!busy) dialog.close(); }); close.setAttribute('aria-label', 'Close referral manager');
  head.append(el('span', 'rc-badge', '🤝'), title, close);
  dialog.append(head, body, status, footer);
  const cleanup = () => { win.removeEventListener('decentcanopy:wallet-change', walletChanged); dialog.remove(); if (current === dialog) current = null; };
  // While a signed action runs, its own wallet check reports a real change here instead of the panel vanishing.
  const walletChanged = () => { if (dialog.open && !busy && !api.isAdmin()) dialog.close(); };
  win.addEventListener('decentcanopy:wallet-change', walletChanged);
  dialog.addEventListener('close', cleanup, { once: true });
  dialog.addEventListener('cancel', e => { if (busy) e.preventDefault(); });
  function row(label, content) {
    const r = el('div', 'cc-manage-row');
    r.append(el('strong', '', label), typeof content === 'string' ? el('span', '', content) : content);
    body.append(r);
    return r;
  }
  function field(label, value, type = 'text') {
    const wrap = el('label', 'cc-manage-field'), input = el('input');
    input.type = type; input.value = value ?? ''; input.autocomplete = 'off';
    wrap.append(el('span', '', label), input); body.append(wrap);
    return input;
  }
  const openFund = assetId => win.dispatchEvent(new win.CustomEvent('decentcanopy:fund-us-open', { detail: { slug: REFERRAL_FUND, assetId } }));
  const refresh = async (authenticated = false) => {
    snapshot = authenticated ? await api.command({ action: 'view' }) : await api.refresh();
    if (!api.isAdmin() || !dialog.open) throw new Error('The steward wallet or open manager changed; reopen it.');
    return snapshot;
  };
  function checkSplit() {
    if (!splitReady(snapshot.features)) throw new Error('Preview only: the service has not enabled two-recipient Canopy referrals. Nothing was signed or funded.');
  }
  // A one-off .eth name for a participant, outside the published basket. A pre-picked name is approved at once.
  function giftName() {
    const display = w => people.find(p => p.wallet === w)?.name || short(w);
    const awards = source.ensGiftAwards || [];
    for (const a of awards) row(`🪪 ${display(a.wallet)}`, `${(ENS_STATUS[a.ensName.status] || ['', a.ensName.status]).join(' ')}${a.ensName.name ? ` · ${a.ensName.name}` : ''}`);
    // Referrers and the newcomers they brought (a member with a referrer, or a claim's subject) can each be gifted at any time.
    const joined = (snapshot.members || []).filter(m => m.campaignId === source.id);
    const claims = (snapshot.claims || []).filter(q => q.campaignId === source.id);
    const newcomers = new Set([...joined.filter(m => m.referrer).map(m => m.wallet), ...claims.map(q => q.subjectWallet).filter(Boolean)]);
    const wallets = [...new Set([...joined.map(m => m.wallet), ...(source.curatedReferrers || []), ...claims.map(q => q.wallet), ...newcomers])]
      .filter(w => !awards.some(a => a.wallet === w));
    if (!wallets.length) return;
    const wrap = el('label', 'cc-manage-field'), who = el('select');
    for (const w of wallets) {
      const o = el('option', '', `${display(w)} · ${newcomers.has(w) ? '🌱 newcomer' : '🔗 referrer'}`); o.value = w; who.append(o);
    }
    wrap.append(el('span', '', '🪪 Gift a .eth name to'), who); body.append(wrap);
    const label = field('Name (blank: they pick)', ''); label.placeholder = 'yourname'; label.maxLength = 70; label.spellcheck = false;
    const capInput = field('Max price (ETH, on Ethereum)', ENS_GIFT_DEFAULT_CAP_ETH); capInput.inputMode = 'decimal';
    body.append(button('✍️ Sign .eth gift', action(async () => {
      const wallet = who.value, capUnits = contributionUnits(capInput.value, 'eth').toString();
      if (BigInt(capUnits) <= 0n) throw new Error('Set a max price above 0 ETH.');
      const pick = label.value.trim() ? await checkEnsGiftName(label.value, { capUnits, minLength: ENS_GIFT_MIN_LENGTH }, { ethers: win.ethers }) : null;
      await refresh(true);
      const c = snapshot.campaigns.find(c => c.id === source.id);
      if (!c || c.status !== source.status) throw new Error('The offer changed. Reopen it to review.');
      if ((c.ensGiftAwards || []).some(a => a.wallet === wallet)) throw new Error('This wallet already has a .eth gift in this offer.');
      if (!win.confirm(`Gift ${pick ? pick.name : 'a .eth name they pick'} to ${display(wallet)} (${wallet})?\n` +
        `One year, up to ${ensGiftEthText(capUnits)}${pick ? ` (now ${ensGiftEthText(pick.priceWei)})` : ''}, paid on Ethereum from your steward wallet when you press 🪪 Register in Payroll.`)) return;
      snapshot = await api.command({ action: 'grant-ens-name', campaignId: source.id, wallet, capUnits, ...(pick ? { label: pick.label } : {}), revision: snapshot.revision });
      source = snapshot.campaigns.find(c => c.id === source.id); active();
      say(pick ? `🪪 ${pick.name} approved · press 🪪 Register in Payroll.` : '🪪 Gift offered · they pick a name in Campaigns.');
    })));
  }
  // A newcomer whose saved inviter is not on this offer's list cannot join; move that shared record to a listed referrer.
  function moveInviter(referrers, display) {
    const valid = w => /^0x[0-9a-f]{40}$/.test(w);
    const who = field('🧭 Newcomer wallet', ''); who.placeholder = '0x…'; who.spellcheck = false;
    const wrap = el('label', 'cc-manage-field'), to = el('select');
    for (const w of referrers) { const o = el('option', '', display(w)); o.value = w; to.append(o); }
    const steward = String(api.owner() || '').toLowerCase();
    to.value = referrers.includes(steward) ? steward : referrers[0];
    wrap.append(el('span', '', 'Joins through'), to); body.append(wrap);
    const saved = el('p', 'rc-help'); body.append(saved);
    const show = () => {
      const w = who.value.trim().toLowerCase(), r = valid(w) ? api.inviterOf(w) : null;
      saved.textContent = !valid(w) ? 'Paste the wallet of a newcomer who sees “Another inviter is saved for you”.'
        : r ? `Saved inviter: ${display(r.referrer)}` : 'No saved inviter yet · they can pick on the referral link';
    };
    who.addEventListener('input', show); show();
    body.append(button('🧭 Sign inviter move', action(async () => {
      const wallet = who.value.trim().toLowerCase(), referrer = to.value, before = api.inviterOf(wallet)?.referrer;
      if (!valid(wallet)) throw new Error('Paste the newcomer’s 0x wallet.');
      if (wallet === referrer) throw new Error('A newcomer cannot invite themselves.');
      if (before && before !== referrer && !win.confirm(`Move ${display(wallet)}’s inviter from ${display(before)} to ${display(referrer)}?\n` +
        'This replaces their saved inviter in every Decent app; the old one stays in its history.')) return;
      const check = await api.correctInviter({ campaignId: source.id, wallet, referrer,
        reason: `Steward moved this inviter in DecentCanopy so the newcomer can join “${source.title}” through ${referrer}` });
      show();
      say(check.problem ? `Inviter saved · ${check.problem}` : `✅ ${display(wallet)} can now pick ${display(referrer)} on the referral link.`, !!check.problem);
    })));
  }
  // One signature turns a curated offer into the ongoing one: anyone with a published Canopy profile refers with their own link.
  function ongoing() {
    const tip = infoTip(doc, ['🌳 Anyone with a published Canopy profile refers with their own 🔗 link · no sign-up',
      '⏳ Runs a year · extend any time', '🎯 Rates, slots and joins stay as they are', '♾ Can’t be switched back'], 'About ongoing referrals');
    const go = button('♾ Make it ongoing', action(async () => {
      const { endsAt, claimDeadline } = ongoingDates(source);
      say('🔎 Checking the offer…');
      await refresh();
      const c = snapshot.campaigns.find(c => c.id === source.id);
      if (!c || signedFields(c) !== signedFields(source)) throw new Error('The offer changed. Reopen it to review.');
      snapshot = await api.command({ action: 'expand-canopy-referral', campaignId: source.id, addSlots: 0, canopyReferrers: true,
        ...(endsAt === source.endsAt ? {} : { endsAt, claimDeadline }), revision: snapshot.revision }, undefined, say);
      source = snapshot.campaigns.find(c => c.id === source.id); active();
      say(`♾ Ongoing until ${dateText(source.endsAt)} · every creator on the Canopy has their 🔗 link now.`);
    }), 'rc-run');
    const wrap = el('div', 'cc-manage-row cc-manage-action');
    wrap.append(go, tip); body.append(wrap);
  }
  function active() {
    body.replaceChildren(); footer.replaceChildren(); say(); title.textContent = source.title;
    row('Offer', source.status);
    row('Mint window', `${dateText(source.startsAt)} → ${dateText(source.endsAt)}`);
    row('Claims close', dateText(source.claimDeadline));
    for (const text of referralPrizes(source)) { const [label, value] = text.split(': '); row(label, value); }
    const limit = source.curatedReferrers || [], members = (snapshot.members || []).filter(m => m.campaignId === source.id);
    const display = w => people.find(p => p.wallet === w)?.name || short(w);
    row('Referrers', source.canopyReferrers ? `🌳 Anyone on the Canopy · no sign-up${limit.length ? ` · ${limit.map(display).join(' · ')}` : ''}`
      : limit.length ? limit.map(display).join(' · ') : `Open enrollment · ${members.length} joined`);
    row('Award slots', `${source.remainingAwards ?? 'Unknown'} of ${source.maxAwards} remaining`);
    row('Budget', isSplitReferral(source) ? exactEth(BigInt(source.budgetUnits) + BigInt(source.creatorBudgetUnits)) :
      [{ asset: source.asset, budgetUnits: source.budgetUnits }, ...(source.extraRewards || [])].map(x => promotionMoney(x.budgetUnits, CAMPAIGN_ASSETS[x.asset])).join(' + '));
    row('Allocation', REFERRAL_FUND);
    body.append(el('p', 'rc-allocation', 'A top-up adds funds, not prize money per person. To change who earns what, prepare a new offer. Existing joins and claims stay with this one.'));
    if (isSplitReferral(source) && !source.canopyReferrers && ['published', 'paused'].includes(source.status) && canopyWideReady(snapshot.features)) ongoing();
    if (source.status !== 'archived' && snapshot.features?.campaignManagement === 'campaign-management-v1') {
      const name = field('Campaign name', source.title); name.maxLength = 100;
      body.append(button('Save name', action(async () => {
        const next = name.value.trim();
        if (!next || next === source.title) throw new Error('Enter a different campaign name.');
        await refresh();
        const old = snapshot.campaigns.find(c => c.id === source.id);
        if (!old || old.title !== source.title) throw new Error('The campaign name changed. Reopen it to review.');
        if (!win.confirm(`Rename “${source.title}” to “${next}”? Rewards do not change.`)) return;
        snapshot = await api.command({ action: 'rename-campaign', campaignId: source.id, title: next, revision: snapshot.revision });
        source = snapshot.campaigns.find(c => c.id === source.id); active(); say('Name saved; accepted rewards are unchanged.');
      })));
    }
    if (['published', 'paused'].includes(source.status) && snapshot.features?.canopyReferralExpansion === 'canopy-referral-expansion-v1') {
      const slots = field('Additional slots', '0', 'number'); slots.min = 0; slots.step = 1;
      const end = field('Extend mint end (UTC)', source.endsAt.slice(0, 16), 'datetime-local');
      const deadline = field('Extend claim deadline (UTC)', source.claimDeadline.slice(0, 16), 'datetime-local');
      body.append(button('Review expansion', action(async () => {
        const stamp = (input, before) => input.value === before.slice(0, 16) ? before : iso(Date.parse(`${input.value}Z`));
        const addSlots = Number(slots.value), endsAt = stamp(end, source.endsAt), claimDeadline = stamp(deadline, source.claimDeadline);
        if (!Number.isSafeInteger(addSlots) || addSlots < 0 || source.maxAwards + addSlots > 10000 || Date.parse(endsAt) < Date.parse(source.endsAt) ||
          Date.parse(claimDeadline) < Math.max(Date.parse(source.claimDeadline), Date.parse(endsAt)) ||
          (!addSlots && endsAt === source.endsAt && claimDeadline === source.claimDeadline)) throw new Error('Add slots (up to 10,000 total) or extend a deadline; existing rights cannot be reduced.');
        await refresh();
        const c = snapshot.campaigns.find(c => c.id === source.id);
        if (!c || signedFields(c) !== signedFields(source)) throw new Error('The offer changed. Reopen it before expanding.');
        if (isSplitReferral(c)) {
          const plan = expansionCoverage(c, addSlots, { campaigns: snapshot.campaigns, ...await referralStock(api, c.id) });
          if (!plan.covered) throw new Error(`Still short ${exactEth(plan.missingEth)} / ${plan.missingCopies} × #79 after other promises.`);
        }
        snapshot = await api.command({ action: 'expand-canopy-referral', campaignId: source.id, addSlots, endsAt, claimDeadline, revision: snapshot.revision }, undefined, say);
        source = snapshot.campaigns.find(c => c.id === source.id); active(); say('Expansion saved. Per-person rewards are unchanged.');
      })));
    }
    if (['published', 'paused', 'closed'].includes(source.status) && ensGiftReady(snapshot.features)) giftName();
    if (isSplitReferral(source) && ['published', 'paused'].includes(source.status) && limit.length) moveInviter(limit, display);
    const setStatus = (status, prompt, done) => button(status === 'closed' ? '◼ Close offer' : '⌂ Archive offer', action(async () => {
      await refresh(true);
      const c = snapshot.campaigns.find(c => c.id === source.id);
      if (!c || c.status !== source.status) throw new Error('The offer changed. Reopen it to review.');
      if (!win.confirm(`${source.title}\n${prompt}`)) return;
      snapshot = await api.command({ action: 'status', campaignId: source.id, status, revision: snapshot.revision });
      source = snapshot.campaigns.find(c => c.id === source.id); active(); say(done);
    }));
    if (['published', 'paused'].includes(source.status)) footer.append(setStatus('closed',
      'Close to new joins and claims? Approved rewards still settle. This cannot be reopened.', 'Closed. Settle any approved rewards, then archive.'));
    if (source.status === 'closed') footer.append(setStatus('archived',
      'Archive this offer? The worker refuses while any claim, ETH reward or #79 delivery is outstanding.', 'Archived. It stays in the public record.'));
    footer.append(button('⚸ Top up fund', () => openFund(source.asset)), button('Payouts', () => { dialog.close(); payouts?.(source.id); }),
      button('New offer · change prizes', () => editor(null), 'rc-run'));
  }
  function editor(saved) {
    title.textContent = saved ? 'Edit split referral' : 'New creator referral';
    body.replaceChildren(); footer.replaceChildren(); say(); uncertain = false;
    const start = Math.max(Date.parse(startsAt || '') || 0, Math.ceil(Date.now() / 900000) * 900000);
    // A new offer is ongoing by default once the worker supports it: a year long, anyone on the Canopy refers.
    const ongoingDefault = !saved && canopyWideReady(snapshot?.features);
    const name = field('Offer title', saved?.title || 'Bring a Canopy creator'); name.maxLength = 100;
    const from = field('Start (UTC)', (saved?.startsAt || iso(start)).slice(0, 16), 'datetime-local');
    const end = field('Mint end (UTC)', (saved?.endsAt || iso(start + (ongoingDefault ? 365 : 7) * DAY)).slice(0, 16), 'datetime-local');
    const deadline = field('Claims close (UTC)', (saved?.claimDeadline || iso(start + (ongoingDefault ? 379 : 14) * DAY)).slice(0, 16), 'datetime-local');
    const ethInput = (label, amt) => { const input = field(label, amt ? exactEth(amt).split(' ')[0] : ''); input.inputMode = 'decimal'; input.placeholder = 'Choose exact ETH'; return input; };
    const ref = ethInput('Referrer · ETH per referral', saved?.rewardUnits), creator = ethInput('New creator · ETH per referral', saved?.creatorRewardUnits);
    row('New creator gift', '1 × DecentCanopy v0.1.0 Supporter #79 on Base');
    const giftWrap = el('label', 'cc-manage-field cc-manage-check'), gift = el('input');
    gift.type = 'checkbox'; gift.checked = !!saved?.referrerGift;
    giftWrap.append(gift, el('span', '', 'Referrer also receives one #79 (once per offer)')); body.append(giftWrap);
    const cap = field('Referral slots', saved?.maxAwards ?? 1, 'number'); cap.min = 1; cap.step = 1;
    const ensWrap = el('label', 'cc-manage-field cc-manage-check'), ens = el('input');
    ens.type = 'checkbox'; ens.checked = !!saved?.ensNameGift;
    ensWrap.append(ens, el('span', '', '🪪 Also offer each #79 recipient a .eth name for 1 year · they pick one or decline')); body.append(ensWrap);
    const ensCap = field('Max per .eth name (ETH, on Ethereum)', saved?.ensNameGift ? exactEth(saved.ensNameGift.capUnits).split(' ')[0] : ENS_GIFT_DEFAULT_CAP_ETH);
    ensCap.inputMode = 'decimal';
    const wideWrap = el('label', 'cc-manage-field cc-manage-check'), wide = el('input');
    wide.type = 'checkbox'; wide.checked = saved ? !!saved.canopyReferrers : ongoingDefault;
    wideWrap.append(wide, el('span', '', '🌳 Anyone on the Canopy refers · ♾ ongoing, no sign-up')); body.append(wideWrap);
    const refs = field('Allowed referrer wallets (optional)', (saved?.curatedReferrers || []).join(', '));
    refs.placeholder = 'Separate Base addresses with commas';
    const help = el('p', 'rc-help'); body.append(help);
    const total = el('p', 'rc-allocation'), stock = el('p', 'rc-help'); total.setAttribute('aria-live', 'polite'); body.append(total, stock);
    const date = (input, original) => original && original.slice(0, 16) === input.value ? original : iso(Date.parse(`${input.value}Z`));
    const payload = () => splitReferralPayload({ title: name.value, rewardUnits: contributionUnits(ref.value, 'eth').toString(),
      creatorRewardUnits: contributionUnits(creator.value, 'eth').toString(), maxAwards: Number(cap.value), curatedReferrers: refs.value, referrerGift: gift.checked,
      canopyReferrers: wide.checked,
      ensNameGift: ens.checked ? { capAsset: 'eth', capUnits: contributionUnits(ensCap.value, 'eth').toString(), minLength: ENS_GIFT_MIN_LENGTH } : null,
      startsAt: date(from, saved?.startsAt), endsAt: date(end, saved?.endsAt), claimDeadline: date(deadline, saved?.claimDeadline) });
    function sync() {
      stock.textContent = '';
      const ensReady = ensGiftReady(snapshot?.features), wideReady = canopyWideReady(snapshot?.features);
      ens.disabled = !ensReady && !ens.checked;
      wide.disabled = !wideReady && !wide.checked;
      help.textContent = wide.checked ? '🌳 Anyone with a published Canopy profile refers with their own link. Listed wallets may refer without one. New creators join through a referrer before publishing.'
        : 'An empty list allows any joined referrer. With a list, only those wallets may refer. Prior Busking musicians can qualify once as new Canopy creators. Join through the recorded inviter before publishing.';
      ensCap.closest('label').hidden = !ens.checked;
      let p;
      try {
        p = payload();
        const names = p.ensNameGift ? ` · up to ${splitGiftCopies(p)} × 🪪 .eth (≤ ${ensGiftEthText(p.ensNameGift.capUnits)} each on Ethereum + gas, from the steward wallet)` : '';
        total.textContent = `${p.maxAwards} × (${exactEth(p.rewardUnits)} + ${exactEth(p.creatorRewardUnits)}) = ${exactEth(BigInt(p.budgetUnits) + BigInt(p.creatorBudgetUnits))} and up to ${splitGiftCopies(p)} × #79${names}. 🔒 NFTs lock before publication until claims close.`;
      }
      catch (e) { total.textContent = 'Choose both ETH amounts, slots and dates to see the total. ' + e.message; }
      const ready = splitReady(snapshot?.features) && giftGateReady(snapshot.features) && (!ens.checked || ensReady) && (!wide.checked || wideReady);
      if (!splitReady(snapshot?.features)) stock.textContent = 'Preview only. The deployed worker does not yet support this split. No transfer or signature is requested.';
      else if (!giftGateReady(snapshot.features)) stock.textContent = 'Preview only. The campaign service cannot verify Base NFT escrow yet.';
      else if (ens.checked && !ensReady) stock.textContent = 'Preview only. The deployed worker does not yet support .eth name gifts.';
      else if (wide.checked && !wideReady) stock.textContent = 'Preview only. The deployed worker does not yet support ongoing Canopy-wide referrals.';
      save.disabled = !ready || !p || uncertain || !!saved && signedFields(p) === signedFields(saved);
      publish.disabled = !ready || !p || !saved || uncertain || signedFields(p) !== signedFields(saved);
      check.disabled = !p;
      topUp.disabled = !ready;
    }
    async function freshDraft() {
      await refresh(!!saved);
      checkSplit();
      if (saved) {
        const old = snapshot.campaigns.find(c => c.id === saved.id && c.status === 'draft' && isSplitReferral(c));
        if (!old || signedFields(old) !== signedFields(saved)) throw new Error('The saved draft changed. Reopen it from the calendar.');
      }
    }
    const check = button('Check coverage', action(async () => {
      const p = payload();
      await refresh();
      const plan = await coverage(api, snapshot, { ...p, id: saved?.id });
      stock.textContent = `${exactEth(plan.freeEth)} free after visible offers · ${plan.freeCopies} unreserved #79 in the steward wallet at this read. ` +
        (plan.covered ? 'Both awards and stock covered at this read.' : `Short ${exactEth(plan.missingEth)} and ${plan.missingCopies} × #79.`);
    }));
    const save = button('Sign · save draft', action(async () => {
      if (uncertain) throw new Error('Load signed drafts before retrying.');
      const p = payload();
      await freshDraft();
      const before = new Set(snapshot.campaigns.map(c => c.id));
      if (!win.confirm(`Save a draft only?\n${referralPrizes(p).join('\n')}\n${p.maxAwards} slots. No deposit or award will be sent.`)) return;
      try {
        snapshot = await api.command({ action: 'save', ...(saved ? { campaignId: saved.id } : {}), campaign: p, revision: snapshot.revision });
        const matches = snapshot.campaigns.filter(c => c.status === 'draft' && isSplitReferral(c) &&
          (saved ? c.id === saved.id : !before.has(c.id)) && signedFields(c) === signedFields(p));
        if (matches.length !== 1) throw new Error('The draft identity was not confirmed.');
        saved = matches[0]; editor(saved); say('Draft saved. Nothing is live or paid.');
      } catch (e) {
        // After a lost response, do not generate a second campaign ID on a blind retry.
        if (!['ACTION_REJECTED', 4001].includes(e.code)) { uncertain = true; sync(); throw new Error(`${e.message} Load signed drafts before retrying.`); }
        throw e;
      }
    }));
    const publish = button('Sign · publish', action(async () => {
      await freshDraft();
      if (!saved || signedFields(payload()) !== signedFields(saved)) throw new Error('Save and review this exact draft first.');
      const revision = snapshot.revision, plan = await coverage(api, snapshot, saved);
      if (!plan.covered) throw new Error(`Still short ${exactEth(plan.missingEth)} / ${plan.missingCopies} × #79 after other promises. Use Top up fund or adjust slots.`);
      snapshot = await api.command({ action: 'status', campaignId: saved.id, status: 'published', revision }, undefined, say);
      source = snapshot.campaigns.find(c => c.id === saved.id && c.status === 'published' && signedFields(c) === signedFields(saved));
      if (!source) throw new Error('Publication not confirmed. Refresh the calendar; do not create another offer.');
      active(); say('Published. Share this offer’s link, not a previous one.');
    }), 'rc-run');
    for (const input of [name, from, end, deadline, ref, creator, cap, refs, ensCap]) input.addEventListener('input', sync);
    gift.addEventListener('change', sync);
    ens.addEventListener('change', sync);
    wide.addEventListener('change', sync);
    body.append(check);
    if (source && source.status !== 'draft') footer.append(button('Back', active));
    const topUp = button('⚸ Top up fund', () => openFund('eth'));
    footer.append(topUp, save, publish); sync();
  }
  if (source && source.status !== 'draft') active(); else editor(source);
  doc.body.append(dialog); current = dialog; dialog.showModal();
  return dialog;
}
