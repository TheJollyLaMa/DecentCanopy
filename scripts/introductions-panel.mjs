// 🤝 Introductions panel: one member's week inside the Canopy, top-down.
// Headline chips → introduction cards (who ↔ you, evidence, coverage, savings, license, one-press actions)
// → 🔔 fresh code → 🪞 the member's repos as the reader saw them. No accordions: everything is on the page.
// Data: data/introductions.json (week index) and its per-member detail JSON (tools/introductions).
// Reader v3 adds connections.json: the panel then pages through scripts/introductions-roadmap.mjs instead.
import { infoTip } from './vendor/busking/pinner-tip.mjs';
import { emptyFilter, filterActive, mapFilter, pageFor, roadmapHtml } from './introductions-roadmap.mjs';

export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const lower = value => String(value || '').toLowerCase();
export const count = value => Math.max(0, Math.floor(Number(value) || 0));
export const list = value => Array.isArray(value) ? value : [];
export const tip = (lines, label) => `<span data-cc-tip="${esc(JSON.stringify([].concat(lines)))}" data-cc-tip-label="${esc(label)}"></span>`;
export const safeUrl = url => { try { const u = new URL(String(url || '')); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; } };
export const shortRepo = repo => String(repo || '').split('/').pop();
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** An outward link (code, issue, PR on GitHub): high contrast, marked ↗, opens beside the Canopy. */
export const outLink = (url, text, title = '') => {
  const href = safeUrl(url);
  return href ? `<a class="intro-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer"${title ? ` title="${esc(title)}"` : ''}>${esc(text)}<span aria-hidden="true"> ↗</span></a>`
    : `<span class="intro-plain">${esc(text)}</span>`;
};

export const memberSlug = member => String(member?.slug || member?.id || '').trim();
export const creatorId = wallet => `decent-creator:${lower(wallet)}`;
export function findMember(index, { slug = '', wallet = '' } = {}) {
  const members = list(index?.members);
  return (slug && members.find(m => memberSlug(m) === slug)) || (wallet && members.find(m => lower(m.wallet) === lower(wallet))) || null;
}

export const TIERS = { tested: ['🧪', 'tested'], used: ['🔗', 'used'], documented: ['📄', 'documented'], 'name-only': ['🏷️', 'name only'], nameOnly: ['🏷️', 'name only'] };
export function tierChip(offer) {
  const [icon, word] = TIERS[offer?.tier] || ['🔎', 'read'];
  return `<span class="intro-chip" data-tier="${esc(offer?.tier || '')}">${icon} ${esc(offer?.evidenceText || word)}</span>`;
}

const PERMISSIVE = /^(mit|apache|bsd|isc|0bsd|unlicense|cc0|zlib|wtfpl|blueoak|mit-0|bsl-1\.0)/i;
const COPYLEFT = /^(agpl|gpl|lgpl|mpl|epl|eupl|osl|cc-by-sa)/i;
/** ⚖️ What a license lets the member do with the code, in a few words. */
export function licenseInfo(value) {
  const id = String(typeof value === 'string' ? value : value?.spdx || value?.spdxId || value?.id || value?.key || value?.name || '').trim();
  if (!id || value === false || /^(none|noassertion|null|unknown|no license)$/i.test(id)) {
    return { kind: 'none', text: 'No license yet — ask first',
      tip: ['⚖️ No license: all rights stay with the creator by default', '💬 Ask them before reusing any code', '🌿 Ideas and conversation are free'] };
  }
  if (PERMISSIVE.test(id)) return { kind: 'permissive', text: `${id} · reuse with credit`, tip: ['⚖️ Permissive: reuse, change and share freely', '📜 Keep their copyright and license notice with the code'] };
  if (COPYLEFT.test(id)) return { kind: 'copyleft', text: `${id} · share alike`, tip: ['⚖️ Copyleft: reuse is welcome', '🔁 Code built on it shares under the same license'] };
  return { kind: 'other', text: id, tip: ['⚖️ Read this license before reusing code', '💬 When unsure, ask the creator'] };
}
export const licenseChip = (value, flag = '') => {
  const info = licenseInfo(value);
  const lines = info.kind === 'none' && flag ? [String(flag), ...info.tip.slice(1)] : info.tip;
  return `<span class="intro-chip" data-license="${info.kind}">⚖️ ${esc(info.text)}</span>${tip(lines, 'What this license allows')}`;
};

/** A score as a percent: out of `max` when given (readiness 5.2 of 6), else 0–1 or 0–100. */
export const percent = (value, max) => {
  if (value == null || value === '' || !Number.isFinite(Number(value))) return '';
  const n = Number(value), m = Number(max);
  return `${Math.round(Math.min(100, Math.max(0, m > 0 ? n / m * 100 : n <= 1 ? n * 100 : n)))}%`;
};

export const introId = item => String(item?.id || (item?.pr ? `fresh:${item.pr.repo}#${item.pr.number}`
  : `${item?.withMember?.slug || ''}:${item?.offer?.label || ''}:${item?.need?.label || ''}`));

// 🙅 Not useful: one press hides a card for this week and this member; nothing is sent anywhere.
export const hiddenKey = (week, slug) => `decentcanopy:introductions-hidden:${week}:${slug}`;
export function readHidden(storage, week, slug) {
  try { return new Set(JSON.parse(storage?.getItem(hiddenKey(week, slug)) || '[]')); } catch { return new Set(); }
}
export function writeHidden(storage, week, slug, ids) {
  try { storage?.setItem(hiddenKey(week, slug), JSON.stringify([...ids].slice(-300))); } catch {}
  return ids;
}

