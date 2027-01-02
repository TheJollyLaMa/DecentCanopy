// 🤝 For You: every member in this week's introductions gets one card; one press opens the Introductions panel in the Canopy.
// Reads data/introductions.json (written by tools/introductions, published when the steward merges the weekly PR).
// Live: only a published week (card, panel and 🤝 map lines). Beta (window.DECENT_BETA, set by the beta build): unpublished weeks too,
// "👀 View as" and ?open=introductions&member=<slug>. Reader v3 adds connections.json: neon map lines per pair, ?open=introductions&pair=<id>.
import { findMember, memberSlug, mountIntroductionsPanel } from './introductions-panel.mjs';
import { infoTip } from './vendor/busking/pinner-tip.mjs';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const tip = (lines, label) => `<span data-cc-tip="${esc(JSON.stringify(lines))}" data-cc-tip-label="${esc(label)}"></span>`;
const lower = value => String(value || '').toLowerCase();
const count = value => Math.max(0, Math.floor(Number(value) || 0));
const list = value => Array.isArray(value) ? value : [];
const DETAIL = /^data\/introductions\/[\w.-]+\/[\w.-]+\.json$/;
const WALLET = /^0x[0-9a-f]{40}$/;
const STATES = new Set(['suggested', 'connected', 'bonded']);
export const LIT_KEY = 'decentcanopy:introductions-lit';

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

/** 🗺️ Reader v3 map lines: one per connection, one hairline per strand; own-repo strands ring the member's blip. */
export function connectionLines(data, index) {
  const wallet = person => lower(person?.wallet || findMember(index, { slug: memberSlug(person) })?.wallet);
  const lines = [];
  for (const conn of list(data?.connections)) {
    const a = wallet(conn?.a), b = wallet(conn?.b), strands = list(conn?.strands);
    if (!WALLET.test(a) || !WALLET.test(b) || a === b || !conn?.id) continue;
    lines.push({ id: String(conn.id), pair: String(conn.id), a, b, state: STATES.has(conn.state) ? conn.state : 'suggested',
      count: count(conn.count ?? strands.length), score: Math.max(0, Math.min(1, Number(conn.score) || 0)), member: memberSlug(conn.a),
      label: `${conn.a?.name || memberSlug(conn.a)} ⇄ ${conn.b?.name || memberSlug(conn.b)}`,
      strands: strands.map(st => ({ id: String(st?.id || ''), score: Math.max(0, Math.min(1, Number(st?.score) || 0)), strength: st?.strength || 'faint', kind: st?.kind || '' })) });
  }
  const self = list(data?.self).map(entry => ({ wallet: wallet(entry), slug: memberSlug(entry), pair: `self:${memberSlug(entry)}`, count: list(entry?.strands).length,
    strands: list(entry?.strands).map(st => String(st?.id || '')) })).filter(entry => WALLET.test(entry.wallet) && entry.count);
  return { lines, self };
}

const LEGEND_TIP = ['✨ Each hairline is one reason two members could help each other: more reasons, brighter line',
  '💗 Pink, almost touching: suggested · the number in the gap is how many reasons',
  '🩵 Cyan, joined: connected · they already met on GitHub', '💚 Lime, glowing: bonded · code already merged across',
  '🔢 Tap a number to see that pair', '🪞 A ring: your own repos could help each other'];
function legend(doc, index, { beta, filtered }) {
  const wrap = doc.querySelector('.spiral-canvas-wrap');
  if (!wrap) return;
  let box = wrap.querySelector('.intro-map-legend');
  if (!box) {
    box = doc.createElement('div');
    box.className = 'intro-map-legend';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'Introductions on the map');
    wrap.append(box);
  }
  box.innerHTML = `<button type="button" class="intro-legend-open" data-introductions-open title="Open introductions">🤝 ${esc(index.week)}${beta && index.published !== true ? ' 🧪' : ''}</button>
    ${[['suggested', 'suggested'], ['connected', 'connected'], ['bonded', 'bonded']].map(([key, word]) => `<span class="intro-legend-key" data-state="${key}"><i aria-hidden="true"></i>${word}</span>`).join('')}
    <span data-legend-tip></span>${filtered ? '<button type="button" class="intro-legend-clear" data-intro-legend-clear>🔎 filtered ✕</button>' : ''}`;
  box.querySelector('[data-legend-tip]').replaceWith(infoTip(doc, LEGEND_TIP, 'About these lines'));
  box.hidden = false;
}

