import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { betaSlug, buildIndex, injectBeta, renderHub, selectBetas } from '../tools/build-beta-sites.mjs';

test('beta slugs are lowercase a-z0-9- from the part after beta/', () => {
  assert.equal(betaSlug('beta/introductions'), 'introductions');
  assert.equal(betaSlug('beta/Intro Flow_v2'), 'intro-flow-v2');
  assert.equal(betaSlug('beta/feat/ENS--gifts/'), 'feat-ens-gifts');
  assert.equal(betaSlug('beta/___'), '');
  assert.equal(betaSlug('main'), '');
  assert.equal(betaSlug('archive/beta/x'), '');
});

test('newest betas win the cap and slug collisions; the rest are skipped with reasons', () => {
  const refs = [
    { branch: 'beta/old', sha: 'a', updatedAt: '2026-01-01T00:00:00.000Z' },
    { branch: 'beta/Hello', sha: 'b', updatedAt: '2026-03-01T00:00:00.000Z' },
    { branch: 'beta/hello', sha: 'c', updatedAt: '2026-02-01T00:00:00.000Z' },
    { branch: 'beta/mid', sha: 'd', updatedAt: '2026-02-15T00:00:00.000Z' },
    { branch: 'archive/done', sha: 'e', updatedAt: '2026-04-01T00:00:00.000Z' },
  ];
  const { betas, skipped } = selectBetas(refs, 2);
  assert.deepEqual(betas.map(b => [b.branch, b.slug]), [['beta/Hello', 'hello'], ['beta/mid', 'mid']]);
  assert.deepEqual(skipped, [
    { branch: 'beta/hello', reason: 'same slug as newer beta/Hello' },
    { branch: 'beta/old', reason: 'over the 2-beta cap' },
  ]);
});

test('index.json has the exact published schema', () => {
  const index = buildIndex({
    generatedAt: '2027-01-02T00:00:00.000Z',
    mainSha: 'main123',
    betas: [
      { slug: 'hello', branch: 'beta/hello', sha: 'b1', updatedAt: '2027-01-01T00:00:00.000Z', mergedWithMain: true,
        pr: { number: 7, title: 'Hi', url: 'https://github.com/TheJollyLaMa/DecentCanopy/pull/7', extra: 1 } },
      { slug: 'solo', branch: 'beta/solo', sha: 'b2', updatedAt: '2026-12-31T00:00:00.000Z', mergedWithMain: false, pr: null },
    ],
    archived: [{ branch: 'archive/old-idea', sha: 'x', updatedAt: '2026-01-01T00:00:00.000Z' }],
  });
  assert.deepEqual(index, {
    generatedAt: '2027-01-02T00:00:00.000Z',
    site: 'DecentCanopy',
    live: { url: 'https://thejollylama.github.io/DecentCanopy/', sha: 'main123' },
    betas: [
      { slug: 'hello', branch: 'beta/hello', url: 'https://thejollylama.github.io/DecentCanopy/beta/hello/', sha: 'b1',
        updatedAt: '2027-01-01T00:00:00.000Z', mergedWithMain: true,
        pr: { number: 7, title: 'Hi', url: 'https://github.com/TheJollyLaMa/DecentCanopy/pull/7' } },
      { slug: 'solo', branch: 'beta/solo', url: 'https://thejollylama.github.io/DecentCanopy/beta/solo/', sha: 'b2',
        updatedAt: '2026-12-31T00:00:00.000Z', mergedWithMain: false, pr: null },
    ],
    archived: [{ branch: 'archive/old-idea', url: 'https://github.com/TheJollyLaMa/DecentCanopy/tree/archive/old-idea' }],
  });
  const empty = buildIndex({ generatedAt: 'now', mainSha: 'm' });
  assert.deepEqual([empty.betas, empty.archived], [[], []]);
  assert.match(renderHub(empty), /No beta builds right now/);
});

test('beta injection sits right after <head>, exposes a frozen DECENT_BETA and leaves the page otherwise untouched', () => {
  const html = '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n  </head>\n  <body><p>app</p></body>\n</html>\n';
  const pr = { number: 3, title: 'Evil </script><script>alert(1)</script>', url: 'https://github.com/o/r/pull/3' };
  const out = injectBeta(html, { slug: 'hello', branch: 'beta/hello', sha: 'abc', pr, mergedWithMain: true });
  const at = html.indexOf('<head>') + '<head>'.length;
  const snippet = out.slice(at, out.length - (html.length - at));
  assert.equal(out.slice(0, at) + out.slice(at + snippet.length), html);
  assert.ok(out.indexOf('window.DECENT_BETA') < out.indexOf('</head>'));
  assert.match(snippet, /<meta name="robots" content="noindex">/);
  assert.match(snippet, /<link rel="canonical" href="https:\/\/thejollylama\.github\.io\/DecentCanopy\/">/);
  assert.equal(snippet.match(/<\/script>/g).length, 2, 'the PR title cannot close the script early');

  const window = {};
  vm.runInNewContext(/<script>(window\.DECENT_BETA=.*?)<\/script>/.exec(snippet)[1], { window });
  assert.ok(Object.isFrozen(window.DECENT_BETA));
  assert.deepEqual(JSON.parse(JSON.stringify(window.DECENT_BETA)), {
    slug: 'hello', branch: 'beta/hello', sha: 'abc', pr, liveUrl: 'https://thejollylama.github.io/DecentCanopy/', mergedWithMain: true,
  });
  assert.throws(() => injectBeta('<p>no head</p>', { slug: 'x' }), /no <head>/);
});
