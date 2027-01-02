#!/usr/bin/env node
// Publishes each remote beta/<name> branch as "main + that feature" at <site>/beta/<slug>/, with a hub page
// (beta/index.html) and a machine-readable list (beta/index.json). Run after staging main into <site>:
//
//   node scripts/siteFiles.js _site && node tools/build-beta-sites.mjs _site
//   node tools/build-beta-sites.mjs _site --no-fetch --cap 10 --live-url https://example.org/Site/
//
// archive/<name> branches are listed, not published. One beta failing to build is reported and skipped.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SITE = 'DecentCanopy';
export const LIVE_URL = 'https://thejollylama.github.io/DecentCanopy/';
export const BETA_CAP = 10;
const REPO = 'TheJollyLaMa/DecentCanopy';
const BETA_PREFIX = 'beta/';
const ARCHIVE_PREFIX = 'archive/';

export function betaSlug(branch) {
  if (typeof branch !== 'string' || !branch.startsWith(BETA_PREFIX)) return '';
  return branch.slice(BETA_PREFIX.length).toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 60).replace(/-+$/, '');
}

export const betaUrl = (slug, liveUrl = LIVE_URL) => new URL(`beta/${slug}/`, liveUrl).href;
export const treeUrl = (branch, repo = REPO) =>
  `https://github.com/${repo}/tree/${branch.split('/').map(encodeURIComponent).join('/')}`;

// refs: [{ branch, sha, updatedAt }]. Newest first; the cap and slug collisions push the rest into `skipped`.
export function selectBetas(refs, cap = BETA_CAP) {
  const betas = [];
  const skipped = [];
  const bySlug = new Map();
  [...refs].filter(r => r.branch.startsWith(BETA_PREFIX))
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
    .forEach(ref => {
      const slug = betaSlug(ref.branch);
      if (!slug) return skipped.push({ branch: ref.branch, reason: 'name has no usable letters or digits' });
      if (bySlug.has(slug)) return skipped.push({ branch: ref.branch, reason: `same slug as newer ${bySlug.get(slug)}` });
      bySlug.set(slug, ref.branch);
      if (betas.length >= cap) return skipped.push({ branch: ref.branch, reason: `over the ${cap}-beta cap` });
      betas.push({ ...ref, slug });
    });
  return { betas, skipped };
}

const prFields = pr => (pr ? { number: pr.number, title: pr.title, url: pr.url } : null);

export function buildIndex({ generatedAt, liveUrl = LIVE_URL, mainSha, betas = [], archived = [], repo = REPO }) {
  return {
    generatedAt,
    site: SITE,
    live: { url: liveUrl, sha: mainSha },
    betas: betas.map(b => ({
      slug: b.slug,
      branch: b.branch,
      url: betaUrl(b.slug, liveUrl),
      sha: b.sha,
      updatedAt: b.updatedAt,
      mergedWithMain: Boolean(b.mergedWithMain),
      pr: prFields(b.pr),
    })),
    archived: archived.map(a => ({ branch: a.branch, url: treeUrl(a.branch, repo) })),
  };
}

const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// Safe inside an inline <script>: no "</script>", "<!--" or line separators can end or break it.
const scriptJson = value => JSON.stringify(value)
  .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

const RIBBON_CSS = '#decent-beta-ribbon{position:fixed;left:max(10px,env(safe-area-inset-left));bottom:max(10px,env(safe-area-inset-bottom));'
  + 'z-index:2147483000;display:flex;align-items:center;gap:6px;box-sizing:border-box;max-width:calc(100vw - 20px);margin:0;'
  + 'padding:4px 10px;border:2px solid #ffd60a;border-radius:999px;background:#111;color:#fff;'
  + 'font:700 12px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:.02em;white-space:nowrap;'
  + 'box-shadow:0 2px 12px rgba(0,0,0,.55)}'
  + '#decent-beta-ribbon a,#decent-beta-ribbon span{overflow:hidden;text-overflow:ellipsis;color:#fff;background:none;font:inherit}'
  + '#decent-beta-ribbon a{color:#ffd60a;text-decoration:none;border-radius:4px;padding:1px 4px}'
  + '#decent-beta-ribbon a:hover{color:#111;background:#ffd60a}'
  + '#decent-beta-ribbon a:focus-visible{outline:2px solid #fff;outline-offset:2px}'
  + '#decent-beta-ribbon [aria-hidden]{color:#ffd60a}'
  + '@media print{#decent-beta-ribbon{display:none}}';

