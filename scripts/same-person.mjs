// 🔗 One person, one referral. Wallets don't prove people, so nothing here blocks anyone: the steward sees ❓ hints and
// ✅ confirmations beside waiting newcomers, a newcomer can say "that's me" themselves, and the first join keeps the credit.
// Worker contract: join { invitedAs, sharedBrowser }, steward `same-person-ask`, newcomer `same-person` (DecentBusking
// "one person, one referral"). People render with canopy-campaigns.mjs person() (wallet-display.mjs personHtml).
const WALLET = /^0x[0-9a-f]{40}$/;
export const SEEN_WALLETS_KEY = 'decentcanopy:seen-wallets';
const SEEN_MAX = 10, LIVE = ['published', 'paused', 'closed'];
export const SAME_PERSON_TIP = ['Wallets don’t prove people.', '❓ = hint, ✅ = confirmed.', 'First join keeps the credit.'];
const lower = value => String(value || '').toLowerCase();
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const tip = (lines, label) => `<span data-cc-tip="${esc(JSON.stringify(lines))}" data-cc-tip-label="${esc(label)}"></span>`;
const time = iso => Date.parse(iso || '') || 0;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ── 🖥 This browser's wallets ──
export function seenWallets(storage) {
  try {
    const list = JSON.parse(storage?.getItem(SEEN_WALLETS_KEY) || '[]');
    return Array.isArray(list) ? [...new Set(list.map(lower).filter(w => WALLET.test(w)))].slice(0, SEEN_MAX) : [];
  } catch { return []; }
}
export function rememberWallet(storage, wallet) {
  const me = lower(wallet);
  if (!WALLET.test(me)) return seenWallets(storage);
  const list = [me, ...seenWallets(storage).filter(w => w !== me)].slice(0, SEEN_MAX);
  try { storage?.setItem(SEEN_WALLETS_KEY, JSON.stringify(list)); } catch {}
  return list;
}

// ── Canopy referral records ──
const canopyReferral = c => c?.application === 'decentcanopy' && c.template === 'supporter-referral';
const canopyIds = state => new Set((state?.campaigns || []).filter(canopyReferral).map(c => c.id));
const creatorOf = (index, wallet) => index?.creators?.find(c => lower(c.record?.wallet) === wallet)?.record || null;
const claimed = (state, m) => (state?.claims || []).some(q => q.campaignId === m.campaignId && lower(q.subjectWallet) === lower(m.wallet));
const referred = m => !!m.referrer && lower(m.wallet) !== lower(m.referrer);
/** The wallet's first join through a referrer in any Canopy referral offer. */
export function referralJoin(state, wallet) {
  const me = lower(wallet), ids = canopyIds(state);
  return (state?.members || []).filter(m => ids.has(m.campaignId) && lower(m.wallet) === me && referred(m))
    .sort((a, b) => time(a.joinedAt) - time(b.joinedAt))[0] || null;
}
/** Newcomers who joined through a referrer and have not claimed yet: each needs a slot when they mint.
 * A newcomer counted with their first join (`sameAs`) never claims, so they wait for nothing. */
export function waitingNewcomers(state, c) {
  return (state?.members || []).filter(m => m.campaignId === c.id && referred(m) && !m.sameAs && !claimed(state, m));
}
const sameAskOpen = m => !!m?.sameAsk?.wallet && !m.sameAs &&
  !(m.sameAnswer && lower(m.sameAnswer.wallet) === lower(m.sameAsk.wallet) && time(m.sameAnswer.at) >= time(m.sameAsk.at));
/** The connected wallet's open steward question, if any. */
export const openSameAsk = (state, wallet) => (state?.members || [])
  .filter(m => canopyIds(state).has(m.campaignId) && lower(m.wallet) === lower(wallet)).find(sameAskOpen) || null;

/** The newest other wallet this browser used that is already on the Canopy (a creator or a Canopy referral member),
 * when `me` still has something to answer. Wallets linked to the same profile are the worker's business, not a hint. */
export function browserTwin(state, index, seen, me) {
  const self = lower(me), links = state?.profileLinks || {}, ids = canopyIds(state);
  if (!WALLET.test(self)) return null;
  const mine = referralJoin(state, self);
  if (mine && (mine.sameAs || mine.sharedBrowser || mine.sameAnswer || claimed(state, mine))) return null;
  const profile = w => lower(links[w]?.recordWallet) || w;
  for (const wallet of seen.map(lower)) {
    if (!WALLET.test(wallet) || wallet === self || profile(wallet) === profile(self)) continue;
    const join = referralJoin(state, wallet), creator = !!creatorOf(index, wallet);
    if (!join && !creator && !(state?.members || []).some(m => ids.has(m.campaignId) && lower(m.wallet) === wallet)) continue;
    // After joining, only an earlier join (or a creator already on the Canopy) keeps the credit.
    if (mine && join && time(join.joinedAt) > time(mine.joinedAt)) continue;
    return { wallet, referralJoin: join, creator, joined: mine };
  }
  return null;
}

