import test from 'node:test';
import assert from 'node:assert/strict';
import { capabilities } from '../tools/introductions/capabilities.mjs';
import { codeEvidence, headline, strength } from '../tools/introductions/evidence.mjs';
import { freshItems, matchFresh, mergedPulls } from '../tools/introductions/fresh.mjs';
import { needParts } from '../tools/introductions/intent.mjs';
import { findIntroductions } from '../tools/introductions/match.mjs';
import { readiness } from '../tools/introductions/readiness.mjs';
import { indexJson, memberReport } from '../tools/introductions/report.mjs';
import { readFileSync } from 'node:fs';
import { introductionLines, introductionsItem, mountIntroductions } from '../scripts/introductions-for-you.mjs';
import { findMember, introductionsBodyHtml, readHidden, writeHidden } from '../scripts/introductions-panel.mjs';

const steward = '0x807061df657a7697c04045da7d16d941861caabc', bert = '0x' + 'be'.repeat(20), coi = '0x' + 'c0'.repeat(20), gus = '0x' + '90'.repeat(20);
const unit = v => { const n = Math.hypot(...v); return v.map(x => x / n); };
// Fake embedder: every fixture text carries its own vector, so similarities are exact and no model is loaded.
const VECTORS = new Map();
const text = (label, vector) => { VECTORS.set(label, unit(vector)); return label; };
const embed = async texts => texts.map(t => VECTORS.get(t));
const need = (id, person, vector, tier = 'issue-reported') => ({ id, person, kind: 'issue', title: `Need ${id}`, source: `repo #${id}`,
  url: `https://github.com/x/${id}`, text: text(`need ${id}`, vector), evidence: { tier } });
const has = (id, person, vector, evidence, extra = {}) => ({ id, person, kind: 'code', repo: `${person}/${id}`, fullName: `${id}/${id}`, sha: 'a'.repeat(40),
  license: 'MIT', name: `${id} code`, url: `https://github.com/${id}`, symbols: [], files: [`${id}.js`], runtime: 'js', text: text(`has ${id}`, vector),
  evidence, ...extra });
const tier = (t, facts = {}) => ({ tier: t, testedIn: 0, usedBy: 0, ...facts });

test('evidence tiers: stubs are names only, tests beat use, and strength is similarity × the weaker side', () => {
  assert.equal(codeEvidence({ testedIn: 3, usedBy: 2, stub: true }).tier, 'name-only', 'a tested stub is still only a name');
  assert.equal(codeEvidence({ testedIn: 1, usedBy: 5 }).tier, 'tested');
  assert.equal(codeEvidence({ usedBy: 1 }).tier, 'used');
  assert.equal(codeEvidence({ front: true }).tier, 'used');
  assert.equal(codeEvidence({ documented: true }).tier, 'documented');
  assert.equal(codeEvidence({}).tier, 'name-only');
  assert.equal(strength(0.8, { evidence: tier('used') }, { evidence: { tier: 'documented' } }), 0.64, 'the documented need is the weaker side');
  assert.equal(strength(0.8, { evidence: tier('documented') }, { evidence: { tier: 'issue-reported' } }), 0.48);
  assert.deepEqual(['tested', 'used', 'code-observed', 'documented', 'name-only'].map(t => headline({ evidence: { tier: t } })),
    [true, true, false, false, false]);

  const readings = [
    { path: 'src/wallet-connect.js', runtime: 'js', imports: [], exports: ['connectWallet'], doc: '', source: 'export function connectWallet() {}',
      symbols: [{ name: 'connectWallet', kind: 'function', line: 1, span: 30, doc: '' }, { name: 'walletStatus', kind: 'function', line: 40, span: 9, doc: '' }] },
    { path: 'src/app.js', runtime: 'js', imports: [], exports: [], doc: '', source: 'startApp(); connectWallet();',
      symbols: [{ name: 'startApp', kind: 'function', line: 1, span: 40, doc: '' }, { name: 'drawScreen', kind: 'function', line: 50, span: 20, doc: '' }] },
    { path: 'src/name-registry.js', runtime: 'js', imports: [], exports: ['registerName'], doc: '', source: '',
      symbols: [{ name: 'registerName', kind: 'function', line: 1, span: 2, doc: '' }, { name: 'releaseName', kind: 'function', line: 4, span: 2, doc: '' }] },
  ];
  const refs = { tests: [{ path: 'test/app.test.js', text: 'startApp(); registerName();' }], others: [] };
  const caps = capabilities({ repo: 'me/app', fullName: 'me/app', sha: 'b'.repeat(40), license: 'MIT', person: steward, readme: '' }, readings, refs);
  const tiers = Object.fromEntries(caps.map(c => [c.entry, c.evidence.tier]));
  assert.deepEqual(tiers, { 'src/app.js': 'tested', 'src/name-registry.js': 'name-only', 'src/wallet-connect.js': 'used' },
    'tested by a test file, used by another file, and a tested but tiny stub stays names only');
  assert.deepEqual(caps.find(c => c.entry === 'src/app.js').savings, { lines: 1, functions: 2, tests: 1 }, 'savings come from the offer’s own files and tests');
});

