// Weekly Agency site pins: for each Supporter project, pin exactly what its GitHub Pages deployment serves and
// record new CIDs in data/agency-pins.json so the ENS tree's "📦 Refresh sites" round can point names at them.
//   node scripts/pinProjectSites.mjs build <dir>   checks out and assembles each deployed site (no secrets needed)
//   node scripts/pinProjectSites.mjs pin <dir>     uploads changed sites to Pinata (PINATA_JWT) and updates the ledger
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { addSitePin, newestSitePin, SITE_CID } from './site-pins.mjs';

const require = createRequire(import.meta.url);
const { pinFolder } = require('./pinSite.js');
const { mergePins, requestPin, waitPinned, REPO } = require('./pinAgencyCids.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LEDGER = path.join(ROOT, 'data', 'agency-pins.json');
const PUBLICATION = path.join(ROOT, 'data', 'ens-publication.json');
const LEDGER_REPO = 'TheJollyLaMa/DecentCanopy';
// The City serves both the Agency root and its own 🌳 decentcity name.
export const CITY = { name: 'decentagency.eth', ens: ['decentagency.eth', 'decentcity.decentagency.eth'], repo: 'A-Decent-Agency/a-decent-agency.github.io',
  manifest: 'https://raw.githubusercontent.com/A-Decent-Agency/a-decent-agency.github.io/main/ipfs-site.json' };
// Pages-workflow steps that only prepare the runner; every other `uses:` step cannot be replayed here.
const SETUP_ACTION = /^actions\/(checkout|configure-pages|setup-node|cache)@/;
const ARTIFACT_ACTION = /^actions\/upload-pages-artifact@/;
const PRIVATE_ENV = /TOKEN|SECRET|JWT|PASSWORD|PRIVATE|_KEY$|^ACTIONS_/i;
const SHA = /^[0-9a-f]{40}$/;
const notice = message => console.log(`::notice title=Agency site pins::${message}`);

export function supporterProjects(publication, filter = []) {
  const wanted = new Set(filter.map(item => item.toLowerCase()));
  return Object.entries(publication?.profiles || {})
    .filter(([, profile]) => profile?.records?.supporter && REPO.test(profile.records['com.github'] || ''))
    .map(([name, profile]) => ({ name, repo: profile.records['com.github'] }))
    .filter(row => !wanted.size || wanted.has(row.name) || wanted.has(row.repo.toLowerCase()) || wanted.has(row.name.split('.')[0]));
}

// Reads the job that uploads the Pages artifact and returns the commands that assemble it, in order.
export function pagesArtifactPlan(workflows) {
  for (const { file, doc } of workflows) {
    for (const [id, job] of Object.entries(doc?.jobs || {})) {
      const steps = Array.isArray(job?.steps) ? job.steps : [];
      const upload = steps.findIndex(step => ARTIFACT_ACTION.test(step?.uses || ''));
      if (upload < 0) continue;
      const artifact = String(steps[upload].with?.path || '_site').replace(/^\.\/+/, '').replace(/\/+$/, '') || '.';
      if (artifact.includes('${{') || artifact.split('/').includes('..')) throw Error(`${file} uses an unsupported artifact path.`);
      const run = [];
      for (const step of steps.slice(0, upload)) {
        if (step.uses) {
          if (!SETUP_ACTION.test(step.uses)) throw Error(`${file} needs ${step.uses.split('@')[0]}, which this workflow cannot replay.`);
          continue;
        }
        if (typeof step.run !== 'string') continue;
        if (step.run.includes('${{') || (step.shell && step.shell !== 'bash')) throw Error(`${file} step "${step.name || 'run'}" depends on workflow expressions or a custom shell.`);
        run.push({ name: step.name || step.run.split('\n')[0], run: step.run,
          cwd: step['working-directory'] || job.defaults?.run?.['working-directory'] || '.' });
      }
      return { file, job: id, path: artifact, run };
    }
  }
  throw Error('No Pages workflow uploads a site artifact.');
}

// Branch-built Pages serve the tracked tree; Canopy's earlier repository pins used the same non-dot file list.
export const servedPath = rel => rel && !rel.split('/').some(part => part.startsWith('.'));
// actions/upload-pages-artifact keeps dotfiles such as .nojekyll and drops only .git and .github.
export const artifactPath = rel => rel && !rel.split('/').some(part => part === '.git' || part === '.github');

async function github(pathname) {
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  if (process.env.GH_TOKEN) headers.Authorization = `Bearer ${process.env.GH_TOKEN}`;
  const response = await fetch(`https://api.github.com/${pathname}`, { headers, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Error(`GitHub API ${pathname.split('?')[0]} returned HTTP ${response.status}.`);
  return response.json();
}

// The commit GitHub Pages currently serves: the newest github-pages deployment whose latest status is success.
async function liveDeployment(repo) {
  for (const deployment of await github(`repos/${repo}/deployments?environment=github-pages&per_page=20`)) {
    const [status] = await github(`repos/${repo}/deployments/${deployment.id}/statuses?per_page=1`);
    if (status?.state === 'success' && SHA.test(deployment.sha)) return { sha: deployment.sha, deployedAt: deployment.created_at };
  }
  return null;
}

// Canopy redeploys after this workflow commits its ledger; that commit alone must not make Canopy's own site "stale".
async function onlyLedgerChanged(repo, base, head) {
  if (repo !== LEDGER_REPO || !SHA.test(base || '')) return false;
  const compare = await github(`repos/${repo}/compare/${base}...${head}`);
  return compare.status === 'identical' || (compare.status === 'ahead' && compare.files?.length > 0
    && compare.files.length < 300 && compare.files.every(file => file.filename === 'data/agency-pins.json'));
}

const git = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

function trackedFiles(dir, base) {
  const prefix = base === '.' ? '' : `${base}/`;
  return git(dir, 'ls-files', '-z', '--', base).split('\0').filter(rel => rel.startsWith(prefix) && rel !== prefix)
    .map(rel => rel.slice(prefix.length)).filter(rel => fs.statSync(path.join(dir, base, rel)).isFile());
}

function walkFiles(root, rel = '') {
  return fs.readdirSync(path.join(root, rel), { withFileTypes: true }).flatMap(entry => {
    const next = rel ? `${rel}/${entry.name}` : entry.name;
    if (!artifactPath(next)) return [];
    const stat = fs.statSync(path.join(root, next));
    return stat.isDirectory() ? walkFiles(root, next) : stat.isFile() ? [next] : [];
  });
}

function parseYaml(text) {
  try { return JSON.parse(execFileSync('yq', ['-o=json', '.'], { input: text, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] })); }
  catch (error) {
    if (error.code !== 'ENOENT') throw Error(`A Pages workflow is not valid YAML: ${String(error.stderr || error.message).trim().slice(0, 200)}`);
    try { return require('yaml').parse(text); } catch { throw Error('No YAML reader (yq) is available to read the Pages workflow.'); }
  }
}

function readWorkflows(dir) {
  const folder = path.join(dir, '.github', 'workflows');
  if (!fs.existsSync(folder)) return [];
  return fs.readdirSync(folder).filter(file => /\.ya?ml$/.test(file)).sort()
    .map(file => ({ file, text: fs.readFileSync(path.join(folder, file), 'utf8') }))
    .filter(row => ARTIFACT_ACTION.test(row.text.match(/uses:\s*(actions\/upload-pages-artifact@\S+)/)?.[1] || ''))
    .map(row => ({ file: row.file, doc: parseYaml(row.text) }));
}

function replay(plan, dir) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !PRIVATE_ENV.test(key)));
  for (const step of plan.run) {
    const cwd = path.resolve(dir, step.cwd);
    if (!cwd.startsWith(`${path.resolve(dir)}`)) throw Error(`${plan.file} runs outside its repository.`);
    console.log(`  ▸ ${step.name}`);
    const result = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', step.run],
      { cwd, env: { ...env, CI: 'true' }, stdio: 'inherit', timeout: 15 * 60 * 1000 });
    if (result.status !== 0) throw Error(`${plan.file} step "${step.name}" failed${result.error ? `: ${result.error.message}` : ''}.`);
  }
}