// Builds the ribbon without innerHTML so branch and PR text can never become markup. It sits bottom-left and lifts
// itself above any clickable control it would cover (e.g. a bottom legend), never above mid-screen.
const RIBBON_SCRIPT = `(function(b,hub){var r,CLICKABLE='a[href],button,input,select,textarea,summary,[role=button],[tabindex]:not([tabindex="-1"])';
function el(t,text,href,title){var e=document.createElement(t);e.textContent=text;if(href)e.href=href;if(title)e.title=title;return e}
function dot(){var d=el('span','\\u00b7');d.setAttribute('aria-hidden','true');return d}
function place(){if(!r)return;r.style.bottom='';for(var i=0;i<8;i++){var a=r.getBoundingClientRect(),top=null,all=document.querySelectorAll(CLICKABLE);
for(var j=0;j<all.length;j++){var c=all[j].getBoundingClientRect();if(c.width&&c.height&&!r.contains(all[j])&&c.left<a.right&&c.right>a.left&&c.top<a.bottom&&c.bottom>a.top)top=top===null?c.top:Math.min(top,c.top)}
if(top===null||top<innerHeight/2)break;r.style.bottom=(innerHeight-top+6)+'px'}}
function add(){if(!b||!document.body||document.getElementById('decent-beta-ribbon'))return;r=document.createElement('aside');r.id='decent-beta-ribbon';r.setAttribute('aria-label','Beta build');
var name=b.pr?el('a',b.slug,b.pr.url,'PR #'+b.pr.number+': '+b.pr.title):el('span',b.slug,'',b.branch+(b.mergedWithMain?' merged with live main':' (not merged with main)'));
r.append(el('a','\\ud83e\\uddea BETA',hub,'All beta builds'),dot(),name,dot(),el('a','\\u21a9 Live',b.liveUrl,'Open the live site'));document.body.appendChild(r);
place();[800,2500,6000,12000].forEach(function(ms){setTimeout(place,ms)});var t;addEventListener('resize',function(){clearTimeout(t);t=setTimeout(place,200)})}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',add);else add()})(window.DECENT_BETA,`.replace(/\n/g, '');

// info: { slug, branch, sha, pr, liveUrl, mergedWithMain }. Inserted right after <head> so everything else stays byte-identical.
export function betaHeadSnippet(info) {
  const liveUrl = info.liveUrl || LIVE_URL;
  const beta = {
    slug: info.slug,
    branch: info.branch,
    sha: info.sha,
    pr: prFields(info.pr),
    liveUrl,
    mergedWithMain: Boolean(info.mergedWithMain),
  };
  return '\n    <!-- DecentCanopy beta build: not the live site. -->'
    + '\n    <meta name="robots" content="noindex">'
    + `\n    <link rel="canonical" href="${escapeHtml(liveUrl)}">`
    + `\n    <script>window.DECENT_BETA=Object.freeze(${scriptJson(beta)})</script>`
    + `\n    <style>${RIBBON_CSS}</style>`
    + `\n    <script>${RIBBON_SCRIPT}${scriptJson(new URL('beta/', liveUrl).href)})</script>`;
}

export function injectBeta(html, info) {
  const head = /<head(?:\s[^>]*)?>/i.exec(html);
  if (!head) throw new Error('index.html has no <head> tag');
  const at = head.index + head[0].length;
  return html.slice(0, at) + betaHeadSnippet(info) + html.slice(at);
}

