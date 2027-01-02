// ✨ Connections: every thread between two members this week, for the map's light show and the member panel.
// A strand is one need ↔ one piece of code (or one merged PR): strong = an introduction (v2 thresholds), medium = a partial
// solve or fresh code from someone else, faint = a maybe above the faint floor (match.mjs DEFAULTS). Code from a repo that is
// not on the Canopy map yet becomes "bring-to-map". The pair's state comes from public GitHub traffic between the two.
import { headline } from './evidence.mjs';
import { SITE } from './intent.mjs';

const DAY = 86400000;
const lower = value => String(value || '').toLowerCase();
const repoName = fullName => String(fullName || '').split('/')[1] || fullName || '';
export const clip = (text, n) => { const s = String(text || '').replace(/\s+/g, ' ').trim(); return s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…`; };

export const CAPS = { perPair: 12, total: 150, selfPerMember: 12, wanted: 10, evidencePerPair: 8 };
const RANK = { strong: 3, medium: 2, faint: 1 };
export const byRank = (a, b) => RANK[b.strength] - RANK[a.strength] || b.score - a.score || a.id.localeCompare(b.id);

// Short purpose tags for the map filter; a tag both sides share comes first.
const PURPOSES = [
  ['names', /\b(ens|names?|naming|subnames?|basenames?|namehash|resolvers?|domains?)\b|\.eth\b/gi],
  ['payments', /\b(pay|payments?|payouts?|payroll|royalt(?:y|ies)|fees?|invoic\w*|splits?|settle\w*|escrow|refunds?|checkout)\b/gi],
  ['tokens', /\b(tokens?|erc-?(?:20|721|1155|2981)|nfts?|mint\w*|airdrops?|supporters?)\b/gi],
  ['identity', /\b(wallets?|sign[- ]?in|auth\w*|ucan|did|profiles?|passports?|personhood|login|siwe|referrals?)\b/gi],
  ['storage', /\b(ipfs|pins?|pinning|gateways?|storage|uploads?|arweave|cids?|filecoin)\b/gi],
  ['governance', /\b(dao|votes?|voting|proposals?|safe|multisig|governance|treasur\w*)\b/gi],
  ['market', /\b(markets?|marketplace|sales?|baskets?|resale|listings?|shop|orders?)\b/gi],
  ['media', /\b(music|audio|video|radio|jukebox|stream\w*|songs?|podcasts?|art)\b/gi],
  ['events', /\b(calendar|schedul\w*|bookings?|events?|tickets?|pilgrimag\w*)\b/gi],
  ['data', /\b(index\w*|analytics|stats|observ\w*|dashboards?|metrics|ledgers?)\b/gi],
  ['social', /\b(posts?|feeds?|chat|discord|comments?|messag\w*|notif\w*)\b/gi],
  ['learning', /\b(courses?|lessons?|learn\w*|tutorials?|quiz\w*|teach\w*)\b/gi],
  ['regen', /\b(regen\w*|climate|carbon|solar|energy|ecolog\w*)\b/gi],
  ['legal', /\b(licen[sc]\w*|legal|nda|agreements?)\b/gi],
  ['maps', /\b(maps?|canopy|constellation|directory)\b/gi],
  ['contracts', /\b(contracts?|solidity|deploy\w*|abi|on-?chain)\b/gi],
];

/** ≤ `max` short lowercase tags from the need side and the offer side texts. */
export function purposeTags(needText, offerText = '', max = 3) {
  const count = (re, text) => (String(text || '').match(re) || []).length;
  return PURPOSES.map(([tag, re], order) => ({ tag, order, n: count(re, needText), o: count(re, offerText) }))
    .filter(t => t.n + t.o > 0).sort((a, b) => Number(b.n > 0 && b.o > 0) - Number(a.n > 0 && a.o > 0) || (b.n + b.o) - (a.n + a.o) || a.order - b.order)
    .slice(0, max).map(t => t.tag);
}

/** repo (owner/name, any case) → project name, from the agency map, project details and signed creator projects. */
export function projectIndex({ agency = {}, details = {}, creators = {} } = {}) {
  const map = new Map();
  const add = (repo, name) => { const key = lower(String(repo || '').replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$|\/$/g, '')); if (key.includes('/') && name && !map.has(key)) map.set(key, name); };
  for (const p of agency.projects || []) add(p.repo, p.name);
  for (const p of details.projects || []) add(p.repoUrl, p.name);
  for (const c of creators.creators || []) for (const p of c.record?.projects || []) for (const r of p.repositories || []) add(r, p.name);
  return repo => map.get(lower(repo)) || null;
}

const issueOf = need => need.kind === 'issue' && /\/issues\/(\d+)/.test(need.url || '')
  ? { number: Number(need.url.match(/\/issues\/(\d+)/)[1]), url: need.url, title: need.title } : null;

/**
 * Raw strand candidates from this week's matches. Only members form strands; same-member ones go to `self`.
 * Returns { pairs: [candidate], self: [candidate] } where candidate = { kind, strength, score, need, has?, item?, coverage }.
 */
export function strandCandidates({ found, fresh = [], slugOf }) {
  const out = [], self = [], seen = new Map();
  // One strand per need and donor repo (the strongest); other offers from that repo for the same need ride along as `also`.
  const add = (c, key) => {
    const from = slugOf(c.item ? c.item.person : c.has.person), to = slugOf(c.need.person);
    if (!from || !to) return;
    const group = `${c.need.id}|${c.item ? c.item.pr.repo : c.has.fullName || c.has.id}`, first = seen.get(group);
    if (first) {
      if (first.key !== key && (first.also ||= []).length < 3 && !first.also.some(a => a.key === key)) first.also.push({ key, label: c.item ? c.item.pr.title : c.has.name, url: c.item ? c.item.pr.url : c.has.url, score: c.score });
      return;
    }
    const row = { ...c, key, from, to };
    seen.set(group, row);
    (from === to ? self : out).push(row);
  };
  for (const p of found.pairs || []) if (headline(p.has)) add({ kind: p.qualifiedBy === 'part' ? 'partial' : 'introduction', strength: p.qualifiedBy === 'part' ? 'medium' : 'strong', ...pick(p) }, `${p.need.id}~${p.has.id}`);
  for (const f of fresh) add({ kind: 'fresh', strength: 'medium', score: f.score, need: f.need, item: f.item, coverage: null }, `${f.item.id}~${f.need.id}`);
  for (const p of [...(found.maybe || []), ...(found.faint || [])]) add({ kind: 'maybe', strength: 'faint', ...pick(p) }, `${p.need.id}~${p.has.id}`);
  for (const p of found.self || []) add({ kind: 'bring-to-map', strength: 'strong', ...pick(p) }, `${p.need.id}~${p.has.id}`);
  return { pairs: out, self };
}
const pick = p => ({ score: p.partScore && p.partScore > p.score ? p.partScore : p.score, need: p.need, has: p.has, coverage: p.coverage || null,
  ...(p.part ? { part: p.part } : {}) });

/** One candidate in the contract's strand shape. `ctx`: { names(slug), projectOf(repo), introIds(key), newIssueUrl(repo,title,body) }. */
export function toStrand(c, { names = s => s, projectOf = () => null, introIds = new Map(), newIssueUrl = () => null } = {}) {
  const need = c.need, offMap = c.item ? c.item.onMap === false : c.has.onMap === false;
  const kind = offMap ? 'bring-to-map' : c.kind;
  const to = { slug: c.to, repo: need.fullName || null, issue: issueOf(need), label: need.title, url: need.url || null, ...(need.onMap === false ? { onMap: false } : {}) };
  let from, brief, nextStep;
  if (c.item) {
    const pr = c.item.pr;
    from = { slug: c.from, repo: pr.repo, url: pr.url, label: `${repoName(pr.repo)} #${pr.number}: ${pr.title}`, onMap: !offMap, tier: c.item.evidence?.tier || null,
      license: c.item.license ?? null, pr: { number: pr.number, url: pr.url, title: pr.title, mergedAt: pr.mergedAt, author: pr.author } };
    brief = clip(`${repoName(pr.repo)} #${pr.number} “${clip(pr.title, 50)}”, merged ${String(pr.mergedAt).slice(0, 10)}, may help “${clip(need.title, 60)}”.`, 160);
    nextStep = { who: c.to, action: 'review-pr', title: clip(`Review ${repoName(pr.repo)} #${pr.number} for ${repoName(need.fullName) || 'your need'}`, 80), url: pr.url };
  } else {
    const has = c.has;
    from = { slug: c.from, repo: has.fullName || null, url: has.url, label: has.name, onMap: !offMap, tier: has.evidence?.tier || null, license: has.license ?? null };
    brief = clip(`${clip(has.name, 50)} (${has.evidence?.tier || 'unrated'} code in ${repoName(has.fullName) || 'their work'}${offMap ? ', not on the map yet' : ''}) may help “${clip(need.title, 70)}”.`, 160);
    const title = clip(`Explore ${names(c.from)}'s ${has.name}`, 80);
    const body = `Canopy connection: ${names(c.from)}'s ${has.name} (${has.url}) may help with “${need.title}” (${need.url}). Suggestion only; license: ${has.license || 'none yet, so ask first'}.`;
    nextStep = to.issue ? { who: c.to, action: 'comment', title, url: `${to.issue.url}#new_comment_field` }
      : { who: c.to, action: 'file-issue', title, url: newIssueUrl(need.fullName || has.fullName, title, body) || need.url || has.url };
  }
  if (kind === 'bring-to-map') nextStep = { who: c.from, action: 'bring-to-map', title: clip(`Add ${repoName(from.repo)} to the Canopy map`, 80), url: `${SITE}?canopy=creators` };
  return {
    id: c.key, kind, strength: c.strength, score: c.score, from, to,
    purpose: purposeTags(`${need.title} ${need.detail || ''}`, c.item ? `${c.item.pr.title} ${c.item.caps.map(x => x.name).join(' ')}` : `${c.has.name} ${c.has.summary || ''}`),
    project: { from: projectOf(from.repo), to: projectOf(to.repo) }, brief,
    coverage: c.coverage ? { covered: c.coverage.covered, total: c.coverage.total } : null, nextStep,
    introId: introIds.get(c.key) || (c.also || []).map(a => introIds.get(a.key)).find(Boolean) || null,
    ...(c.kind !== kind ? { via: c.kind } : {}), ...(c.part ? { part: clip(c.part, 160) } : {}),
    ...(c.also?.length ? { also: c.also.map(({ label, url, score }) => ({ label, url, score })) } : {}),
  };
}