async function buildProject({ name, repo }, ledger, out, work) {
  const live = await liveDeployment(repo);
  if (!live) throw Error('it has no successful GitHub Pages deployment.');
  const newest = newestSitePin(ledger, name);
  if (newest?.source?.repo === repo && (newest.source.commit === live.sha || await onlyLedgerChanged(repo, newest.source.commit, live.sha)))
    return { status: 'current', commit: live.sha, cid: newest.cid };
  const pages = await github(`repos/${repo}/pages`);
  const src = path.join(work, name);
  fs.rmSync(src, { recursive: true, force: true });
  fs.mkdirSync(src, { recursive: true });
  git(src, 'init', '-q');
  git(src, 'fetch', '-q', '--depth', '1', `https://github.com/${repo}`, live.sha);
  git(src, 'checkout', '-q', 'FETCH_HEAD');
  const siteAt = new Date(git(src, 'log', '-1', '--format=%cI').trim()).toISOString();
  let base, files, method;
  if (pages.build_type === 'workflow') {
    const plan = pagesArtifactPlan(readWorkflows(src));
    base = plan.path;
    files = trackedFiles(src, base).filter(artifactPath);
    if (files.length) method = `Pages artifact ${base}/ (tracked)`;
    else {
      replay(plan, src);
      if (!fs.existsSync(path.join(src, base))) throw Error(`${plan.file} did not produce ${base}/.`);
      files = walkFiles(path.join(src, base));
      method = `Pages artifact ${base}/ built by ${plan.file}`;
    }
  } else {
    base = String(pages.source?.path || '/').replace(/^\/+|\/+$/g, '') || '.';
    files = trackedFiles(src, base).filter(servedPath);
    method = `branch Pages ${base === '.' ? '/' : `/${base}`} (tracked files)`;
  }
  if (!files.includes('index.html')) throw Error('the deployed site has no index.html at its root.');
  const site = path.join(out, name, 'site');
  for (const rel of files) {
    fs.mkdirSync(path.dirname(path.join(site, rel)), { recursive: true });
    fs.copyFileSync(path.join(src, base, rel), path.join(site, rel));
  }
  fs.rmSync(src, { recursive: true, force: true });
  fs.writeFileSync(path.join(out, name, 'site.json'), `${JSON.stringify({ name, repo, commit: live.sha, deployedAt: live.deployedAt, siteAt, method, files }, null, 2)}\n`);
  return { status: 'built', commit: live.sha, method, fileCount: files.length };
}

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const filter = () => String(process.env.PROJECTS || '').split(/[\s,]+/).filter(Boolean);

