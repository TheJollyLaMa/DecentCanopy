// 🧭 Introductions roadmap (reader v3): one member's week as short pages instead of one long report.
// 🧭 Summary → 🤝 one page per connection → 🪞 own repos → 🔔 Fresh → 🙋 Wanted → 🧰 Easy to borrow.
// Pair mode (from a map number): 🧭 the pair → one page per strand. Pure: the panel passes everything in.
// Data: data/introductions/<week>/connections.json (tools/introductions, contract v3).
import { count, creatorId, esc, face, freshCardHtml, introId, licenseChip, licenseInfo, list, lower, memberSlug, nextSteps,
  outLink, percent, plural, safeUrl, shortRepo, tierChip, tip } from './introductions-panel.mjs';

export const STATES = {
  suggested: { icon: '✨', word: 'suggested', tip: '✨ Suggested: the reader sees a fit, and they have not talked on GitHub yet' },
  connected: { icon: '🔗', word: 'connected', tip: '🔗 Connected: they already met on GitHub (an issue, PR or comment this year)' },
  bonded: { icon: '💞', word: 'bonded', tip: '💞 Bonded: code from one already merged into the other\'s repos' },
  self: { icon: '🪞', word: 'your own repos', tip: '🪞 Your own repos could help each other' }
};
const stateOf = conn => STATES[conn?.state] ? conn.state : 'suggested';
const KINDS = { introduction: '🤝', partial: '🧩', maybe: '🌫️', fresh: '🔔', 'bring-to-map': '🗺️' };
const STRENGTH = { strong: ['💪', 'strong', .8], medium: ['🌿', 'medium', .55], faint: ['🌫️', 'faint', .3] };
// icon, you-verb, they-verb, button
const ACTIONS = { 'file-issue': ['📝', 'file an issue', 'files an issue', 'File the issue'], comment: ['💬', 'comment', 'comments', 'Comment'],
  'bring-to-map': ['🗺️', 'add', 'adds', 'Open the repo'], 'review-pr': ['👀', 'review', 'reviews', 'Open the PR'] };
const gh = repo => /^[\w.-]+\/[\w.-]+$/.test(String(repo || '')) ? `https://github.com/${repo}` : '';
const uniq = items => [...new Set(items.filter(Boolean))];

/** The connections on one member's roadmap, strongest first; their own repos' strands become a 🪞 self page. */
export function pairsFor(data, slug) {
  const conns = list(data?.connections).filter(c => memberSlug(c?.a) === slug || memberSlug(c?.b) === slug);
  const self = list(data?.self).find(s => memberSlug(s) === slug);
  if (self && list(self.strands).length) {
    conns.push({ id: `self:${slug}`, a: { slug }, b: { slug }, state: 'self', count: list(self.strands).length,
      summary: 'Code in one of your repos fits a need in another.', strands: list(self.strands) });
  }
  return conns.sort((x, y) => isSelf(x) - isSelf(y) || priorityOf(topStrand(y)) - priorityOf(topStrand(x)));
}
// Other members first: a link between your own repos always ranks below any connection with someone else.
const isSelf = conn => conn?.state === 'self' ? 1 : 0;
export const findPair = (data, id) => {
  const s = String(id || '');
  if (s.startsWith('self:')) return pairsFor(data, s.slice(5)).find(c => c.id === s) || null;
  return list(data?.connections).find(c => c?.id === s) || null;
};

/** Rank: strength × coverage × freshness. */
export function priorityOf(strand) {
  if (!strand) return 0;
  const s = Number.isFinite(Number(strand.score)) && Number(strand.score) > 0 ? Number(strand.score) : STRENGTH[strand.strength]?.[2] ?? .3;
  const c = strand.coverage, total = count(c?.total);
  const cover = total ? .5 + .5 * Math.min(1, count(c.covered) / total) : .6;
  return s * cover * (strand.kind === 'fresh' ? 1.25 : strand.kind === 'maybe' ? .8 : 1);
}
const topStrand = conn => [...list(conn?.strands)].sort((a, b) => priorityOf(b) - priorityOf(a))[0] || null;