const shortSha = sha => String(sha || '').slice(0, 7);
const displayTime = iso => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? String(iso || '') : `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
};

export function renderHub(index) {
  const cards = index.betas.map(b => `
      <article class="card">
        <h2><span aria-hidden="true">🧪</span> ${escapeHtml(b.slug)}</h2>
        <p>${b.pr
    ? `<span aria-hidden="true">🔀</span> <a href="${escapeHtml(b.pr.url)}">PR #${escapeHtml(b.pr.number)} · ${escapeHtml(b.pr.title)}</a>`
    : `<span aria-hidden="true">🌿</span> <code>${escapeHtml(b.branch)}</code> <span class="muted">· no open PR</span>`}</p>
        <p class="muted"><span aria-hidden="true">🕒</span> Updated <time datetime="${escapeHtml(b.updatedAt)}">${escapeHtml(displayTime(b.updatedAt))}</time> · <code>${escapeHtml(shortSha(b.sha))}</code></p>
        <p class="muted">${b.mergedWithMain
    ? '<span aria-hidden="true">✅</span> Includes the current live site'
    : '<span aria-hidden="true">⚠️</span> Conflicts with live main; built from the branch alone'}</p>
        <a class="open" href="${escapeHtml(b.slug)}/"><span aria-hidden="true">🧪</span> Open beta</a>
      </article>`).join('');
  const archived = index.archived.length ? `
    <section class="archived">
      <h2><span aria-hidden="true">🗄️</span> Archived branches</h2>
      <ul>${index.archived.map(a => `<li><a href="${escapeHtml(a.url)}">${escapeHtml(a.branch)}</a></li>`).join('')}</ul>
    </section>` : '';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>${escapeHtml(index.site)} · Beta builds</title>
  <link rel="canonical" href="${escapeHtml(index.live.url)}">
  <link rel="icon" href="../assets/decentcanopy-ens-favicon.png" type="image/png">
  <style>
    :root { color-scheme: dark; --bg: #07130f; --card: #0f211b; --line: #24443a; --text: #e8f6ef; --muted: #9fbdb1; --accent: #ffd60a; --link: #7ff0c8; }
    * { box-sizing: border-box; }
    body { margin: 0; background: radial-gradient(circle at 20% 0, #12352a, var(--bg) 60%); color: var(--text); font: 16px/1.55 system-ui, -apple-system, "Segoe UI", sans-serif; min-height: 100vh; }
    main { max-width: 960px; margin: 0 auto; padding: 56px 24px 72px; }
    header p { max-width: 40rem; color: var(--muted); }
    .eyebrow { margin: 0; color: var(--accent); font-weight: 700; letter-spacing: .08em; text-transform: uppercase; font-size: .8rem; }
    h1 { margin: .25rem 0 .75rem; font-size: clamp(2rem, 5vw, 2.8rem); line-height: 1.1; }
    a { color: var(--link); text-decoration: none; font-weight: 600; }
    a:hover { text-decoration: underline; }
    a:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; border-radius: 4px; }
    .live { display: inline-block; margin-top: .25rem; padding: .45rem .9rem; border: 1px solid var(--line); border-radius: 999px; }
    .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(270px, 1fr)); gap: 20px; margin: 40px 0; }
    .card { display: flex; flex-direction: column; gap: .35rem; padding: 22px; background: var(--card); border: 1px solid var(--line); border-radius: 18px; box-shadow: 0 10px 30px #0006; }
    .card h2 { margin: 0 0 .25rem; font-size: 1.25rem; overflow-wrap: anywhere; }
    .card p { margin: 0; overflow-wrap: anywhere; }
    .muted { color: var(--muted); font-size: .9rem; }
    code { font: .85em ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--text); }
    .open { align-self: flex-start; margin-top: .85rem; padding: .55rem 1.1rem; border-radius: 999px; background: var(--accent); color: #111; }
    .open:hover { text-decoration: none; background: #fff; }
    .empty { margin: 40px 0; padding: 28px; border: 1px dashed var(--line); border-radius: 18px; color: var(--muted); }
    .archived h2 { font-size: 1rem; color: var(--muted); }
    .archived ul { padding-left: 1.2rem; color: var(--muted); }
    footer { margin-top: 48px; color: var(--muted); font-size: .85rem; }
  </style>
</head>
<body>
  <main>
    <header>
      <p class="eyebrow"><span aria-hidden="true">🌳</span> ${escapeHtml(index.site)}</p>
      <h1><span aria-hidden="true">🧪</span> Beta builds</h1>
      <p>Each beta is a feature branch combined with the live site, published so testers can try it before it ships. Betas use the real relay, real Base contracts and real funds.</p>
      <a class="live" href="${escapeHtml(index.live.url)}"><span aria-hidden="true">↩</span> Live site</a>
    </header>
    ${index.betas.length ? `<section class="cards" aria-label="Beta builds">${cards}
    </section>` : '<p class="empty"><span aria-hidden="true">🌱</span> No beta builds right now. Push a branch named <code>beta/&lt;name&gt;</code> to publish one.</p>'}${archived}
    <footer>
      Generated <time datetime="${escapeHtml(index.generatedAt)}">${escapeHtml(displayTime(index.generatedAt))}</time> · live <code>${escapeHtml(shortSha(index.live.sha))}</code> · <a href="index.json">index.json</a>
    </footer>
  </main>
</body>
</html>
`;
}

