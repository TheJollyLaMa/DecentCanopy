import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { addSitePin, newestSitePin, siteRefresh } from '../scripts/site-pins.mjs';
import { artifactPath, cityPin, pagesArtifactPlan, servedPath, supporterProjects } from '../scripts/pinProjectSites.mjs';

const NAME = 'dmtv.decentagency.eth', A = 'bafybeic37raad26vz74ztgirm5jb6obh5tvy5ue4lvtkoosidje5hajo4e';
const B = 'bafybeieivxzillfkpvbutza6z5sjdojrbqpdzciebdthzdpzzka3fvtoim', C = 'bafybeibvn3lergoqmzfe5wy7vqzqzypdsfu7ylplheiixodrwg453qrmky';
const pin = (cid, siteAt, extra = {}) => ({ cid, label: cid, uri: `ipfs://${cid}`, status: 'pinned', ens: [NAME], siteAt, ...extra });

test('site refresh points a name only at its newest confirmed pin and never replaces an unknown live site', () => {
  const ledger = { pins: [pin(B, '2026-12-31T11:00:00Z'), pin(A, '2026-11-29T23:59:04Z', { status: 'requested' }),
    { cid: C, label: 'other', uri: `ipfs://${C}`, status: 'pinned' }] };
  assert.equal(newestSitePin(ledger, NAME).cid, B);
  assert.deepEqual(siteRefresh(ledger, NAME, `ipfs://${A}`), { name: NAME, status: 'refresh', current: `ipfs://${A}`, value: `ipfs://${B}` });
  assert.equal(siteRefresh(ledger, NAME, '').status, 'refresh');
  assert.equal(siteRefresh(ledger, NAME, `ipfs://${B}`).status, 'current');
  assert.equal(siteRefresh(ledger, NAME, `ipfs://${C}`).status, 'unknown-live', 'A CID outside this name history may be newer work');
  assert.equal(siteRefresh({ pins: [{ ...ledger.pins[0], status: 'requested' }, ledger.pins[1]] }, NAME, `ipfs://${A}`).status, 'unconfirmed');
  assert.equal(siteRefresh(ledger, 'unknown.decentagency.eth', `ipfs://${A}`).status, 'none');
});

test('adding a site version never removes or downgrades a recorded CID', () => {
  const ledger = { format: 'decentcanopy-agency-pins', pins: [pin(A, '2026-11-29T23:59:04Z', { source: { repo: 'A-Decent-Agency/DMTv', commit: '900f703' } })] };
  const next = addSitePin(ledger, pin(A, '2026-12-31T11:00:00Z', { ens: ['dmtv.eth'], status: 'requested', source: { repo: 'x/y', commit: 'z' } }));
  assert.equal(next.pins.length, 1);
  assert.deepEqual(next.pins[0].ens, [NAME, 'dmtv.eth']);
  assert.deepEqual([next.pins[0].status, next.pins[0].source.commit, next.pins[0].siteAt], ['pinned', '900f703', '2026-12-31T11:00:00Z']);
  assert.deepEqual(addSitePin(next, pin(B, '2027-01-01T00:00:00Z')).pins.map(row => row.cid), [A, B]);
});

test('every Supporter project has a protected site version from its own repository, and the City from its manifest', async () => {
  const ledger = JSON.parse(await readFile(new URL('../data/agency-pins.json', import.meta.url)));
  const publication = JSON.parse(await readFile(new URL('../data/ens-publication.json', import.meta.url)));
  for (const { name, repo } of supporterProjects(publication)) {
    const newest = newestSitePin(ledger, name);
    assert.ok(newest && newest.uri === `ipfs://${newest.cid}` && !Number.isNaN(Date.parse(newest.siteAt)), `${name} has no dated site pin`);
    assert.equal(newest.source?.repo, repo, `${name} site pin comes from another repository`);
  }
  const city = newestSitePin(ledger, 'decentagency.eth');
  assert.equal(city.source.repo, 'A-Decent-Agency/a-decent-agency.github.io');
  assert.match(city.source.commit, /^[0-9a-f]{40}$/);
  assert.equal(newestSitePin(ledger, 'decentcity.decentagency.eth')?.cid, city.cid, '🌳 decentcity serves the same City site');
});

