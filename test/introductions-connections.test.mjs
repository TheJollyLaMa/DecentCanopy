import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregatePairs, classifyItems, pairState, strandCandidates, toStrand, wantedNeeds } from '../tools/introductions/connections.mjs';
import { memberLogins, pickOffMap } from '../tools/introductions/discover.mjs';

const now = new Date('2026-12-31T00:00:00Z');
const people = [{ slug: 'bertux', wallet: '0xb', name: 'bertux' }, { slug: 'coi', wallet: '0xc', name: 'Coi' }, { slug: 'tjl', wallet: '0xt', name: 'TheJollyLaMa' }];
const strand = (id, from, to, strength, score) => ({ id, kind: 'introduction', strength, score, from: { slug: from, label: id, repo: `${from}/r` }, to: { slug: to, label: `need ${id}` } });

test('pairs: strands grouped per member pair, strongest kept under the per-pair and total caps, non-members dropped', () => {
  const strands = [strand('f1', 'tjl', 'bertux', 'faint', 0.9), strand('s1', 'bertux', 'tjl', 'strong', 0.7), strand('m1', 'tjl', 'bertux', 'medium', 0.8),
    strand('s2', 'coi', 'tjl', 'strong', 0.72), strand('x', 'cadcad', 'tjl', 'strong', 0.99)];
  const said = { kind: 'mention', via: 'mention', cross: false, url: 'm', title: 't', repo: 'tjl/r', by: 'TheJollyLaMa', at: '2026-12-01', side: 'tjl' };
  const evidence = new Map([['bertux~coi', [{ kind: 'issue', via: 'author', cross: true, url: 'u', title: 't', repo: 'coi/r', by: 'bertux', at: '2026-12-01', side: 'coi' }]],
    ['coi~tjl', [said]]]);
  const out = aggregatePairs({ strands, evidence, people, week: '2026-W53', now, perPair: 2, total: 3 });
  const pair = out.find(c => c.id === '2026-W53:bertux~tjl');
  assert.deepEqual([pair.a.slug, pair.b.slug], ['bertux', 'tjl']);
  assert.deepEqual(pair.strands.map(s => s.id), ['s1', 'm1'], 'strong before medium; the faint one falls to the per-pair cap');
  assert.equal(pair.count, 2);
  assert.equal(pair.score, 0.8);
  assert.deepEqual(['count', 'state'].map(k => out.find(c => c.id === '2026-W53:coi~tjl')[k]), [1, 'suggested'], 'a one-sided mention does not promote');
  const quiet = out.find(c => c.id === '2026-W53:bertux~coi');
  assert.equal(quiet.count, 0, 'evidence without strands still forms a pair');
  assert.equal(quiet.state, 'connected');
  assert.ok(!out.some(c => c.id.includes('cadcad')));
  assert.equal(out.reduce((n, c) => n + c.count, 0), 3);
  assert.equal(aggregatePairs({ strands, people, week: 'w', now, perPair: 2, total: 2 }).reduce((n, c) => n + c.count, 0), 2, 'total cap keeps the strongest');
  const mentionOnly = aggregatePairs({ strands: [], evidence: new Map([['bertux~coi', [{ ...said, side: 'coi' }]]]), people, week: 'w', now });
  assert.deepEqual(mentionOnly, [], 'no strands and only one-sided mentions: nothing to show');
});

test('pair state: only cross-side authorship promotes; one-sided mentions and citing PRs alone never do', () => {
  const item = (kind, via, at = '2026-10-01') => ({ kind, via, cross: via === 'author' || via === 'comment', side: 'tjl', at, url: `${kind}${via}${at}` });
  const opts = { now };
  assert.equal(pairState([], opts), 'suggested');
  const mentions = [1, 2, 3, 4].map(d => item('mention', 'mention', `2026-11-0${d}`));
  assert.equal(pairState(mentions, opts), 'suggested', 'one-sided mentions, however many, stay suggested');
  assert.equal(pairState([item('pr-merged', 'cites')], opts), 'suggested', 'a self-merged PR citing the other repo needs a connection first');
  assert.equal(pairState([item('issue', 'author', '2025-06-01')], opts), 'suggested', 'older than 365 days');
  assert.equal(pairState([item('issue', 'author')], opts), 'connected');
  assert.equal(pairState([item('issue', 'comment')], opts), 'connected');
  assert.equal(pairState([{ kind: 'collaborator', side: 'tjl', at: null }], opts), 'connected');
  assert.equal(pairState([item('pr-merged', 'author', '2024-01-01')], opts), 'bonded', 'a merged PR into the other side never expires');
  assert.equal(pairState([item('issue', 'author'), item('pr-merged', 'cites')], opts), 'bonded', 'connected + citing merge');
});