test('need parts: open checklist items and acceptance bullets, boilerplate ignored, sentences as a fallback', () => {
  const body = ['<!-- template -->', '## Summary', 'Baskets should share royalties.', '', '## Acceptance criteria',
    '- Split resale royalties between every creator in the basket', '- [x] Deploy the basket contract on Base',
    '- [ ] Pay out every share in one transaction from the ledger', '- [ ] Add tests', '', '## Screenshots', '- the old flow, for reference only',
    '', 'Related: #12'].join('\n');
  assert.deepEqual(needParts(body, 'Royalties'), { parts: [{ text: 'Split resale royalties between every creator in the basket' },
    { text: 'Pay out every share in one transaction from the ledger' }], done: 1, found: 2 });
  assert.deepEqual(needParts('The directory should resolve names. It must also cache results for a day. Thanks!').parts.map(p => p.text),
    ['The directory should resolve names.', 'It must also cache results for a day.']);
});

test('introductions: never the same person or a page about them, and name-only code never reaches the headline', async () => {
  const needs = [need('ens', steward, [1, 0, 0]), need('royalties', bert, [0, 1, 0]), need('docs', steward, [0, 0, 1], 'roadmap')];
  const offers = [
    has('names', bert, [0.8, 0.6, 0], tier('used', { usedBy: 4 })),
    has('stub', coi, [0.9, 0.4359, 0], tier('name-only')), // closer in meaning but only names
    has('mine', steward, [1, 0, 0], tier('tested', { testedIn: 2 })), // the steward's own code
    has('about', gus, [0.99, 0.14, 0], tier('tested', { testedIn: 1 }), { aboutSteward: true }), // a page someone wrote about the steward
    has('notes', gus, [0.1, 0, 0.995], { tier: 'documented', source: 'readme' }),
    has('split', steward, [0, 0.8, 0.6], tier('tested', { testedIn: 3 })),
  ];
  const found = await findIntroductions({ needs, has: offers, embed, options: { minScore: 0.7 }, isAbout: (item, person) => item.aboutSteward && person === steward });
  for (const pair of found.pairs) assert.notEqual(pair.need.person, pair.has.person);
  assert.ok(!found.pairs.some(p => p.has.id === 'about'));
  assert.deepEqual(found.introductions.map(i => i.people), [[bert, steward].sort()]);
  const intro = found.introductions[0];
  assert.equal(intro.twoWay, true, 'the steward’s split code fits bert’s need: a return gift');
  assert.deepEqual([intro.receives[steward][0].has.id, intro.receives[bert][0].has.id], ['names', 'split']);
  assert.equal(intro.receives[steward][0].strength, 0.72, 'used code weighs 0.9');
  assert.deepEqual(found.maybe.map(p => p.has.id), ['notes'], 'documented code is only a maybe');
  assert.deepEqual(found.dropped, { [steward]: 1, [coi]: 1 }, 'name-only matches are dropped and counted');

  const snapshot = { repos: [], owners: {}, members: [{ key: steward, wallet: steward, id: 'thejollylama', name: 'TheJollyLaMa' },
    { key: bert, wallet: bert, id: 'bertux', name: 'bertux' }, { key: gus, wallet: gus, id: 'gus', name: 'Gus' }] };
  const { markdown, count, maybe } = memberReport({ member: snapshot.members[0], week: '2026-W53', found, has: offers, needs, snapshot, stats: { repos: 4 } });
  assert.deepEqual([count, maybe], [1, 1]);
  const at = marker => { const i = markdown.indexOf(marker); assert.ok(i >= 0, `report has ${marker}`); return i; };
  const order = ['## 🪞 Your repos, as we read them', '**1 introduction for TheJollyLaMa this week**', '\n1. 🧩', '## Why these fit', '## 🔍 Go deeper', '## 🌫️ Maybe', '🙅 Not useful?'].map(at);
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'top-down: reading, headline, one-liners, why, go deeper, maybe, how to dismiss');
  assert.match(markdown.slice(order[2], order[3]), /used by 4 other files/, 'the evidence tier is shown in plain words');
  assert.doesNotMatch(markdown, /stub code/, 'name-only code is not introduced');
});

