#!/usr/bin/env node
// 🤝 Canopy introductions, weekly: read every public repo on the Canopy map, find where one member is heading and
// another has already built, and write one short report per member plus data/introductions.json.
//
//   npm ci --prefix tools/introductions
//   node tools/introductions/run.mjs                    clones into tools/introductions/.work (deleted afterwards)
//   node tools/introductions/run.mjs --keep             keep the clones and snapshot.json for a look
//   node tools/introductions/run.mjs --snapshot FILE    reuse a kept snapshot (no GitHub reads), e.g. to tune
//   node tools/introductions/run.mjs --week 2027-W01 --min-score 0.5
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cloneRepo, githubGet, mapCatalog, mapLimit, people, readCanopyData, repoInfo } from './collect.mjs';
import { freshItems, freshSince, matchFresh, mergedPulls } from './fresh.mjs';
import { repoFacts } from './readiness.mjs';
import { capabilities } from './capabilities.mjs';
import { canopyIntent, issueNeeds, linkOfferEvidence, readmeIntent, repoHas } from './intent.mjs';
import { DEFAULTS, findIntroductions } from './match.mjs';
import { indexJson, isoWeek, memberReport, newIssueUrl, personInfo } from './report.mjs';
import { memberLogins, ownerRepos, pickOffMap } from './discover.mjs';
import { CAPS, aggregatePairs, byRank, projectIndex, searchEvidence, strandCandidates, toStrand, wantedNeeds } from './connections.mjs';
import { readReferences, readRepo } from './read-code.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const flag = name => process.argv.includes(name);
const MAX_REPO_KB = 500 * 1024;
const SEARCH_BUDGET = 60, COLLABORATOR_BUDGET = 40, DETAIL_BUDGET = 120;