test('the City pin covers both City names and is current only when both have the manifest CID', async () => {
  const sha = 'f'.repeat(40), manifest = { cid: B, sha, pinnedAt: '2026-12-31T12:00:00Z', fileCount: 3 };
  const fetcher = async () => new Response(JSON.stringify(manifest));
  const old = { cid: C, label: 'City', uri: `ipfs://${C}`, status: 'pinned', ens: ['decentagency.eth'], siteAt: '2026-12-31T11:00:00Z' };
  const first = await cityPin({ format: 'decentcanopy-agency-pins', pins: [old] }, fetcher);
  assert.equal(first.result.status, 'pinned');
  assert.deepEqual(first.ledger.pins.at(-1).ens, ['decentagency.eth', 'decentcity.decentagency.eth']);
  assert.equal((await cityPin(first.ledger, fetcher)).result.status, 'current');
  const rootOnly = { ...first.ledger, pins: [{ ...first.ledger.pins.at(-1), ens: ['decentagency.eth'] }] };
  const merged = await cityPin(rootOnly, fetcher);
  assert.deepEqual([merged.result.status, merged.ledger.pins.length, merged.ledger.pins[0].ens.length], ['pinned', 1, 2]);
});

test('Supporter projects come from published profiles and Pages artifacts replay only setup and shell steps', () => {
  const publication = { profiles: {
    'dmtv.decentagency.eth': { records: { supporter: 'x', 'com.github': 'A-Decent-Agency/DMTv' } },
    'plain.decentagency.eth': { records: { 'com.github': 'A/plain' } },
    'bad.decentagency.eth': { records: { supporter: 'x', 'com.github': 'not a repo' } } } };
  assert.deepEqual(supporterProjects(publication), [{ name: NAME, repo: 'A-Decent-Agency/DMTv' }]);
  assert.deepEqual(supporterProjects(publication, ['dmtv']).length, 1);
  assert.deepEqual(supporterProjects(publication, ['a-decent-agency/dmtv']).length, 1);
  assert.deepEqual(supporterProjects(publication, ['other']), []);
  const job = steps => [{ file: 'pages.yml', doc: { jobs: { verify: { steps: [{ run: 'npm test' }] }, deploy: { defaults: { run: { 'working-directory': 'web' } }, steps } } } }];
  const upload = { uses: 'actions/upload-pages-artifact@v3', with: { path: './dist/' } };
  assert.deepEqual(pagesArtifactPlan(job([{ uses: 'actions/checkout@v4' }, { name: 'Build', run: 'node build.mjs' }, upload, { run: 'echo after' }])),
    { file: 'pages.yml', job: 'deploy', path: 'dist', run: [{ name: 'Build', run: 'node build.mjs', cwd: 'web' }] });
  assert.equal(pagesArtifactPlan(job([{ uses: 'actions/upload-pages-artifact@v3' }])).path, '_site');
  assert.throws(() => pagesArtifactPlan(job([{ uses: 'some/action@v1' }, upload])), /cannot replay/);
  assert.throws(() => pagesArtifactPlan(job([{ run: 'echo ${{ secrets.X }}' }, upload])), /expressions/);
  assert.throws(() => pagesArtifactPlan(job([{ uses: 'actions/upload-pages-artifact@v3', with: { path: '../x' } }])), /artifact path/);
  assert.throws(() => pagesArtifactPlan([]), /No Pages workflow/);
  assert.deepEqual(['index.html', '.nojekyll', 'a/.hidden', '.github/x.yml', '.git/HEAD'].map(rel => [servedPath(rel), artifactPath(rel)]),
    [[true, true], [false, true], [false, true], [false, false], [false, false]]);
});