// ---- CLI: git, gh and file-system work below; everything above is pure. ----

const run = (cmd, args, options = {}) =>
  execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20, ...options }).trim();

function listBranches(git) {
  const out = git('for-each-ref', '--format=%(refname:lstrip=3)%09%(objectname)%09%(committerdate:iso-strict)',
    'refs/remotes/origin/beta', 'refs/remotes/origin/archive');
  return out.split('\n').filter(Boolean).map(line => {
    const [branch, sha, date] = line.split('\t');
    return { branch, sha, updatedAt: new Date(date).toISOString() };
  });
}

function openPullRequest(repo, branch, warn) {
  try {
    const owner = repo.split('/')[0];
    const list = JSON.parse(run('gh', ['api', '-X', 'GET', `repos/${repo}/pulls`, '-f', 'state=open', '-f', `head=${owner}:${branch}`]));
    const pr = list[0];
    return pr ? { number: pr.number, title: pr.title, url: pr.html_url } : null;
  } catch (error) {
    warn(`Could not look up pull requests for ${branch}: ${String(error.message).split('\n')[0]}`);
    return null;
  }
}

function buildOne({ git, beta, mainSha, workDir, outDir, liveUrl, pr }) {
  const tree = path.join(workDir, beta.slug);
  fs.rmSync(tree, { recursive: true, force: true });
  git('worktree', 'prune');
  git('worktree', 'add', '--detach', '--force', tree, beta.sha);
  try {
    const merge = spawnSync('git', ['-C', tree, '-c', 'user.name=DecentCanopy beta', '-c', 'user.email=beta@users.noreply.github.com',
      '-c', 'commit.gpgsign=false', 'merge', '--no-edit', '--no-verify', mainSha], { encoding: 'utf8' });
    const mergedWithMain = merge.status === 0;
    if (!mergedWithMain) {
      spawnSync('git', ['-C', tree, 'merge', '--abort']);
      run('git', ['-C', tree, 'reset', '--hard', '--quiet', beta.sha]);
    }
    const target = path.join(outDir, beta.slug);
    run(process.execPath, ['scripts/siteFiles.js', target], { cwd: tree });
    const indexFile = path.join(target, 'index.html');
    const info = { slug: beta.slug, branch: beta.branch, sha: beta.sha, pr, liveUrl, mergedWithMain };
    fs.writeFileSync(indexFile, injectBeta(fs.readFileSync(indexFile, 'utf8'), info));
    return mergedWithMain;
  } finally {
    try { git('worktree', 'remove', '--force', tree); } catch {}
    fs.rmSync(tree, { recursive: true, force: true });
  }
}