/** True when the offered code is the viewed member's own (they give), false when it is the other member's (they get). */
export function offerIsMine(intro, detail) {
  // The reader writes direction 'from-you' (your code → their need) or 'for-you' (their code → your need).
  if (['from-you', 'gives'].includes(intro?.direction) || intro?.offerIsMine === true) return true;
  if (['for-you', 'gets'].includes(intro?.direction) || intro?.offerIsMine === false) return false;
  const repo = lower(intro?.offer?.repo);
  if (!repo) return false;
  const mine = [...list(detail?.mirror?.readiness), ...list(detail?.mirror?.offers)].map(r => lower(r?.repo)).filter(Boolean);
  return mine.includes(repo);
}

// People: avatar (🌱 without one) and name, from the signed creator records when the wallet has one.
export function face(person, people) {
  const known = people?.(person?.wallet) || {};
  const art = known.avatar || '';
  const name = person?.name || known.name || memberSlug(person) || 'a Canopy member';
  return { name, html: art ? `<img src="${esc(art)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span aria-hidden="true">🌱</span>' };
}

export function issueLinks(issues) {
  return list(issues).map(issue => {
    const repo = String(issue?.repo || '');
    const url = safeUrl(issue?.newIssueUrl) || (repo && /^[\w.-]+\/[\w.-]+$/.test(repo)
      ? `https://github.com/${repo}/issues/new?${new URLSearchParams({ title: issue?.title || '', body: issue?.body || '' })}` : '');
    if (!url) return '';
    return `<a class="intro-btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(issue?.title || '')}">📝 Suggest in ${esc(shortRepo(repo) || 'GitHub')}<span aria-hidden="true"> ↗</span></a>`;
  }).join('');
}
const actions = (item, id) => `<div class="intro-actions">${issueLinks(item.suggestedIssues)}
  ${item.agentBrief ? `<button type="button" class="intro-btn" data-intro-copy="${esc(id)}">📋 Copy agent brief</button>` : ''}
  <button type="button" class="intro-btn is-quiet" data-intro-hide="${esc(id)}">🙅 Not useful</button></div>`;

export function coverageHtml(coverage) {
  if (!coverage || typeof coverage !== 'object') return '';
  const parts = list(coverage.parts);
  const total = count(coverage.total) || parts.length, covered = Math.min(total, count(coverage.covered ?? parts.filter(p => p?.covered).length));
  if (!total) return '';
  return `<div class="intro-coverage">
    <p class="intro-cover-label"><strong>covers ${covered} of ${plural(total, 'part')}</strong>${count(coverage.done) ? ` <span class="intro-muted">· ✔️ ${count(coverage.done)} already done</span>` : ''}</p>
    <div class="intro-meter" role="meter" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${covered}" aria-label="covers ${covered} of ${total} parts"><i style="width:${Math.round(covered / total * 100)}%"></i></div>
    ${parts.length ? `<ul class="intro-parts">${parts.map(part => `<li data-covered="${part?.covered ? 'true' : 'false'}"><span aria-hidden="true">${part?.covered ? '✅' : '⬜'}</span>
      <span>${esc(part?.text || '')}${part?.covered && part?.bestOfferLabel ? ` · ${outLink(part.bestOfferUrl, part.bestOfferLabel)}` : part?.covered ? '' : ' <span class="intro-todo">still to build</span>'}</span></li>`).join('')}</ul>` : ''}
  </div>`;
}

export function savingsHtml(offer) {
  const bits = [['lines', 'line'], ['functions', 'function'], ['tests', 'test']].map(([key, one]) => count(offer?.[key]) ? plural(count(offer[key]), one) : '').filter(Boolean);
  return bits.length ? `<p class="intro-savings"><span aria-hidden="true">♻️</span> ≈ ${esc(bits.join(' · '))} already written</p>` : '';
}

