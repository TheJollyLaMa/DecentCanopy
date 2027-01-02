// 🤝 For You: every member in this week's introductions gets one card; one press opens the Introductions panel in the Canopy.
// Reads data/introductions.json (written by tools/introductions, published when the steward merges the weekly PR).
// Live: only a published week. Beta (window.DECENT_BETA, set by the beta build): unpublished weeks too, "👀 View as",
// ?open=introductions&member=<slug>, a labelled sample week while no real week is on the beta, and 🤝 suggested map lines.
import { findMember, memberSlug, mountIntroductionsPanel } from './introductions-panel.mjs';

export const SAMPLE_URL = 'data/introductions/sample/index.json';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const tip = (lines, label) => `<span data-cc-tip="${esc(JSON.stringify(lines))}" data-cc-tip-label="${esc(label)}"></span>`;
const lower = value => String(value || '').toLowerCase();
const count = value => Math.max(0, Math.floor(Number(value) || 0));
const list = value => Array.isArray(value) ? value : [];
const DETAIL = /^data\/introductions\/[\w.-]+\/[\w.-]+\.json$/;

/** The beta build's signal, or null on the live Canopy. */
export const betaOf = win => { const beta = win?.DECENT_BETA; return beta && typeof beta === 'object' ? beta : null; };

/** The For You item for one wallet, or null: a published week (any week in beta) and a member listed in it, even with 0. */
export function introductionsItem(index, wallet, { beta = false } = {}) {
  const me = lower(wallet);
  if (!me || !index?.week || (index.published !== true && !beta)) return null;
  const member = findMember(index, { wallet: me });
  if (!member) return null;
  const n = count(member.count), fresh = count(member.fresh);
  const html = `<article class="cc-card introductions-card"><header class="cc-card-head"><span class="cc-kind" aria-hidden="true">${n ? '🤝' : '🪞'}</span>
    <strong>${n ? 'Your introductions this week' : 'How the Agency reads your repos'}</strong>${tip(['🔎 Each week the Agency reads the public repos on the Canopy map',
    '🤝 It suggests people whose working code fits where you are heading, and where yours fits theirs',
    '🌿 Suggestions only: act on what helps, ignore the rest'], 'What are introductions?')}</header>
    <div class="intro-chips"><span class="intro-chip">🤝 ${n} ${n === 1 ? 'introduction' : 'introductions'}</span><span class="intro-chip">🔔 ${fresh} fresh code</span>${
      index.published === true ? '' : '<span class="intro-chip" data-beta>🧪 not published</span>'}</div>
    <p class="cc-meta">📅 ${esc(index.week)} · from ${esc(index.reader?.repos ?? 'the')} public repos</p>
    <button type="button" class="intro-open" data-introductions-open data-member="${esc(memberSlug(member))}">${n ? '🤝 Open my introductions' : '🪞 See how the Agency reads your repos'}</button></article>`;
  return { wallet: me, key: `introductions:${index.week}:${n}:${fresh}`, html, ping: n ? '🤝 Your introductions this week ✨' : '🪞 See how the Agency reads your repos ✨' };
}

/** 🧪 Beta map lines: one per introduced pair, from the members' detail files. */
export function introductionLines(details) {
  const lines = new Map();
  for (const detail of details) {
    const a = lower(detail?.member?.wallet), slug = memberSlug(detail?.member);
    for (const intro of list(detail?.introductions)) {
      const b = lower(intro?.withMember?.wallet);
      if (!/^0x[0-9a-f]{40}$/.test(a) || !/^0x[0-9a-f]{40}$/.test(b) || a === b) continue;
      const pair = [a, b].sort().join(':');
      if (!lines.has(pair)) lines.set(pair, { a, b, member: slug, id: String(intro.id || ''), label: `${intro?.offer?.label || 'code'} → ${intro?.need?.label || 'need'}` });
    }
  }
  return [...lines.values()];
}