test('evidence: cross-side authorship vs one-sided mentions; the pipeline and bots never count; unread details are pending', () => {
  const base = { title: 't', repo: 'TheJollyLaMa/DecentBusking', createdAt: '2026-01-01', updatedAt: '2026-02-01' };
  const query = { actors: ['bertux'], owners: ['bertux', 'bertux-org'], side: 'tjl', sideUsers: ['TheJollyLaMa'], involves: true };
  const pending = [];
  const out = classifyItems([
    { ...base, url: '.../pull/1', type: 'pr', by: 'bertux', mergedAt: '2026-03-01', head: 'feat/x' },
    { ...base, url: '.../pull/2', type: 'pr', by: 'TheJollyLaMa', mergedAt: '2026-03-02', body: 'Reuses https://github.com/bertux-org/NameNFT', head: 'reuse', commenters: [] },
    { ...base, url: '.../issues/3', type: 'issue', by: 'TheJollyLaMa', body: '@bertux what do you think?', commenters: [] },
    { ...base, url: '.../issues/4', type: 'issue', by: 'TheJollyLaMa', commenters: [{ by: 'bertux', at: '2026-04-01' }] },
    { ...base, url: '.../issues/5', type: 'issue', by: 'TheJollyLaMa' },
    { ...base, url: '.../issues/6', type: 'issue', by: 'dependabot[bot]' },
    { ...base, url: '.../pull/7', type: 'pr', by: 'bertux', mergedAt: '2026-03-03', head: 'introductions/2026-W53' },
    { ...base, url: '.../pull/8', type: 'pr', by: 'bertux', labels: ['introductions'], head: 'x' },
    { ...base, url: '.../pull/9', type: 'pr', by: 'bertux', repo: 'TheJollyLaMa/DecentCanopy', title: 'Canopy introductions 2026-W53', head: 'x' },
  ], query, pending);
  assert.deepEqual(out.map(e => [e.kind, e.via, e.cross]), [['pr-merged', 'author', true], ['pr-merged', 'cites', false], ['mention', 'mention', false],
    ['issue', 'comment', true], ['mention', 'mention', false]]);
  assert.equal(out[0].at, '2026-03-01');
  assert.deepEqual([out[3].by, out[3].at], ['bertux', '2026-04-01']);
  assert.deepEqual(pending.map(p => [p.number, p.need]), [[5, 'commenters']]);
  assert.equal(pairState(out.filter(e => e.url !== '.../pull/1'), { now }), 'bonded', 'comment connects, the citing merge bonds');
  assert.equal(pairState(out.filter(e => !e.cross), { now }), 'suggested');
});

test('strands: an off-map donor becomes bring-to-map for its owner; same-member threads go to self; issues get a comment step', () => {
  const need = { id: 'tjl/a#3', person: 'T', kind: 'issue', title: 'Resolve ENS names', url: 'https://github.com/tjl/a/issues/3', fullName: 'tjl/a' };
  const offMap = { id: 'h1', person: 'B', name: 'ens resolver', url: 'https://github.com/bertux/x/blob/s/r.js', fullName: 'bertux/x', onMap: false, license: 'MIT', evidence: { tier: 'tested' } };
  const onMap = { ...offMap, id: 'h2', onMap: undefined, person: 'T', fullName: 'tjl/b' };
  const found = { pairs: [{ need, has: offMap, score: 0.8 }, { need, has: { ...offMap, id: 'h3', name: 'ens helper' }, score: 0.75 }], maybe: [], faint: [], self: [{ need, has: { ...onMap, onMap: false }, score: 0.75 }] };
  const slugOf = key => ({ B: 'bertux', T: 'tjl' })[key] || null;
  const { pairs, self } = strandCandidates({ found, slugOf });
  assert.equal(pairs.length, 1, 'one strand per need and donor repo');
  assert.deepEqual(pairs[0].also.map(a => a.label), ['ens helper']);
  assert.equal(self.length, 1);
  const s = toStrand(pairs[0], { projectOf: repo => (repo === 'tjl/a' ? 'Names' : null), introIds: new Map([['tjl/a#3~h1', 'W:tjl:tjl/a#3~h1']]) });
  assert.equal(s.kind, 'bring-to-map');
  assert.equal(s.strength, 'strong');
  assert.equal(s.from.onMap, false);
  assert.deepEqual(s.to.issue, { number: 3, url: need.url, title: need.title });
  assert.equal(s.nextStep.who, 'bertux');
  assert.equal(s.nextStep.action, 'bring-to-map');
  assert.deepEqual(s.project, { from: null, to: 'Names' });
  assert.equal(s.introId, 'W:tjl:tjl/a#3~h1');
  assert.ok(s.purpose.includes('names') && s.brief.length <= 160);
  const plain = toStrand({ ...pairs[0], has: { ...offMap, onMap: undefined } }, {});
  assert.equal(plain.kind, 'introduction');
  assert.deepEqual([plain.nextStep.action, plain.nextStep.url], ['comment', `${need.url}#new_comment_field`]);
});