/** Evidence items one search returned, as stateEvidence. `actors` = the logins of the side whose traffic we look for. */
export function classifyItems(items, { actors, side }) {
  const mine = new Set(actors.map(lower));
  const cites = new RegExp(`(^|[^\\w-])(${actors.map(a => a.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')).join('|')})/[\\w.-]+`, 'i');
  const out = [];
  for (const item of items) {
    const by = item.by || '', pr = item.type === 'pr';
    if (!by || /\[bot\]$/i.test(by)) continue;
    const authored = mine.has(lower(by));
    const kind = authored ? (pr ? (item.mergedAt ? 'pr-merged' : 'pr-open') : 'issue')
      : pr && item.mergedAt && cites.test(`${item.title}\n${item.body || ''}`) ? 'pr-merged' : 'mention';
    out.push({ kind, url: item.url, title: item.title, repo: item.repo, by, at: (kind === 'pr-merged' ? item.mergedAt : kind === 'mention' ? item.updatedAt : item.createdAt) || null, side });
  }
  return out;
}

/**
 * suggested · connected (any issue/PR/comment/mention across the two in the last `days`, or a collaborator) ·
 * bonded (a merged PR across the two, or at least 3 recent items each way). `a`/`b` are the pair's slugs; an item's `side` is the
 * member whose repo it sits in, so side b means traffic from a toward b.
 */