export function mountIntroductions({ win = window, doc = win.document, fetchImpl = (...args) => win.fetch(...args), url = 'data/introductions.json', sampleUrl = SAMPLE_URL } = {}) {
  const store = win.DecentForYouItems ||= new Map();
  let index = null, creators = null;
  const details = new Map();
  const beta = () => betaOf(win);
  const viewer = () => { const w = win.decentCanopyWallet; return w?.address && w.chainId === 8453 ? lower(w.address) : ''; };
  const json = async path => {
    const response = await fetchImpl(path, { cache: 'no-cache' });
    if (!response.ok) throw new Error(`Introductions unavailable (HTTP ${response.status})`);
    return response.json();
  };
  const detailOf = member => {
    const path = String(member?.detail || '');
    if (!DETAIL.test(path)) return Promise.resolve(null);
    if (!details.has(path)) details.set(path, json(path).catch(error => { details.delete(path); throw error; }));
    return details.get(path);
  };
  const picture = value => {
    try { return win.DecentCreatorImages?.imageUrl(value) || (/^https:\/\//.test(value) ? value : ''); } catch { return ''; }
  };
  const people = wallet => {
    const record = (creators?.creators || []).find(c => lower(c.record?.wallet) === lower(wallet))?.record;
    if (!record) return {};
    const project = list(record.projects).find(p => p?.image);
    return { name: record.name || '', avatar: record.avatar ? picture(record.avatar) : '', banner: project ? picture(project.image) : '' };
  };
  // The header orb sits behind the modal, so the panel offers the same connect press (as the Baskets link does).
  const connect = async () => {
    if (win.CanopyWalletAccounts?.available?.().length) return doc.getElementById('wallet-connect-button')?.click();
    const { walletAppRow } = await import('./wallet-app-links.mjs');
    doc.querySelector('#canopy-introductions [data-intro-body]')?.replaceChildren(walletAppRow(doc));
  };
  const panel = doc ? mountIntroductionsPanel({ win, doc, source: () => ({ index, beta: beta(), viewer: viewer() }), details: detailOf, people, connect }) : null;
  const render = () => {
    const item = introductionsItem(index, viewer(), { beta: !!beta() });
    store.set('introductions', item ? [item] : []);
    win.dispatchEvent(new win.CustomEvent('decentcanopy:for-you-items'));
    panel?.render();
  };
  win.addEventListener('decentcanopy:wallet-change', render);
  const open = ({ member = '', focus = '' } = {}) => panel?.open({ member: beta() ? member : '', focus });
  win.addEventListener('decentcanopy:introductions-open', event => open(event.detail || {}));
  if (doc) {
    doc.addEventListener('click', event => {
      const opener = event.target.closest?.('[data-introductions-open]');
      if (!opener) return;
      event.preventDefault();
      opener.closest('dialog:not(#canopy-introductions)')?.close();
      open({ member: opener.dataset.member || '', focus: opener.dataset.focus || '' });
    });
    const params = new URLSearchParams(win.location?.search || '');
    if (params.get('open') === 'introductions') open({ member: params.get('member') || '' });
  }
  async function drawLines() {
    const found = await Promise.all(list(index?.members).map(member => detailOf(member).catch(() => null)));
    win.CanopyIntroductionLines = introductionLines(found.filter(Boolean));
    win.dispatchEvent(new win.CustomEvent('decentcanopy:introduction-lines'));
  }
  const ready = (async () => {
    let failure = null;
    try { index = await json(url); } catch (error) { failure = error; }
    if (beta() && (!index?.week || !list(index?.members).length)) {
      try { index = { ...await json(sampleUrl), sample: true }; failure = null; } catch {}
    }
    if (failure) {
      console.warn('[Canopy introductions]', failure);
      panel?.fail(failure.message);
    }
    render();
    if (doc) {
      creators = await json('data/decent-creators.json').catch(() => null);
      panel?.render();
      if (beta() && index?.week) await drawLines().catch(error => console.warn('[Canopy introductions map]', error));
    }
  })();
  return { render, ready, open };
}