test('For You: every listed member gets a card that opens the panel in the app; live needs a published week, beta does not', () => {
  const index = { week: '2026-W53', published: true, reader: { repos: 55 }, members: [
    { id: 'thejollylama', wallet: steward, count: 2, fresh: 1 }, { slug: 'gus', wallet: gus, count: 0 }] };
  const item = introductionsItem(index, steward.toUpperCase().replace('0X', '0x'));
  assert.equal(item.key, 'introductions:2026-W53:2:1');
  assert.match(item.html, /🤝 2 introductions/);
  assert.match(item.html, /🔔 1 fresh code/);
  assert.match(item.html, /<button type="button" class="intro-open" data-introductions-open data-member="thejollylama">/);
  assert.doesNotMatch(item.html, /href=|target="_blank"/, 'one press opens the panel, not a GitHub tab');
  assert.match(item.html, /data-cc-tip=/);
  const quiet = introductionsItem(index, gus);
  assert.match(quiet.html, /🪞 See how the Agency reads your repos/, 'a member with 0 introductions still gets a card');
  assert.match(quiet.html, /🤝 0 introductions/);
  assert.equal(introductionsItem(index, bert), null, 'not on the map, no card');
  const unpublished = { ...index, published: false };
  assert.equal(introductionsItem(unpublished, steward), null, 'live: not before the steward merges the week');
  assert.match(introductionsItem(unpublished, steward, { beta: true }).html, /🧪 not published/, 'beta testers see unpublished weeks');
});

test('For You mount: live hides unpublished weeks; beta shows them; an empty week shows nothing', async () => {
  const listeners = {}, events = [];
  const win = { decentCanopyWallet: { address: steward, chainId: 8453 }, CustomEvent: class { constructor(type) { this.type = type; } },
    dispatchEvent: e => events.push(e.type), addEventListener: (type, fn) => { listeners[type] = fn; } };
  const index = { week: '2026-W53', published: false, reader: { repos: 55 }, members: [{ slug: 'thejollylama', wallet: steward, count: 2 }] };
  const serve = bodies => async path => ({ ok: path in bodies, status: 404, json: async () => bodies[path] });
  await mountIntroductions({ win, fetchImpl: serve({ 'data/introductions.json': index }) }).ready;
  assert.deepEqual(win.DecentForYouItems.get('introductions'), []);
  win.DECENT_BETA = { slug: 'introductions', branch: 'beta/introductions' };
  await mountIntroductions({ win, fetchImpl: serve({ 'data/introductions.json': index }) }).ready;
  assert.equal(win.DecentForYouItems.get('introductions')[0].key, 'introductions:2026-W53:2:0');
  await mountIntroductions({ win, fetchImpl: serve({ 'data/introductions.json': { version: 1, week: null, members: [] } }) }).ready;
  assert.deepEqual(win.DecentForYouItems.get('introductions'), [], 'no made-up week, even in beta');
  delete win.DECENT_BETA;
  win.decentCanopyWallet = { address: bert, chainId: 8453 };
  listeners['decentcanopy:wallet-change']();
  assert.deepEqual(win.DecentForYouItems.get('introductions'), []);
  assert.ok(events.every(type => type === 'decentcanopy:for-you-items'));
});