export function pairState(evidence, { a, b, now = new Date(), days = 365 } = {}) {
  const since = now.getTime() - days * DAY;
  const recent = evidence.filter(e => e.kind === 'collaborator' || (e.at && Date.parse(e.at) >= since));
  if (evidence.some(e => e.kind === 'pr-merged')) return 'bonded';
  const way = side => recent.filter(e => e.side === side && e.kind !== 'collaborator').length;
  if (way(a) >= 3 && way(b) >= 3) return 'bonded';
  return recent.length ? 'connected' : 'suggested';
}

const EVIDENCE_ORDER = { 'pr-merged': 0, 'pr-open': 1, issue: 2, collaborator: 3, mention: 4 };
function summaryOf({ a, b, strands, state, names }) {
  const tail = state === 'bonded' ? ', and they already ship code together.' : state === 'connected' ? ', and they already talk on GitHub.' : '.';
  if (!strands.length) return `${names(a)} and ${names(b)} already ${state === 'bonded' ? 'ship code together' : 'cross paths'} on GitHub, with no code match this week.`;
  const top = strands[0], ways = new Set(strands.map(s => s.from.slug)).size === 2;
  const what = top.from.pr ? `freshly merged ${repoName(top.from.repo)} #${top.from.pr.number}` : top.from.label;
  const more = strands.length > 1 ? ` (${strands.length} threads${ways ? ', both ways' : ''})` : '';
  return `${names(top.from.slug)}'s ${what} may help ${names(top.to.slug)} with “${clip(top.to.label, 70)}”${more}${tail}`;
}

/**
 * One connection per pair of members: strands capped per pair and overall (strongest kept), state from evidence, and pairs
 * with evidence but no strands (count 0). `people` = [{ slug, wallet, name }]; `evidence` = Map('a~b' → items).
 */