/** Reads the map: public repos, their capabilities and everyone's needs, then members' public repos not on the map yet. */
export async function collectAll({ workdir, data, log = console.log, now = new Date(), discover = true }) {
  const catalog = mapCatalog(data), ppl = people(data, catalog), since = freshSince(now);
  const calls = { core: 0, search: 0, collaborators: 0, details: 0 };
  const get = route => { calls.core++; return githubGet(route); };
  // Merged PRs of the last 7 days (fresh code); a failed read only loses that repo's fresh code.
  const merged = async fullName => mergedPulls(fullName, { since, get }).catch(error => {
    log(`⚠️ ${fullName}: merged PRs unread (${error.message.slice(0, 80)})`); return [];
  });
  await fs.mkdir(workdir, { recursive: true });
  const repos = [], skipped = [];
  const personOf = p => ({ key: p.key, id: p.id, name: p.name, member: p.member });
  const read = async (row, { owner = null, onMap = true } = {}) => {
    try {
      calls.core += 2;
      const info = await repoInfo(row.repo);
      if (!info) { skipped.push({ repo: row.repo, reason: 'not public', ...(onMap ? {} : { onMap: false }) }); return; }
      const person = personOf(owner || ppl.personOfRepo(info.fullName));
      const where = onMap ? {} : { onMap: false };
      if (info.sizeKb > MAX_REPO_KB) {
        // Data archives (e.g. every law of a country) are too big to sparse-read weekly; their description still counts.
        const workflows = await get(`/repos/${info.fullName}/contents/.github/workflows`).catch(() => null);
        repos.push({ ...info, ...where, name: row.name, sha: '', readme: '', readmePath: '', caps: [], tooLarge: true, merged: [],
          facts: { tests: null, ci: Array.isArray(workflows) ? workflows.some(f => /\.ya?ml$/i.test(f.name)) : null },
          person, stats: { files: 0, symbols: 0, parseErrors: 0, readMs: 0 } });
        log(`📦 ${info.fullName}: ${Math.round(info.sizeKb / 1024)} MB, description only`);
        return;
      }
      const clone = await cloneRepo(info.fullName, workdir);
      const readmePath = clone.files.find(f => /^readme(\.md|\.markdown|\.txt)?$/i.test(f)) || '';
      const readme = readmePath ? await fs.readFile(path.join(clone.dir, readmePath), 'utf8') : '';
      const pkg = clone.files.includes('package.json') ? await fs.readFile(path.join(clone.dir, 'package.json'), 'utf8').catch(() => '') : '';
      const repo = { ...info, ...where, name: row.name, sha: clone.sha, readme, readmePath, person, facts: repoFacts(clone.files, pkg), merged: await merged(info.fullName) };
      const started = Date.now();
      const readings = await readRepo(clone.dir, clone.files);
      repo.caps = capabilities(repo, readings, await readReferences(clone.dir, clone.files));
      repo.stats = { files: readings.length, symbols: readings.reduce((n, r) => n + r.symbols.length, 0),
        parseErrors: readings.filter(r => r.error).length, readMs: Date.now() - started };
      repos.push(repo);
      log(`${onMap ? '📖' : '🔭'} ${info.fullName}@${clone.sha.slice(0, 7)} · ${repo.stats.files} files · ${repo.caps.length} capabilities · ${repo.issues.length} open issues · ${repo.merged.length} merged PRs · ${person.name}`);
    } catch (error) {
      skipped.push({ repo: row.repo, reason: error.message.slice(0, 160), ...(onMap ? {} : { onMap: false }) });
      log(`⚠️ ${row.repo}: ${error.message.slice(0, 160)}`);
    }
  };
  await mapLimit(catalog, 4, row => read(row));

  // 🔭 Each member's GitHub accounts: public repos not on the map yet (newest first, capped), read the same way.
  const owners = Object.fromEntries(ppl.owners), logins = memberLogins({ members: ppl.members, owners: ppl.owners, creators: data.creators });
  const memberOf = key => ppl.members.find(m => m.key === key);
  const accounts = {}, listed = [];
  for (const [memberKey, list] of discover ? logins : []) for (const login of list) {
    const user = await get(`/users/${login}`).catch(error => { log(`⚠️ ${login}: ${error.message.slice(0, 80)}`); return null; });
    if (!user) continue;
    accounts[login] = { type: user.type, member: memberKey };
    if (!owners[login]) owners[login] = memberOf(memberKey);
    calls.core++;
    for (const repo of await ownerRepos(login, route => githubGet(route)).catch(() => [])) listed.push({ memberKey, repo });
  }
  const onMap = new Set([...catalog.map(r => String(r.repo).toLowerCase()), ...repos.map(r => r.fullName.toLowerCase())]);
  const picks = pickOffMap({ listed, onMap, now });
  log(`🔭 ${Object.keys(accounts).length} GitHub accounts · ${listed.length} repos listed · reading ${picks.length} not on the map`);
  await mapLimit(picks, 4, pick => read({ repo: pick.fullName.toLowerCase(), name: pick.fullName.split('/')[1] }, { owner: memberOf(pick.memberKey), onMap: false }));
  repos.sort((a, b) => a.repo.localeCompare(b.repo));
  skipped.sort((a, b) => a.repo.localeCompare(b.repo));
  const snapshot = { repos, skipped, members: ppl.members, owners, github: { accounts, search: {}, collaborators: {}, notes: [], calls } };
  if (discover) await readTraffic(snapshot, { log }).catch(error => snapshot.github.notes.push(`traffic unread: ${error.message.slice(0, 120)}`));
  return snapshot;
}

const wait = ms => new Promise(resolve => setTimeout(resolve, Math.max(0, ms)));
/** Who the pair people are on GitHub: slug, all accounts (for user: qualifiers) and personal accounts (can author). */
export function githubPeople(snapshot) {
  const out = new Map();
  for (const [login, a] of Object.entries(snapshot.github?.accounts || {})) {
    const info = personInfo(a.member, snapshot);
    if (!info.member) continue;
    const row = out.get(info.id) || { slug: info.id, key: a.member, owners: [], users: [] };
    row.owners.push(login);
    if (a.type === 'User') row.users.push(login);
    out.set(info.id, row);
  }
  return [...out.values()].sort((a, b) => a.slug.localeCompare(b.slug));
}