async function build(out) {
  const ledger = readJson(LEDGER), work = path.join(out, '.work');
  fs.mkdirSync(work, { recursive: true });
  const results = [];
  for (const project of supporterProjects(readJson(PUBLICATION), filter())) {
    console.log(`${project.name} ← ${project.repo}`);
    try { results.push({ ...project, ...await buildProject(project, ledger, out, work) }); }
    catch (error) {
      notice(`Skipped ${project.name} (${project.repo}): ${error.message}`);
      results.push({ ...project, status: 'skipped', reason: error.message });
    }
  }
  fs.rmSync(work, { recursive: true, force: true });
  fs.writeFileSync(path.join(out, 'plan.json'), `${JSON.stringify({ builtAt: new Date().toISOString(), results }, null, 2)}\n`);
  console.log(results.map(row => `${row.name}: ${row.status}${row.method ? ` · ${row.method}` : ''}${row.reason ? ` · ${row.reason}` : ''}`).join('\n'));
}

// Live-ENS ledger rows recorded before Canopy's own pinner confirmed them are pinned by hash here.
async function protectRequested(ledger, token) {
  const rows = ledger.pins.filter(row => Array.isArray(row.ens) && row.status !== 'pinned' && SITE_CID.test(row.cid));
  for (const row of rows) {
    try {
      if (!await waitPinned(row.cid, token, { timeoutMs: 0 })) await requestPin(row.cid, row.label.slice(0, 80), [], token);
      row.requestedAt ||= new Date().toISOString();
    } catch (error) { notice(`Could not request ${row.cid} (${row.label}): ${error.message}`); }
  }
  const deadline = Date.now() + 15 * 60 * 1000;
  for (const row of rows.filter(row => row.requestedAt)) {
    if (await waitPinned(row.cid, token, { timeoutMs: Math.max(0, deadline - Date.now()) })) {
      row.status = 'pinned'; row.confirmedAt = new Date().toISOString();
    } else notice(`${row.cid} (${row.label}) is requested but not yet confirmed; the next run checks again.`);
  }
  return rows.map(row => ({ name: row.ens.join(', '), repo: row.source?.repo || '', status: row.status === 'pinned' ? 'protected' : 'requested', cid: row.cid }));
}