// 🔎 Filters: creator, repo, project, purpose, read from the strands.
export const FILTERS = [['creator', '👤', 'Creator'], ['repo', '📦', 'Repo'], ['project', '🌳', 'Project'], ['purpose', '🏷️', 'Purpose']];
export const emptyFilter = () => Object.fromEntries(FILTERS.map(([key]) => [key, new Set()]));
export const filterActive = filter => FILTERS.some(([key]) => filter?.[key]?.size);
function strandKeys(strand, conn, slug) {
  return {
    creator: uniq([memberSlug(conn?.a), memberSlug(conn?.b), strand?.from?.slug, strand?.to?.slug]).filter(s => s !== slug),
    repo: uniq([strand?.from?.repo, strand?.to?.repo]),
    project: uniq([strand?.project?.from, strand?.project?.to]),
    purpose: uniq(list(strand?.purpose).map(lower))
  };
}
export function strandMatches(strand, conn, filter, slug = '') {
  if (!filterActive(filter)) return true;
  const keys = strandKeys(strand, conn, slug);
  return FILTERS.every(([key]) => !filter[key]?.size || keys[key].some(value => filter[key].has(value)));
}
export function applyFilter(conns, filter, slug = '') {
  if (!filterActive(filter)) return conns;
  return conns.map(conn => ({ ...conn, strands: list(conn.strands).filter(s => strandMatches(s, conn, filter, slug)) }))
    .filter(conn => conn.strands.length);
}
export function filterOptions(conns, slug = '', limit = 6) {
  const tally = Object.fromEntries(FILTERS.map(([key]) => [key, new Map()]));
  for (const conn of conns) for (const strand of list(conn.strands)) {
    const keys = strandKeys(strand, conn, slug);
    for (const [key] of FILTERS) for (const value of keys[key]) tally[key].set(value, (tally[key].get(value) || 0) + 1);
  }
  return Object.fromEntries(FILTERS.map(([key]) => [key, [...tally[key]].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).slice(0, limit).map(([value]) => value)]));
}
/** 🗺️ What the map keeps lit under a filter: matching pair ids and strand ids, over every connection. */
export function mapFilter(data, filter) {
  if (!filterActive(filter)) return null;
  const pairs = [], strands = [];
  for (const conn of list(data?.connections)) {
    const hits = list(conn.strands).filter(s => strandMatches(s, conn, filter));
    if (hits.length) { pairs.push(conn.id); strands.push(...hits.map(s => s.id)); }
  }
  for (const self of list(data?.self)) {
    const conn = { id: `self:${memberSlug(self)}`, a: self, b: self };
    const hits = list(self.strands).filter(s => strandMatches(s, conn, filter));
    if (hits.length) { pairs.push(conn.id); strands.push(...hits.map(s => s.id)); }
  }
  return { pairs, strands };
}

/** ⚡ Up to five next actions across the member's connections. */
export function rankActions(conns, slug, limit = 5) {
  return conns.flatMap(conn => list(conn.strands).filter(s => s?.nextStep).map(strand => ({ conn, strand,
    priority: priorityOf(strand) * (strand.nextStep.who === slug ? 1.15 : 1) })))
    .sort((a, b) => isSelf(a.conn) - isSelf(b.conn) || b.priority - a.priority).slice(0, limit);
}

/** The pages, in order. Member mode: summary, connections, self, fresh, wanted, borrow. Pair mode: the pair, then its strands. */
export function roadmapPages({ data, member, pair, filter, hidden = new Set() }) {
  if (pair) {
    const conn = findPair(data, pair);
    if (!conn) return [];
    return [{ key: 'pair', kind: 'pair', icon: '🧭', label: 'The pair', conn },
      ...list(conn.strands).filter(s => !hidden.has(s.id)).map(strand => ({ key: `strand:${strand.id}`, kind: 'strand', icon: KINDS[strand.kind] || '🧵',
        label: strand.from?.label || 'strand', conn, strand, state: stateOf(conn) }))];
  }
  const slug = memberSlug(member);
  const conns = applyFilter(pairsFor(data, slug), filter, slug).filter(c => !hidden.has(c.id));
  return [{ key: 'summary', kind: 'summary', icon: '🧭', label: 'Summary' },
    ...conns.map(conn => ({ key: `conn:${conn.id}`, kind: 'conn', icon: conn.state === 'self' ? '🪞' : '🤝', state: conn.state === 'self' ? 'self' : stateOf(conn),
      label: conn.state === 'self' ? 'Your own repos' : otherOf(conn, slug)?.name || memberSlug(otherOf(conn, slug)), conn })),
    { key: 'fresh', kind: 'fresh', icon: '🔔', label: 'Fresh' }, { key: 'wanted', kind: 'wanted', icon: '🙋', label: 'Wanted' },
    { key: 'borrow', kind: 'borrow', icon: '🧰', label: 'Easy to borrow' }];
}
const otherOf = (conn, slug) => memberSlug(conn?.a) === slug ? conn?.b : conn?.a;

export function roadmapNavHtml(pages, at) {
  if (pages.length < 2) return '';
  const steps = pages.map((p, i) => `<button type="button" class="intro-step${p.kind === 'conn' || p.kind === 'strand' ? ' is-dot' : ''}" data-intro-page="${i}"${p.state ? ` data-state="${esc(p.state)}"` : ''}
    aria-label="${i + 1}. ${esc(p.icon)} ${esc(p.label)}"${i === at ? ' aria-current="step"' : ''} title="${esc(p.label)}">${p.kind === 'conn' || p.kind === 'strand' ? '<i aria-hidden="true"></i>' : esc(p.icon)}</button>`).join('');
  return `<nav class="creator-roadmap intro-roadmap" aria-label="Roadmap"><div class="intro-steps">${steps}</div>
    <div><button type="button" data-intro-shift="-1" aria-label="Previous page"${at ? '' : ' disabled'}>◀</button>
    <output aria-live="polite">${at + 1} / ${pages.length} · ${esc(pages[at]?.icon)} ${esc(pages[at]?.label)}</output>
    <button type="button" data-intro-shift="1" aria-label="Next page"${at < pages.length - 1 ? '' : ' disabled'}>▶</button></div></nav>`;
}

