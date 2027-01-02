// 📝 One short, top-down report per member: headline → one line per introduction → a short section each →
// "Go deeper" (issue drafts for both repos and a copy-ready agent brief). Suggestions, never instructions.
import { forPerson, maybeFor } from './match.mjs';
import { HAS_TIERS, HEADLINE_TIERS, NEED_TIERS, evidenceWords } from './evidence.mjs';
import { profileUrl } from './intent.mjs';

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
    return { key, name: [...new Set(members.map(m => m.name))].join(' / '), member: true, url: profileUrl(main.wallet), id: main.id };
  }
  const owner = Object.entries(snapshot.owners || {}).find(([, p]) => p.key === key);
  const login = owner?.[0] || String(key).replace(/^github:/, '');
  return { key, name: owner?.[1]?.name || login, member: false, url: `https://github.com/${login}`, id: `github-${login}` };
}

const who = p => `[${md(p.name)}](${p.url})${p.member ? '' : ' (not on the Canopy yet)'}`;
const needLink = need => `[${md(need.source)}](${need.url})`;
const hasLink = has => `[${md(has.name)}](${has.url})`;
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

function oneLine(intro, i) {
  const other = intro.otherInfo, mine = intro.forMe[0], theirs = intro.forThem[0];
  const gift = mine && theirs ? ' · 🔁 return gift' : '';
  if (mine) return `${i + 1}. ${KIND_EMOJI[mine.has.kind] || '🤝'} ${who(other)} has **${hasLink(mine.has)}** (${tierText(mine.has.evidence)}) → fits your ${quote(mine.need.title)} (${needLink(mine.need)})${gift}`;
  return `${i + 1}. 🎁 ${who(other)} is heading toward ${quote(theirs.need.title)} (${needLink(theirs.need)}) → your **${hasLink(theirs.has)}** (${tierText(theirs.has.evidence)}) fits`;
}