export function mountIntroductions({ win = window, doc = win.document, fetchImpl = (...args) => win.fetch(...args), url = 'data/introductions.json' } = {}) {
  const store = win.DecentForYouItems ||= new Map();
  let index = null, creators = null, connections = null, filtered = false;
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
  const panel = doc ? mountIntroductionsPanel({ win, doc, source: () => ({ index, beta: beta(), viewer: viewer(), connections }), details: detailOf, people, connect }) : null;
  const render = () => {
    const item = introductionsItem(index, viewer(), { beta: !!beta() });
    store.set('introductions', item ? [item] : []);
    win.dispatchEvent(new win.CustomEvent('decentcanopy:for-you-items'));
    panel?.render();
  };
  win.addEventListener('decentcanopy:wallet-change', render);
  const open = ({ member = '', focus = '', pair = '', strand = '' } = {}) => panel?.open({ member: beta() ? member : '', focus, pair, strand });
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
    if (params.get('open') === 'introductions') open({ member: params.get('member') || '', pair: params.get('pair') || '' });
    doc.addEventListener('click', event => {
      if (!event.target.closest?.('[data-intro-legend-clear]')) return;
      win.dispatchEvent(new win.CustomEvent('decentcanopy:introduction-filter-clear'));
      win.dispatchEvent(new win.CustomEvent('decentcanopy:introduction-filter', { detail: null }));
    });
    win.addEventListener('decentcanopy:introduction-filter', event => {
      filtered = !!event.detail;
      if (index?.week && win.CanopyIntroductionLines?.length) legend(doc, index, { beta: !!beta(), filtered });
    });
  }
  // 🗺️ Lines on the map once the week is visible: published (live) or any week (beta).
  async function drawLines() {
    let lines = [], self = [];
    if (connections) ({ lines, self } = connectionLines(connections, index));
    else {
      const found = await Promise.all(list(index?.members).map(member => detailOf(member).catch(() => null)));
      lines = introductionLines(found.filter(Boolean)).map(line => ({ ...line, state: 'suggested', count: 1 }));
    }
    win.CanopyIntroductionLines = lines;
    win.CanopyIntroductionSelf = self;
    let store = null;
    try { store = win.localStorage; } catch {}
    const week = String(index.week);
    let lit = week;
    try { lit = store?.getItem(LIT_KEY) ?? ''; } catch {}
    // ✨ The weekly light show: lines ignite one after another the first time this browser sees a new week.
    win.CanopyIntroductionIgnite = lines.length && lit !== week ? { week, done: () => { try { store?.setItem(LIT_KEY, week); } catch {} } } : null;
    if (lines.length || self.length) legend(doc, index, { beta: !!beta(), filtered });
    win.dispatchEvent(new win.CustomEvent('decentcanopy:introduction-lines'));
  }
  const ready = (async () => {
    try { index = await json(url); } catch (error) {
      console.warn('[Canopy introductions]', error);
      panel?.fail(error.message);
    }
    // Reader v3: connections.json makes the panel a paged roadmap; without it the one-page report stays.
    const path = String(index?.connections || '');
    if (DETAIL.test(path)) connections = await json(path).catch(error => { console.warn('[Canopy introductions connections]', error); return null; });
    render();
    if (doc) {
      creators = await json('data/decent-creators.json').catch(() => null);
      panel?.render();
      if (index?.week && (index.published === true || beta())) await drawLines().catch(error => console.warn('[Canopy introductions map]', error));
    }
  })();
  return { render, ready, open };
}
