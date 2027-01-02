// 🚦 Readiness to share: could someone else pick up this repo's code today? Six plain checks, one point each.
// No license means nobody else may legally reuse the code, so introductions to unlicensed code carry a visible flag.
import { firstParagraph } from './intent.mjs';

export const TEST_PATH = /(^|\/)(test|tests|__tests__|spec|e2e)\/|\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)test_[^/]*\.py$|_test\.py$|\.t\.sol$/i;
const WORKFLOW = /^\.github\/workflows\/[^/]+\.ya?ml$/i;
export const READINESS_MAX = 6;

/** Facts only a checkout shows: tests and CI (`files` is every tracked path, `pkg` the root package.json text). */
export function repoFacts(files = [], pkg = '') {
  let script = '';
  try { script = String(JSON.parse(pkg || '{}').scripts?.test || ''); } catch { /* not JSON */ }
  return {
    tests: files.some(f => TEST_PATH.test(f)) || (!!script && !/no test specified/i.test(script)),
    ci: files.some(f => WORKFLOW.test(f)),
  };
}

/** True when the README's first readable paragraph says what the project is for (not only a title, badges or links). */
export function statesPurpose(readme = '') {
  const first = firstParagraph(String(readme).replace(/^\s*\[!\[.*$/gm, '').replace(/^\s*(\[[^\]]*\]\([^)]*\)\s*)+$/gm, ''));
  return first.length >= 40 && first.split(/\s+/).length >= 6;
}

export function siteOf(repo) {
  if (/^https?:\/\/\S+$/i.test(String(repo.homepage || '').trim())) return repo.homepage.trim();
  if (!repo.hasPages) return null;
  const [owner, name] = repo.fullName.split('/');
  return name.toLowerCase() === `${owner.toLowerCase()}.github.io` ? `https://${owner.toLowerCase()}.github.io/` : `https://${owner.toLowerCase()}.github.io/${name}/`;
}

/** { repo, url, license, readme, tests, ci, issues, site, score } for one collected repo; unknown checks are null and score 0. */
export function readiness(repo) {
  const facts = repo.facts || {};
  const row = {
    repo: repo.fullName, url: repo.url || `https://github.com/${repo.fullName}`, license: repo.license || null,
    readme: statesPurpose(repo.readme), tests: facts.tests ?? null, ci: facts.ci ?? null,
    issues: repo.issuesUnread ? null : (repo.issues || []).length > 0, openIssues: repo.issuesUnread ? null : (repo.issues || []).length,
    site: siteOf(repo),
  };
  row.score = [!!row.license, row.readme, row.tests, row.ci, row.issues, !!row.site].filter(x => x === true).length;
  row.scoreMax = READINESS_MAX;
  if (repo.fork) row.fork = repo.upstream || true;
  if (repo.archived) row.archived = true;
  return row;
}

/** The visible flag for an offer whose repo has no license yet. */
export const licenseFlag = (license, owner) => (license ? '' : `⚖️ No license yet — ask ${owner} before reusing`);