function section(intro, i, runtimeOf) {
  const other = intro.otherInfo, forMe = !!intro.forMe[0];
  const lead = intro.forMe[0] || intro.forThem[0], { need, has } = lead, license = licenseNote(has.license);
  const where = has.fullName ? ` in ${repoLink(has.fullName)}` : '';
  const lines = [`### ${i + 1}. ${KIND_EMOJI[has.kind] || '🤝'} ${md(other.name)} · ${md(has.name)}`, ''];
  lines.push(forMe
    ? `**Why you two** · Your ${NEED_LABEL[need.kind] || 'plan'} ${quote(need.title)} (${needLink(need)}) is close in meaning to ${md(other.name)}'s ${md(has.name)}${where} (match ${lead.score.toFixed(2)}).`
    : `**Why you two** · ${md(other.name)} is heading toward ${quote(need.title)} (${needLink(need)}), and your ${md(has.name)}${where} already does something close (match ${lead.score.toFixed(2)}).`);
  lines.push('', `**Evidence** · theirs: ${forMe ? tierText(has.evidence) : tierText(need.evidence)} · yours: ${forMe ? tierText(need.evidence) : tierText(has.evidence)} · strength ${lead.strength.toFixed(2)} (meaning × the weaker evidence)`);
  if (has.upstream) lines.push('', `↪️ ${repoLink(has.fullName)} is a fork of ${repoLink(has.upstream)}, so credit may belong upstream too.`);
  lines.push('', '**What exists**', '', ...whatExists(has), '');
  lines.push(`**What it could change** · ${runtimeFit(has, runtimeOf(forMe ? need.repo : has.repo))}`, '');
  lines.push(`**License** · ${license.badge} ${license.asks}`, '');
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

function portraitLines(portrait) {
  const out = ['## 🪞 Your repos, as we read them', ''];
  if (!portrait.capabilities) out.push('No public code of yours is on the Canopy map yet, so this reading starts from what you wrote on the Canopy.', '');
  else {
    const t = portrait.tiers;
    out.push(`📚 ${portrait.repos} repo${portrait.repos === 1 ? '' : 's'} read: ${portrait.capabilities} capabilities (🧪 ${t.tested} tested · 🔗 ${t.used} used · 📄 ${t.documented} documented · 🏷️ ${t['name-only']} names only) and ${portrait.needs} needs.`, '');
  }
  if (portrait.offers.length) out.push('**Strongest offers**', '', ...portrait.offers.map(h => `- ${hasLink(h)}${h.fullName ? ` · ${md(repoName(h.fullName))}` : ''} · ${tierText(h.evidence)}`), '');
  if (portrait.heading.length) out.push("**Where you're heading**", '', ...portrait.heading.map(n => `- ${quote(n.title)} (${needLink(n)}) · ${tierText(n.evidence)}`), '');
  if (portrait.mismatches.length) {
    out.push('**Worth a second look**', '', ...portrait.mismatches.map(m => m.type === 'promise'
      ? `- 📣 ${m.has.kind === 'offer' ? 'The Canopy map offers' : 'The README says'} ${quote(m.has.name)} (${hasLink({ ...m.has, name: 'source' })}), but no code in ${md(repoName(m.has.fullName))} clearly does it yet.`
      : `- 💤 ${hasLink(m.cap)} in ${md(repoName(m.cap.fullName))}: ${m.cap.symbolCount} functions/classes that no other file or test uses.`), '');
  }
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

/**
 * Builds one member's markdown report: { markdown, count, maybe }.
 * `found` is findIntroductions() output; `has`/`needs` are everything read this week.
 */
export function memberReport({ member, week, found, has = [], needs = [], snapshot, repoBy = () => null, stats = {}, options = {} }) {
  const me = personInfo(member.key, snapshot);
  const runtimeOf = repo => {
    const counts = (repoBy(repo)?.caps || []).reduce((m, c) => m.set(c.runtime, (m.get(c.runtime) || 0) + 1), new Map());
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || '';
  };
  const mine = forPerson(found.introductions, member.key, options).map(intro => ({ ...intro, otherInfo: personInfo(intro.other, snapshot) }));
  const maybe = maybeFor(found.maybe || [], member.key, mine, options);
  const read = `${stats.repos ?? snapshot.repos.length} public repos on the Canopy map`;
  const out = [`# 🤝 Your Canopy introductions · ${week}`, '', ...portraitLines(selfPortrait({ key: member.key, has, needs, promises: found.promises, repoBy })), '---', ''];
  if (!mine.length) {
    out.push(`🌿 **No introductions for ${md(me.name)} this week.** The reader looked through ${read} and found no close match backed by used or tested code.`, '');
  } else {
    out.push(`🌱 **${mine.length} introduction${mine.length === 1 ? '' : 's'} for ${md(me.name)} this week**, from ${read}. Suggestions only: keep what helps, ignore the rest.`, '');
    out.push(...mine.map(oneLine), '');
  }
  if (mine.length) {
    out.push('---', '', '## Why these fit', '');
    mine.forEach((intro, i) => out.push(...section(intro, i, runtimeOf)));
    out.push('---', '', '## 🔍 Go deeper', '');
    mine.forEach((intro, i) => {
      const lead = intro.forMe[0] || intro.forThem[0];
      const ctx = intro.forMe[0] ? { me, other: intro.otherInfo } : { me: intro.otherInfo, other: me };
      Object.assign(ctx, { need: lead.need, has: lead.has, license: licenseNote(lead.has.license) });
      out.push(`<details><summary>${i + 1}. ${md(intro.otherInfo.name)} · suggested issues and agent brief</summary>`, '');
      for (const d of issueDrafts(ctx)) out.push(`**📝 Issue draft for ${md(d.repo)}**`, '', `Title: ${md(d.title)}`, '', fence(d.body), '');
      out.push('**🤖 Brief for your own AI agent** (copy as is)', '', fence(agentBrief(ctx)), '', '</details>', '');
    });
  } else {
    out.push('Introductions start from where you are heading: open issues, a README roadmap and needs on the Canopy map all help the next reading.', '');
  }
  const maybeBlock = maybeLines(maybe, member.key, found.dropped?.[member.key] || 0, snapshot);
  if (maybeBlock.length) out.push('---', '', ...maybeBlock);
  out.push('---', '',
    `<sub>🙅 Not useful? Ignore it; nothing happens unless you act. A one-line [note](${CANOPY_REPO}/issues/new?title=${encodeURIComponent(`Introductions ${week}: feedback from ${me.name}`)}) about a wrong pairing or a wrong reading helps the next one.<br>` +
    `📖 How this was made: the Agency read each repo's latest commit (functions, classes, comments, imports, and which files and tests mention them), grouped files into capabilities and compared them by meaning with a small local model (${stats.model || 'local embeddings'}). Strength is meaning × the weaker side's evidence. No code was run and nothing was sent to an AI service. This report is public.</sub>`, '');
  return { markdown: out.join('\n'), count: mine.length, maybe: maybe.length };
}

/** data/introductions.json: the week index the For You card reads. Merging the weekly PR publishes it. */
export function indexJson({ week, generatedAt, members, stats = {}, published = false }) {
  return {
    version: 1, week, generatedAt, published,
    reader: { repos: stats.repos ?? 0, skipped: (stats.skipped || []).length, symbols: stats.symbols ?? 0, capabilities: stats.capabilities ?? 0,
      tiers: stats.tiers || {}, has: stats.has ?? 0, needs: stats.needs ?? 0, issuesUnread: stats.issuesUnread ?? 0, model: stats.model || '', minScore: stats.minScore ?? null },
    members: members.map(({ id, name, wallet, report, count, maybe = 0 }) => ({ id, name, wallet, report, count, maybe })),
  };
}
