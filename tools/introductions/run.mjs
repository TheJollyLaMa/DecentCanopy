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
import { indexJson, isoWeek, memberReport } from './report.mjs';
import { readReferences, readRepo } from './read-code.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const flag = name => process.argv.includes(name);
const MAX_REPO_KB = 500 * 1024;

/** Reads the map: public repos, their capabilities and everyone's needs. */
export async function collectAll({ workdir, data, log = console.log, now = new Date() }) {
  const catalog = mapCatalog(data), ppl = people(data, catalog), since = freshSince(now);
  // Merged PRs of the last 7 days (fresh code); a failed read only loses that repo's fresh code.
  const merged = async fullName => mergedPulls(fullName, { since, get: route => githubGet(route) }).catch(error => {
    log(`⚠️ ${fullName}: merged PRs unread (${error.message.slice(0, 80)})`); return [];
  });
  await fs.mkdir(workdir, { recursive: true });
  const repos = [], skipped = [];
  await mapLimit(catalog, 4, async row => {
    try {
      const info = await repoInfo(row.repo);
      if (!info) { skipped.push({ repo: row.repo, reason: 'not public' }); return; }
      const person = ppl.personOfRepo(info.fullName);
      if (info.sizeKb > MAX_REPO_KB) {
        // Data archives (e.g. every law of a country) are too big to sparse-read weekly; their description still counts.
        const workflows = await githubGet(`/repos/${info.fullName}/contents/.github/workflows`).catch(() => null);
        repos.push({ ...info, name: row.name, sha: '', readme: '', readmePath: '', caps: [], tooLarge: true, merged: [],
          facts: { tests: null, ci: Array.isArray(workflows) ? workflows.some(f => /\.ya?ml$/i.test(f.name)) : null },
          person: { key: person.key, id: person.id, name: person.name, member: person.member }, stats: { files: 0, symbols: 0, parseErrors: 0, readMs: 0 } });
        log(`📦 ${info.fullName}: ${Math.round(info.sizeKb / 1024)} MB, description only`);
        return;
      }
      const clone = await cloneRepo(info.fullName, workdir);
      const readmePath = clone.files.find(f => /^readme(\.md|\.markdown|\.txt)?$/i.test(f)) || '';
      const readme = readmePath ? await fs.readFile(path.join(clone.dir, readmePath), 'utf8') : '';
      const pkg = clone.files.includes('package.json') ? await fs.readFile(path.join(clone.dir, 'package.json'), 'utf8').catch(() => '') : '';
      const repo = { ...info, name: row.name, sha: clone.sha, readme, readmePath, person: { key: person.key, id: person.id, name: person.name, member: person.member },
        facts: repoFacts(clone.files, pkg), merged: await merged(info.fullName) };
      const started = Date.now();
      const readings = await readRepo(clone.dir, clone.files);
      repo.caps = capabilities(repo, readings, await readReferences(clone.dir, clone.files));
      repo.stats = { files: readings.length, symbols: readings.reduce((n, r) => n + r.symbols.length, 0),
        parseErrors: readings.filter(r => r.error).length, readMs: Date.now() - started };
      repos.push(repo);
      log(`📖 ${info.fullName}@${clone.sha.slice(0, 7)} · ${repo.stats.files} files · ${repo.caps.length} capabilities · ${repo.issues.length} open issues · ${repo.merged.length} merged PRs · ${person.name}`);
    } catch (error) {
      skipped.push({ repo: row.repo, reason: error.message.slice(0, 160) });
      log(`⚠️ ${row.repo}: ${error.message.slice(0, 160)}`);
    }
  });
  repos.sort((a, b) => a.repo.localeCompare(b.repo));
  skipped.sort((a, b) => a.repo.localeCompare(b.repo));
  return { repos, skipped, members: ppl.members, owners: Object.fromEntries(ppl.owners) };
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
    const readme = readmeIntent(repo);
    has.push(...[...repo.caps, ...readme.has, ...repoHas(repo)].map(item => ({ ...item, upstream: repo.upstream || null })));
    // A fork's README and issues are usually the upstream's plans, not the member's.
    if (repo.person.member && !repo.archived && !repo.fork) needs.push(...issueNeeds(repo), ...readme.needs);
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
  const found = await findIntroductions({ needs, has, embed, options, isAbout });
  const items = snapshot.repos.flatMap(freshItems);
  const fresh = await matchFresh({ items, needs, needVecs: found.vectors.needs, embed, options, isAbout });
  if (flag('--keep')) await fs.writeFile(path.join(workdir, 'pairs.json'), JSON.stringify(found.pairs.map(p => ({ score: p.score, strength: p.strength,
    tier: p.has.evidence?.tier, need: p.need.id, needText: p.need.text.slice(0, 160), has: p.has.id, hasText: p.has.text.slice(0, 160),
    qualifiedBy: p.qualifiedBy, part: p.part, partScore: p.partScore, coverage: p.coverage && `${p.coverage.covered}/${p.coverage.total}` })), null, 1));
  const dir = `reports/introductions/${week}`, detailDir = `data/introductions/${week}`;
  for (const d of [dir, detailDir]) {
    await fs.rm(path.join(ROOT, d), { recursive: true, force: true });
    await fs.mkdir(path.join(ROOT, d), { recursive: true });
  }
  const stats = { repos: snapshot.repos.length, skipped: snapshot.skipped, capabilities: has.filter(h => h.kind === 'code').length,
    has: has.length, needs: needs.length, issuesUnread: snapshot.repos.filter(r => r.issuesUnread).length, tiers: Object.fromEntries(['tested', 'used', 'documented', 'name-only'].map(t => [t, has.filter(h => h.kind === 'code' && h.evidence?.tier === t).length])), symbols: snapshot.repos.reduce((n, r) => n + r.stats.symbols, 0), model: MODEL, minScore: options.minScore,
    parts: found.parts, fresh: fresh.length, mergedPulls: snapshot.repos.reduce((n, r) => n + (r.merged || []).length, 0),
    unlicensed: snapshot.repos.filter(r => !r.license).length,
    thresholds: Object.fromEntries(['minScore', 'mutualK', 'partMin', 'partQualify', 'partFloor', 'partMutualK', 'partDiscount', 'freshPerMember'].map(k => [k, options[k]])) };
  const entries = [];
  for (const member of [...snapshot.members].sort((a, b) => a.id.localeCompare(b.id))) {
    const report = memberReport({ member, week, found, has, needs, snapshot, repoBy, stats, options, fresh, generatedAt: now.toISOString() });
    const file = `${dir}/${member.id}.md`, detail = `${detailDir}/${member.id}.json`;
    await fs.writeFile(path.join(ROOT, file), report.markdown);
    await fs.writeFile(path.join(ROOT, detail), `${JSON.stringify(report.json, null, 2)}\n`);
    entries.push({ id: member.id, name: member.name, wallet: member.wallet, report: file, detail, count: report.count, maybe: report.maybe, fresh: report.fresh });
  }
  await fs.writeFile(path.join(ROOT, 'data/introductions.json'), `${JSON.stringify(indexJson({ week, generatedAt: now.toISOString(), members: entries, stats }), null, 2)}\n`);
  if (!flag('--keep') && !snapshotFile) await fs.rm(workdir, { recursive: true, force: true });
  console.log(`🤝 ${week}: ${stats.repos} repos · ${stats.symbols} functions/classes · ${stats.capabilities} capabilities · ${stats.needs} needs${stats.issuesUnread ? ` (⚠️ issues unread in ${stats.issuesUnread} repos)` : ''} · ` +
    `${entries.reduce((n, e) => n + e.count, 0)} introductions for ${entries.filter(e => e.count).length}/${entries.length} members · ${stats.parts} need parts · ` +
    `🔔 ${entries.reduce((n, e) => n + e.fresh, 0)} fresh from ${stats.mergedPulls} merged PRs · ⚖️ ${stats.unlicensed} unlicensed repos · ${((Date.now() - started) / 1000).toFixed(1)} s`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
