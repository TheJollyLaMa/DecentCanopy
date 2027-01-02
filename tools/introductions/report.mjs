// 📝 One short, top-down report per member: headline → one line per introduction → a short section each →
// "Go deeper" (issue drafts for both repos and a copy-ready agent brief). Suggestions, never instructions.
import { forPerson, maybeFor } from './match.mjs';
import { HAS_TIERS, HEADLINE_TIERS, NEED_TIERS, evidenceWords } from './evidence.mjs';
import { profileUrl } from './intent.mjs';
import { READINESS_MAX, licenseFlag, readiness } from './readiness.mjs';

const CANOPY_REPO = 'https://github.com/TheJollyLaMa/DecentCanopy';

export function isoWeek(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const year = d.getUTCFullYear(), week = Math.ceil(((d - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

const LICENSES = [
  [/^(MIT|ISC|BSD-[23]-Clause|Zlib)$/, '2ea44f', 'Permissive: reuse, change and share freely; keep their copyright and license notice with the code.'],
  [/^Apache-2\.0$/, '2ea44f', 'Permissive: reuse, change and share freely; keep their license and NOTICE, and mark the files you change.'],
  [/^(CC0-1\.0|Unlicense|0BSD)$/, '2ea44f', 'Public-domain style: no conditions. Credit is still kind.'],
  [/^MPL-2\.0$/, 'dfb317', 'File-level copyleft: their files (and your changes to them) stay MPL and open; the rest of your project keeps your license.'],
  [/^LGPL/, 'dfb317', 'Library copyleft: using it as a library is fine; changes to the library itself stay LGPL and open.'],
  [/^AGPL/, 'fe7d37', 'Strong network copyleft: if it goes into your project, the whole project must be AGPL and open, even when people only use it online.'],
  [/^GPL/, 'fe7d37', 'Strong copyleft: if it ships inside your project, the whole combined project must be GPL and open source.'],
];
const badge = (text, color) => `![License: ${text}](https://img.shields.io/badge/license-${encodeURIComponent(text.replace(/-/g, '--').replace(/_/g, '__'))}-${color})`;

/** What a license asks of someone reusing the code, in one plain sentence plus a badge. */
export function licenseNote(spdx) {
  if (!spdx) return { badge: badge('none', 'lightgrey'), asks: 'No license: all rights stay with the creator by default. Ask them before reusing any code; ideas and conversation are free.' };
  if (spdx === 'Other') return { badge: badge('custom', 'lightgrey'), asks: 'Custom license: read it and ask the creator before reusing code.' };
  const [, color, asks] = LICENSES.find(([re]) => re.test(spdx)) || [null, 'lightgrey', `${spdx}: read the license and ask the creator if unsure.`];
  return { badge: badge(spdx, color), asks };
}

const TIER_EMOJI = { tested: '🧪', used: '🔗', 'code-observed': '👀', documented: '📄', 'name-only': '🏷️', 'issue-reported': '🐛', roadmap: '🗺️' };
const tierText = evidence => `${TIER_EMOJI[evidence?.tier] || '❔'} ${evidenceWords(evidence)}`;
const KIND_EMOJI = { code: '🧩', feature: '✨', offer: '🎁', repo: '📦' };
const NEED_LABEL = { issue: 'open issue', roadmap: 'README roadmap', 'map-need': 'need on the Canopy map', plan: 'project plan', project: 'Canopy project', bio: 'Canopy profile' };
const RUNTIME = { browser: 'browser page', node: 'Node', js: 'JavaScript', python: 'Python', solidity: 'Solidity contract' };
const JS = ['browser page', 'JavaScript', 'Node'];
const md = text => String(text || '').replace(/([\\`*_[\]<>|])/g, '\\$1').replace(/\s+/g, ' ').trim();
const quote = text => `“${md(text)}”`;
const short = sha => String(sha || '').slice(0, 7);

/** Display facts for a person key: members (merged same-person wallets) or a GitHub owner outside the Canopy. */
export function personInfo(key, snapshot) {
  const members = snapshot.members.filter(m => m.key === key);
  if (members.length) {
    const main = members.find(m => m.wallet === key) || members[0];
    return { key, name: [...new Set(members.map(m => m.name))].join(' / '), member: true, url: profileUrl(main.wallet), id: main.id, wallet: main.wallet };
  }
  const owner = Object.entries(snapshot.owners || {}).find(([, p]) => p.key === key);
  const login = owner?.[0] || String(key).replace(/^github:/, '');
  return { key, name: owner?.[1]?.name || login, member: false, url: `https://github.com/${login}`, id: `github-${login}`, wallet: null };
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
/** "≈ 420 lines · 12 functions · 9 tests already written", from the offer's own files; '' when nothing was read. */
export function savingsText(savings) {
  if (!savings || !(savings.lines || savings.functions)) return '';
  const lines = savings.lines >= 100 ? Math.round(savings.lines / 10) * 10 : savings.lines;
  return `≈ ${plural(lines, 'line')} · ${plural(savings.functions, 'function')} · ${plural(savings.tests || 0, 'test')} already written`;
}
export const coverageText = coverage => (coverage ? `covers ${coverage.covered} of ${coverage.total} parts` : '');
const ownerName = (has, snapshot) => personInfo(has.person, snapshot).name;

const who = p => `[${md(p.name)}](${p.url})${p.member ? '' : ' (not on the Canopy yet)'}`;
const needLink = need => `[${md(need.source)}](${need.url})`;
const hasLink = has => `[${md(has.name)}](${has.url})${has.onMap === false ? ' 📦 _not on the Canopy map yet_' : ''}`;
const repoLink = (fullName, sha) => fullName ? `[${fullName}](https://github.com/${fullName}${sha ? `/tree/${sha}` : ''})` : '';

function runtimeFit(has, receiver) {
  const theirs = RUNTIME[has.runtime];
  if (!theirs) return `It is described in ${has.kind === 'offer' ? 'a Canopy map offer' : has.kind === 'feature' ? 'their README' : 'their repo description'}, so a short conversation about how it works is the first step.`;
  const mine = RUNTIME[receiver];
  if (!mine) return `Theirs is ${theirs} code; see how it would sit next to yours before choosing reuse, adapt or build new.`;
  if (mine === theirs || (JS.includes(mine) && JS.includes(theirs))) return `Theirs is ${theirs} code and yours is ${mine} too, so it may be reused or adapted rather than rebuilt.`;
  return `Theirs is ${theirs} code and yours is mostly ${mine}, so this is more likely a port, a small service or shared ideas than a copy.`;
}

function whatExists(has) {
  const lines = [];
  if (has.summary) lines.push(`> ${md(has.summary)}`, '');
  for (const s of has.symbols || []) lines.push(`- [\`${s.name}\`](${s.url})${s.extends ? ` extends \`${s.extends}\`` : ''}${s.doc ? ` · ${md(s.doc).slice(0, 140)}` : ''}`);
  if (has.kind === 'code') lines.push(`- Read at commit [\`${short(has.sha)}\`](https://github.com/${has.fullName}/tree/${has.sha}) · ${has.files.length} file${has.files.length === 1 ? '' : 's'}${has.readmeUrl ? ` · [README section](${has.readmeUrl})` : ''}`);
  else if (has.url) lines.push(`- Source: ${hasLink(has)}${has.sha ? ` (commit \`${short(has.sha)}\`)` : ''}`);
  return lines;
}

function issueDrafts({ me, other, need, has, license }) {
  const mine = need.fullName || 'your project';
  const drafts = [{ repo: mine, title: `Explore ${other.name}'s ${has.name} for: ${need.title}`.slice(0, 120), body: [
    `Canopy introduction suggestion. ${other.name} has ${has.name} (${has.url}) that may help with: ${need.title} (${need.url}).`, '',
    `License: ${has.license || 'none'}. ${license.asks}`, '',
    'Reuse decision (fill in): donor file/symbol/commit · reuse / adapt / extract / build new · incompatibilities (runtime, auth, storage, chain, license).', '',
    `- [ ] Acceptance test: ${need.title}, working in ${mine}, with credit as the license asks.`,
  ].join('\n') }];
  if (has.fullName) drafts.push({ repo: has.fullName, title: `Could ${has.name} help ${me.name}? (${need.title})`.slice(0, 120), body: [
    `Hi ${other.name}, the Canopy's weekly reading suggested your ${has.name} (${has.url}) could help ${me.name} with: ${need.title} (${need.url}).`, '',
    'Only a suggestion: would you be open to it being reused or adapted? Any notes on how it works, or what to keep in mind, are welcome.', '',
    ...(has.license ? [] : ['This repository has no license yet, so nobody may reuse the code without asking you. Adding one (for example MIT or Apache-2.0) would make that clear.', '']),
    `- [ ] ${other.name} says yes / no / "let's talk"`,
  ].join('\n') });
  return drafts;
}

function agentBrief({ me, other, need, has, license }) {
  const symbols = (has.symbols || []).map(s => `  - ${s.name} (${s.path}:${s.line}) ${s.url}`).join('\n');
  return [
    `You are helping ${me.name} explore one Canopy introduction. It is a suggestion: check the fit honestly and ask before changing anything.`,
    '',
    `Goal: ${need.title}${need.fullName ? ` in ${need.fullName}` : ''} (${need.url}).`,
    `Candidate donor: ${other.name}'s ${has.name}: ${has.url}${has.sha ? ` (commit ${short(has.sha)})` : ''}. License: ${has.license || 'none'}. ${license.asks}`,
    ...(symbols ? [`Entry points:\n${symbols}`] : []),
    '',
    'Steps:',
    '1. Read the donor at the pinned commit and the receiving project. Say plainly if it does not fit.',
    '2. Decide: reuse as-is, adapt, extract, or build new. Note runtime, auth, storage, chain (Base only) and license differences.',
    `3. If it fits, draft a small change in ${need.fullName || `${me.name}'s own project`} only, with credit as the license asks. Never push to or file issues in ${other.name}'s repositories; hand ${me.name} a drafted note for them instead.`,
    `4. Prove it with one acceptance test: ${need.title}.`,
    '',
    'Report back: the reuse decision (donor file/symbol/commit, choice, incompatibilities, test result).',
  ].join('\n');
}

const fence = text => `\`\`\`text\n${text.replace(/```/g, "'''")}\n\`\`\``;

/** Coverage, savings and the license flag of one pair, as a short line. */
function factsLine(pair, owner, { mine = false, other = '' } = {}) {
  const flag = pair.has.license ? '' : mine ? `⚖️ No license yet on your repo: add one so ${other} may reuse it` : licenseFlag(pair.has.license, owner);
  return [pair.coverage && `🧩 ${coverageText(pair.coverage)}`, pair.has.savings && savingsText(pair.has.savings) && `💾 ${savingsText(pair.has.savings)}`, flag]
    .filter(Boolean).join(' · ');
}

function oneLine(intro, i) {
  const other = intro.otherInfo, mine = intro.forMe[0], theirs = intro.forThem[0];
  const gift = mine && theirs ? ' · 🔁 return gift' : '';
  const facts = factsLine(mine || theirs, mine ? other.name : intro.meInfo.name, { mine: !mine, other: other.name });
  const tail = facts ? `\n   <sub>${facts}</sub>` : '';
  if (mine) return `${i + 1}. ${KIND_EMOJI[mine.has.kind] || '🤝'} ${who(other)} has **${hasLink(mine.has)}** (${tierText(mine.has.evidence)}) → fits your ${quote(mine.need.title)} (${needLink(mine.need)})${gift}${tail}`;
  return `${i + 1}. 🎁 ${who(other)} is heading toward ${quote(theirs.need.title)} (${needLink(theirs.need)}) → your **${hasLink(theirs.has)}** (${tierText(theirs.has.evidence)}) fits${tail}`;
}

function coverageLines(coverage) {
  if (!coverage) return [];
  return [`**Covers** · ${coverageText(coverage)}${coverage.done ? ` (${coverage.done} more already done)` : ''}`, '',
    ...coverage.parts.map(p => p.covered ? `- ✅ ${md(p.text)} ← [${md(p.bestOfferLabel)}](${p.bestOfferUrl}) (${p.score.toFixed(2)})` : `- ⬜ ${md(p.text)}`), ''];
}

function section(intro, i, runtimeOf) {
  const other = intro.otherInfo, forMe = !!intro.forMe[0];
  const lead = intro.forMe[0] || intro.forThem[0], { need, has } = lead, license = licenseNote(has.license);
  const where = has.fullName ? ` in ${repoLink(has.fullName)}` : '';
  const lines = [`### ${i + 1}. ${KIND_EMOJI[has.kind] || '🤝'} ${md(other.name)} · ${md(has.name)}`, ''];
  lines.push(forMe
    ? `**Why you two** · Your ${NEED_LABEL[need.kind] || 'plan'} ${quote(need.title)} (${needLink(need)}) is close in meaning to ${md(other.name)}'s ${md(has.name)}${where} (match ${lead.score.toFixed(2)}).`
    : `**Why you two** · ${md(other.name)} is heading toward ${quote(need.title)} (${needLink(need)}), and your ${md(has.name)}${where} already does something close (match ${lead.score.toFixed(2)}).`);
  if (lead.qualifiedBy === 'part') lines.push('', `🧩 Found through one part of the need: ${quote(lead.part)} (part match ${lead.partScore.toFixed(2)}).`);
  lines.push('', `**Evidence** · theirs: ${forMe ? tierText(has.evidence) : tierText(need.evidence)} · yours: ${forMe ? tierText(need.evidence) : tierText(has.evidence)} · strength ${lead.strength.toFixed(2)} (meaning × the weaker evidence)`);
  if (has.upstream) lines.push('', `↪️ ${repoLink(has.fullName)} is a fork of ${repoLink(has.upstream)}, so credit may belong upstream too.`);
  lines.push('', ...coverageLines(lead.coverage));
  if (savingsText(has.savings)) lines.push(`**Already written** · 💾 ${savingsText(has.savings)}`, '');
  lines.push('**What exists**', '', ...whatExists(has), '');
  lines.push(`**What it could change** · ${runtimeFit(has, runtimeOf(forMe ? need.repo : has.repo))}`, '');
  const flag = forMe ? licenseFlag(has.license, other.name) : has.license ? '' : `⚖️ No license yet on your repo: add one so ${other.name} may reuse it`;
  lines.push(`**License** · ${license.badge} ${flag ? `**${flag}.** ` : ''}${license.asks}`, '');
  const also = [...intro.forMe.slice(forMe ? 1 : 0).map(p => `- ${KIND_EMOJI[p.has.kind] || '🤝'} their ${hasLink(p.has)} (${tierText(p.has.evidence)}) → your ${quote(p.need.title)}`),
    ...intro.forThem.slice(forMe ? 0 : 1).map(p => `- 🔁 your ${hasLink(p.has)} (${tierText(p.has.evidence)}) → their ${quote(p.need.title)} (${needLink(p.need)})`)];
  if (also.length) lines.push(intro.forMe.length && intro.forThem.length ? '**Also, both ways**' : '**Also**', '', ...also, '');
  lines.push(`**Not checked yet** · whether it runs today, how well it is tested, and whether ${md(other.name)} wants it reused. Only a conversation answers the last one.`, '');
  return lines;
}

const hasRank = (a, b) => HAS_TIERS[b.evidence?.tier] - HAS_TIERS[a.evidence?.tier] || Number(b.kind === 'offer') - Number(a.kind === 'offer') ||
  ((b.evidence?.testedIn || 0) + (b.evidence?.usedBy || 0)) - ((a.evidence?.testedIn || 0) + (a.evidence?.usedBy || 0)) ||
  (b.symbolCount || 0) - (a.symbolCount || 0) || a.id.localeCompare(b.id);
const needRank = (a, b) => NEED_TIERS[b.evidence?.tier] - NEED_TIERS[a.evidence?.tier] || 0;
const onePer = (list, keyOf, n) => { const seen = new Set(); return list.filter(x => !seen.has(keyOf(x)) && seen.add(keyOf(x))).slice(0, n); };
const repoName = fullName => String(fullName || '').split('/')[1] || fullName;

/**
 * "Your repos, as we read them": tier counts, strongest offers, where you're heading, and up to 3 mismatches
 * (README/map promises with no matching code in that repo; large code areas nothing else uses). Read-only for step 0.
 */
export function selfPortrait({ key, has, needs, promises = [], repoBy = () => null }) {
  const mineHas = has.filter(h => h.person === key), code = mineHas.filter(h => h.kind === 'code');
  const mineNeeds = needs.filter(n => n.person === key);
  const repos = new Set(code.map(c => c.repo));
  const tiers = Object.fromEntries(Object.keys(HAS_TIERS).map(t => [t, code.filter(c => c.evidence?.tier === t).length]));
  const offers = onePer([...mineHas].filter(h => h.kind === 'code' || h.kind === 'offer').sort(hasRank), h => h.repo, 3);
  const heading = onePer([...mineNeeds].sort((a, b) => needRank(a, b) || a.id.localeCompare(b.id)), n => n.fullName || n.source, 3);
  const unbacked = promises.filter(p => p.has.person === key && p.missing && !HEADLINE_TIERS.has(p.has.evidence?.tier) && repoBy(p.has.repo)?.caps?.length)
    .sort((a, b) => (a.best?.score ?? 0) - (b.best?.score ?? 0) || a.has.id.localeCompare(b.has.id));
  const idle = code.filter(c => !HEADLINE_TIERS.has(c.evidence?.tier) && !c.evidence?.stub && c.symbolCount >= 15)
    .sort((a, b) => b.symbolCount - a.symbolCount || a.id.localeCompare(b.id));
  const mismatches = [...unbacked.slice(0, 2).map(p => ({ type: 'promise', ...p })), ...idle.slice(0, 3).map(c => ({ type: 'idle', cap: c }))];
  const filled = mismatches.slice(0, 3);
  for (const p of unbacked.slice(2)) if (filled.length < 3) filled.push({ type: 'promise', ...p });
  return { repos: repos.size, capabilities: code.length, needs: mineNeeds.length, tiers, offers, heading, mismatches: filled };
}

const yes = value => (value === true ? '✅' : value === false ? '—' : '❔');

/** "Readiness to share": one summary line (license first, since unlicensed code can't be reused) and a repo-by-repo table. */
function readinessLines(rows) {
  if (!rows.length) return [];
  const n = key => rows.filter(r => r[key] === true || (key === 'license' && r.license) || (key === 'site' && r.site)).length;
  const unlicensed = rows.length - n('license');
  const out = [`**Readiness to share** · ${n('license')} of ${rows.length} with a license · ${n('readme')} state a purpose · ${n('tests')} with tests · ${n('ci')} with CI · ${n('issues')} with open issues · ${n('site')} with a live site`, ''];
  if (unlicensed) out.push(`⚖️ ${plural(unlicensed, 'repo')} ${unlicensed === 1 ? 'has' : 'have'} no license yet, so nobody else may legally reuse ${unlicensed === 1 ? 'its' : 'their'} code. Adding one (MIT or Apache-2.0, for example) makes introductions to your code usable.`, '');
  const table = ['<details><summary>🚦 Readiness, repo by repo</summary>', '', '| Repo | License | Purpose | Tests | CI | Open issues | Site | Ready |', '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...rows.map(r => `| [${md(repoName(r.repo))}](${r.url}) | ${r.license ? md(r.license) : '⚖️ none yet'} | ${yes(r.readme)} | ${yes(r.tests)} | ${yes(r.ci)} | ${r.issues === null ? '❔' : r.openIssues || '—'} | ${r.site ? `[site](${r.site})` : '—'} | ${r.score}/${r.scoreMax} |`),
    '', '</details>', ''];
  return { summary: out, table };
}

function portraitLines(portrait, rows = []) {
  const out = ['## 🪞 Your repos, as we read them', ''];
  const repos = Math.max(portrait.repos, rows.length);
  if (!portrait.capabilities) out.push(`No public code of yours ${rows.length ? 'could be grouped into capabilities' : 'is on the Canopy map yet'}, so this reading starts from what you wrote on the Canopy.`, '');
  else {
    const t = portrait.tiers;
    out.push(`📚 ${repos} repo${repos === 1 ? '' : 's'} read: ${portrait.capabilities} capabilities (🧪 ${t.tested} tested · 🔗 ${t.used} used · 📄 ${t.documented} documented · 🏷️ ${t['name-only']} names only) and ${portrait.needs} needs.`, '');
  }
  const ready = rows.length ? readinessLines(rows) : { summary: [], table: [] };
  out.push(...ready.summary);
  if (portrait.offers.length) out.push('**Strongest offers**', '', ...portrait.offers.map(h => `- ${hasLink(h)}${h.fullName ? ` · ${md(repoName(h.fullName))}` : ''} · ${tierText(h.evidence)}`), '');
  if (portrait.heading.length) out.push("**Where you're heading**", '', ...portrait.heading.map(n => `- ${quote(n.title)} (${needLink(n)}) · ${tierText(n.evidence)}`), '');
  if (portrait.mismatches.length) {
    out.push('**Worth a second look**', '', ...portrait.mismatches.map(m => m.type === 'promise'
      ? `- 📣 ${m.has.kind === 'offer' ? 'The Canopy map offers' : 'The README says'} ${quote(m.has.name)} (${hasLink({ ...m.has, name: 'source' })}), but no code in ${md(repoName(m.has.fullName))} clearly does it yet.`
      : `- 💤 ${hasLink(m.cap)} in ${md(repoName(m.cap.fullName))}: ${m.cap.symbolCount} functions/classes that no other file or test uses.`), '');
  }
  out.push(...ready.table);
  out.push('<sub>Read-only for now. If we read something wrong, the note link at the bottom helps the next reading.</sub>', '');
  return out;
}

function maybeLines(maybe, key, dropped, snapshot) {
  if (!maybe.length && !dropped) return [];
  const out = ['## 🌫️ Maybe', '', 'Weaker matches: one side is only described so far, not seen in used code. Worth a glance, not a plan.', ''];
  for (const p of maybe) {
    const mine = p.need.person === key, other = personInfo(mine ? p.has.person : p.need.person, snapshot);
    out.push(mine
      ? `- ${TIER_EMOJI[p.has.evidence?.tier] || '❔'} ${who(other)}: ${hasLink(p.has)} (${evidenceWords(p.has.evidence)}) ↔ your ${quote(p.need.title)} · match ${p.score.toFixed(2)}`
      : `- ${TIER_EMOJI[p.has.evidence?.tier] || '❔'} your ${hasLink(p.has)} (${evidenceWords(p.has.evidence)}) ↔ ${who(other)}'s ${quote(p.need.title)} (${needLink(p.need)}) · match ${p.score.toFixed(2)}`);
  }
  if (dropped) out.push(`${maybe.length ? '\n' : ''}🏷️ ${dropped} more match${dropped === 1 ? '' : 'es'} only touched names (tiny or unused code) and ${dropped === 1 ? 'was' : 'were'} left out.`);
  out.push('');
  return out;
}

export const newIssueUrl = (repo, title, body, max = 6000) => {
  if (!/^[\w.-]+\/[\w.-]+$/.test(String(repo || ''))) return null;
  const base = `https://github.com/${repo}/issues/new?title=${encodeURIComponent(title)}&body=`;
  let text = body, url = base + encodeURIComponent(text);
  while (url.length > max && text.length > 200) {
    text = `${text.slice(0, Math.floor(text.length * 0.8)).replace(/\s+\S*$/, '')}\n\n…`;
    url = base + encodeURIComponent(text);
  }
  return url;
};
const issuesJson = drafts => drafts.filter(d => newIssueUrl(d.repo, d.title, d.body))
  .map(d => ({ repo: d.repo, title: d.title, body: d.body, newIssueUrl: newIssueUrl(d.repo, d.title, d.body) }));

const needJson = need => ({ label: need.title, url: need.url, repo: need.fullName || null, source: need.source, kind: need.kind,
  evidenceText: evidenceWords(need.evidence) });
const offerJson = (has, owner) => ({ label: has.name, url: has.url, repo: has.fullName || null, tier: has.evidence?.tier || null,
  evidenceText: evidenceWords(has.evidence), lines: has.savings?.lines ?? null, functions: has.savings?.functions ?? null, tests: has.savings?.tests ?? null,
  license: has.license || null, licenseFlag: licenseFlag(has.license, owner) || null, savingsText: savingsText(has.savings) || null, kind: has.kind, onMap: has.onMap !== false });
const memberJson = p => ({ slug: p.id, name: p.name, canopyUrl: p.member ? p.url : null, wallet: p.wallet || null, ...(p.member ? {} : { githubUrl: p.url }) });

/** One pair as the UI reads it. `me` is the report's member; the pair goes either way (their code → my need, or mine → theirs). */
function pairJson(pair, { me, snapshot, rank, week, also = [] }) {
  const forMe = pair.need.person === me.key;
  const other = personInfo(forMe ? pair.has.person : pair.need.person, snapshot);
  const receiver = forMe ? me : other, donor = forMe ? other : me;
  const ctx = { me: receiver, other: donor, need: pair.need, has: pair.has, license: licenseNote(pair.has.license) };
  const where = pair.has.fullName ? ` in ${pair.has.fullName}` : '';
  const facts = [pair.coverage && ` It ${coverageText(pair.coverage)} of the need.`, savingsText(pair.has.savings) && ` Already written: ${savingsText(pair.has.savings).replace(/ already written$/, '').replace(/ · /g, ', ')}.`,
    licenseFlag(pair.has.license, donor.name) && ` ${licenseFlag(pair.has.license, donor.name)}.`].filter(Boolean).join('');
  const why = (forMe
    ? `Your ${NEED_LABEL[pair.need.kind] || 'plan'} "${pair.need.title}" is close in meaning (${pair.score.toFixed(2)}) to ${other.name}'s ${pair.has.name}${where}, which is ${evidenceWords(pair.has.evidence)}.`
    : `${other.name} is heading toward "${pair.need.title}", and your ${pair.has.name}${where} (${evidenceWords(pair.has.evidence)}) already does something close (${pair.score.toFixed(2)}).`) +
    (pair.qualifiedBy === 'part' ? ` Found through one part: "${pair.part}" (${pair.partScore.toFixed(2)}).` : '') + facts;
  return {
    id: `${week}:${me.id}:${pair.need.id}~${pair.has.id}`, rank, direction: forMe ? 'for-you' : 'from-you', withMember: memberJson(other),
    offer: offerJson(pair.has, donor.name), need: needJson(pair.need), match: pair.score, strength: pair.strength, coverage: pair.coverage || null,
    qualifiedBy: pair.qualifiedBy || 'whole', ...(pair.qualifiedBy === 'part' ? { part: { text: pair.part, match: pair.partScore } } : {}),
    why, suggestedIssues: issuesJson(issueDrafts(ctx)), agentBrief: agentBrief(ctx),
    ...(also.length ? { also: also.map(p => ({ direction: p.need.person === me.key ? 'for-you' : 'from-you', offer: offerJson(p.has, personInfo(p.has.person, snapshot).name),
      need: needJson(p.need), match: p.score, strength: p.strength, coverage: p.coverage || null })) } : {}),
  };
}

// 🔔 Fresh code: drafts, brief and the one-line phrasing.
function freshDraft({ f, receiver, donor }) {
  const { item, need } = f, pr = item.pr, flag = licenseFlag(item.license, donor.name);
  const body = [
    `Canopy fresh-code suggestion. ${f.sameMember ? 'Your own' : `${donor.name}'s`} ${pr.repo} just merged #${pr.number} "${pr.title}" (${pr.url}) on ${pr.mergedAt.slice(0, 10)}, which may help with: ${need.title} (${need.url}).`, '',
    `Changed code: ${item.caps.map(c => `${c.name} (${c.url})`).slice(0, 6).join(', ')}.`, '',
    f.sameMember ? 'Same owner, so reuse is yours to decide; a shared module may beat a copy.' : `License: ${item.license || 'none'}. ${flag ? `${flag}.` : licenseNote(item.license).asks}`, '',
    'Reuse decision (fill in): donor file/symbol/commit · reuse / adapt / extract / build new · incompatibilities (runtime, auth, storage, chain, license).', '',
    `- [ ] Acceptance test: ${need.title}, working in ${need.fullName}.`,
  ].join('\n');
  return { repo: need.fullName, title: `Reuse ${pr.repo}#${pr.number} for: ${need.title}`.slice(0, 120), body };
}
function freshBrief({ f, receiver, donor }) {
  const { item, need } = f, pr = item.pr;
  return [
    `You are helping ${receiver.name} check whether freshly merged code helps an open need. It is a suggestion: check the fit honestly and ask before changing anything.`, '',
    `Goal: ${need.title} in ${need.fullName} (${need.url}).`,
    `Fresh code: ${pr.repo} PR #${pr.number} "${pr.title}" by ${pr.author}, merged ${pr.mergedAt.slice(0, 10)}: ${pr.url} (see its Files tab). ${f.sameMember ? 'Same owner.' : `Owner: ${donor.name}. License: ${item.license || 'none'}. ${licenseFlag(item.license, donor.name) || licenseNote(item.license).asks}`}`,
    `Changed capabilities:\n${item.caps.slice(0, 6).map(c => `  - ${c.name}: ${c.url}`).join('\n')}`, '',
    'Steps:',
    '1. Read the PR diff and the receiving repo. Say plainly if it does not fit.',
    '2. Decide: reuse as-is, adapt, extract into a shared module, or build new. Note runtime, auth, storage, chain (Base only) and license differences.',
    `3. If it fits, draft a small change in ${need.fullName} only${f.sameMember ? '' : `, with credit as the license asks; never push to ${donor.name}'s repositories`}.`,
    `4. Prove it with one acceptance test: ${need.title}.`, '',
    'Report back: the reuse decision (donor file/symbol/commit, choice, incompatibilities, test result).',
  ].join('\n');
}
function freshJson(f, { snapshot, week, me }) {
  const donor = personInfo(f.item.person, snapshot), receiver = me, pr = f.item.pr;
  const why = f.sameMember
    ? `Your own ${repoName(pr.repo)} just merged code that may help ${repoName(f.need.fullName)}${f.need.kind === 'issue' ? ` #${f.need.url.split('/').pop()}` : ''} (match ${f.score.toFixed(2)}).`
    : `${donor.name}'s ${repoName(pr.repo)} just merged code that may help your ${repoName(f.need.fullName)}${f.need.kind === 'issue' ? ` #${f.need.url.split('/').pop()}` : ''} (match ${f.score.toFixed(2)}).`;
  const ctx = { f, receiver, donor };
  return {
    id: `${week}:${me.id}:${f.item.id}~${f.need.id}`, pr: { repo: pr.repo, number: pr.number, title: pr.title, url: pr.url, mergedAt: pr.mergedAt, author: pr.author },
    need: needJson(f.need), sameMember: f.sameMember, withMember: memberJson(donor), match: f.score, strength: f.strength, why,
    changed: f.item.caps.slice(0, 8).map(c => ({ label: c.name, url: c.url, tier: c.tier })), license: f.item.license || null,
    licenseFlag: f.sameMember ? null : licenseFlag(f.item.license, donor.name) || null,
    suggestedIssues: issuesJson([freshDraft(ctx)]), agentBrief: freshBrief(ctx),
  };
}

function freshLines(items, snapshot) {
  if (!items.length) return [];
  const out = ['## 🔔 Fresh code', '', 'Merged in the last 7 days elsewhere on the map and close to one of your open needs. Fresh code is the easiest to reuse while its author remembers it.', ''];
  items.forEach((f, i) => {
    const pr = f.item.pr, donor = personInfo(f.item.person, snapshot), needRef = `[${md(f.need.source)}](${f.need.url})`;
    const prRef = `**[${md(repoName(pr.repo))} #${pr.number}](${pr.url})** ${quote(pr.title)}`;
    out.push(f.sameMember
      ? `${i + 1}. 🔔 Your own ${prRef} just merged code that may help ${needRef} ${quote(f.need.title)} · match ${f.score.toFixed(2)}`
      : `${i + 1}. 🔔 ${who(donor)}'s ${prRef} just merged code that may help your ${needRef} ${quote(f.need.title)} · match ${f.score.toFixed(2)}`);
    const flag = f.sameMember ? '' : licenseFlag(f.item.license, donor.name);
    out.push(`   <sub>changed: ${f.item.caps.slice(0, 4).map(c => `[${md(c.name)}](${c.url})`).join(', ')} · merged ${pr.mergedAt.slice(0, 10)} by ${md(pr.author)}${flag ? ` · ${flag}` : ''}</sub>`);
  });
  out.push('');
  return out;
}

const STATE = { suggested: '💡 suggested', connected: '🤝 connected', bonded: '🔗 bonded' };
const STRENGTH = { strong: '💪', medium: '🧩', faint: '🌫️' };
/** ✨ Connections, short and top-down: each pair with its state, then its first few threads; bring-to-map and wanted after. */
export function connectionLines(slug, { connections = [], self = [], bringToMap = [], wanted = [] }) {
  const mine = connections.filter(c => c.a.slug === slug || c.b.slug === slug), selfMine = self.find(x => x.slug === slug)?.strands || [];
  if (!mine.length && !selfMine.length && !bringToMap.length && !wanted.length) return [];
  const out = ['## ✨ Connections', '', 'Threads between you and other members this week: 💪 introduction · 🧩 partial or fresh code · 🌫️ maybe. State comes from public GitHub traffic between you: 💡 suggested · 🤝 connected · 🔗 bonded.', ''];
  const link = step => step.url ? `[${md(step.title)}](${step.url})` : md(step.title);
  const thread = s => `  - ${STRENGTH[s.strength] || '·'} ${s.kind} · ${md(s.brief)} → ${link(s.nextStep)}`;
  for (const c of mine) {
    const other = c.a.slug === slug ? c.b : c.a, evidence = c.state !== 'suggested' && c.stateEvidence[0];
    out.push(`- ${STATE[c.state]} **${md(other.name)}** · ${plural(c.count, 'thread')}${evidence ? ` · e.g. [${md(evidence.title)}](${evidence.url})` : ''}`, `  ${md(c.summary)}`);
    out.push(...c.strands.slice(0, 3).map(thread));
    if (c.strands.length > 3) out.push(`  - …and ${c.strands.length - 3} more on the map`);
  }
  if (selfMine.length) out.push(`- 🪞 **Between your own repos** · ${plural(selfMine.length, 'thread')}`, ...selfMine.slice(0, 3).map(thread));
  const nameOf = s => s === slug ? 'your other repos' : connections.flatMap(c => [c.a, c.b]).find(p => p.slug === s)?.name || s;
  if (bringToMap.length) out.push('', `📦 **Bring to the map** · ${bringToMap.map(b => `[${md(repoName(b.repo))}](${b.url}) (${plural(b.strands, 'thread')}, for ${b.helps.map(nameOf).map(md).join(', ')})`).join(' · ')}. Code there matches open needs; [add the repo to your Canopy record](${bringToMap[0].nextStep.url}) so others can find it.`);
  if (wanted.length) out.push('', `🙋 **Wanted** · your open needs no public code matched yet. Someone may have private code: ${wanted.slice(0, 3).map(w => `[${md(repoName(w.repo))} #${w.issue.number}](${w.issue.url}) ${quote(w.issue.title)}`).join(' · ')}`);
  out.push('');
  return out;
}

/**
 * Builds one member's report: { markdown, json, count, maybe, fresh }.
 * `found` is findIntroductions() output; `has`/`needs` are everything read this week; `fresh` is matchFresh() output for everyone.
 */
export function memberReport({ member, week, found, has = [], needs = [], snapshot, repoBy = () => null, stats = {}, options = {}, fresh = [], generatedAt = null, connections = null }) {
  const me = personInfo(member.key, snapshot);
  const runtimeOf = repo => {
    const counts = (repoBy(repo)?.caps || []).reduce((m, c) => m.set(c.runtime, (m.get(c.runtime) || 0) + 1), new Map());
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || '';
  };
  const mine = forPerson(found.introductions, member.key, options).map(intro => ({ ...intro, otherInfo: personInfo(intro.other, snapshot), meInfo: me }));
  const maybe = maybeFor(found.maybe || [], member.key, mine, options);
  const freshMine = fresh.filter(f => f.need.person === member.key).slice(0, options.freshPerMember ?? 3);
  // The mirror and readiness stay about the member's repos on the map; repos found off the map are listed on their own.
  const onMap = x => x.onMap !== false;
  const rows = (snapshot.repos || []).filter(r => r.person?.key === member.key && onMap(r)).map(readiness);
  const portrait = selfPortrait({ key: member.key, has: has.filter(onMap), needs: needs.filter(onMap), promises: found.promises.filter(p => onMap(p.has)), repoBy });
  const read = `${stats.repos ?? snapshot.repos.length} public repos on the Canopy map${stats.offMap ? ` and ${stats.offMap} members' repos not on it yet` : ''}`;
  const out = [`# 🤝 Your Canopy introductions · ${week}`, '', ...portraitLines(portrait, rows), '---', ''];
  const freshNote = freshMine.length ? ` and ${plural(freshMine.length, 'fresh-code note')} 🔔` : '';
  if (!mine.length) {
    out.push(`🌿 **No introductions for ${md(me.name)} this week**${freshNote}. The reader looked through ${read} and found no close match backed by used or tested code.`, '');
  } else {
    out.push(`🌱 **${mine.length} introduction${mine.length === 1 ? '' : 's'} for ${md(me.name)} this week**${freshNote}, from ${read}. Suggestions only: keep what helps, ignore the rest.`, '');
    out.push(...mine.map(oneLine), '');
  }
  if (freshMine.length) out.push('---', '', ...freshLines(freshMine, snapshot));
  const slug = me.id, conn = connections ? connectionLines(slug, connections) : [];
  if (conn.length) out.push('---', '', ...conn);
  if (mine.length) {
    out.push('---', '', '## Why these fit', '');
    mine.forEach((intro, i) => out.push(...section(intro, i, runtimeOf)));
  }
  if (mine.length || freshMine.length) {
    out.push('---', '', '## 🔍 Go deeper', '');
    mine.forEach((intro, i) => {
      const lead = intro.forMe[0] || intro.forThem[0];
      const ctx = intro.forMe[0] ? { me, other: intro.otherInfo } : { me: intro.otherInfo, other: me };
      Object.assign(ctx, { need: lead.need, has: lead.has, license: licenseNote(lead.has.license) });
      out.push(`<details><summary>${i + 1}. ${md(intro.otherInfo.name)} · suggested issues and agent brief</summary>`, '');
      for (const d of issueDrafts(ctx)) {
        const url = newIssueUrl(d.repo, d.title, d.body);
        out.push(`**📝 Issue draft for ${md(d.repo)}**${url ? ` · [open it prefilled](${url})` : ''}`, '', `Title: ${md(d.title)}`, '', fence(d.body), '');
      }
      out.push('**🤖 Brief for your own AI agent** (copy as is)', '', fence(agentBrief(ctx)), '', '</details>', '');
    });
    freshMine.forEach((f, i) => {
      const ctx = { f, receiver: me, donor: personInfo(f.item.person, snapshot) }, d = freshDraft(ctx), url = newIssueUrl(d.repo, d.title, d.body);
      out.push(`<details><summary>🔔 ${i + 1}. ${md(repoName(f.item.pr.repo))} #${f.item.pr.number} · suggested issue and agent brief</summary>`, '',
        `**📝 Issue draft for ${md(d.repo)}**${url ? ` · [open it prefilled](${url})` : ''}`, '', `Title: ${md(d.title)}`, '', fence(d.body), '',
        '**🤖 Brief for your own AI agent** (copy as is)', '', fence(freshBrief(ctx)), '', '</details>', '');
    });
  }
  if (!mine.length) out.push('Introductions start from where you are heading: open issues, a README roadmap and needs on the Canopy map all help the next reading.', '');
  const maybeBlock = maybeLines(maybe, member.key, found.dropped?.[member.key] || 0, snapshot);
  if (maybeBlock.length) out.push('---', '', ...maybeBlock);
  out.push('---', '',
    `<sub>🙅 Not useful? Ignore it; nothing happens unless you act. A one-line [note](${CANOPY_REPO}/issues/new?title=${encodeURIComponent(`Introductions ${week}: feedback from ${me.name}`)}) about a wrong pairing or a wrong reading helps the next one.<br>` +
    `📖 How this was made: the Agency read each repo's latest commit (functions, classes, comments, imports, and which files and tests mention them), grouped files into capabilities and compared them by meaning with a small local model (${stats.model || 'local embeddings'}). Strength is meaning × the weaker side's evidence. Needs are split into parts (checklists, acceptance criteria, sections) to show how much an offer covers. No code was run and nothing was sent to an AI service. This report is public.</sub>`, '');

  const memberSlug = member.id;
  const scores = rows.map(r => r.score);
  const json = {
    week, generatedAt, member: { slug: memberSlug, name: member.name, wallet: member.wallet, canopyUrl: profileUrl(member.wallet) },
    headline: { introductions: mine.length, fresh: freshMine.length, maybe: maybe.length, reposRead: rows.length,
      readinessScore: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length * 10) / 10 : null, readinessMax: READINESS_MAX },
    mirror: {
      repos: rows.length,
      counts: { tested: portrait.tiers.tested, used: portrait.tiers.used, documented: portrait.tiers.documented, nameOnly: portrait.tiers['name-only'], needs: portrait.needs },
      offers: portrait.offers.map(h => ({ label: h.name, url: h.url, repo: h.fullName || null, tier: h.evidence?.tier || null, evidenceText: evidenceWords(h.evidence) })),
      heading: portrait.heading.map(n => ({ label: n.title, url: n.url, source: n.source })),
      mismatches: portrait.mismatches.map(m => m.type === 'promise'
        ? { label: m.has.name, url: m.has.url, repo: m.has.fullName || null, text: `${m.has.kind === 'offer' ? 'The Canopy map offers' : 'The README says'} "${m.has.name}", but no code in ${repoName(m.has.fullName)} clearly does it yet.` }
        : { label: m.cap.name, url: m.cap.url, repo: m.cap.fullName, text: `${m.cap.symbolCount} functions/classes that no other file or test uses.` }),
      readiness: rows,
    },
    introductions: mine.map((intro, i) => {
      const lead = intro.forMe[0] || intro.forThem[0];
      return pairJson(lead, { me, snapshot, rank: i + 1, week, also: [...intro.forMe, ...intro.forThem].filter(p => p !== lead) });
    }),
    maybe: maybe.map((pair, i) => pairJson(pair, { me, snapshot, rank: i + 1, week })),
    fresh: freshMine.map(f => freshJson(f, { snapshot, week, me })),
    ...(connections ? {
      connections: (connections.connections || []).filter(c => c.a.slug === slug || c.b.slug === slug).map(c => ({ id: c.id, with: c.a.slug === slug ? c.b : c.a,
        state: c.state, count: c.count, score: c.score, summary: c.summary })),
      offMap: connections.offMap || [], bringToMap: connections.bringToMap || [], wanted: connections.wanted || [],
    } : {}),
  };
  // Which intro id each pair got in this file (pairs under "also" share their lead's id), so map strands can point at it.
  const ids = [];
  json.introductions.forEach((intro, i) => [...mine[i].forMe, ...mine[i].forThem].forEach(p => ids.push({ key: `${p.need.id}~${p.has.id}`, id: intro.id, forMe: p.need.person === member.key })));
  maybe.forEach((p, i) => ids.push({ key: `${p.need.id}~${p.has.id}`, id: json.maybe[i].id, forMe: p.need.person === member.key }));
  freshMine.forEach((f, i) => ids.push({ key: `${f.item.id}~${f.need.id}`, id: json.fresh[i].id, forMe: true }));
  return { markdown: out.join('\n'), json, count: mine.length, maybe: maybe.length, fresh: freshMine.length, ids };
}

/** data/introductions.json: the week index the For You card reads. Merging the weekly PR publishes it. */
export function indexJson({ week, generatedAt, members, stats = {}, published = false, connections = null }) {
  return {
    version: 3, week, generatedAt, published,
    reader: { repos: stats.repos ?? 0, skipped: (stats.skipped || []).length, symbols: stats.symbols ?? 0, capabilities: stats.capabilities ?? 0,
      tiers: stats.tiers || {}, has: stats.has ?? 0, needs: stats.needs ?? 0, parts: stats.parts ?? 0, issuesUnread: stats.issuesUnread ?? 0, model: stats.model || '', minScore: stats.minScore ?? null,
      thresholds: stats.thresholds || {}, fresh: stats.fresh ?? 0, mergedPulls: stats.mergedPulls ?? 0, unlicensed: stats.unlicensed ?? 0,
      offMap: stats.offMap ?? 0, github: stats.github || null, connections: stats.connections || null },
    // Every member on the map, even with nothing this week; `detail` is the per-member JSON the UI renders.
    members: members.map(({ id, name, wallet, report, detail = null, count, maybe = 0, fresh = 0, github = [], offMap = 0 }) => ({ slug: id, id, name, wallet, count, maybe, fresh, detail, report, github, offMap })),
    connections,
  };
}