// ── ❓ hints and ✅ confirmations for the steward ──
const SHARED_HOSTS = /(^|\.)(github\.io|github\.com|gitlab\.com|linktr\.ee|instagram\.com|x\.com|twitter\.com|facebook\.com|tiktok\.com|youtube\.com|youtu\.be|soundcloud\.com|bandcamp\.com|medium\.com|linkedin\.com|threads\.net|bsky\.app|warpcast\.com|farcaster\.xyz|t\.me|discord\.gg|spotify\.com|patreon\.com|ko-fi\.com|giveth\.io|gitcoin\.co|opensea\.io|zora\.co|notion\.site|google\.com)$/;
/** A website's owner key: its hostname, or host + path on platforms many people share; IPFS paths key by CID. */
export function siteKey(value) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch { return ''; }
  if (!/^https?:$/.test(url.protocol)) return '';
  const cid = url.pathname.match(/^\/ip[fn]s\/([^/]+)/);
  if (cid) return `ipfs:${cid[1].toLowerCase()}`;
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (!SHARED_HOSTS.test(host)) return host;
  const path = decodeURIComponent(url.pathname).toLowerCase().replace(/\/+$/, '');
  return path ? `${host}${path}` : '';
}
function mediaKey(value) {
  const text = String(value || '').trim();
  const cid = text.match(/^ipfs:\/\/(?:ipfs\/)?([^/?#]+)/i) || text.match(/\/ipfs\/([^/?#]+)/i);
  return cid ? `ipfs:${cid[1].toLowerCase()}` : text.toLowerCase();
}
const ensNames = record => [record?.ens, ...(record?.projects || []).map(p => p?.ens)].map(lower).filter(n => n.endsWith('.eth'));
const sites = record => [record?.website, ...(record?.projects || []).map(p => p?.website)].map(siteKey).filter(Boolean);
const squash = value => String(value || '').normalize('NFKC').toLowerCase().replace(/\s+/g, '');
/** Case- and space-insensitive; either name containing the other matches. */
export const namesMatch = (a, b) => { const x = squash(a), y = squash(b); return !!x && !!y && (x.includes(y) || y.includes(x)); };

/** Rows `{ kind, icon, text, confirmed, wallet? }` for one wallet; `wallet` is the other person. Confirmed rows come first. */
export function samePersonSignals(state, index, wallet) {
  const me = lower(wallet), ids = canopyIds(state), rows = [], links = state?.profileLinks || {};
  const add = row => { if (!rows.some(r => r.kind === row.kind && r.wallet === row.wallet)) rows.push(row); };
  const mine = (state?.members || []).filter(m => ids.has(m.campaignId) && lower(m.wallet) === me);
  for (const m of mine) {
    if (m.sameAs?.wallet) add({ kind: 'same-as', icon: '🙋', text: 'counted with', wallet: lower(m.sameAs.wallet), confirmed: true });
    if (m.sameAnswer?.answer === 'no') add({ kind: 'said-not', icon: '🙅', text: 'said not', wallet: lower(m.sameAnswer.wallet), confirmed: true });
  }
  const record = lower(links[me]?.recordWallet);
  const aliases = [record, lower(links[me]?.currentWallet), ...Object.keys(links).filter(w => record && lower(links[w]?.recordWallet) === record)]
    .map(lower).filter(w => WALLET.test(w) && w !== me);
  for (const alias of new Set(aliases)) add({ kind: 'linked', icon: '🔗', text: 'same profile as', wallet: alias, confirmed: true });
  for (const m of mine) {
    if (m.sharedBrowser) add({ kind: 'shared-browser', icon: '🖥', text: 'shared browser', confirmed: false });
    if (sameAskOpen(m)) add({ kind: 'asked', icon: '🔗', text: 'asked if same as', wallet: lower(m.sameAsk.wallet), confirmed: false });
  }
  const own = creatorOf(index, me);
  const invitedAs = mine.map(m => m.invitedAs).find(Boolean);
  if (invitedAs && own?.name && !namesMatch(invitedAs, own.name)) add({ kind: 'invited-as', icon: '🎟', text: `invited as “${invitedAs}”`, confirmed: false });
  if (own) {
    const mySites = new Set(sites(own)), myEns = new Set(ensNames(own)), myAvatar = own.avatar ? mediaKey(own.avatar) : '';
    for (const other of index?.creators || []) {
      const them = lower(other.record?.wallet);
      if (!WALLET.test(them) || them === me) continue;
      if (sites(other.record).some(s => mySites.has(s))) add({ kind: 'website', icon: '🌐', text: 'same website as', wallet: them, confirmed: false });
      if (myAvatar && other.record.avatar && mediaKey(other.record.avatar) === myAvatar) add({ kind: 'avatar', icon: '🖼', text: 'same avatar as', wallet: them, confirmed: false });
      if (ensNames(other.record).some(n => myEns.has(n))) add({ kind: 'ens', icon: '🪪', text: 'same ENS as', wallet: them, confirmed: false });
    }
  }
  for (const m of mine.filter(m => referred(m) && !m.sameAs && !claimed(state, m))) {
    const c = state.campaigns.find(x => x.id === m.campaignId), waiting = waitingNewcomers(state, c).length;
    if (LIVE.includes(c.status) && Number.isInteger(c.remainingAwards) && waiting > c.remainingAwards) {
      add({ kind: 'slots', icon: '👥', text: `${plural(waiting, 'newcomer')} wait for ${plural(c.remainingAwards, 'slot')}`, confirmed: false });
    }
  }
  // A confirmed same person already says it; their hints would only repeat it.
  const sure = new Set(rows.filter(r => ['same-as', 'linked'].includes(r.kind)).map(r => r.wallet));
  return rows.filter(r => r.confirmed || !r.wallet || !sure.has(r.wallet)).sort((a, b) => Number(b.confirmed) - Number(a.confirmed));
}

/** Who to ask about `wallet` in this offer: the earliest other waiting newcomer is A and the later join is B.
 * Alone, a hint naming another member of this offer is A (the worker links members of one offer only).
 * Null once asked, answered or counted. */
export function askPair(state, index, wallet, campaignId) {
  const me = lower(wallet), c = (state?.campaigns || []).find(x => x.id === campaignId);
  if (!c) return null;
  const waiting = waitingNewcomers(state, c), self = waiting.find(m => lower(m.wallet) === me);
  if (!self) return null;
  const order = (a, b) => time(a.joinedAt) - time(b.joinedAt) || lower(a.wallet).localeCompare(lower(b.wallet));
  const first = waiting.filter(m => m !== self).sort(order)[0];
  let pair;
  if (first) {
    const [a, b] = [first, self].sort(order);
    pair = { campaignId, wallet: lower(b.wallet), other: lower(a.wallet) };
  } else {
    const joined = new Set((state?.members || []).filter(m => m.campaignId === campaignId).map(m => lower(m.wallet)));
    const hint = samePersonSignals(state, index, me).find(r => !r.confirmed && joined.has(r.wallet));
    if (!hint) return null;
    pair = { campaignId, wallet: me, other: hint.wallet };
  }
  const b = waiting.find(m => lower(m.wallet) === pair.wallet);
  if (!b || b.sameAs || lower(b.sameAsk?.wallet) === pair.other || lower(b.sameAnswer?.wallet) === pair.other) return null;
  return pair;
}

export function signalChips(rows, person) {
  if (!rows.length) return '';
  return `<span class="sp-chips">${rows.map(r => `<span class="sp-chip ${r.confirmed ? 'is-sure' : 'is-hint'}">` +
    `<span class="sp-mark" role="img" aria-label="${r.confirmed ? 'Confirmed' : 'Hint, unconfirmed'}">${r.confirmed ? '✅' : '❓'}</span>` +
    `<span aria-hidden="true">${r.icon}</span> ${esc(r.text)}${r.wallet ? ` ${person(r.wallet)}` : ''}</span>`).join('')}` +
    `${tip(SAME_PERSON_TIP, 'About same-person hints')}</span>`;
}

/** Chips plus the steward's one-press ask for one newcomer. `shown` lists newcomers with their own row in this view,
 * so a pair's button sits on its later join (B) when B is listed too. */
export function samePersonFlags(state, index, wallet, campaignId, { person, shown = [] }) {
  const me = lower(wallet), chips = signalChips(samePersonSignals(state, index, me), person);
  const pair = askPair(state, index, me, campaignId);
  const ask = pair && (pair.wallet === me || !shown.includes(pair.wallet))
    ? `<button type="button" class="toolbar-btn sp-ask" data-same-ask="${esc(pair.campaignId)}|${esc(pair.wallet)}|${esc(pair.other)}">🔗 Ask if same person</button>` : '';
  return chips || ask ? `<div class="sp-flags">${chips}${ask}</div>` : '';
}

/** ✨ For You for a newcomer the steward asked. */
export function askCard(m, { person, nameOf }) {
  const other = lower(m.sameAsk.wallet), ref = `${esc(m.campaignId)}|${esc(other)}`;
  return `<article class="cc-card same-person-ask"><header class="cc-card-head"><span class="cc-kind" aria-hidden="true">🔗</span>
    <strong>Are you also ${person(other)}? One person, one referral.</strong>${tip([`👀 A steward saw hints that this wallet and ${nameOf(other)} may be one person`,
    '🤝 Each person earns one Canopy referral · the first join keeps the credit', '🙋 Yes counts this wallet with your first join',
    '🙅 No keeps this join as it is · a steward still reviews every release'], 'Why we ask')}</header>
    <div class="rr-actions"><button type="button" class="toolbar-btn" data-same-answer="yes" data-same-ref="${ref}">🙋 Yes, that’s me</button>
      <button type="button" class="toolbar-btn sp-quiet" data-same-answer="no" data-same-ref="${ref}">🙅 No</button></div></article>`;
}
export const countedCard = (m, { person }) => `<article class="cc-card same-person-ask"><header class="cc-card-head"><span class="cc-kind" aria-hidden="true">✅</span>
    <strong>Counted with your first join</strong></header><p class="cc-meta">🙋 ${person(m.sameAs.wallet)} keeps the referral · one person, one referral</p></article>`;

/** The browser alert before (or right after) a newcomer's referral join. */
export function twinAlert(twin, { person, attrs = '' }) {
  return `<div class="sp-alert" data-same-twin="${esc(twin.wallet)}"><p>🔗 This browser also used ${person(twin.wallet)}. Is that you too? One person, one referral.</p>
    <div class="cc-row"><button type="button" class="toolbar-btn" data-cc-same="me"${attrs}>🙋 That’s me</button>
      <button type="button" class="toolbar-btn sp-quiet" data-cc-same="not"${attrs}>🙅 Not me</button></div></div>`;
}
/** What "🙋 That's me" says when it cannot sign anything for this wallet. */
export const twinStop = (twin, name) => twin.referralJoin ? `Your first join as ${name} counts. Switch your wallet to it to continue.`
  : `🌳 ${name} is already on the Canopy. Switch your wallet to it to continue.`;

const COUNTED_FOR = 14 * 86400000;
/** Remembers wallets, shows newcomers their ask in ✨ For You, and sends the steward's ask and the newcomer's answer. */
export function mountSamePerson({ win = window, doc = document, api, person, nameOf = w => w, notice, run }) {
  const store = win.DecentForYouItems ||= new Map();
  const viewer = () => { const w = win.decentCanopyWallet; return w?.address && w.chainId === 8453 ? lower(w.address) : ''; };
  const remember = () => { if (win.decentCanopyWallet?.address) rememberWallet(win.localStorage, win.decentCanopyWallet.address); };
  function render() {
    const state = api.state(), me = viewer(), ids = canopyIds(state), now = Date.now();
    const mine = me ? (state?.members || []).filter(m => ids.has(m.campaignId) && lower(m.wallet) === me) : [];
    store.set('same-person', [
      ...mine.filter(sameAskOpen).map(m => ({ wallet: me, key: `same-person-ask:${m.campaignId}:${lower(m.sameAsk.wallet)}`, waiting: true,
        html: askCard(m, { person, nameOf }), ping: '🔗 One question about your referral ✨' })),
      ...mine.filter(m => m.sameAs?.wallet && now - time(m.sameAs.at) < COUNTED_FOR).map(m => ({ wallet: me,
        key: `same-person-done:${m.campaignId}:${lower(m.sameAs.wallet)}`, html: countedCard(m, { person }), ping: '✅ Counted with your first join ✨' })),
    ]);
    win.dispatchEvent(new win.CustomEvent('decentcanopy:for-you-items'));
  }
  doc.addEventListener('click', event => {
    const button = event.target.closest('button[data-same-ask], button[data-same-answer]');
    if (!button || button.disabled) return;
    button.disabled = true;
    void run(async () => {
      await api.refresh();
      if (button.dataset.sameAsk) {
        const [campaignId, wallet, other] = button.dataset.sameAsk.split('|');
        await api.command({ action: 'same-person-ask', campaignId, wallet, other });
        notice(`🔗 Asked ${nameOf(wallet)} · they answer in their ✨ For You`);
      } else {
        const [campaignId, other] = button.dataset.sameRef.split('|'), answer = button.dataset.sameAnswer;
        await api.command({ action: 'same-person', campaignId, other, answer });
        notice(answer === 'yes' ? '✅ Counted with your first join' : '🙅 Thanks · a steward still reviews every release');
      }
    }).finally(() => { button.disabled = false; render(); });
  });
  win.addEventListener('decentcanopy:wallet-change', () => { remember(); render(); });
  win.addEventListener('decentcanopy:canopy-campaigns', render);
  remember();
  return { render };
}
