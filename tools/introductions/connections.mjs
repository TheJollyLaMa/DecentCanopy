// ✨ Connections: every thread between two members this week, for the map's light show and the member panel.
// A strand is one need ↔ one piece of code (or one merged PR): strong = an introduction (v2 thresholds), medium = a partial
// solve or fresh code from someone else, faint = a maybe above the faint floor (match.mjs DEFAULTS). Code from a repo that is
// not on the Canopy map yet becomes "bring-to-map". The pair's state comes from public GitHub traffic between the two.
import { genericHelper, headline } from './evidence.mjs';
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
  for (const p of [...(found.maybe || []), ...(found.faint || [])]) if (!genericHelper(p.has)) add({ kind: 'maybe', strength: 'faint', ...pick(p) }, `${p.need.id}~${p.has.id}`);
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

// The introductions pipeline's own threads (report branches, its label, bots, its DecentCanopy issues/PRs) are never evidence:
// once a weekly report merges, every pair would otherwise look connected.
const PIPELINE_HEAD = /^(introductions\/|beta\/introductions$|feat\/introductions-)/i;
export function pipelineItem(item) {
  return /\[bot\]$/i.test(item.by || '') || item.byType === 'Bot' || PIPELINE_HEAD.test(item.head || '')
    || (item.labels || []).some(label => lower(label) === 'introductions')
    || (lower(item.repo) === 'thejollylama/decentcanopy' && /introductions/i.test(item.title || ''));
}
const esc = text => text.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');

/**
 * Evidence items one search returned (all sit in `side`'s repos), as stateEvidence. `actors` = personal logins of the other member,
 * `owners` = all their accounts, `sideUsers` = personal logins of `side`. Only cross-side authorship counts (`cross: true`): an
 * issue/PR the actor authored (`via: 'author'`) or commented on (`via: 'comment'`, from item.commenters = [{ by, at }]). A PR that
 * `side` merged in its own repo citing the actor's repo is `via: 'cites'`; anything else is a one-sided `mention`. Items whose
 * PR head branch or commenters are not read yet are pushed to `pending` ({ url, repo, number, type, need: 'head' | 'commenters' }).
 */
export function classifyItems(items, { actors, owners = actors, side, sideUsers = [], involves = false }, pending = null) {
  const mine = new Set(actors.map(lower)), theirs = new Set(sideUsers.map(lower));
  const cites = new RegExp(`(^|[^\\w-])(${owners.map(esc).join('|')})/[\\w.-]+`, 'i');
  const out = [];
  for (const item of items) {
    const by = item.by || '', pr = item.type === 'pr';
    if (!by || pipelineItem(item)) continue;
    const ask = need => pending?.push({ url: item.url, repo: item.repo, number: Number(String(item.url).split('/').pop()), type: item.type, need });
    const comment = [...(item.commenters || [])].filter(c => mine.has(lower(c.by))).sort((x, y) => String(y.at || '').localeCompare(String(x.at || '')))[0];
    const citing = pr && item.mergedAt && theirs.has(lower(by)) && cites.test(`${item.title}\n${item.body || ''}`);
    let row;
    if (mine.has(lower(by))) row = { kind: pr ? (item.mergedAt ? 'pr-merged' : 'pr-open') : 'issue', via: 'author', by, at: (item.mergedAt || item.createdAt) || null, cross: true };
    // A citing PR the actor also commented on is cross traffic too, and keeps its "integrated" meaning for bonded.
    else if (citing) row = { kind: 'pr-merged', via: 'cites', by, at: item.mergedAt, cross: !!comment };
    else if (comment) row = { kind: 'issue', via: 'comment', by: comment.by, at: comment.at || item.updatedAt || null, cross: true };
    else row = { kind: 'mention', via: 'mention', by, at: item.updatedAt || null, cross: false };
    if (pr && item.head === undefined && row.via !== 'mention') ask('head');
    if (involves && item.commenters === undefined && row.via !== 'author') ask('commenters');
    out.push({ kind: row.kind, url: item.url, title: item.title, repo: item.repo, by: row.by, at: row.at, side, cross: row.cross, via: row.via });
  }
  return out;
}

/**
 * Only cross-side traffic promotes. bonded: a merged PR one side authored in the other's repos, or already connected and one side
 * merged a PR in its own repo citing the other's repo. connected: an issue/PR/comment one side authored in the other's repos in
 * the last `days`, or a listed collaborator. Otherwise suggested: one-sided mentions never promote.
 */
export function pairState(evidence, { now = new Date(), days = 365 } = {}) {
  const since = now.getTime() - days * DAY;
  const cross = evidence.filter(e => e.cross === true || e.kind === 'collaborator');
  if (cross.some(e => e.kind === 'pr-merged' && e.via === 'author')) return 'bonded';
  if (!cross.some(e => e.kind === 'collaborator' || (e.at && Date.parse(e.at) >= since))) return 'suggested';
  return evidence.some(e => e.via === 'cites') ? 'bonded' : 'connected';
}

const EVIDENCE_ORDER = { 'pr-merged': 0, 'pr-open': 1, issue: 2, collaborator: 3, mention: 4 };
// What promoted the pair comes first: a merged PR into the other's repos, then a citing merge, then other cross traffic, mentions last.
const evidenceRank = e => e.kind === 'pr-merged' && e.via === 'author' ? 0 : e.via === 'cites' ? 1
  : (e.cross === true || e.kind === 'collaborator' ? 2 : 20) + EVIDENCE_ORDER[e.kind];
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
    const state = pairState(items, { now });
    if (!list.length && state === 'suggested') continue;
    const stateEvidence = [...items].sort((x, y) => evidenceRank(x) - evidenceRank(y) || String(y.at || '').localeCompare(String(x.at || '')) || x.url.localeCompare(y.url))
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
 * raw items or { error }. Returns Map('a~b' → stateEvidence items), notes, and the PR heads/commenters still to read (`pending`).
 */
export async function searchEvidence({ people, search, budget = 60 }) {
  const evidence = new Map(), notes = [], queries = [], pending = [];
  for (const A of people) for (const B of people) {
    if (A.slug === B.slug || !A.users.length || !B.owners.length) continue;
    const users = B.owners.map(o => `user:${o}`).join(' '), key = [A.slug, B.slug].sort().join('~');
    for (const login of A.users) {
      const who = { key, actors: A.users, owners: A.owners, side: B.slug, sideUsers: B.users };
      queries.push({ ...who, q: `involves:${login} ${users}`, involves: true, order: 0 });
      queries.push({ ...who, q: `${login} in:title,body ${users}`, order: 1 });
    }
  }
  queries.sort((x, y) => x.order - y.order);
  for (const query of queries.slice(0, budget)) {
    const result = await search(query.q);
    if (result?.error) { notes.push(`${query.q}: ${result.error}`); continue; }
    const items = classifyItems(result || [], query, pending), list = evidence.get(query.key) || [];
    for (const item of items) {
      const at = list.findIndex(e => e.url === item.url);
      if (at < 0) list.push(item); else if (evidenceRank(item) < evidenceRank(list[at])) list[at] = item;
    }
    evidence.set(query.key, list);
  }
  const asked = new Set();
  return { evidence, notes, queries: queries.length, pending: pending.filter(p => !asked.has(`${p.url}|${p.need}`) && asked.add(`${p.url}|${p.need}`)) };
}
