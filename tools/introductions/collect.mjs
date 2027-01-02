// 🗺️ Collect: the Canopy map's public repos, who owns them, and a shallow sparse clone of each at HEAD.
// The repo list is the one the Canopy already shows (activityCatalog in scripts/build-repository-activity.mjs).
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { activityCatalog } from '../../scripts/build-repository-activity.mjs';
import { siteKey } from '../../scripts/same-person.mjs';

const exec = promisify(execFile);
const ROOT = new URL('../../', import.meta.url);
const lower = value => String(value || '').toLowerCase();
export const slug = value => lower(value).normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'member';
const squash = value => lower(value).replace(/[^a-z0-9]/g, '');
const ownerOfRepo = repo => lower(repo).split('/')[0];
const repoFromUrl = url => { const m = String(url || '').match(/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i); return m ? lower(m[1]) : ''; };

export async function readCanopyData(read = async file => JSON.parse(await fs.readFile(new URL(file, ROOT), 'utf8'))) {
  const [agency, creators, details, office] = await Promise.all(
    ['data/agency-map.json', 'data/decent-creators.json', 'data/project-details.json', 'data/office-public-cache.json'].map(read));
  return { agency, creators, details, office };
}

/**
 * People on the map. Members are signed Canopy creator records; each GitHub owner maps to one person:
 * 1) a member whose name matches the owner login, 2) the Agency's own org → its steward wallet (data/agency-map.json),
 * 3) the member whose signed projects list most of that owner's repos. Other owners stay outside people (not members).
 * Members that share a website or ENS name are treated as one person, so nobody is introduced to themselves.
 */
export function people({ agency, creators }, catalog) {
  const members = (creators.creators || []).map(c => c.record).filter(r => r?.wallet).map(r => ({
    id: slug(r.name), name: r.name, wallet: lower(r.wallet), member: true,
    sites: [r.website, ...(r.projects || []).map(p => p.website)].map(siteKey).filter(Boolean),
    ens: [r.ens, ...(r.projects || []).map(p => p.ens)].map(lower).filter(n => n.endsWith('.eth')),
    listed: (r.projects || []).flatMap(p => (p.repositories || []).map(repoFromUrl)).filter(Boolean),
  }));
  // One person can publish from several wallets; a shared website or ENS name keeps them one person here.
  const group = new Map(members.map(m => [m.wallet, m.wallet]));
  const find = w => group.get(w) === w ? w : find(group.get(w));
  for (const a of members) for (const b of members) {
    if (a === b || (!a.sites.some(s => b.sites.includes(s)) && !a.ens.some(n => b.ens.includes(n)))) continue;
    const [x, y] = [find(a.wallet), find(b.wallet)].sort();
    group.set(y, x);
  }
  for (const m of members) m.key = find(m.wallet);
  const steward = lower((agency.projects || []).find(p => p.stewardWallet)?.stewardWallet);
  const agencyOwners = new Set((agency.projects || []).filter(p => p.stewardWallet || !p.external).map(p => ownerOfRepo(p.repo)).filter(Boolean));
  const owners = new Map();
  for (const owner of new Set(catalog.map(row => ownerOfRepo(row.repo)))) {
    let person = members.find(m => squash(m.name) === squash(owner));
    if (!person && steward && agencyOwners.has(owner) && !members.some(m => m.listed.some(r => ownerOfRepo(r) === owner) && m.wallet !== steward)) {
      person = members.find(m => m.wallet === steward);
    }
    if (!person) {
      const counts = members.map(m => [m, m.listed.filter(r => ownerOfRepo(r) === owner).length]).filter(([, n]) => n > 0)
        .sort((a, b) => b[1] - a[1] || a[0].id.localeCompare(b[0].id));
      person = counts[0]?.[0];
    }
    owners.set(owner, person || { id: `github-${slug(owner)}`, name: owner, member: false, key: `github:${owner}` });
  }
  return { members, owners, personOfRepo: repo => owners.get(ownerOfRepo(repo)) };
}

