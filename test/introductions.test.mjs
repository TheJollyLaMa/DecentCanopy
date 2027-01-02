import test from 'node:test';
import assert from 'node:assert/strict';
import { capabilities } from '../tools/introductions/capabilities.mjs';
import { codeEvidence, headline, strength } from '../tools/introductions/evidence.mjs';
import { findIntroductions } from '../tools/introductions/match.mjs';
import { memberReport } from '../tools/introductions/report.mjs';
import { readFileSync } from 'node:fs';
import { SAMPLE_URL, introductionLines, introductionsItem, mountIntroductions } from '../scripts/introductions-for-you.mjs';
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

test('For You mount: live hides unpublished weeks; beta shows them and falls back to the labelled sample week', async () => {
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
  const sample = JSON.parse(readFileSync(new URL('../data/introductions/sample/index.json', import.meta.url), 'utf8'));
  await mountIntroductions({ win, fetchImpl: serve({ 'data/introductions.json': { version: 1, members: [] }, [SAMPLE_URL]: sample }) }).ready;
  assert.match(win.DecentForYouItems.get('introductions')[0].key, /^introductions:sample:/);
  delete win.DECENT_BETA;
  win.decentCanopyWallet = { address: bert, chainId: 8453 };
  listeners['decentcanopy:wallet-change']();
  assert.deepEqual(win.DecentForYouItems.get('introductions'), []);
  assert.ok(events.every(type => type === 'decentcanopy:for-you-items'));
});

const sample = slug => JSON.parse(readFileSync(new URL(`../data/introductions/sample/${slug}.json`, import.meta.url), 'utf8'));
const sampleIndex = sample('index');
const textOf = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('Introductions panel: generalities first, then cards with coverage, savings, license, actions; fresh code marks your own repo', () => {
  const member = findMember(sampleIndex, { slug: 'thejollylama' }), detail = sample('thejollylama');
  const html = introductionsBodyHtml({ index: sampleIndex, member, detail, people: () => ({}) });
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
  assert.doesNotMatch(html, /<details|<select/, 'no accordions or dropdowns');
  const reverse = introductionsBodyHtml({ index: sampleIndex, member: findMember(sampleIndex, { slug: 'bertux' }), detail: sample('bertux'), people: () => ({}) });
  assert.match(textOf(reverse), /your NameNFT contract ↗ → their ENS directory/, 'the member\'s own offer reads your → their');
});

test('Introductions panel: 🙅 Not useful hides a card per week and member; zero introductions still point somewhere useful', () => {
  const store = new Map(), storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  writeHidden(storage, 'sample', 'thejollylama', new Set(['bertux-namenft-ens-directory']));
  assert.deepEqual([...readHidden(storage, 'sample', 'thejollylama')], ['bertux-namenft-ens-directory']);
  assert.equal(readHidden(storage, '2027-W01', 'thejollylama').size, 0, 'a new week starts fresh');
  const member = findMember(sampleIndex, { slug: 'thejollylama' });
  const html = introductionsBodyHtml({ index: sampleIndex, member, detail: sample('thejollylama'), people: () => ({}), hidden: readHidden(storage, 'sample', 'thejollylama') });
  assert.doesNotMatch(html, /data-intro-id="bertux-namenft-ens-directory"/);
  assert.match(html, /1 card hidden[\s\S]*data-intro-unhide/);
  const empty = textOf(introductionsBodyHtml({ index: sampleIndex, member: findMember(sampleIndex, { slug: 'gustavito' }), detail: sample('gustavito'), people: () => ({}) }));
  assert.match(empty, /No introductions this week/);
  assert.match(empty, /Link a public repo on your Canopy profile/);
  const missing = textOf(introductionsBodyHtml({ index: sampleIndex, member: findMember(sampleIndex, { slug: 'joseph-goats' }), detail: null, people: () => ({}) }));
  assert.match(missing, /detailed reading isn't in the Canopy/);
});

test('🧪 Beta map lines: one dotted line per introduced pair, pointing back at the introduction', () => {
  const lines = introductionLines(['thejollylama', 'bertux', 'coi'].map(sample));
  assert.equal(lines.length, 2, 'A→B and B→A draw one line');
  assert.deepEqual(Object.keys(lines[0]).sort(), ['a', 'b', 'id', 'label', 'member']);
  assert.ok(lines.every(line => /^0x[0-9a-f]{40}$/.test(line.a) && /^0x[0-9a-f]{40}$/.test(line.b)));
});