/** Cross-traffic between members (GitHub search, throttled, ≤ SEARCH_BUDGET calls) and repo collaborators, cached in the snapshot. */
async function readTraffic(snapshot, { log }) {
  const gh = snapshot.github, token = process.env.GITHUB_TOKEN;
  const headers = { Accept: 'application/vnd.github+json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  let last = 0, stopped = null;
  const search = async q => {
    if (stopped) return { error: stopped };
    if (gh.calls.search >= SEARCH_BUDGET) return { error: 'search budget spent' };
    await wait(last + 2100 - Date.now());
    last = Date.now(); gh.calls.search++;
    const response = await fetch(`https://api.github.com/search/issues?q=${encodeURIComponent(q)}&per_page=50&sort=updated&order=desc`, { headers, signal: AbortSignal.timeout(20000) }).catch(error => ({ ok: false, status: error.name }));
    if (response.status === 403 || response.status === 429) stopped = `HTTP ${response.status}: search limit reached, later searches skipped`;
    if (!response.ok) return (gh.search[q] = { error: stopped || `HTTP ${response.status}` });
    const body = await response.json();
    return (gh.search[q] = (body.items || []).map(i => ({ type: i.pull_request ? 'pr' : 'issue', by: i.user?.login || '', byType: i.user?.type || '',
      labels: (i.labels || []).map(l => l.name).filter(Boolean), url: i.html_url, title: i.title,
      body: String(i.body || '').slice(0, 3000), repo: String(i.repository_url || '').split('/repos/')[1] || '', createdAt: i.created_at, updatedAt: i.updated_at,
      mergedAt: i.pull_request?.merged_at || null })));
  };
  const result = await searchEvidence({ people: githubPeople(snapshot), search, budget: SEARCH_BUDGET });
  gh.notes.push(...result.notes);
  // PR head branches (the pipeline's own report branches never count) and who commented, for items that could promote a pair.
  gh.details ||= {}; gh.calls.details ||= 0;
  const pending = result.pending.sort((x, y) => (x.need === 'head' ? 0 : 1) - (y.need === 'head' ? 0 : 1));
  for (const item of pending) {
    const row = gh.details[item.url] ||= {};
    if (row[item.need] !== undefined) continue;
    if (gh.calls.details >= DETAIL_BUDGET) { gh.notes.push(`detail budget spent: ${pending.length} reads wanted`); break; }
    try {
      if (item.need === 'head') {
        gh.calls.details++;
        row.head = (await githubGet(`/repos/${item.repo}/pulls/${item.number}`))?.head?.ref || '';
      } else {
        gh.calls.details++;
        const comments = await githubGet(`/repos/${item.repo}/issues/${item.number}/comments?per_page=100`) || [];
        const reviews = item.type === 'pr' ? (gh.calls.details++, await githubGet(`/repos/${item.repo}/pulls/${item.number}/reviews?per_page=100`) || []) : [];
        row.commenters = [...comments.map(c => ({ by: c.user?.login || '', at: c.created_at })), ...reviews.map(r => ({ by: r.user?.login || '', at: r.submitted_at }))]
          .filter(c => c.by);
      }
    } catch (error) { gh.notes.push(`${item.url} ${item.need}: ${error.message.slice(-12)}`); }
  }
  // Collaborators need push access to read; an owner that answers 403 once is skipped after that.
  const denied = new Set();
  const mine = snapshot.repos.filter(r => r.onMap !== false && r.person.member).sort((a, b) => a.fullName.localeCompare(b.fullName));
  for (const repo of mine) {
    const owner = repo.fullName.split('/')[0].toLowerCase();
    if (denied.has(owner) || gh.calls.collaborators >= COLLABORATOR_BUDGET) continue;
    gh.calls.collaborators++;
    try {
      const list = await githubGet(`/repos/${repo.fullName}/collaborators?per_page=100`);
      gh.collaborators[repo.fullName] = (list || []).map(u => u.login);
    } catch (error) {
      if (/HTTP 403/.test(error.message)) { denied.add(owner); gh.notes.push(`collaborators of ${owner}/* not readable (403)`); } else gh.notes.push(`${repo.fullName} collaborators: ${error.message.slice(0, 60)}`);
    }
  }
  log(`🤝 ${gh.calls.search} searches · ${gh.calls.details} PR/comment reads · ${gh.calls.collaborators} collaborator reads${gh.notes.length ? ` · ${gh.notes.length} notes` : ''}`);
}

/** Map('a~b' → stateEvidence) from the cached searches and collaborator lists. */
export async function trafficEvidence(snapshot) {
  const gh = snapshot.github || {};
  const withDetails = items => items.map(item => ({ ...item, ...(gh.details?.[item.url] || {}) }));
  const cached = async q => Array.isArray(gh.search?.[q]) ? withDetails(gh.search[q]) : gh.search?.[q] || { error: 'not read' };
  const { evidence, notes } = await searchEvidence({ people: githubPeople(snapshot), search: cached, budget: SEARCH_BUDGET });
  const memberOfLogin = login => { const a = gh.accounts?.[String(login).toLowerCase()]; return a ? personInfo(a.member, snapshot) : null; };
  const seen = new Set();
  for (const [fullName, logins] of Object.entries(gh.collaborators || {})) {
    const repo = snapshot.repos.find(r => r.fullName === fullName);
    if (!repo) continue;
    const side = personInfo(repo.person.key, snapshot);
    for (const login of logins) {
      const other = memberOfLogin(login);
      if (!other?.member || other.id === side.id || seen.has(`${login}|${side.id}`)) continue;
      seen.add(`${login}|${side.id}`);
      const key = [side.id, other.id].sort().join('~');
      evidence.set(key, [...(evidence.get(key) || []), { kind: 'collaborator', url: repo.url, title: `${login} is a collaborator on ${fullName}`, repo: fullName, by: login, at: null, side: side.id, cross: true, via: 'collaborator' }]);
    }
  }
  return { evidence, notes: [...new Set([...(gh.notes || []), ...notes.filter(n => !/not read$/.test(n))])] };
}

/** `isAbout(has, personKey)`: the "Has" names that person (their Canopy name or GitHub login), e.g. a page about their project. */
export function aboutPerson(snapshot) {
  const names = new Map();
  const add = (key, name) => { if (String(name || '').length >= 3) names.set(key, [...(names.get(key) || []), String(name).toLowerCase()]); };
  for (const m of snapshot.members) { add(m.key, m.name); add(m.key, m.id); }
  for (const [login, person] of Object.entries(snapshot.owners || {})) add(person.key, login);
  const patterns = new Map([...names].map(([key, list]) => [key, new RegExp(`(^|[^a-z0-9])(${[...new Set(list)].map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})([^a-z0-9]|$)`, 'i')]));
  return (has, key) => !!patterns.get(key)?.test(`${has.name} ${has.entry || ''} ${has.text}`);
}

/** Needs and "Has" from the collected repos plus the Canopy's own records. */
export function gather(snapshot, data) {
  const repoBy = repo => snapshot.repos.find(r => r.repo === String(repo).toLowerCase() || r.fullName.toLowerCase() === String(repo).toLowerCase());
  const needs = [], has = [];
  for (const repo of snapshot.repos) {
    const readme = readmeIntent(repo), where = repo.onMap === false ? { onMap: false } : {};
    has.push(...[...repo.caps, ...readme.has, ...repoHas(repo)].map(item => ({ ...item, upstream: repo.upstream || null, ...where })));
    // A fork's README and issues are usually the upstream's plans, not the member's. Off the map, only open issues count.
    if (repo.person.member && !repo.archived && !repo.fork) needs.push(...[...issueNeeds(repo), ...(repo.onMap === false ? [] : readme.needs)].map(n => ({ ...n, ...where })));
  }
  const personOfRepo = repo => {
    const found = repoBy(repo);
    if (found) return snapshot.members.find(m => m.key === found.person.key) || found.person;
    return snapshot.owners[String(repo).toLowerCase().split('/')[0]];
  };
  const canopy = canopyIntent(data, { personOfRepo, members: snapshot.members, repoBy });
  needs.push(...canopy.needs);
  has.push(...canopy.has.map(offer => linkOfferEvidence(offer, repoBy)));
  // Templated issues (one title filed in many repos) count once per person.
  const titles = new Set();
  const unique = needs.filter(n => n.text?.length >= 30 && !titles.has(`${n.person}|${n.title.toLowerCase()}`) && titles.add(`${n.person}|${n.title.toLowerCase()}`));
  return { needs: unique, has: has.filter(h => h.text?.length >= 12), repoBy, isAbout: aboutPerson(snapshot) };
}

/** Strands, pairs, self threads and wanted needs for connections.json, plus what each member file adds. */
export async function buildConnections({ snapshot, data, found, fresh, needs, week, generatedAt, introIds = new Map(), now = new Date() }) {
  const slugOf = key => { const p = personInfo(key, snapshot); return p.member ? p.id : null; };
  const people = [...new Map(snapshot.members.map(m => personInfo(m.key, snapshot)).map(p => [p.id, { slug: p.id, wallet: p.wallet, name: p.name }])).values()];
  const names = slug => people.find(p => p.slug === slug)?.name || slug;
  const candidates = strandCandidates({ found, fresh, slugOf });
  const ctx = { names, projectOf: projectIndex(data), introIds, newIssueUrl };
  const strands = candidates.pairs.map(c => toStrand(c, ctx));
  const { evidence, notes } = await trafficEvidence(snapshot);
  const connections = aggregatePairs({ strands, evidence, people, week, now });
  const selfBy = new Map();
  for (const s of candidates.self.map(c => toStrand(c, ctx)).sort(byRank)) {
    const list = selfBy.get(s.from.slug) || [];
    if (list.length < CAPS.selfPerMember) selfBy.set(s.from.slug, [...list, s]);
  }
  const self = [...selfBy].sort((a, b) => a[0].localeCompare(b[0])).map(([slug, list]) => ({ slug, strands: list }));
  const touched = new Set([...candidates.pairs, ...candidates.self].map(c => c.need.id));
  const wanted = wantedNeeds({ needs, touched, slugOf });
  const wantedBy = slug => wantedNeeds({ needs: needs.filter(n => slugOf(n.person) === slug), touched, slugOf, max: 5 });
  return { json: { week, generatedAt, connections, self, wanted }, wantedBy, notes };
}

/** This member's repos read off the map, and which of them others (or their own other repos) could use. */
export function memberExtras({ slug, snapshot, has, needs, conn }) {
  const mine = snapshot.repos.filter(r => r.onMap === false && personInfo(r.person.key, snapshot).id === slug);
  const offMap = mine.map(r => ({ repo: r.fullName, url: r.url, description: r.description || '', pushedAt: r.pushedAt || null, license: r.license || null,
    capabilities: has.filter(h => h.kind === 'code' && h.repo === r.repo).length, needs: needs.filter(n => n.repo === r.repo).length }));
  const strands = [...conn.json.connections.flatMap(c => c.strands), ...conn.json.self.flatMap(x => x.strands)]
    .filter(s => s.kind === 'bring-to-map' && s.from.slug === slug).sort(byRank);
  const byRepo = new Map();
  for (const s of strands) byRepo.set(s.from.repo, [...(byRepo.get(s.from.repo) || []), s]);
  const bringToMap = [...byRepo].map(([repo, list]) => {
    const r = mine.find(x => x.fullName === repo);
    return { repo, url: r?.url || `https://github.com/${repo}`, license: r?.license || null, strands: list.length, helps: [...new Set(list.map(s => s.to.slug))],
      best: { label: list[0].from.label, url: list[0].from.url, score: list[0].score, to: list[0].to }, nextStep: list[0].nextStep };
  });
  return { offMap, bringToMap, wanted: conn.wantedBy(slug) };
}

export async function main() {
  const started = Date.now(), now = new Date();
  const week = arg('--week', isoWeek(now)), workdir = path.resolve(arg('--workdir', path.join(ROOT, 'tools/introductions/.work')));
  const data = await readCanopyData();
  const snapshotFile = arg('--snapshot');
  const snapshot = snapshotFile ? JSON.parse(await fs.readFile(snapshotFile, 'utf8')) : await collectAll({ workdir, data, now });
  if (!snapshotFile && flag('--keep')) await fs.writeFile(path.join(workdir, 'snapshot.json'), JSON.stringify(snapshot));
  if (!snapshot.repos.length) throw new Error('No public map repository could be read; no introductions written.');
  const { needs, has, repoBy, isAbout } = gather(snapshot, data);
  const options = { ...DEFAULTS, minScore: Number(arg('--min-score', DEFAULTS.minScore)) };
  const { createEmbedder, MODEL } = await import('./embedder.mjs');
  const embed = await createEmbedder();
  const found = await findIntroductions({ needs, has, embed, options, isAbout, offMap: h => h.onMap === false });
  const items = snapshot.repos.flatMap(r => freshItems(r).map(item => ({ ...item, ...(r.onMap === false ? { onMap: false } : {}) })));
  // Member files keep their first freshPerMember; the map draws up to CAPS.perPair per pair from the longer list.
  const fresh = await matchFresh({ items, needs, needVecs: found.vectors.needs, embed, options: { ...options, freshPerMember: CAPS.perPair }, isAbout });
  if (flag('--keep')) await fs.writeFile(path.join(workdir, 'pairs.json'), JSON.stringify(found.pairs.map(p => ({ score: p.score, strength: p.strength,
    tier: p.has.evidence?.tier, need: p.need.id, needText: p.need.text.slice(0, 160), has: p.has.id, hasText: p.has.text.slice(0, 160),
    qualifiedBy: p.qualifiedBy, part: p.part, partScore: p.partScore, coverage: p.coverage && `${p.coverage.covered}/${p.coverage.total}` })), null, 1));
  const dir = `reports/introductions/${week}`, detailDir = `data/introductions/${week}`;
  for (const d of [dir, detailDir]) {
    await fs.rm(path.join(ROOT, d), { recursive: true, force: true });
    await fs.mkdir(path.join(ROOT, d), { recursive: true });
  }
  const onMapRepos = snapshot.repos.filter(r => r.onMap !== false), gh = snapshot.github || {};
  const stats = { repos: onMapRepos.length, offMap: snapshot.repos.length - onMapRepos.length, skipped: snapshot.skipped, capabilities: has.filter(h => h.kind === 'code').length,
    has: has.length, needs: needs.length, issuesUnread: snapshot.repos.filter(r => r.issuesUnread).length, tiers: Object.fromEntries(['tested', 'used', 'documented', 'name-only'].map(t => [t, has.filter(h => h.kind === 'code' && h.evidence?.tier === t).length])), symbols: snapshot.repos.reduce((n, r) => n + r.stats.symbols, 0), model: MODEL, minScore: options.minScore,
    parts: found.parts, fresh: fresh.length, mergedPulls: snapshot.repos.reduce((n, r) => n + (r.merged || []).length, 0),
    unlicensed: onMapRepos.filter(r => !r.license).length, github: { accounts: Object.keys(gh.accounts || {}).length, calls: gh.calls || {}, notes: gh.notes || [] },
    thresholds: Object.fromEntries(['minScore', 'mutualK', 'partMin', 'partQualify', 'partFloor', 'partMutualK', 'partDiscount', 'freshPerMember', 'faintFloor', 'faintPart', 'faintPerOffer'].map(k => [k, options[k]])) };
  const members = [...snapshot.members].sort((a, b) => a.id.localeCompare(b.id));
  const base = { week, found, has, needs, snapshot, repoBy, stats, options, fresh, generatedAt: now.toISOString() };
  // First pass only learns which intro id each pair got, so strands can point at it (the receiver's file first).
  const introIds = new Map();
  for (const member of members) {
    for (const { key, id, forMe } of memberReport({ member, ...base }).ids) if (forMe || !introIds.has(key)) introIds.set(key, id);
  }
  const conn = await buildConnections({ snapshot, data, found, fresh, needs, week, generatedAt: now.toISOString(), introIds, now });
  stats.connections = { pairs: conn.json.connections.length, strands: conn.json.connections.reduce((n, c) => n + c.count, 0), self: conn.json.self.reduce((n, x) => n + x.strands.length, 0), wanted: conn.json.wanted.length,
    kinds: conn.json.connections.flatMap(c => c.strands).concat(conn.json.self.flatMap(x => x.strands)).reduce((m, s) => ({ ...m, [s.kind]: (m[s.kind] || 0) + 1 }), {}),
    states: conn.json.connections.reduce((m, c) => ({ ...m, [c.state]: (m[c.state] || 0) + 1 }), {}) };
  stats.github.notes = [...new Set([...stats.github.notes, ...conn.notes])];
  const connectionsFile = `${detailDir}/connections.json`;
  await fs.writeFile(path.join(ROOT, connectionsFile), `${JSON.stringify(conn.json, null, 2)}\n`);
  const loginsOf = key => Object.entries(gh.accounts || {}).filter(([, a]) => a.member === key).map(([login]) => login).sort();
  const entries = [];
  for (const member of members) {
    const extras = memberExtras({ slug: member.id, snapshot, has, needs, conn });
    const report = memberReport({ member, ...base, connections: { ...conn.json, ...extras } });
    const file = `${dir}/${member.id}.md`, detail = `${detailDir}/${member.id}.json`;
    await fs.writeFile(path.join(ROOT, file), report.markdown);
    await fs.writeFile(path.join(ROOT, detail), `${JSON.stringify(report.json, null, 2)}\n`);
    entries.push({ id: member.id, name: member.name, wallet: member.wallet, report: file, detail, count: report.count, maybe: report.maybe, fresh: report.fresh,
      github: loginsOf(member.key), offMap: extras.offMap.length });
  }
  await fs.writeFile(path.join(ROOT, 'data/introductions.json'), `${JSON.stringify(indexJson({ week, generatedAt: now.toISOString(), members: entries, stats, connections: connectionsFile }), null, 2)}\n`);
  if (!flag('--keep') && !snapshotFile) await fs.rm(workdir, { recursive: true, force: true });
  const c = stats.connections;
  console.log(`🤝 ${week}: ${stats.repos} repos on the map + ${stats.offMap} off it · ${stats.symbols} functions/classes · ${stats.capabilities} capabilities · ${stats.needs} needs${stats.issuesUnread ? ` (⚠️ issues unread in ${stats.issuesUnread} repos)` : ''} · ` +
    `${entries.reduce((n, e) => n + e.count, 0)} introductions for ${entries.filter(e => e.count).length}/${entries.length} members · ${stats.parts} need parts · ` +
    `🔔 ${entries.reduce((n, e) => n + e.fresh, 0)} fresh from ${stats.mergedPulls} merged PRs · ⚖️ ${stats.unlicensed} unlicensed repos · ` +
    `✨ ${c.pairs} pairs, ${c.strands} strands (${JSON.stringify(c.kinds)}), ${c.self} self, ${c.wanted} wanted, states ${JSON.stringify(c.states)} · ${((Date.now() - started) / 1000).toFixed(1)} s`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