/** One GitHub API read: parsed JSON, or null for 404/451. */
export async function githubGet(route, { fetchImpl = fetch, token = process.env.GITHUB_TOKEN } = {}) {
  const headers = { Accept: 'application/vnd.github+json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  const response = await fetchImpl(`https://api.github.com${route}`, { headers, signal: AbortSignal.timeout(20000) });
  if (response.status === 404 || response.status === 451) return null;
  if (!response.ok) throw new Error(`GitHub read failed for ${route} (HTTP ${response.status})`);
  return response.json();
}

/** Public repo facts from the GitHub API; null when it is not public (private, missing or renamed away). */
export async function repoInfo(repo, { fetchImpl = fetch, token = process.env.GITHUB_TOKEN } = {}) {
  const headers = { Accept: 'application/vnd.github+json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  const get = async route => {
    const response = await fetchImpl(`https://api.github.com/repos/${repo}${route}`, { headers, signal: AbortSignal.timeout(20000) });
    if (response.status === 404 || response.status === 451) return null;
    if (!response.ok) throw new Error(`GitHub read failed for ${repo}${route} (HTTP ${response.status})`);
    return response.json();
  };
  const info = await get('');
  if (!info || info.private !== false || info.visibility !== 'public') return null;
  // A token without `issues: read` gets 404 here even for public repos; say so instead of reading "no issues".
  const list = info.has_issues ? await get('/issues?state=open&sort=updated&direction=desc&per_page=30') : [];
  if (!list) console.warn(`⚠️ ${repo}: open issues could not be read (give the token issues: read)`);
  const issues = list || [];
  return {
    repo, fullName: info.full_name, url: info.html_url, defaultBranch: info.default_branch, description: info.description || '',
    topics: info.topics || [], archived: !!info.archived, fork: !!info.fork, upstream: info.source?.full_name || info.parent?.full_name || null,
    sizeKb: info.size || 0, pushedAt: info.pushed_at || null, issuesUnread: !list, homepage: info.homepage || '', hasPages: !!info.has_pages, openIssues: info.open_issues_count ?? null,
    license: info.license?.spdx_id && info.license.spdx_id !== 'NOASSERTION' ? info.license.spdx_id : info.license ? 'Other' : null,
    issues: issues.filter(i => !i.pull_request).map(i => ({ number: i.number, title: i.title, body: String(i.body || '').slice(0, 12000),
      url: i.html_url, labels: (i.labels || []).map(l => l.name || l).filter(Boolean), createdAt: i.created_at || null, updatedAt: i.updated_at || null })),
  };
}

// Only code and READMEs are checked out (blob:none + sparse), so large media never downloads.
const SPARSE = ['*.js', '*.mjs', '*.cjs', '*.jsx', '*.ts', '*.tsx', '*.py', '*.sol', '*.html', '*.htm', '/README*', '/readme*', '/Readme*',
  'package.json', 'pyproject.toml', '/.github/workflows/',
  '!node_modules/', '!vendor/', '!dist/', '!build/', '!*.min.js'];

/** Shallow, sparse clone at HEAD. Resolves to { dir, sha, files }. */
export async function cloneRepo(fullName, workdir, { git = (args, opts) => exec('git', args, { maxBuffer: 64 * 1024 * 1024, ...opts }) } = {}) {
  const dir = path.join(workdir, fullName.replace('/', '__'));
  await fs.rm(dir, { recursive: true, force: true });
  await git(['clone', '--quiet', '--depth', '1', '--filter=blob:none', '--no-checkout', `https://github.com/${fullName}.git`, dir],
    { env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  await git(['-C', dir, 'sparse-checkout', 'set', '--no-cone', ...SPARSE]);
  await git(['-C', dir, 'checkout', '--quiet']);
  const sha = (await git(['-C', dir, 'rev-parse', 'HEAD'])).stdout.trim();
  const files = (await git(['-C', dir, 'ls-files'])).stdout.split('\n').filter(Boolean);
  return { dir, sha, files };
}

export async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; results[i] = await fn(items[i], i); }
  }));
  return results;
}

export const mapCatalog = data => activityCatalog(data.agency, data.creators, data.details, data.office);