function summaryMarkdown(index, skipped) {
  const lines = ['### 🧪 Beta builds', ''];
  if (index.betas.length) {
    lines.push('| Beta | Branch | With main | PR |', '| --- | --- | --- | --- |');
    index.betas.forEach(b => lines.push(`| [${b.slug}](${b.url}) | \`${b.branch}\` @ ${shortSha(b.sha)} | ${b.mergedWithMain ? '✅' : '⚠️ conflict, built as-is'} | ${b.pr ? `[#${b.pr.number}](${b.pr.url})` : '—'} |`));
  } else {
    lines.push('No beta builds.');
  }
  if (skipped.length) lines.push('', '**Skipped**', ...skipped.map(s => `- \`${s.branch}\`: ${s.reason}`));
  if (index.archived.length) lines.push('', '**Archived (not published)**', ...index.archived.map(a => `- [\`${a.branch}\`](${a.url})`));
  return `${lines.join('\n')}\n`;
}

function main(argv) {
  const option = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const positional = argv.filter((a, i) => !a.startsWith('--') && !['--cap', '--live-url'].includes(argv[i - 1]));
  if (!positional[0]) {
    console.error('Usage: node tools/build-beta-sites.mjs <site-directory> [--no-fetch] [--cap 10] [--live-url URL]');
    process.exit(1);
  }
  const siteDir = path.resolve(positional[0]);
  const cap = Number(option('--cap') || BETA_CAP);
  const liveUrl = option('--live-url') || LIVE_URL;
  const repo = process.env.GITHUB_REPOSITORY || REPO;
  const root = run('git', ['rev-parse', '--show-toplevel']);
  const git = (...args) => run('git', ['-C', root, ...args]);
  const warn = message => console.warn(`::warning::${message}`);

  if (!argv.includes('--no-fetch')) {
    git('fetch', '--prune', '--no-tags', 'origin',
      '+refs/heads/beta/*:refs/remotes/origin/beta/*', '+refs/heads/archive/*:refs/remotes/origin/archive/*');
  }
  const mainSha = git('rev-parse', 'HEAD');
  const refs = listBranches(git);
  const { betas, skipped } = selectBetas(refs, cap);
  const archived = refs.filter(r => r.branch.startsWith(ARCHIVE_PREFIX)).sort((a, b) => a.branch.localeCompare(b.branch));
  const outDir = path.join(siteDir, 'beta');
  const workDir = path.join(process.env.RUNNER_TEMP || path.join(root, '.beta-build'), 'beta-worktrees');
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(workDir, { recursive: true });

  const published = [];
  for (const beta of betas) {
    const pr = openPullRequest(repo, beta.branch, warn);
    try {
      const mergedWithMain = buildOne({ git, beta, mainSha, workDir, outDir, liveUrl, pr });
      published.push({ ...beta, pr, mergedWithMain });
      console.log(`🧪 beta/${beta.slug}/ ← ${beta.branch} @ ${shortSha(beta.sha)}${mergedWithMain ? ' + main' : ' (conflicts with main; built as-is)'}`);
    } catch (error) {
      fs.rmSync(path.join(outDir, beta.slug), { recursive: true, force: true });
      const reason = `build failed: ${String(error.stderr || error.message).trim().split('\n')[0]}`;
      skipped.push({ branch: beta.branch, reason });
      warn(`${beta.branch} ${reason}`);
    }
  }

  const index = buildIndex({ generatedAt: new Date().toISOString(), liveUrl, mainSha, betas: published, archived, repo });
  fs.writeFileSync(path.join(outDir, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
  fs.writeFileSync(path.join(outDir, 'index.html'), renderHub(index));
  const summary = summaryMarkdown(index, skipped);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  console.log(`Published ${published.length} beta build(s); skipped ${skipped.length}; archived ${archived.length}.`);
  skipped.forEach(s => console.log(`  skipped ${s.branch}: ${s.reason}`));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
