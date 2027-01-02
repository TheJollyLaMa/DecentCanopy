// 🔔 Fresh code: pull requests merged in the last 7 days across the map, matched to open needs in OTHER repos.
// The same member's other repos count ("your own X just merged code that may help Y #n"); the same repo never does.
// Same discipline as introductions: similarity ≥ minScore, the need must be among the PR's closest few, and the PR must
// change code the reader sees as used or tested. Bots, docs-only PRs and needs the PR already links to are skipped.
import { words } from './capabilities.mjs';
import { headline, strength, HAS_TIERS } from './evidence.mjs';
import { firstParagraph } from './intent.mjs';
import { embedTexts } from './match.mjs';

export const FRESH_DAYS = 7;
const DAY = 86400000;
const round = x => Math.round(x * 1e4) / 1e4;
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

/** Merged, non-bot PRs of one repo since `since` with their changed files. `get(route)` is a GitHub API read. */
export async function mergedPulls(fullName, { since, get, maxPulls = 30 }) {
  const out = [];
  for (let page = 1; page <= 3 && out.length < maxPulls; page++) {
    const list = await get(`/repos/${fullName}/pulls?state=closed&sort=updated&direction=desc&per_page=50&page=${page}`);
    if (!list?.length) break;
    for (const pr of list) {
      if (!pr.merged_at || new Date(pr.merged_at) < since || out.length >= maxPulls) continue;
      if (pr.user?.type === 'Bot' || /\[bot\]$/i.test(pr.user?.login || '')) continue;
      out.push({ number: pr.number, title: pr.title, body: String(pr.body || '').slice(0, 6000), url: pr.html_url, mergedAt: pr.merged_at,
        author: pr.user?.login || '', files: [] });
    }
    if (list.length < 50 || new Date(list[list.length - 1].updated_at) < since) break;
  }
  for (const pr of out) pr.files = ((await get(`/repos/${fullName}/pulls/${pr.number}/files?per_page=100`)) || []).map(f => f.filename);
  return out.sort((a, b) => a.number - b.number);
}

/** One matchable item per merged PR that changed code the reader grouped into capabilities. */
export function freshItems(repo) {
  const items = [];
  for (const pr of repo.merged || []) {
    const changed = new Set(pr.files);
    const caps = (repo.caps || []).filter(c => c.files.some(f => changed.has(f)));
    if (!caps.length) continue;
    const best = [...caps].sort((a, b) => HAS_TIERS[b.evidence?.tier] - HAS_TIERS[a.evidence?.tier] || a.id.localeCompare(b.id))[0];
    const name = repo.fullName.split('/')[1];
    items.push({
      id: `${repo.repo}!${pr.number}`, kind: 'pr', repo: repo.repo, fullName: repo.fullName, person: repo.person.key, pr: { ...pr, repo: repo.fullName },
      caps: caps.map(c => ({ id: c.id, name: c.name, url: c.url, tier: c.evidence?.tier })), evidence: best.evidence, license: repo.license ?? null,
      name: `${name} #${pr.number}`, url: pr.url, entry: '',
      text: [`${words(name)}: ${pr.title}.`, firstParagraph(pr.body), `Changed: ${caps.map(c => c.name).slice(0, 8).join(', ')}.`,
        `Code: ${[...new Set(caps.flatMap(c => (c.symbols || []).map(s => words(s.name))))].slice(0, 30).join(', ')}.`].join(' ').replace(/\s+/g, ' ').slice(0, 1200),
    });
  }
  return items;
}

const mentions = (pr, need) => {
  const body = `${pr.title}\n${pr.body}`, number = String(need.url || '').match(/\/issues\/(\d+)/)?.[1];
  return !!(need.url && body.includes(need.url)) || !!(number && need.fullName && body.toLowerCase().includes(`${need.fullName.toLowerCase()}#${number}`));
};

/**
 * Fresh-code matches: [{ item, need, score, strength, sameMember }], at most `perMember` per receiving person, one need once,
 * one PR once per receiver. `needVecs` are the needs' query vectors from findIntroductions.
 */
export async function matchFresh({ items, needs, needVecs, embed, options = {}, isAbout = () => false }) {
  const { minScore = 0.7, mutualK = 5, freshPerMember = 3 } = options;
  const eligible = items.filter(headline);
  if (!eligible.length) return [];
  const vecs = await embedTexts(embed, eligible.map(i => i.text));
  const candidates = [];
  eligible.forEach((item, j) => {
    const scored = [];
    needs.forEach((need, i) => {
      if (!need.repo || need.repo === item.repo || !needVecs[i]) return;
      const same = need.person === item.person;
      if ((!same && isAbout(item, need.person)) || mentions(item.pr, need)) return;
      scored.push({ item, need, score: round(dot(needVecs[i], vecs[j])), sameMember: same });
    });
    scored.sort((a, b) => b.score - a.score || a.need.id.localeCompare(b.need.id));
    for (const c of scored.slice(0, mutualK)) if (c.score >= minScore) candidates.push({ ...c, strength: strength(c.score, item, c.need) });
  });
  candidates.sort((a, b) => b.strength - a.strength || b.score - a.score || a.need.id.localeCompare(b.need.id) || a.item.id.localeCompare(b.item.id));
  const out = [], usedNeed = new Set(), usedPr = new Set(), per = new Map();
  for (const c of candidates) {
    const receiver = c.need.person;
    if (usedNeed.has(c.need.id) || usedPr.has(`${c.item.id}>${receiver}`) || (per.get(receiver) || 0) >= freshPerMember) continue;
    usedNeed.add(c.need.id); usedPr.add(`${c.item.id}>${receiver}`); per.set(receiver, (per.get(receiver) || 0) + 1);
    out.push(c);
  }
  return out;
}

export const freshSince = now => new Date(now.getTime() - FRESH_DAYS * DAY);