export function aggregatePairs({ strands, evidence = new Map(), people, week, now = new Date(), perPair = CAPS.perPair, total = CAPS.total }) {
  const who = new Map(people.map(p => [p.slug, p])), names = slug => who.get(slug)?.name || slug;
  const keyOf = (x, y) => [x, y].sort().join('~');
  const groups = new Map();
  for (const s of [...strands].sort(byRank)) {
    const key = keyOf(s.from.slug, s.to.slug);
    if (!who.has(s.from.slug) || !who.has(s.to.slug)) continue;
    const list = groups.get(key) || [];
    if (list.length < perPair) groups.set(key, [...list, s]);
  }
  const kept = new Set([...groups.values()].flat().sort(byRank).slice(0, total));
  const keys = new Set([...groups.keys(), ...[...evidence.keys()].filter(k => (evidence.get(k) || []).length)]);
  const out = [];
  for (const key of keys) {
    const [a, b] = key.split('~');
    if (!who.has(a) || !who.has(b)) continue;
    const list = (groups.get(key) || []).filter(s => kept.has(s));
    const items = evidence.get(key) || [];
    if (!list.length && !items.length) continue;
    const state = pairState(items, { a, b, now });
    const stateEvidence = [...items].sort((x, y) => EVIDENCE_ORDER[x.kind] - EVIDENCE_ORDER[y.kind] || String(y.at || '').localeCompare(String(x.at || '')) || x.url.localeCompare(y.url))
      .slice(0, CAPS.evidencePerPair);
    const person = slug => ({ slug, wallet: who.get(slug).wallet, name: who.get(slug).name });
    out.push({ id: `${week}:${key}`, a: person(a), b: person(b), state, stateEvidence, count: list.length,
      score: list.length ? Math.max(...list.map(s => s.score)) : 0, summary: summaryOf({ a, b, strands: list, state, names }), strands: list });
  }
  return out.sort((x, y) => y.count - x.count || y.score - x.score || x.id.localeCompare(y.id));
}

const CLEAR = title => { const w = String(title || '').trim().split(/\s+/); return w.length >= 3 && w.length <= 16 && title.length <= 110 && !/^(epic|tracker|meta|umbrella|wip|draft)\b|^\W*\[?(epic|tracker|wip|draft)\b/i.test(title) && /[a-z]{3}/i.test(title); };

/** Up to `max` members' open issues no strand touches yet: clear titles, most recently updated first, members taking turns. */
export function wantedNeeds({ needs, touched, slugOf, max = CAPS.wanted }) {
  const by = new Map();
  for (const need of needs) {
    const slug = slugOf(need.person), issue = issueOf(need);
    if (!slug || !issue || touched.has(need.id) || !CLEAR(need.title)) continue;
    by.set(slug, [...(by.get(slug) || []), { need, slug, issue }]);
  }
  const ranked = [];
  for (const [slug, list] of [...by].sort((x, y) => x[0].localeCompare(y[0]))) {
    list.sort((x, y) => String(y.need.updatedAt || '').localeCompare(String(x.need.updatedAt || '')) || x.need.id.localeCompare(y.need.id));
    list.forEach((row, rank) => ranked.push({ ...row, rank, slug }));
  }
  return ranked.sort((x, y) => x.rank - y.rank || String(y.need.updatedAt || '').localeCompare(String(x.need.updatedAt || '')) || x.slug.localeCompare(y.slug))
    .slice(0, max).map(({ need, slug, issue }) => ({ slug, repo: need.fullName, issue, purpose: purposeTags(`${need.title} ${need.detail || ''}`),
      ask: 'Have code for this, even private? Comment on the issue.', commentUrl: `${issue.url}#new_comment_field`, ...(need.onMap === false ? { onMap: false } : {}) }));
}

/**
 * GitHub traffic between members, with few search calls: per direction and per personal login of the actor, one
 * `involves:<login> user:<owners of the other>` and one `<login> in:title,body user:<owners>` search. `search(q)` resolves to
 * raw items or { error }. Returns Map('a~b' → stateEvidence items) plus notes.
 */
export async function searchEvidence({ people, search, budget = 60 }) {
  const evidence = new Map(), notes = [], queries = [];
  for (const A of people) for (const B of people) {
    if (A.slug === B.slug || !A.users.length || !B.owners.length) continue;
    const users = B.owners.map(o => `user:${o}`).join(' '), key = [A.slug, B.slug].sort().join('~');
    for (const login of A.users) {
      queries.push({ key, q: `involves:${login} ${users}`, actors: A.users, side: B.slug, order: 0 });
      queries.push({ key, q: `${login} in:title,body ${users}`, actors: A.users, side: B.slug, order: 1 });
    }
  }
  queries.sort((x, y) => x.order - y.order);
  for (const query of queries.slice(0, budget)) {
    const result = await search(query.q);
    if (result?.error) { notes.push(`${query.q}: ${result.error}`); continue; }
    const items = classifyItems(result || [], query), list = evidence.get(query.key) || [];
    for (const item of items) if (!list.some(e => e.url === item.url)) list.push(item);
    evidence.set(query.key, list);
  }
  return { evidence, notes, queries: queries.length };
}