// ---- Pieces -------------------------------------------------------------------------------

function who(slug, ctx) {
  const m = list(ctx.index?.members).find(x => memberSlug(x) === slug) || {};
  const f = face({ ...m, slug }, ctx.people);
  return { slug, name: f.name, html: f.html, wallet: m.wallet || '', you: !!ctx.slug && slug === ctx.slug };
}
const owner = (slug, ctx) => { const w = who(slug, ctx); return w.you ? 'your' : `${esc(w.name)}'s`; };

function stateChip(conn) {
  const key = conn.state === 'self' ? 'self' : stateOf(conn), state = STATES[key];
  const evidence = list(conn.stateEvidence).slice(0, 4).map(e => `🔗 ${e.kind || 'link'}: ${e.title || e.url || ''}${e.by ? ` · by ${e.by}` : ''}${e.at ? ` · ${String(e.at).slice(0, 10)}` : ''}`);
  return `<span class="intro-state" data-state="${key}">${state.icon} ${esc(state.word)}</span>${tip([state.tip, ...evidence], 'About this connection')}`;
}
function pairHead(conn, ctx) {
  const a = who(memberSlug(conn.a), ctx), b = who(memberSlug(conn.b), ctx);
  const [left, right] = a.you ? [b, a] : [a, b];
  const person = p => `<span class="intro-face">${p.html}</span><strong>${p.you ? 'you' : esc(p.name)}</strong>`;
  const mapTo = left.you ? right : left;
  return `<header class="intro-who intro-pair-head">${conn.state === 'self' ? person(left) : `${person(left)}<span class="intro-swap" data-state="${stateOf(conn)}" aria-hidden="true">⇄</span>${person(right)}`}
    ${stateChip(conn)}
    ${mapTo.wallet ? `<button type="button" class="fp-icon-btn intro-map" data-intro-map="${esc(creatorId(mapTo.wallet))}" aria-label="See ${esc(mapTo.name)} on the map" title="See ${esc(mapTo.name)} on the map">🗺️</button>` : ''}</header>`;
}

function coverageBar(strand, ctx) {
  const c = strand?.coverage, total = count(c?.total);
  if (!total) return '';
  const covered = Math.min(total, count(c.covered));
  const intro = strand.introId ? ctx.introById?.(strand.introId) : null;
  const parts = list(intro?.coverage?.parts).map(p => `${p?.covered ? '✅' : '⬜'} ${String(p?.text || '').slice(0, 110)}`);
  const saved = ['lines', 'functions', 'tests'].map(k => count(intro?.offer?.[k]) ? plural(count(intro.offer[k]), k.slice(0, -1)) : '').filter(Boolean);
  const lines = [...(parts.length ? parts : [`✅ ${covered} of ${total} parts already in the code`]), ...(saved.length ? [`♻️ ≈ ${saved.join(' · ')} already written`] : [])];
  return `<div class="intro-coverage"><p class="intro-cover-label"><strong>covers ${covered} of ${plural(total, 'part')}</strong>${tip(lines, 'Which parts')}</p>
    <div class="intro-meter" role="meter" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${covered}" aria-label="covers ${covered} of ${total} parts"><i style="width:${Math.round(covered / total * 100)}%"></i></div></div>`;
}

function nextStepHtml(strand, conn, ctx) {
  const step = strand?.nextStep;
  if (!step) return '';
  const [icon, youVerb, theyVerb, button] = ACTIONS[step.action] || ['👉', 'take a look', 'takes a look', 'Open'];
  const person = who(step.who || '', ctx), url = safeUrl(step.url);
  const subject = person.you ? 'You' : `<strong>${esc(person.name)}</strong>`, verb = person.you ? youVerb : theyVerb;
  const issueRepo = String(url.match(/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/new/)?.[1] || strand.to?.repo || '');
  const issue = strand.to?.issue;
  const where = step.action === 'file-issue' ? ` in <strong>${esc(shortRepo(issueRepo))}</strong> about “${esc(step.title || issue?.title || '')}”`
    : step.action === 'comment' ? ` on <strong>${esc(shortRepo(strand.to?.repo))}${issue?.number ? ` #${count(issue.number)}` : ''}</strong>: “${esc(step.title || '')}”`
    : step.action === 'bring-to-map' ? ` <strong>${esc(shortRepo(strand.from?.repo))}</strong> to the Canopy map`
    : ` <strong>${esc(step.title || '')}</strong>`;
  let act = url ? `<a class="intro-btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${icon} ${esc(button)}<span aria-hidden="true"> ↗</span></a>` : '';
  let how = '';
  if (step.action === 'bring-to-map') {
    const repoUrl = gh(strand.from?.repo) || url;
    if (person.you && ctx.canEdit && repoUrl) {
      act = `<button type="button" class="intro-btn" data-intro-bring="${esc(repoUrl)}" data-intro-project="${esc(strand.project?.to || strand.project?.from || '')}">🗺️ Add to my Canopy project</button>`;
    } else how = person.you ? '✏️ Your Canopy profile → 🪴 Projects → 🛠 Code → paste the repo link → publish'
      : `✏️ ${esc(person.name)} adds it from their Canopy profile (🪴 Projects → 🛠 Code)`;
  }
  return `<div class="intro-next-step"><p>👉 <span class="intro-muted">Next step:</span> ${subject} ${esc(verb)}${where}</p>${act}${how ? `<p class="intro-muted">${how}</p>` : ''}</div>`;
}

