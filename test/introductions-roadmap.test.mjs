import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rankActions, pairsFor, roadmapHtml } from '../scripts/introductions-roadmap.mjs';

const fixture = name => JSON.parse(readFileSync(new URL(`./fixtures/introductions/${name}.json`, import.meta.url)));
const strand = (id, extra) => ({ id, kind: 'fresh', strength: 'medium', score: .9, nextStep: { who: 'ann', action: 'review-pr', title: id, url: 'https://github.com/a/b' }, ...extra });

test('connections with another member rank above links between your own repos', () => {
  const data = {
    connections: [{ id: 'w:ann~bo', a: { slug: 'ann' }, b: { slug: 'bo' }, state: 'suggested',
      strands: [strand('other', { kind: 'maybe', strength: 'faint', score: .7 })] }],
    self: [{ slug: 'ann', strands: [strand('own')] }]
  };
  assert.deepEqual(pairsFor(data, 'ann').map(c => c.id), ['w:ann~bo', 'self:ann']);
  assert.deepEqual(rankActions(pairsFor(data, 'ann'), 'ann').map(a => a.strand.id), ['other', 'own']);
});

test('pair view says "you" only for a chosen member, not the beta default', () => {
  const index = fixture('index'), data = fixture('connections');
  const conn = data.connections[0], member = index.members.find(m => m.slug === conn.a.slug);
  const view = chosen => roadmapHtml({ index, data, member, people: () => ({}), pair: conn.id, page: 'pair', chosen }).body;
  assert.match(view(true), /<strong>you<\/strong>/);
  assert.doesNotMatch(view(false), /<strong>you<\/strong>/);
});