// Fixture in the reader v2 contract (coi's introduction has no `direction`, so the panel infers it from the repos).
const fixture = slug => JSON.parse(readFileSync(new URL(`./fixtures/introductions/${slug}.json`, import.meta.url), 'utf8'));
const fixtureIndex = fixture('index');
const textOf = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('Introductions panel: generalities first, then cards with coverage, savings, license, actions; fresh code marks your own repo', () => {
  const member = findMember(fixtureIndex, { slug: 'thejollylama' }), detail = fixture('thejollylama');
  const html = introductionsBodyHtml({ index: fixtureIndex, member, detail, people: () => ({}) });
  const text = textOf(html);
  const at = needle => { const i = text.indexOf(needle); assert.ok(i >= 0, needle); return i; };
  const order = ['2 🤝 introductions', '🤝 Introductions', 'NameNFT contract', '🔔 Fresh code', '🪞 Your repos, as we read them', '✅ Ready to share'].map(at);
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'headline, introductions, fresh code, then the mirror');
  assert.match(text, /their NameNFT contract ↗ → your ENS directory/);
  assert.match(text, /covers 3 of 5 parts/);
  assert.equal((html.match(/data-covered="/g) || []).length >= 5, true, 'each part is listed below the meter');
  assert.match(text, /≈ 612 lines · .*16 tests already written/);
  assert.match(text, /⚖️ MIT/);
  assert.match(text, /No license yet — ask first/, 'a missing license asks first');
  assert.match(html, /data-intro-copy="bertux-namenft-ens-directory"/);
  assert.match(html, /data-intro-hide="bertux-namenft-ens-directory"/);
  assert.match(html, /href="https:\/\/github\.com\/[^"]+\/issues\/new\?[^"]*"/, 'suggested issues open prefilled');
  assert.match(text, /🪞 from your own DecentCanopy/);
  assert.match(text, /72% ✅ ready to share/, 'readinessScore is out of readinessMax');
  assert.match(text, /DecentCanopy ↗ .*6\/6/, 'each repo shows its readiness score out of its max');
  assert.doesNotMatch(html, /<details|<select/, 'no accordions or dropdowns');
  const reverse = introductionsBodyHtml({ index: fixtureIndex, member: findMember(fixtureIndex, { slug: 'bertux' }), detail: fixture('bertux'), people: () => ({}) });
  assert.match(textOf(reverse), /your NameNFT contract ↗ → their ENS directory/, 'direction from-you reads your → their');
  const inferred = introductionsBodyHtml({ index: fixtureIndex, member: findMember(fixtureIndex, { slug: 'coi' }), detail: fixture('coi'), people: () => ({}) });
  assert.match(textOf(inferred), /your TokenDistributor contract ↗ → their/, 'without a direction, an offer from the member\'s own repo is theirs to give');
});

test('Introductions panel renders every member of the current week without throwing', () => {
  const index = JSON.parse(readFileSync(new URL('../data/introductions.json', import.meta.url), 'utf8'));
  for (const member of index.members || []) {
    const detail = member.detail ? JSON.parse(readFileSync(new URL(`../${member.detail}`, import.meta.url), 'utf8')) : null;
    const html = introductionsBodyHtml({ index, member, detail, people: () => ({}) });
    assert.match(html, /data-intro-headline/, member.slug);
    assert.doesNotMatch(html, /undefined|NaN|\[object Object\]/, member.slug);
    if (detail) assert.equal((html.match(/class="cc-card intro-card[ "]/g) || []).length, (detail.introductions?.length || 0) + (detail.maybe?.length || 0) + (detail.fresh?.length || 0), member.slug);
  }
});

test('Introductions panel: 🙅 Not useful hides a card per week and member; zero introductions still point somewhere useful', () => {
  const store = new Map(), storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  writeHidden(storage, '2026-W01', 'thejollylama', new Set(['bertux-namenft-ens-directory']));
  assert.deepEqual([...readHidden(storage, '2026-W01', 'thejollylama')], ['bertux-namenft-ens-directory']);
  assert.equal(readHidden(storage, '2026-W02', 'thejollylama').size, 0, 'a new week starts fresh');
  const member = findMember(fixtureIndex, { slug: 'thejollylama' });
  const html = introductionsBodyHtml({ index: fixtureIndex, member, detail: fixture('thejollylama'), people: () => ({}), hidden: readHidden(storage, '2026-W01', 'thejollylama') });
  assert.doesNotMatch(html, /data-intro-id="bertux-namenft-ens-directory"/);
  assert.match(html, /1 card hidden[\s\S]*data-intro-unhide/);
  const empty = textOf(introductionsBodyHtml({ index: fixtureIndex, member: findMember(fixtureIndex, { slug: 'gustavito' }), detail: fixture('gustavito'), people: () => ({}) }));
  assert.match(empty, /No introductions this week/);
  assert.match(empty, /Link a public repo on your Canopy profile/);
  const missing = textOf(introductionsBodyHtml({ index: fixtureIndex, member: findMember(fixtureIndex, { slug: 'joseph-goats' }), detail: null, people: () => ({}) }));
  assert.match(missing, /detailed reading isn't in the Canopy/);
});

test('🧪 Beta map lines: one dotted line per introduced pair, pointing back at the introduction', () => {
  const lines = introductionLines(['thejollylama', 'bertux', 'coi'].map(fixture));
  assert.equal(lines.length, 2, 'A→B and B→A draw one line');
  assert.deepEqual(Object.keys(lines[0]).sort(), ['a', 'b', 'id', 'label', 'member']);
  assert.ok(lines.every(line => /^0x[0-9a-f]{40}$/.test(line.a) && /^0x[0-9a-f]{40}$/.test(line.b)));
});

test('partial solves: one strong part can introduce a need below the whole-need threshold, with coverage, savings and a license flag', async () => {
  const parts = [text('part pay', unit([0.5, 0.866, 0, 0])), text('part list', [0, 0, 1, 0]), text('part mail', [0, 0, 0, 1])];
  const royalties = { ...need('royalties', steward, [1, 0, 0, 0]), fullName: 'TheJollyLaMa/DecentBaskets', repo: 'thejollylama/decentbaskets',
    parts: parts.map(t => ({ text: t })), partsDone: 1 };
  const offers = [
    has('payout', bert, [0.66, 0.75, 0, 0], tier('tested', { testedIn: 3 }), { license: null, fullName: 'bertux/payouts', savings: { lines: 423, functions: 12, tests: 9 } }),
    has('lists', bert, [0, 0, 0.8, 0.6], tier('tested', { testedIn: 1 })), // another of bert's capabilities covers one more part
    has('near', coi, [0.3, 0.954, 0, 0], tier('used', { usedBy: 2 })), // fits one part closely, but not as closely as bert's payout
    has('mine', steward, [0, 0, 0, 1], tier('tested', { testedIn: 1 })), // the steward's own code never covers the steward's need
  ];
  const found = await findIntroductions({ needs: [royalties], has: offers, embed, options: { minScore: 0.7 } });
  assert.deepEqual(found.introductions.map(i => i.people), [[bert, steward].sort()], 'whole-need match 0.66 is below 0.70; the part qualifies it');
  const rival = offers.map(o => o.id === 'near' ? has('near', coi, [0.5, 0.866, 0, 0], tier('used', { usedBy: 2 })) : o);
  const beaten = await findIntroductions({ needs: [royalties], has: rival, embed, options: { minScore: 0.7 } });
  assert.deepEqual(beaten.introductions, [], 'a part qualifies only the closest used/tested code on the map');
  const pair = found.introductions[0].receives[steward][0];
  assert.deepEqual([pair.has.id, pair.qualifiedBy, pair.score, pair.strength], ['payout', 'part', 0.6606, 0.8825]);
  assert.deepEqual([pair.coverage.covered, pair.coverage.total, pair.coverage.done], [2, 3, 1]);
  assert.deepEqual(pair.coverage.parts.map(p => p.bestOfferLabel), ['payout code', 'lists code', null]);

  const snapshot = { repos: [], owners: {}, members: [{ key: steward, wallet: steward, id: 'thejollylama', name: 'TheJollyLaMa' },
    { key: bert, wallet: bert, id: 'bertux', name: 'bertux' }] };
  const report = memberReport({ member: snapshot.members[0], week: '2026-W53', found, has: offers, needs: [royalties], snapshot, generatedAt: 'now' });
  assert.match(report.markdown, /covers 2 of 3 parts · 💾 ≈ 420 lines · 12 functions · 9 tests already written · ⚖️ No license yet — ask bertux before reusing/);
  const intro = report.json.introductions[0];
  assert.deepEqual(Object.keys(report.json), ['week', 'generatedAt', 'member', 'headline', 'mirror', 'introductions', 'maybe', 'fresh']);
  assert.deepEqual(report.json.member, { slug: 'thejollylama', name: 'TheJollyLaMa', wallet: steward, canopyUrl: `https://thejollylama.github.io/DecentCanopy/?view=1&entity=decent-creator:${steward}&details=1` });
  for (const key of ['introductions', 'fresh', 'reposRead', 'readinessScore']) assert.ok(key in report.json.headline, key);
  for (const key of ['repos', 'counts', 'offers', 'heading', 'mismatches', 'readiness']) assert.ok(key in report.json.mirror, key);
  assert.deepEqual(Object.keys(report.json.mirror.counts), ['tested', 'used', 'documented', 'nameOnly', 'needs']);
  for (const key of ['id', 'rank', 'withMember', 'offer', 'need', 'match', 'strength', 'coverage', 'why', 'suggestedIssues', 'agentBrief']) assert.ok(key in intro, key);
  assert.deepEqual(intro.withMember, { slug: 'bertux', name: 'bertux', canopyUrl: `https://thejollylama.github.io/DecentCanopy/?view=1&entity=decent-creator:${bert}&details=1`, wallet: bert });
  assert.deepEqual([intro.offer.lines, intro.offer.functions, intro.offer.tests, intro.offer.license, intro.offer.licenseFlag],
    [423, 12, 9, null, '⚖️ No license yet — ask bertux before reusing']);
  assert.deepEqual(Object.keys(intro.need), ['label', 'url', 'repo', 'source', 'kind', 'evidenceText']);
  assert.deepEqual(intro.suggestedIssues.map(i => i.repo), ['TheJollyLaMa/DecentBaskets', 'bertux/payouts']);
  for (const issue of intro.suggestedIssues) {
    assert.ok(issue.newIssueUrl.startsWith(`https://github.com/${issue.repo}/issues/new?title=`) && issue.newIssueUrl.length <= 6000);
  }
  const index = indexJson({ week: '2026-W53', generatedAt: 'now', members: [{ id: 'thejollylama', name: 'TheJollyLaMa', wallet: steward, count: 1, fresh: 0,
    report: 'reports/introductions/2026-W53/thejollylama.md', detail: 'data/introductions/2026-W53/thejollylama.json' }] });
  assert.equal(index.published, false);
  for (const key of ['slug', 'wallet', 'name', 'count', 'fresh', 'detail', 'report']) assert.ok(key in index.members[0], key);
});

test('fresh code: merged PRs match needs in other repos, the same member’s other repos included, never the same repo', async () => {
  const since = new Date('2026-12-27T00:00:00Z');
  const pulls = [{ number: 7, merged_at: '2026-12-30T10:00:00Z', updated_at: '2026-12-30T10:00:00Z', user: { login: 'TheJollyLaMa', type: 'User' }, title: 'Ledger export', body: '', html_url: 'u7' },
    { number: 6, merged_at: '2026-12-30T09:00:00Z', updated_at: '2026-12-30T09:00:00Z', user: { login: 'dependabot[bot]', type: 'Bot' }, title: 'Bump', html_url: 'u6' },
    { number: 5, merged_at: null, updated_at: '2026-12-29T09:00:00Z', user: { login: 'x', type: 'User' }, title: 'Closed', html_url: 'u5' },
    { number: 4, merged_at: '2026-12-20T09:00:00Z', updated_at: '2026-12-20T09:00:00Z', user: { login: 'x', type: 'User' }, title: 'Old', html_url: 'u4' }];
  const merged = await mergedPulls('thejollylama/decentbusking', { since, get: async route => route.includes('/files') ? [{ filename: 'ledger.js' }] : pulls });
  assert.deepEqual(merged.map(p => [p.number, p.files]), [[7, ['ledger.js']]], 'humans only, merged this week');

  const repo = { repo: 'thejollylama/decentbusking', fullName: 'TheJollyLaMa/DecentBusking', license: 'MIT', person: { key: steward },
    caps: [{ id: 'c1', name: 'ledger', url: 'https://x/ledger.js', files: ['ledger.js'], symbols: [], evidence: tier('tested', { testedIn: 2 }) }],
    merged: [...merged, { number: 8, title: 'Docs', body: '', url: 'u8', mergedAt: '2026-12-31T00:00:00Z', author: 'x', files: ['README.md'] }] };
  const items = freshItems(repo).map(item => ({ ...item, text: text(`pr ${item.id}`, [1, 0, 0]) }));
  assert.deepEqual(items.map(i => i.id), ['thejollylama/decentbusking!7'], 'a docs-only PR is not fresh code');
  const mk = (id, person, repoName, vector) => ({ ...need(id, person, vector), repo: repoName.toLowerCase(), fullName: repoName, url: `https://github.com/${repoName}/issues/1` });
  const needs = [mk('own-other', steward, 'TheJollyLaMa/DecentCanopy', [0.9, 0.436, 0]), mk('same-repo', steward, 'TheJollyLaMa/DecentBusking', [1, 0, 0]),
    mk('bert', bert, 'bertux/names', [0.8, 0.6, 0]), mk('far', bert, 'bertux/far', [0.5, 0.866, 0])];
  const fresh = await matchFresh({ items, needs, needVecs: needs.map(n => VECTORS.get(n.text)), embed, options: { minScore: 0.7 } });
  assert.deepEqual(fresh.map(f => [f.need.id, f.sameMember]), [['own-other', true], ['bert', false]]);
  const one = await matchFresh({ items, needs: needs.slice(0, 1), needVecs: [VECTORS.get(needs[0].text)], embed, options: { minScore: 0.7, freshPerMember: 0 } });
  assert.deepEqual(one, [], 'capped per member');

  const row = readiness({ ...repo, license: null, url: 'https://github.com/TheJollyLaMa/DecentBusking', readme: '# Busking\n\nLive music on Base: tips, radio and public ledgers for every performer.',
    facts: { tests: true, ci: false }, issues: [{}], homepage: '', hasPages: true });
  assert.deepEqual(row, { repo: 'TheJollyLaMa/DecentBusking', url: 'https://github.com/TheJollyLaMa/DecentBusking', license: null, readme: true, tests: true, ci: false,
    issues: true, openIssues: 1, site: 'https://thejollylama.github.io/DecentBusking/', score: 4, scoreMax: 6 });
});