function strandLine(strand, ctx) {
  const from = strand?.from || {}, to = strand?.to || {}, issue = to.issue;
  const need = issue ? outLink(issue.url, `${issue.number ? `#${count(issue.number)} ` : ''}${issue.title || 'open issue'}`, to.repo)
    : outLink(gh(to.repo), shortRepo(to.repo) || 'a repo', to.repo);
  return `<p class="intro-line">${owner(from.slug, ctx)} ${outLink(from.url || gh(from.repo), from.label || shortRepo(from.repo) || 'code', from.repo)}
    <span class="intro-arrow" aria-hidden="true">→</span> ${owner(to.slug, ctx)} ${need}</p>`;
}
function strandChips(strand, ctx) {
  const from = strand?.from || {}, [icon, word] = STRENGTH[strand?.strength] || [];
  const mine = from.slug && from.slug === ctx.slug;
  const flag = licenseInfo(from.license).kind === 'none' && !mine ? `⚖️ No license yet: ask ${who(from.slug, ctx).name} before reusing` : '';
  return `<div class="intro-chips">${tierChip({ tier: from.tier })}${licenseChip(from.license, flag)}${icon ? `<span class="intro-chip" data-strength="${esc(strand.strength)}">${icon} ${esc(word)}</span>` : ''}
    ${from.onMap === false ? '<span class="intro-chip" data-off-map>🗺️ not on the map yet</span>' : ''}</div>`;
}
const strandActions = (id, brief) => `<div class="intro-actions">${brief ? `<button type="button" class="intro-btn is-quiet" data-intro-copy="${esc(id)}">📋 Copy agent brief</button>` : ''}
  <button type="button" class="intro-btn is-quiet" data-intro-hide="${esc(id)}">🙅 Not useful</button></div>`;

/** 📋 The agent brief for a strand: the reader's own when the member file has it, else one built from the strand. */
export function briefFor(strand, conn, ctx) {
  const own = strand?.introId ? ctx.introById?.(strand.introId)?.agentBrief : '';
  if (own) return String(own);
  const from = strand?.from || {}, to = strand?.to || {}, step = strand?.nextStep || {};
  const name = slug => who(slug, { ...ctx, slug: '' }).name;
  return [`Canopy introduction · ${ctx.index?.week || ''} · ${name(memberSlug(conn?.a))} ⇄ ${name(memberSlug(conn?.b))}`,
    `Code: ${from.label || from.repo} (${from.repo}) ${from.url || ''} · evidence: ${from.tier || 'read'} · license: ${from.license || 'none yet, ask first'}`,
    `Need: ${to.issue?.title || to.repo} ${to.issue?.url || gh(to.repo)}`,
    strand?.brief ? `Why: ${strand.brief}` : '', strand?.coverage ? `Covers ${count(strand.coverage.covered)} of ${count(strand.coverage.total)} parts.` : '',
    step.title ? `Next step: ${step.title} ${step.url || ''}` : '',
    'Read both sides, check the code really fits and runs, and draft the smallest next step. Do not copy code without a license: ask first.']
    .filter(Boolean).join('\n');
}

// ---- Pages ------------------------------------------------------------------------------

function summaryPage(ctx) {
  const { index, member, all, shown, filter, hidden, detail, data } = ctx;
  const strands = shown.reduce((n, c) => n + list(c.strands).length, 0);
  const wanted = list(data?.wanted).length, fresh = list(detail?.fresh).length || count(member?.fresh);
  const stats = [[shown.filter(c => c.state !== 'self').length, '🤝', 'connection', 'connections'], [strands, '🧵', 'strand', 'strands'],
    [fresh, '🔔', 'fresh code', 'fresh code'], [wanted, '🙋', 'wanted', 'wanted']]
    .map(([n, icon, one, many]) => `<span class="intro-stat"><b>${n}</b> ${icon} ${n === 1 ? one : many}</span>`).join('');
  const head = `<div class="intro-headline" data-intro-headline>${stats}</div>
    <p class="cc-meta intro-week">📅 ${esc(index?.week || '')} · read from ${esc(index?.reader?.repos ?? 'the')} public repos on the Canopy map
      ${tip(['🔎 Each week the Agency reads the public repos on the Canopy map', '🤝 A connection: two members whose code and needs fit', '🧵 Each strand is one reason; more strands, brighter line on the map', '🌿 Suggestions only: act on what helps, ignore the rest'], 'What is this?')}</p>`;
  const actions = rankActions(shown, ctx.slug).map(({ conn, strand }) => {
    const step = strand.nextStep, [icon] = ACTIONS[step.action] || ['👉'], person = who(step.who || '', ctx);
    return `<li><button type="button" class="intro-next-item" data-intro-go="conn:${esc(conn.id)}"><span aria-hidden="true">${icon}</span>
      <span class="intro-face">${person.html}</span><span><strong>${person.you ? 'You' : esc(person.name)}</strong> · ${esc(step.title || strand.from?.label || '')}</span>
      <span class="intro-go" aria-hidden="true">›</span></button></li>`;
  }).join('');
  const options = filterOptions(all, ctx.slug);
  const groups = FILTERS.map(([key, icon, label]) => options[key].length ? `<div class="intro-filter-group" role="group" aria-label="${label}"><span class="intro-filter-label" title="${label}">${icon}</span>
    ${options[key].map(value => {
      const text = key === 'creator' ? who(value, ctx).name : key === 'repo' ? shortRepo(value) : value;
      return `<button type="button" class="intro-filter" data-intro-filter="${esc(key)}:${esc(value)}" aria-pressed="${filter[key]?.has(value) ? 'true' : 'false'}">${esc(text)}</button>`;
    }).join('')}</div>` : '').join('');
  const hiddenCount = all.filter(c => hidden.has(c.id)).length + list(detail?.fresh).filter(f => hidden.has(introId(f))).length;
  const restore = hiddenCount ? `<p class="intro-muted intro-restore">🙅 ${plural(hiddenCount, 'card')} hidden · <button type="button" class="intro-btn is-quiet" data-intro-unhide>↺ Show again</button></p>` : '';
  if (!all.length) {
    const steps = nextSteps(detail);
    return `${head}<div class="intro-empty"><p><strong>🌿 No connections this week</strong></p>
      <p class="intro-muted">${count(detail?.headline?.reposRead ?? detail?.mirror?.repos) ? 'The reader found no close fit between your code and other members\' needs this week.'
        : 'No public repo of yours is linked yet, so the reader could only read where you\'re heading.'}</p>
      ${steps.length ? `<ul class="intro-list">${steps.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
      <div class="intro-actions"><button type="button" class="intro-btn is-quiet" data-intro-go="wanted">🙋 See what others want</button>
      <button type="button" class="intro-btn is-quiet" data-intro-go="borrow">🧰 Make your code easy to borrow</button></div></div>${restore}`;
  }
  return `${head}
    <section class="intro-section" aria-labelledby="intro-next-title"><h3 id="intro-next-title">⚡ Next up ${tip(['Ranked by strength × how much of the need it covers × freshness', 'Tap one to open its page'], 'How these are ranked')}</h3>
      ${actions ? `<ol class="intro-next-list">${actions}</ol>` : filterActive(filter) ? '<p class="intro-muted">🔎 Nothing matches this filter.</p>'
        : `<p class="intro-muted">🌿 No code to act on this week: your connection${shown.length === 1 ? ' is' : 's are'} already talking.</p>
          <div class="intro-actions"><button type="button" class="intro-btn is-quiet" data-intro-go="wanted">🙋 See what others want</button>
          <button type="button" class="intro-btn is-quiet" data-intro-go="borrow">🧰 Make your code easy to borrow</button></div>`}</section>
    ${groups ? `<section class="intro-section intro-filters" aria-labelledby="intro-filter-title"><h3 id="intro-filter-title">🔎 Filter ${tip(['👤 creator · 📦 repo · 🌳 project · 🏷️ purpose', 'Filters the pages here and dims other lines on the map'], 'Filter')}
      ${filterActive(filter) ? '<button type="button" class="intro-btn is-quiet intro-clear" data-intro-filter-clear>✕ Clear</button>' : ''}</h3>${groups}</section>` : ''}
    ${restore}`;
}

function connPage(conn, ctx) {
  const top = topStrand(conn), more = list(conn.strands).filter(s => s !== top);
  const state = conn.state === 'self' ? 'self' : stateOf(conn);
  const brief = top ? briefFor(top, conn, ctx) : '';
  if (top) ctx.briefs.set(conn.id, brief);
  return `<article class="cc-card intro-card intro-conn" data-state="${state}" data-intro-id="${esc(conn.id)}">
    ${pairHead(conn, ctx)}
    ${conn.summary ? `<p class="intro-brief">${esc(conn.summary)}</p>` : ''}
    ${top ? `${strandLine(top, ctx)}${coverageBar(top, ctx)}${strandChips(top, ctx)}${nextStepHtml(top, conn, ctx)}`
      : '<p class="intro-muted">🤝 No code match this week: they already talk, and that is how the next one starts.</p>'}
    ${more.length ? `<div class="intro-more"><p class="intro-muted">🧵 ${plural(more.length, 'more strand')} between you ${tip(['Each strand is one more reason to talk', 'Tap one to see it on its own page'], 'Strands')}</p>
      <ul class="intro-strand-list">${more.map(s => `<li><button type="button" class="intro-next-item" data-intro-pair="${esc(conn.id)}" data-intro-go="strand:${esc(s.id)}">
        <span aria-hidden="true">${KINDS[s.kind] || '🧵'}</span><span>${esc(s.from?.label || shortRepo(s.from?.repo))} → ${esc(s.to?.issue?.title || shortRepo(s.to?.repo))}</span><span class="intro-go" aria-hidden="true">›</span></button></li>`).join('')}</ul></div>` : ''}
    ${conn.state === 'self' ? '' : `<button type="button" class="intro-btn is-quiet intro-pair-open" data-intro-pair="${esc(conn.id)}" data-intro-go="pair">⇄ Pair view</button>`}
    ${strandActions(conn.id, brief)}
  </article>`;
}

function pairPage(conn, ctx) {
  const evidence = list(conn.stateEvidence);
  const best = topStrand(conn);
  return `<article class="cc-card intro-card intro-conn" data-state="${conn.state === 'self' ? 'self' : stateOf(conn)}" data-intro-id="${esc(conn.id)}">
    ${pairHead(conn, ctx)}
    ${conn.summary ? `<p class="intro-brief">${esc(conn.summary)}</p>` : ''}
    <div class="intro-chips"><span class="intro-chip">🧵 ${plural(list(conn.strands).length, 'strand')}</span>${best ? `<span class="intro-chip">🎯 ${percent(best.score)} strongest</span>` : ''}</div>
    ${evidence.length ? `<h4>🔗 Already between them</h4><ul class="intro-list">${evidence.slice(0, 5).map(e => `<li>${outLink(e.url, e.title || e.kind || 'link', e.repo)} <span class="intro-muted">· ${esc(e.kind || '')}${e.by ? ` by ${esc(e.by)}` : ''}${e.at ? ` · ${esc(String(e.at).slice(0, 10))}` : ''}</span></li>`).join('')}</ul>` : ''}
    ${list(conn.strands).length ? `<h4>🧵 Strands</h4><ol class="intro-next-list">${list(conn.strands).filter(s => !ctx.hidden.has(s.id)).map(s => `<li><button type="button" class="intro-next-item" data-intro-go="strand:${esc(s.id)}">
      <span aria-hidden="true">${KINDS[s.kind] || '🧵'}</span><span>${esc(s.from?.label || shortRepo(s.from?.repo))} → ${esc(s.to?.issue?.title || shortRepo(s.to?.repo))}</span><span class="intro-go" aria-hidden="true">›</span></button></li>`).join('')}</ol>`
      : '<p class="intro-muted">🤝 No code match this week: they already talk, and that is how the next one starts.</p>'}
  </article>`;
}

function strandPage(conn, strand, ctx) {
  const brief = briefFor(strand, conn, ctx);
  ctx.briefs.set(strand.id, brief);
  const [icon, word] = STRENGTH[strand.strength] || ['🧵', ''];
  return `<article class="cc-card intro-card intro-conn" data-state="${conn.state === 'self' ? 'self' : stateOf(conn)}" data-intro-id="${esc(strand.id)}">
    <header class="intro-who"><span class="cc-kind" aria-hidden="true">${KINDS[strand.kind] || '🧵'}</span><strong>${esc(strand.from?.label || shortRepo(strand.from?.repo))}</strong>
      <span class="intro-muted">· ${esc(strand.kind || '')}${word ? ` · ${icon} ${esc(word)}` : ''}</span></header>
    ${strand.brief ? `<p class="intro-brief">${esc(strand.brief)}</p>` : ''}
    ${strandLine(strand, ctx)}${coverageBar(strand, ctx)}${strandChips(strand, ctx)}${nextStepHtml(strand, conn, ctx)}
    ${strandActions(strand.id, brief)}
  </article>`;
}

function freshPage(ctx) {
  const items = list(ctx.detail?.fresh).filter(f => !ctx.hidden.has(introId(f)));
  const strands = ctx.detail ? [] : ctx.shown.flatMap(conn => list(conn.strands).filter(s => s.kind === 'fresh').map(s => ({ conn, s })));
  return `<section class="intro-section" aria-labelledby="intro-fresh-title">
    <h3 id="intro-fresh-title">🔔 Fresh code ${tip(['🔔 Merged this week on the Canopy map', '→ close to something you are heading toward', '🪞 Marked when it came from your own repo'], 'About fresh code')}</h3>
    ${items.map(item => freshCardHtml(item, { detail: ctx.detail })).join('')}
    ${strands.map(({ conn, s }) => strandPage(conn, s, ctx)).join('')}
    ${items.length || strands.length ? '' : `<div class="intro-empty"><p>🔕 No freshly merged code matched your needs this week.</p><p class="intro-muted">Fresh code shows up here the week it merges.</p></div>`}
  </section>`;
}

function wantedPage(ctx) {
  const wanted = list(ctx.data?.wanted), slug = ctx.slug;
  const sorted = [...wanted.filter(w => memberSlug(w) !== slug), ...wanted.filter(w => memberSlug(w) === slug)];
  const rows = sorted.map(w => {
    const person = who(memberSlug(w), ctx), issue = w.issue || {};
    const ask = person.you ? '<span class="intro-chip">📣 your ask</span>'
      : safeUrl(w.commentUrl || issue.url) ? `<a class="intro-btn" href="${esc(safeUrl(w.commentUrl || issue.url))}" target="_blank" rel="noopener noreferrer">💬 I have code for this (even private)<span aria-hidden="true"> ↗</span></a>` : '';
    return `<li class="cc-card intro-want"><header class="intro-who"><span class="intro-face">${person.html}</span><strong>${person.you ? 'You' : esc(person.name)}</strong>
      <span class="intro-muted">· ${esc(shortRepo(w.repo))}</span></header>
      <p class="intro-line">${outLink(issue.url || gh(w.repo), `${issue.number ? `#${count(issue.number)} ` : ''}${issue.title || 'open need'}`, w.repo)}</p>
      ${list(w.purpose).length ? `<div class="intro-chips">${list(w.purpose).map(p => `<span class="intro-chip">🏷️ ${esc(p)}</span>`).join('')}</div>` : ''}
      <div class="intro-actions">${ask}</div></li>`;
  }).join('');
  const bring = pairsFor(ctx.data, slug).flatMap(conn => list(conn.strands).filter(s => s.kind === 'bring-to-map' && s.from?.slug === slug).map(s => ({ conn, s })));
  const offMap = count(ctx.member?.offMap);
  return `<section class="intro-section" aria-labelledby="intro-wanted-title">
    <h3 id="intro-wanted-title">🙋 Wanted ${tip(['🙋 Open needs nobody\'s public code covers yet', '💬 Have something, even in a private repo? Say so on the issue', '🌿 A comment is enough to start'], 'About wanted')}</h3>
    ${rows ? `<ul class="intro-wanted">${rows}</ul>` : '<p class="intro-muted">🌿 Every open need found some code this week.</p>'}
  </section>
  <section class="intro-section" aria-labelledby="intro-bring-title">
    <h3 id="intro-bring-title">🗺️ Bring to the map ${tip(['📚 The reader also read public repos that are not on the Canopy map', '🗺️ On the map, they can be introduced to everyone', '✏️ Add one to a project on your Canopy profile'], 'Bring to the map')}</h3>
    ${offMap ? `<p class="intro-line">📚 ${plural(offMap, 'public repo')} of ${slug === ctx.viewerSlug ? 'yours' : esc(who(slug, ctx).name) + '\'s'} ${offMap === 1 ? 'was' : 'were'} read on GitHub but ${offMap === 1 ? 'is' : 'are'} not on the map yet.</p>` : ''}
    ${bring.map(({ conn, s }) => `<div class="cc-card intro-card intro-bring">${strandLine(s, ctx)}${s.brief ? `<p class="intro-muted">${esc(s.brief)}</p>` : ''}${nextStepHtml(s, conn, ctx)}</div>`).join('')}
    ${!offMap && !bring.length ? '<p class="intro-muted">✅ Everything the reader found is already on the map.</p>' : ''}
  </section>`;
}

// 🧰 Six checks that make a repo easy for other members to borrow.
export const CHECKS = [
  ['license', '⚖️', 'license', 'Add a license so others know they may reuse it', 6, repo => `${gh(repo)}/community`],
  ['tests', '🧪', 'tests', 'Add a few tests: tested code is introduced first', 4, repo => gh(repo)],
  ['readme', '📄', 'README', 'Add a README that says what it does', 3, repo => `${gh(repo)}/community`],
  ['ci', '⚙️', 'CI', 'Turn on CI so tests run on every change', 2, repo => `${gh(repo)}/actions/new`],
  ['issues', '🐛', 'issues on', 'Turn issues on so people can ask', 2, repo => `${gh(repo)}/settings`],
  ['site', '🌐', 'website', 'Publish a site or demo people can try', 1, repo => `${gh(repo)}/settings/pages`]
];
const passes = (row, key) => key === 'license' ? licenseInfo(row?.license).kind !== 'none' : !!row?.[key];
export function borrowFixes(rows, relevant = new Map(), limit = 3) {
  return CHECKS.map(([key, icon, word, text, weight, link]) => {
    const missing = list(rows).filter(r => r?.repo && !passes(r, key)).sort((a, b) => (relevant.get(b.repo) || 1) - (relevant.get(a.repo) || 1));
    return { key, icon, word, text, link, missing, score: weight * missing.reduce((n, r) => n + (relevant.get(r.repo) || 1), 0) };
  }).filter(f => f.missing.length).sort((a, b) => b.score - a.score).slice(0, limit);
}
function borrowPage(ctx) {
  const rows = list(ctx.detail?.mirror?.readiness), slug = ctx.slug;
  const relevant = new Map();
  for (const conn of pairsFor(ctx.data, slug)) for (const s of list(conn.strands)) if (s.from?.slug === slug && s.from?.repo) relevant.set(s.from.repo, 3);
  for (const o of list(ctx.detail?.mirror?.offers)) if (o?.repo && !relevant.has(o.repo)) relevant.set(o.repo, 2);
  const fixes = borrowFixes(rows, relevant);
  const score = r => CHECKS.filter(([key]) => passes(r, key)).length;
  const ranked = [...rows].sort((a, b) => (relevant.get(b.repo) || 1) - (relevant.get(a.repo) || 1) || score(a) - score(b));
  const shownRows = ranked.slice(0, 8), rest = ranked.slice(8), perfect = rest.filter(r => score(r) === CHECKS.length).length;
  const strip = r => `<span class="intro-six" role="img" aria-label="${score(r)} of 6: ${CHECKS.map(([key, , word]) => `${word} ${passes(r, key) ? 'yes' : 'missing'}`).join(', ')}">${CHECKS.map(([key, icon, word]) =>
    `<i data-ok="${passes(r, key)}" title="${icon} ${word}${passes(r, key) ? ' ✓' : ' missing'}"></i>`).join('')}</span>`;
  const info = tip([...CHECKS.map(([, icon, word]) => `${icon} ${word}`), '✨ Each one makes your code easier for other members to find, trust and reuse'], 'The six checks');
  if (!rows.length) {
    return `<section class="intro-section" aria-labelledby="intro-borrow-title"><h3 id="intro-borrow-title">🧰 Easy to borrow ${info}</h3>
      <div class="intro-empty"><p>🌱 No public repo ${slug === ctx.viewerSlug ? 'of yours ' : ''}was read yet.</p><p class="intro-muted">Link a public repo to a project on your Canopy profile and next week's reading checks it.</p></div></section>`;
  }
  return `<section class="intro-section" aria-labelledby="intro-borrow-title">
    <h3 id="intro-borrow-title">🧰 Easy to borrow ${info}</h3>
    <p class="intro-line">Six quick checks make your code easy for other members to reuse.</p>
    ${fixes.length ? `<h4>✨ Top fixes</h4><ol class="intro-fixes">${fixes.map(f => `<li><span aria-hidden="true">${f.icon}</span><span><strong>${esc(f.text)}</strong><br>
      ${f.missing.slice(0, 2).map(r => outLink(f.link(r.repo), shortRepo(r.repo), r.repo)).join(' · ')}${f.missing.length > 2 ? ` <span class="intro-muted">+${f.missing.length - 2} more</span>` : ''}</span></li>`).join('')}</ol>`
      : '<p class="intro-line">🎉 Every repo passes all six checks.</p>'}
    <h4>📦 Your repos</h4>
    <ul class="intro-dots">${shownRows.map(r => `<li>${outLink(r.url || gh(r.repo), shortRepo(r.repo), r.repo)}${strip(r)}<b>${score(r)}/6</b></li>`).join('')}</ul>
    ${rest.length ? `<p class="intro-muted">+ ${plural(rest.length, 'more repo')}${perfect ? ` · ✅ ${perfect} pass all six` : ''}</p>` : ''}
  </section>`;
}

/**
 * The whole roadmap for one render.
 * ctx: { index, data, member, detail, people, hidden, filter, pair, page, introById, canEdit, viewerSlug }
 * → { nav, body, pages, at, briefs }
 */
export function roadmapHtml(input) {
  const pairConn = input.pair ? findPair(input.data, input.pair) : null;
  let slug = memberSlug(input.member);
  // In pair view a side is "you" only for the connected wallet or a member picked in 👀 View as, not the beta's default.
  if (input.pair && (input.chosen === false || (memberSlug(pairConn?.a) !== slug && memberSlug(pairConn?.b) !== slug))) slug = '';
  const filter = input.filter || emptyFilter(), hidden = input.hidden || new Set();
  const all = input.pair ? [] : pairsFor(input.data, slug);
  const shown = applyFilter(all, filter, slug).filter(c => !hidden.has(c.id));
  const ctx = { ...input, slug, filter, hidden, all, shown, briefs: new Map() };
  const pages = roadmapPages({ data: input.data, member: input.member, pair: input.pair, filter, hidden });
  let at = Math.max(0, pages.findIndex(p => p.key === input.page));
  const page = pages[at];
  let body = '';
  if (!page) body = '<div class="intro-empty"><p>🤝 This pair is not in this week\'s reading.</p></div>';
  else if (page.kind === 'summary') body = summaryPage(ctx);
  else if (page.kind === 'conn') body = connPage(page.conn, ctx);
  else if (page.kind === 'pair') body = pairPage(page.conn, ctx);
  else if (page.kind === 'strand') body = strandPage(page.conn, page.strand, ctx);
  else if (input.loading && (page.kind === 'fresh' || page.kind === 'borrow')) body = '<p class="intro-muted">⏳ Reading the rest of this week…</p>';
  else if (page.kind === 'fresh') body = freshPage(ctx);
  else if (page.kind === 'wanted') body = wantedPage(ctx);
  else if (page.kind === 'borrow') body = borrowPage(ctx);
  return { nav: roadmapNavHtml(pages, at), body, pages, at, briefs: ctx.briefs };
}

/** The page a map focus (pair id, strand id or the reader's introduction id) lands on. */
export function pageFor(data, slug, target) {
  const t = String(target || '');
  if (!t) return '';
  for (const conn of pairsFor(data, slug)) {
    if (conn.id === t || list(conn.strands).some(s => s.id === t || s.introId === t)) return `conn:${conn.id}`;
  }
  return '';
}