/** One 🤝 introduction card. */
export function introCardHtml(intro, { detail, people, self, maybe = false } = {}) {
  const id = introId(intro), other = intro?.withMember || {}, them = face(other, people), you = face(self, people);
  const mine = offerIsMine(intro, detail);
  const offer = `${mine ? 'your' : 'their'} ${outLink(intro?.offer?.url, intro?.offer?.label || 'code', intro?.offer?.repo)}`;
  const need = `${mine ? 'their' : 'your'} ${outLink(intro?.need?.url, intro?.need?.label || 'need', intro?.need?.repo)}`;
  const strength = Number(intro?.strength ?? intro?.match);
  const whyLines = [intro?.why, '🔎 Not checked yet: whether it runs today, and whether they want it reused. Only a conversation answers that.'].filter(Boolean);
  return `<article class="cc-card intro-card${maybe ? ' is-maybe' : ''}" data-intro-id="${esc(id)}">
    <header class="intro-who">
      <span class="intro-face">${them.html}</span><strong>${esc(them.name)}</strong>
      <span class="intro-swap" aria-hidden="true">↔</span>
      <span class="intro-face">${you.html}</span><strong>you</strong>
      ${intro?.rank ? `<span class="intro-rank">#${count(intro.rank)}</span>` : ''}
      ${other.wallet ? `<button type="button" class="fp-icon-btn intro-map" data-intro-map="${esc(creatorId(other.wallet))}" aria-label="See ${esc(them.name)} on the map" title="See ${esc(them.name)} on the map">🗺️</button>` : ''}
      ${tip(whyLines, `Why ${them.name} and you`)}
    </header>
    <p class="intro-line">${offer} <span class="intro-arrow" aria-hidden="true">→</span> ${need}</p>
    <div class="intro-chips">${tierChip(intro?.offer)}${licenseChip(intro?.offer?.license, intro?.offer?.licenseFlag)}${Number.isFinite(strength) && strength > 0 ? `<span class="intro-chip">🎯 ${percent(strength)} match</span>` : ''}</div>
    ${coverageHtml(intro?.coverage)}
    ${savingsHtml(intro?.offer)}
    ${alsoHtml(intro, detail, them.name)}
    ${actions(intro || {}, id)}
  </article>`;
}

// ➕ Other pairs the reader found between the same two people: one line each, no extra card.
function alsoHtml(intro, detail, name) {
  const more = list(intro?.also).slice(0, 4);
  if (!more.length) return '';
  return `<div class="intro-also"><p class="intro-muted">➕ Also between ${esc(name)} and you</p><ul class="intro-list">${more.map(item => {
    const mine = offerIsMine(item, detail);
    return `<li>${mine ? 'your' : 'their'} ${outLink(item?.offer?.url, item?.offer?.label || 'code', item?.offer?.repo)} <span class="intro-arrow" aria-hidden="true">→</span> ${mine ? 'their' : 'your'} ${outLink(item?.need?.url, item?.need?.label || 'need', item?.need?.repo)} ${tierChip(item?.offer)}</li>`;
  }).join('')}</ul></div>`;
}

const when = iso => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10); };
/** One 🔔 fresh-code card: merged this week and close to one of the member's needs. */
export function freshCardHtml(item, { detail } = {}) {
  const id = introId(item), pr = item?.pr || {}, changed = list(item?.changed).slice(0, 4);
  const repo = String(pr.repo || '');
  const from = item?.sameMember ? `🪞 from your own <strong>${esc(shortRepo(repo))}</strong>` : `from <strong>${esc(repo)}</strong>${pr.author ? ` by ${esc(pr.author)}` : ''}`;
  return `<article class="cc-card intro-card intro-fresh" data-intro-id="${esc(id)}"${item?.sameMember ? ' data-same-member' : ''}>
    <header class="intro-who"><span class="cc-kind" aria-hidden="true">🔔</span>
      <strong>${outLink(pr.url, `${pr.number ? `#${pr.number} ` : ''}${pr.title || 'Merged code'}`, repo)}</strong>
      ${item?.why ? tip([item.why], 'Why this fits') : ''}</header>
    <p class="intro-line">${from}${when(pr.mergedAt) ? ` · merged ${esc(when(pr.mergedAt))}` : ''}</p>
    <p class="intro-line"><span class="intro-arrow" aria-hidden="true">→</span> fits your ${outLink(item?.need?.url, item?.need?.label || 'need', item?.need?.repo)}</p>
    ${changed.length ? `<p class="intro-line">🧩 changed: ${changed.map(c => outLink(c?.url, c?.label || 'code')).join(' · ')}</p>` : ''}
    <div class="intro-chips">${Number(item?.match) > 0 ? `<span class="intro-chip">🎯 ${percent(item.match)} match</span>` : ''}${item?.sameMember ? '' : licenseChip(item?.license, item?.licenseFlag)}</div>
    ${actions(item || {}, id)}
  </article>`;
}

const READY = [['license', '⚖️', 'license'], ['readme', '📄', 'README'], ['tests', '🧪', 'tests'], ['ci', '⚙️', 'CI'], ['issues', '🐛', 'issues'], ['site', '🌐', 'site']];
export function readinessHtml(rows) {
  return list(rows).map(row => `<li class="intro-ready-row"><span class="intro-ready-repo">${outLink(row?.url || (row?.repo ? `https://github.com/${row.repo}` : ''), shortRepo(row?.repo) || 'repo', row?.repo)}</span>
    <span class="intro-chips">${READY.map(([key, icon, word]) => {
      const value = row?.[key], ok = key === 'license' ? licenseInfo(value).kind !== 'none' : !!value;
      const text = key === 'license' && ok && typeof value === 'string' ? value : key === 'issues' && count(row?.openIssues) ? plural(count(row.openIssues), 'open issue') : word;
      return `<span class="intro-chip" data-ok="${ok}"><span aria-hidden="true">${ok ? icon : '⬜'}</span> ${esc(text)}</span>`;
    }).join('')}${row?.score == null ? '' : `<strong class="intro-score">${Number(row.scoreMax) > 0 ? `${esc(row.score)}/${esc(row.scoreMax)}` : percent(row.score)}</strong>`}</span></li>`).join('');
}

// With no introductions, the next reading gets better from what the member can change themselves.
export function nextSteps(detail) {
  const rows = list(detail?.mirror?.readiness), steps = [];
  if (!list(detail?.mirror?.heading).length) steps.push('🧭 Open an issue for where you are heading: it becomes a need the reader can match');
  const missing = key => rows.filter(r => key === 'license' ? licenseInfo(r?.license).kind === 'none' : !r?.[key]).map(r => shortRepo(r?.repo));
  const add = (key, text) => { const repos = missing(key); if (repos.length) steps.push(`${text} · ${repos.slice(0, 3).join(', ')}${repos.length > 3 ? '…' : ''}`); };
  add('license', '⚖️ Add a license so others may reuse your code');
  add('tests', '🧪 Add tests: tested code is introduced first');
  add('readme', '📄 Add a README that says what it does');
  if (!rows.length) steps.push('🌱 Link a public repo on your Canopy profile so the reader can see your code');
  return steps;
}

function mirrorHtml(detail) {
  const mirror = detail?.mirror || {}, counts = mirror.counts || {};
  const reposRead = count(mirror.repos ?? detail?.headline?.reposRead);
  const countChips = [['📚', reposRead, 'repos read'], ['🧪', counts.tested, 'tested'], ['🔗', counts.used, 'used'], ['📄', counts.documented, 'documented'],
    ['🏷️', counts.nameOnly ?? counts['name-only'], 'names only'], ['🧭', counts.needs, 'needs']]
    .filter(([, n, word]) => n != null && (count(n) > 0 || word === 'repos read'))
    .map(([icon, n, word]) => `<span class="intro-chip"><span aria-hidden="true">${icon}</span> ${count(n)} ${count(n) === 1 ? word.replace(/^repos/, 'repo').replace(/^needs$/, 'need') : word}</span>`).join('');
  const rows = (items, render) => list(items).length ? `<ul class="intro-list">${list(items).map(render).join('')}</ul>` : '';
  const offers = rows(mirror.offers, o => `<li>${outLink(o?.url, o?.label || 'code', o?.repo)} <span class="intro-muted">· ${esc(shortRepo(o?.repo))}</span> ${tierChip(o)}</li>`);
  const heading = rows(mirror.heading, h => `<li>${outLink(h?.url, h?.label || 'need')} <span class="intro-muted">· ${h?.source === 'issue' ? '🐛 open issue' : h?.source === 'canopy' ? '📄 on the Canopy' : esc(h?.source || '')}</span></li>`);
  const second = rows(mirror.mismatches, m => `<li>💤 ${outLink(m?.url, m?.label || 'code', m?.repo)} <span class="intro-muted">· ${esc(shortRepo(m?.repo))}: ${esc(m?.text || '')}</span></li>`);
  const ready = readinessHtml(mirror.readiness);
  return `<section class="intro-section intro-mirror" aria-labelledby="intro-mirror-title">
    <h3 id="intro-mirror-title">🪞 Your repos, as we read them ${tip(['🔎 The reader read each public repo at its latest commit', '🧪 tested › 🔗 used › 📄 documented › 🏷️ names only', '🧭 Needs come from open issues and what you wrote on the Canopy'], 'How the reader reads')}</h3>
    ${countChips ? `<div class="intro-chips">${countChips}</div>` : ''}
    ${offers ? `<h4>💪 Strongest offers</h4>${offers}` : ''}
    ${heading ? `<h4>🧭 Where you're heading</h4>${heading}` : ''}
    ${second ? `<h4>🔍 Worth a second look</h4>${second}` : ''}
    ${ready ? `<h4>✅ Ready to share ${tip(['Each ✅ helps others find, trust and reuse a repo', '⬜ marks what is missing'], 'Ready to share')}</h4><ul class="intro-ready">${ready}</ul>` : ''}
    ${!offers && !heading && !ready ? '<p class="intro-muted">🌱 No public code of yours is on the Canopy map yet.</p>' : ''}
  </section>`;
}

/**
 * The panel body for one member. Pure: everything it needs is passed in.
 * index: the week index · member: index entry · detail: per-member JSON (or null while loading / missing)
 * people(wallet) → {name, avatar} · hidden: Set of dismissed ids · beta: window.DECENT_BETA or null
 */
export function introductionsBodyHtml({ index, member, detail, people, hidden = new Set(), loading = false, error = '' }) {
  if (!member) return '';
  const name = member.name || memberSlug(member);
  const self = { ...(detail?.member || {}), wallet: member.wallet, name: detail?.member?.name || name, slug: memberSlug(member) };
  const headline = detail?.headline || {};
  const intros = list(detail?.introductions), maybe = list(detail?.maybe), fresh = list(detail?.fresh);
  const shown = items => items.filter(item => !hidden.has(introId(item)));
  const nIntro = detail ? intros.length : count(member.count), nFresh = detail ? fresh.length : count(member.fresh);
  const ready = percent(headline.readinessScore, headline.readinessMax);
  const repos = headline.reposRead ?? detail?.mirror?.repos;
  const chips = [`<span class="intro-stat"><b>${nIntro}</b> 🤝 ${nIntro === 1 ? 'introduction' : 'introductions'}</span>`,
    `<span class="intro-stat"><b>${nFresh}</b> 🔔 fresh code</span>`,
    repos != null ? `<span class="intro-stat"><b>${count(repos)}</b> 📚 repos read</span>` : '',
    ready ? `<span class="intro-stat"><b>${ready}</b> ✅ ready to share</span>` : ''].join('');
  const top = `<div class="intro-headline" data-intro-headline>${chips}</div>
    <p class="cc-meta intro-week">📅 ${esc(index?.week || '')} · read from ${esc(index?.reader?.repos ?? 'the')} public repos on the Canopy map
      ${tip(['🔎 Each week the Agency reads the public repos on the Canopy map', '🤝 It suggests people whose working code fits where you are heading', '🌿 Suggestions only: act on what helps, ignore the rest'], 'What are introductions?')}</p>`;
  if (loading) return `${top}<p class="intro-muted" role="status">⏳ Reading ${esc(name)}'s week…</p>`;
  if (!detail) {
    const report = member.report ? `https://github.com/TheJollyLaMa/DecentCanopy/blob/main/${String(member.report).split('/').map(encodeURIComponent).join('/')}` : '';
    return `${top}<div class="intro-empty"><p>📄 ${error ? `⚠️ ${esc(error)}` : `${esc(name)}'s detailed reading isn't in the Canopy for this week.`}</p>
      ${report ? `<p>${outLink(report, 'Read the weekly report')}</p>` : ''}</div>`;
  }
  const hiddenCount = [...intros, ...maybe, ...fresh].filter(item => hidden.has(introId(item))).length;
  const introCards = shown(intros).map(intro => introCardHtml(intro, { detail, people, self })).join('');
  const steps = nextSteps(detail);
  const introSection = `<section class="intro-section" aria-labelledby="intro-cards-title">
    <h3 id="intro-cards-title">🤝 Introductions ${tip(['🤝 Their working code → where you are heading, or yours → theirs', '🧪 Evidence: how much the code is tested and used', '📝 Suggest an issue · 📋 brief an agent · 🙅 hide what does not help'], 'About introductions')}</h3>
    ${introCards || (intros.length ? '<p class="intro-muted">🙅 You hid every introduction this week.</p>' : `<div class="intro-empty">
      <p><strong>🌿 No introductions this week</strong></p>
      <p class="intro-muted">${count(repos) ? `The reader looked through ${esc(index?.reader?.repos ?? 'the')} public repos and found no close match backed by used or tested code.`
        : `No public repo of yours is linked yet, so the reader could only read where you're heading${list(detail?.mirror?.heading).length ? ' and look for code that fits it' : ''}.`}</p>
      ${steps.length ? `<p class="intro-muted">✨ What helps next week's reading:</p><ul class="intro-list">${steps.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}</div>`)}
    ${shown(maybe).length ? `<h4>🌫️ Maybe ${tip(['Close in meaning, but below this week\'s cut-off'], 'Maybe')}</h4>${shown(maybe).map(intro => introCardHtml(intro, { detail, people, self, maybe: true })).join('')}` : ''}
  </section>`;
  const freshSection = `<section class="intro-section" aria-labelledby="intro-fresh-title">
    <h3 id="intro-fresh-title">🔔 Fresh code ${tip(['🔔 Merged this week on the Canopy map', '→ close to something you are heading toward', '🪞 Marked when it came from your own repo'], 'About fresh code')}</h3>
    ${shown(fresh).map(item => freshCardHtml(item, { detail })).join('') || `<p class="intro-muted">${fresh.length ? '🙅 You hid all fresh code this week.' : '🔕 No freshly merged code matched your needs this week.'}</p>`}
  </section>`;
  const restore = hiddenCount ? `<p class="intro-muted intro-restore">🙅 ${plural(hiddenCount, 'card')} hidden · <button type="button" class="intro-btn is-quiet" data-intro-unhide>↺ Show again</button></p>` : '';
  return `${top}${introSection}${freshSection}${mirrorHtml(detail)}${restore}
    <p class="intro-muted intro-foot">🌿 Suggestions only: nothing happens unless you act.</p>`;
}

/** 👀 Beta: pick any member's journey (the weekly reports are public anyway). */
export function viewAsHtml(index, slug, people) {
  const members = list(index?.members);
  if (!members.length) return '';
  return `<div class="intro-view-as" role="group" aria-label="View as member"><span class="intro-view-label">👀 <span class="intro-view-word">View as</span></span>
    ${members.map(m => {
      const who = face(m, people), s = memberSlug(m);
      return `<button type="button" class="intro-person" data-intro-view="${esc(s)}" aria-pressed="${s === slug}"><span class="intro-face">${who.html}</span><span>${esc(m.name || who.name)}</span><small>🤝 ${count(m.count)}</small></button>`;
    }).join('')}</div>`;
}

const DIALOG_HTML = `<header class="fp-banner" data-intro-banner>
    <span class="fp-avatar" data-intro-avatar aria-hidden="true">🤝</span>
    <div class="fp-heading"><h2 id="canopy-introductions-title">🤝 Introductions</h2><p class="fp-who" data-intro-who></p></div>
    <button type="button" class="fp-icon-btn" data-intro-about aria-controls="intro-about" aria-expanded="false" aria-label="About introductions">ⓘ</button>
    <button type="button" class="fp-icon-btn" data-intro-close aria-label="Close">✕</button>
  </header>
  <p id="intro-about" class="fp-info" hidden>🔎 Each week the Agency reads the public repos on the Canopy map · 🤝 suggests people whose working code fits where you are heading · 🌿 suggestions only: keep what helps, ignore the rest.</p>
  <div data-intro-beta></div>
  <p class="fp-status" data-intro-status role="status" aria-live="polite"></p>
  <div class="intro-body" data-intro-body></div>`;

async function copyText(win, text) {
  try { await win.navigator.clipboard.writeText(text); return true; } catch {}
  const doc = win.document, area = doc.createElement('textarea');
  area.value = text; area.setAttribute('readonly', ''); area.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
  (doc.querySelector('dialog[open]') || doc.body).append(area);
  area.select();
  let done = false;
  try { done = doc.execCommand('copy'); } catch {}
  area.remove();
  return done;
}

/** Keep the pressed chip in its sideways strip on narrow screens, without jumping the dialog up or down. */
function keepInStrip(strip, item, win = globalThis) {
  if (!strip || !item || strip.scrollWidth <= strip.clientWidth + 1) return;
  const box = strip.getBoundingClientRect(), rect = item.getBoundingClientRect();
  const left = rect.left - box.left + strip.scrollLeft, right = left + rect.width;
  const lead = strip.firstElementChild && win.getComputedStyle?.(strip.firstElementChild).position === 'sticky' ? strip.firstElementChild.offsetWidth : 0;
  if (left < strip.scrollLeft + lead + 8) strip.scrollLeft = Math.max(0, left - lead - 8);
  else if (right > strip.scrollLeft + strip.clientWidth - 8) strip.scrollLeft = right - strip.clientWidth + 8;
}

/**
 * The panel itself: a Canopy dialog styled like ✨ For You.
 * source(): { index, beta, viewer, connections } · details(member) → Promise<detail|null> · people(wallet) → {name, avatar}
 * With reader v3 connections it is a paged 🧭 roadmap; without them, the one-page report above.
 */
export function mountIntroductionsPanel({ win = window, doc = win.document, source, details, people = () => ({}), connect }) {
  let dialog = null, slug = '', focus = '', detail = null, detailFor = '', loadError = '', loading = false;
  let page = '', pair = '', filter = emptyFilter(), shown = { pages: [], at: 0, briefs: new Map() }, swipe = null;
  const storage = () => { try { return win.localStorage; } catch { return null; } };
  const reduced = () => !!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const current = () => {
    const { index, beta, viewer, connections } = source();
    const mine = viewer ? findMember(index, { wallet: viewer }) : null;
    let member = null;
    if (beta) member = findMember(index, { slug }) || mine || list(index?.members).find(m => count(m.count) > 0) || list(index?.members)[0] || null;
    else member = mine;
    const data = connections && Array.isArray(connections.connections) && (!index?.week || !connections.week || connections.week === index.week) ? connections : null;
    return { index, beta, viewer, member, data };
  };
  function build() {
    dialog = doc.createElement('dialog');
    dialog.id = 'canopy-introductions';
    dialog.className = 'first-project-dialog fp-journey cc-journey for-you-dialog introductions-dialog';
    dialog.setAttribute('aria-labelledby', 'canopy-introductions-title');
    dialog.innerHTML = DIALOG_HTML;
    doc.body.append(dialog);
    dialog.addEventListener('click', onClick);
    dialog.addEventListener('keydown', onKey);
    const body = dialog.querySelector('[data-intro-body]');
    body.addEventListener('pointerdown', event => { swipe = event.isPrimary ? { x: event.clientX, y: event.clientY, t: Date.now() } : null; }, { passive: true });
    body.addEventListener('pointerup', event => {
      const start = swipe; swipe = null;
      if (!start || !shown.pages.length) return;
      const dx = event.clientX - start.x, dy = event.clientY - start.y;
      if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy) && Date.now() - start.t < 900) shift(dx < 0 ? 1 : -1);
    }, { passive: true });
    body.addEventListener('pointercancel', () => { swipe = null; }, { passive: true });
    return dialog;
  }
  function banner(member, beta) {
    const who = member ? face(member, people) : null;
    dialog.querySelector('[data-intro-avatar]').innerHTML = who && who.html.startsWith('<img') ? who.html : '🤝';
    const banner = people(member?.wallet)?.banner || '';
    const head = dialog.querySelector('[data-intro-banner]');
    head.style.setProperty('--fp-banner', banner ? `url("${String(banner).replace(/["\\\n]/g, encodeURIComponent)}")` : 'none');
    head.classList.toggle('has-art', !!banner);
    dialog.querySelector('[data-intro-who]').innerHTML = member
      ? `${esc(who.name)}${beta ? ' <span class="intro-beta-chip">🧪 Beta</span>' : ''}` : beta ? '<span class="intro-beta-chip">🧪 Beta</span>' : '';
  }
  function hydrate() {
    // Avatars come from IPFS gateways; a broken picture falls back to the seedling.
    dialog.querySelectorAll('img:not([data-intro-img])').forEach(img => {
      img.dataset.introImg = '';
      const seed = () => { const span = doc.createElement('span'); span.setAttribute('aria-hidden', 'true'); span.textContent = '🌱'; img.replaceWith(span); };
      img.addEventListener('error', seed, { once: true });
    });
    dialog.querySelectorAll('[data-cc-tip]').forEach(slot => {
      try { slot.replaceWith(infoTip(doc, JSON.parse(slot.dataset.ccTip), slot.dataset.ccTipLabel)); } catch { slot.remove(); }
    });
    keepStrips();
    win.requestAnimationFrame?.(keepStrips);
    dialog.querySelectorAll('.intro-view-as img').forEach(img => {
      if (!img.complete) { img.addEventListener('load', keepStrips, { once: true }); img.addEventListener('error', keepStrips, { once: true }); }
    });
  }
  // Keep the pressed 👀 chip and the current roadmap step in view (re-run once avatars change widths).
  function keepStrips() {
    if (!dialog?.open) return;
    keepInStrip(dialog.querySelector('.intro-view-as'), dialog.querySelector('.intro-view-as [aria-pressed="true"]'), win);
    keepInStrip(dialog.querySelector('.intro-steps'), dialog.querySelector('.intro-steps [aria-current="step"]'), win);
  }
  const hiddenFor = (index, member) => readHidden(storage(), index?.week, memberSlug(member) || '_');
  function render() {
    if (!dialog) return;
    const { index, beta, viewer, member, data } = current();
    banner(member, beta);
    const status = dialog.querySelector('[data-intro-status]'), body = dialog.querySelector('[data-intro-body]');
    const betaBox = dialog.querySelector('[data-intro-beta]');
    const note = index?.published === true ? '' : '🧪 Not published yet: live visitors do not see this week.';
    betaBox.innerHTML = beta ? `${note ? `<p class="intro-note">${note}</p>` : ''}${pair ? '' : viewAsHtml(index, memberSlug(member), people)}` : '';
    status.textContent = '';
    shown = { pages: [], at: 0, briefs: new Map() };
    if (!index) { body.innerHTML = `<p class="intro-muted">${loadError ? `⚠️ ${esc(loadError)}` : '⏳ Reading this week\'s introductions…'}</p>`; hydrate(); return; }
    if (!index.week || (!beta && index.published !== true)) {
      body.innerHTML = '<div class="intro-empty"><p><strong>🌙 This week\'s introductions are with the steward</strong></p><p class="intro-muted">They appear here once the week is published.</p></div>';
      hydrate(); return;
    }
    if (data && pair) { roadmap(body, { index, beta, viewer, member, data }); return; }
    if (!member) {
      body.innerHTML = !viewer
        ? '<div class="intro-empty"><p><strong>👛 Connect a Base wallet to see your introductions</strong></p><button type="button" class="intro-btn" data-intro-connect>🔗 Connect wallet</button></div>'
        : '<div class="intro-empty"><p><strong>🌱 This wallet is not on the Canopy map yet</strong></p><p class="intro-muted">Publish your creator profile with a public repo and next week\'s reading includes you.</p></div>';
      hydrate(); return;
    }
    const s = memberSlug(member);
    if (detailFor !== `${index.week}:${s}`) void load(index, member);
    if (data) { roadmap(body, { index, beta, viewer, member, data }); return; }
    body.innerHTML = introductionsBodyHtml({ index, member, detail: detailFor === `${index.week}:${s}` ? detail : null, people,
      hidden: hiddenFor(index, member), loading, error: loadError });
    hydrate();
    if (focus && !loading) {
      const card = [...body.querySelectorAll('[data-intro-id]')].find(el => el.dataset.introId === focus);
      if (card) {
        focus = '';
        card.classList.add('is-focus');
        card.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' });
      }
    }
  }
  function roadmap(body, { index, viewer, member, data }) {
    const s = memberSlug(member), own = member && detailFor === `${index.week}:${s}` ? detail : null;
    if (focus && !pair) { page = pageFor(data, s, focus) || page; focus = ''; }
    const mapped = list(own?.introductions).concat(list(own?.maybe));
    const canEdit = !!viewer && lower(viewer) === lower(member?.wallet) && typeof win.DecentCreators?.linkProjectRepository === 'function';
    const chosen = !!slug || (!!viewer && lower(viewer) === lower(member?.wallet));
    shown = roadmapHtml({ index, data, member, detail: own, people, hidden: hiddenFor(index, member), filter, pair, page, loading: loading && !own, chosen,
      introById: id => mapped.find(item => introId(item) === id) || null, canEdit, viewerSlug: memberSlug(findMember(index, { wallet: viewer })) });
    const back = pair ? `<p class="intro-pair-bar"><span>⇄ Pair view</span><button type="button" class="intro-btn is-quiet" data-intro-unpair>✕ ${member ? `Back to ${esc(face(member, people).name)}` : 'Close pair view'}</button></p>` : '';
    body.innerHTML = `${back}${shown.nav}<div class="intro-page" data-intro-page-key="${esc(shown.pages[shown.at]?.key || '')}">${shown.body}</div>
      <p class="intro-muted intro-foot">🌿 Suggestions only: nothing happens unless you act.</p>`;
    page = shown.pages[shown.at]?.key || '';
    hydrate();
  }
  function go(key) {
    page = key;
    render();
    const nav = dialog.querySelector('.intro-roadmap');
    if (nav) {
      const top = nav.getBoundingClientRect().top, box = dialog.getBoundingClientRect().top;
      if (top < box) dialog.scrollTop += top - box - 8;
      dialog.querySelector('.intro-steps [aria-current="step"]')?.focus({ preventScroll: true });
    }
  }
  function shift(delta) {
    const next = shown.at + delta;
    if (next < 0 || next >= shown.pages.length) return;
    go(shown.pages[next].key);
  }
  function onKey(event) {
    if (!shown.pages.length || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target.closest?.('input, textarea, select, [contenteditable="true"], [role="tooltip"]')) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); shift(event.key === 'ArrowRight' ? 1 : -1); }
  }
  function mapFilterEvent() {
    const { data } = current();
    win.dispatchEvent(new win.CustomEvent('decentcanopy:introduction-filter', { detail: data ? mapFilter(data, filter) : null }));
  }
  function clearFilter(notify = true) {
    if (!filterActive(filter)) return;
    filter = emptyFilter();
    if (notify) mapFilterEvent();
  }
  win.addEventListener('decentcanopy:introduction-filter-clear', () => { if (filterActive(filter)) { filter = emptyFilter(); mapFilterEvent(); render(); } });
  async function load(index, member) {
    const key = `${index.week}:${memberSlug(member)}`;
    detailFor = key; detail = null; loadError = ''; loading = true;
    try {
      const found = await details(member, index);
      if (detailFor !== key) return;
      detail = found; loadError = '';
    } catch (error) {
      if (detailFor !== key) return;
      detail = null; loadError = error?.message || String(error);
    }
    loading = false;
    render();
  }
  function itemById(id) {
    return [...list(detail?.introductions), ...list(detail?.maybe), ...list(detail?.fresh)].find(item => introId(item) === id) || null;
  }
  async function onClick(event) {
    if (event.target === dialog || event.target.closest('[data-intro-close]')) { dialog.close(); return; }
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    const { index, member, data } = current();
    const status = dialog.querySelector('[data-intro-status]');
    if (button.matches('[data-intro-about]')) {
      const about = dialog.querySelector('#intro-about');
      about.hidden = !about.hidden;
      button.setAttribute('aria-expanded', String(!about.hidden));
    } else if (button.dataset.introView) {
      if (button.dataset.introView !== memberSlug(member)) { clearFilter(); page = ''; }
      slug = button.dataset.introView; focus = ''; pair = '';
      render();
    } else if (button.dataset.introPage) {
      go(shown.pages[Number(button.dataset.introPage)]?.key || '');
    } else if (button.dataset.introShift) {
      shift(Number(button.dataset.introShift));
    } else if (button.dataset.introGo) {
      if (button.dataset.introPair) pair = button.dataset.introPair;
      go(button.dataset.introGo);
    } else if (button.dataset.introFilter) {
      const [key, ...rest] = button.dataset.introFilter.split(':'), value = rest.join(':');
      if (!filter[key]) return;
      filter[key].has(value) ? filter[key].delete(value) : filter[key].add(value);
      page = 'summary';
      render();
      mapFilterEvent();
      dialog.querySelector(`[data-intro-filter="${CSS.escape(button.dataset.introFilter)}"]`)?.focus({ preventScroll: true });
    } else if (button.matches('[data-intro-filter-clear]')) {
      clearFilter();
      render();
    } else if (button.matches('[data-intro-unpair]')) {
      const from = pair;
      pair = '';
      page = from ? `conn:${from}` : '';
      if (!member) { dialog.close(); return; }
      render();
    } else if (button.dataset.introHide && index?.week) {
      const ids = hiddenFor(index, member);
      ids.add(button.dataset.introHide);
      writeHidden(storage(), index.week, memberSlug(member) || '_', ids);
      if (data && shown.pages.length) {
        const next = shown.pages[shown.at + 1] || shown.pages[shown.at - 1];
        page = next?.key || '';
      }
      render();
      status.textContent = data ? '🙅 Hidden for this week · ↺ Show again on 🧭 Summary' : '🙅 Hidden for this week · ↺ Show again at the bottom';
    } else if (button.matches('[data-intro-unhide]') && index?.week) {
      writeHidden(storage(), index.week, memberSlug(member) || '_', new Set());
      render();
    } else if (button.dataset.introCopy) {
      const brief = shown.briefs.get(button.dataset.introCopy) || itemById(button.dataset.introCopy)?.agentBrief;
      if (!brief) return;
      button.disabled = true;
      button.textContent = '⏳ Copying…';
      const ok = await copyText(win, String(brief));
      button.textContent = ok ? 'Copied ✓' : '⚠️ Copy blocked';
      button.classList.toggle('is-done', ok);
      win.setTimeout(() => { button.disabled = false; button.textContent = '📋 Copy agent brief'; button.classList.remove('is-done'); }, 2200);
    } else if (button.dataset.introBring) {
      button.disabled = true;
      button.textContent = '⏳ Opening your profile…';
      dialog.close();
      const ok = await Promise.resolve(win.DecentCreators?.linkProjectRepository?.(button.dataset.introProject || '', button.dataset.introBring)).catch(() => false);
      if (!ok) { button.disabled = false; button.textContent = '🗺️ Add to my Canopy project'; }
    } else if (button.dataset.introMap) {
      dialog.close();
      win.dispatchEvent(new win.CustomEvent('decentcanopy:focus-entity', { detail: button.dataset.introMap }));
    } else if (button.matches('[data-intro-connect]')) {
      connect?.();
    }
  }
  /** member: beta view-as slug · focus: an introduction/strand/pair id · pair: open pair mode · strand: a strand page in pair mode */
  function open({ member = '', focus: target = '', pair: pairId = '', strand = '' } = {}) {
    if (!dialog) build();
    if (member && member !== slug) { slug = String(member); page = ''; clearFilter(); }
    focus = String(target || '');
    pair = String(pairId || '');
    if (pair) page = strand ? `strand:${strand}` : 'pair';
    doc.dispatchEvent(new win.CustomEvent('decentcanopy:close-ankh-menus'));
    if (!dialog.open) dialog.showModal();
    render();
    return dialog;
  }
  const fail = message => { loadError = message; render(); };
  return { open, render, fail, close: () => dialog?.close(), get dialog() { return dialog; } };
}