test('faint strands skip generic helpers (layout, styles, normalize, utils, config…) and tiny code, but keep real offers', () => {
  const need = { id: 'tjl/a#4', person: 'T', kind: 'issue', title: 'Pin uploads to IPFS', url: 'https://github.com/tjl/a/issues/4', fullName: 'tjl/a' };
  const code = (id, entry, name, lines = 200) => ({ id, kind: 'code', person: 'B', entry, name, fullName: `bertux/${id}`, savings: { lines }, evidence: { tier: 'used' } });
  const offers = [code('h1', 'src/layout.js', 'page layout'), code('h2', 'lib/ensNormalize.ts', 'ens normalize'), code('h3', 'src/utils/index.js', 'utils'),
    code('h4', 'src/config.ts', 'app config'), code('h5', 'src/ipfs/pin.js', 'ipfs pinner', 9), code('h6', 'src/ipfs/pin.js', 'ipfs pinner')];
  const found = { pairs: [], maybe: offers.slice(0, 3).map(has => ({ need, has, score: 0.66 })), faint: offers.slice(3).map(has => ({ need, has, score: 0.64 })) };
  const { pairs } = strandCandidates({ found, slugOf: key => ({ B: 'bertux', T: 'tjl' })[key] || null });
  assert.deepEqual(pairs.map(p => p.has.id), ['h6']);
});

test('off-map discovery: public, recent, small, not-on-map repos; newest first per member, members take turns under the total cap', () => {
  const repo = (name, pushed, extra = {}) => ({ full_name: name, pushed_at: pushed, size: 100, ...extra });
  const listed = [
    ['B', repo('bertux/old', '2023-01-01T00:00:00Z')], ['B', repo('bertux/fork', '2026-12-01T00:00:00Z', { fork: true })],
    ['B', repo('bertux/huge', '2026-12-01T00:00:00Z', { size: 300 * 1024 })], ['B', repo('bertux/NameNFT', '2026-12-01T00:00:00Z')],
    ['B', repo('bertux/a', '2026-12-03T00:00:00Z')], ['B', repo('bertux/b', '2026-12-02T00:00:00Z')], ['B', repo('bertux/c', '2026-12-01T00:00:00Z')],
    ['B', repo('bertux/.github', '2026-12-09T00:00:00Z')], ['B', repo('bertux/bertux', '2026-12-09T00:00:00Z')], ['B', repo('bertux/empty', '2026-12-09T00:00:00Z', { size: 0 })],
    ['C', repo('cauetomaz/z', '2026-06-01T00:00:00Z')], ['C', repo('cauetomaz/arch', '2026-06-01T00:00:00Z', { archived: true })],
  ].map(([memberKey, r]) => ({ memberKey, repo: r }));
  const picks = pickOffMap({ listed, onMap: new Set(['bertux/namenft']), now, perMember: 2, total: 3 });
  assert.deepEqual(picks.map(p => p.fullName), ['bertux/a', 'cauetomaz/z', 'bertux/b']);
  const owners = new Map([['bertux', { key: 'B' }], ['cauetomaz', { key: 'C' }]]);
  const creators = { creators: [{ record: { wallet: '0xC', links: ['https://github.com/bertux/cookie-claim', 'https://github.com/exergiasol', 'https://github.com/orgs/x'] } }] };
  const logins = memberLogins({ members: [{ key: 'B', wallet: '0xb' }, { key: 'C', wallet: '0xc' }], owners, creators });
  assert.deepEqual(logins.get('C'), ['cauetomaz', 'exergiasol'], 'a login that belongs to someone else is not taken');
});

test('wanted: open issues no strand touched, clear titles, members take turns, capped', () => {
  const issue = (id, person, title, updatedAt) => ({ id, person, kind: 'issue', title, updatedAt, fullName: 'o/r', url: `https://github.com/o/r/issues/${id}` });
  const needs = [issue(1, 'B', 'Add ENS subname minting page', '2026-12-01'), issue(2, 'B', 'Show payment splits on checkout', '2026-12-05'),
    issue(3, 'B', 'WIP', '2026-12-06'), issue(4, 'C', 'Pin basket images to IPFS', '2026-11-01'), issue(5, 'C', 'Translate the landing page text', '2026-10-01'),
    { ...issue(6, 'B', 'Roadmap item that is long enough', '2026-12-07'), kind: 'roadmap' }];
  const out = wantedNeeds({ needs, touched: new Set([5]), slugOf: k => ({ B: 'bertux', C: 'coi' })[k], max: 3 });
  assert.deepEqual(out.map(w => w.issue.number), [2, 4, 1]);
  assert.equal(out[0].commentUrl, 'https://github.com/o/r/issues/2#new_comment_field');
  assert.equal(out[0].ask, 'Have code for this, even private? Comment on the issue.');
  assert.ok(out[0].purpose.includes('payments'));
});