export async function cityPin(ledger, fetchImpl = fetch) {
  const response = await fetchImpl(CITY.manifest, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Error(`its ipfs-site.json returned HTTP ${response.status}.`);
  const manifest = await response.json();
  if (!SITE_CID.test(manifest?.cid || '') || !SHA.test(manifest?.sha || '') || Number.isNaN(Date.parse(manifest?.pinnedAt)))
    throw Error('its ipfs-site.json lacks a CIDv1, commit or pin time.');
  const newest = newestSitePin(ledger, CITY.name);
  if (newest?.cid === manifest.cid && CITY.ens.every(name => newest.ens.includes(name)))
    return { ledger, result: { status: 'current', cid: manifest.cid, commit: manifest.sha } };
  const row = { cid: manifest.cid, label: `Decent Agency City (decentagency.space) ${manifest.sha.slice(0, 7)}`, uri: `ipfs://${manifest.cid}`,
    status: 'pinned', source: { repo: CITY.repo, commit: manifest.sha }, ens: CITY.ens, siteAt: new Date(manifest.pinnedAt).toISOString(),
    ...(Number.isSafeInteger(manifest.fileCount) ? { fileCount: manifest.fileCount } : {}),
    ...(Number.isSafeInteger(manifest.bytes) ? { bytes: manifest.bytes } : {}) };
  return { ledger: addSitePin(ledger, row), result: { status: 'pinned', cid: manifest.cid, commit: manifest.sha } };
}

async function pin(out) {
  const token = process.env.PINATA_JWT;
  if (!token) throw Error('PINATA_JWT is required; configure it as a GitHub Actions secret.');
  let ledger = readJson(LEDGER);
  const results = readJson(path.join(out, 'plan.json')).results;
  const protectedRows = await protectRequested(ledger, token);
  for (const result of results.filter(row => row.status === 'built')) {
    const dir = path.join(out, result.name), site = readJson(path.join(dir, 'site.json'));
    try {
      if (site.name !== result.name || site.repo !== result.repo || !SHA.test(site.commit)) throw Error('its build record does not match the plan.');
      const folder = site.repo.split('/')[1], label = `${folder} site for ${site.name} ${site.commit.slice(0, 7)}`;
      const cid = await pinFolder(site.files, token, { root: path.join(dir, 'site'), name: label, folder });
      result.cid = cid;
      if (newestSitePin(ledger, site.name)?.cid === cid) { result.status = 'unchanged'; continue; }
      const bytes = site.files.reduce((sum, rel) => sum + fs.statSync(path.join(dir, 'site', rel)).size, 0);
      ledger = addSitePin(ledger, { cid, label, uri: `ipfs://${cid}`, status: 'pinned', source: { repo: site.repo, commit: site.commit },
        ens: [site.name], siteAt: site.siteAt, fileCount: site.files.length, bytes, confirmedAt: new Date().toISOString() });
      result.status = 'pinned';
    } catch (error) {
      notice(`Skipped ${result.name} (${result.repo}): ${error.message}`);
      Object.assign(result, { status: 'skipped', reason: error.message });
    }
  }
  const wanted = filter();
  if (!wanted.length || wanted.some(item => [CITY.name, CITY.repo.toLowerCase(), 'city'].includes(item.toLowerCase()))) {
    try { const city = await cityPin(ledger); ledger = city.ledger; results.push({ name: CITY.name, repo: CITY.repo, ...city.result }); }
    catch (error) {
      notice(`Skipped the City for ${CITY.name}: ${error.message}`);
      results.push({ name: CITY.name, repo: CITY.repo, status: 'skipped', reason: error.message });
    }
  }
  const next = mergePins(ledger, []);
  fs.writeFileSync(`${LEDGER}.tmp`, `${JSON.stringify(next, null, 2)}\n`);
  fs.renameSync(`${LEDGER}.tmp`, LEDGER);
  const rows = [...results, ...protectedRows];
  const table = ['| ENS name | Source | Result | CID |', '| --- | --- | --- | --- |', ...rows.map(row =>
    `| ${row.name} | ${row.repo}${row.commit ? `@${row.commit.slice(0, 7)}` : ''} | ${row.status}${row.reason ? `: ${row.reason}` : ''} | ${row.cid || ''} |`)].join('\n');
  console.log(table);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Agency site pins\n\n${table}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, dir] = process.argv.slice(2);
  if (!['build', 'pin'].includes(command) || !dir) {
    console.error('Usage: node scripts/pinProjectSites.mjs build|pin <directory>');
    process.exit(2);
  }
  const out = path.resolve(dir);
  fs.mkdirSync(out, { recursive: true });
  (command === 'build' ? build(out) : pin(out)).catch(error => {
    console.error(`[pinProjectSites] ${error.message}`);
    process.exitCode = 1;
  });
}
