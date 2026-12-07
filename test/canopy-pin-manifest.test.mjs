import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildManifest, cidOf, lastKnownProgram, scanRegistry, supporterSeeds, validateBranches, validateManifest } from '../scripts/canopy-pin-manifest.mjs';

const branches = JSON.parse(readFileSync(new URL('../data/pinning-branches.json', import.meta.url), 'utf8'));

const cid = letter => `bafkrei${letter.repeat(52)}`;
const qm = `Qm${'a'.repeat(44)}`;
const files = {
  site: { cid: cid('a') },
  backup: { cid: cid('b') },
  agencyPins: { pins: [{ cid: cid('c'), label: 'DecentMarket site', status: 'pinned', source: { repo: 'TheJollyLaMa/DecentMarket' } },
    { cid: cid('x'), label: 'Failed pin', status: 'failed' }] },
  ensDeployments: { deployments: [{ name: 'decentcalendar.decentagency.eth', repo: 'TheJollyLaMa/DecentCalendar', siteCid: cid('d'),
    records: { avatar: `ipfs://${cid('e')}/avatar.png`, banner: `https://ipfs.io/ipfs/${cid('f')}`, url: 'https://example.com' } }] },
  creators: { creators: [{ cid: cid('g'), record: { name: 'Jolly', avatar: `https://ipfs.io/ipfs/${cid('h')}`,
    projects: [{ name: 'Bean', image: `ipfs://${cid('i')}` }] } }] },
  supporterDnfts: { tokens: [
    { chainId: 8453, name: 'DMTv Supporter', metadataUri: `https://ipfs.io/ipfs/${qm}`, image: `https://ipfs.io/ipfs/${cid('j')}`,
      projects: [{ repo: 'a-decent-agency/dmtv' }], properties: { code_archive_cid: cid('k'), site_cid: cid('l') } },
    { chainId: 10, name: 'Old Optimism Supporter', metadataUri: `ipfs://${cid('y')}` }] },
};

test('only real IPFS references count as pinnable data', () => {
  assert.equal(cidOf(`ipfs://${qm}/a.png`), qm);
  assert.equal(cidOf(`https://${cid('a')}.ipfs.dweb.link/`), cid('a'));
  assert.equal(cidOf(`https://cdn.example/f169/${cid('a')}`), '', 'a CDN path that merely contains a CID is not an IPFS link');
  assert.equal(cidOf('bafkreishort'), '');
});

test('the Canopy manifest envelops Canopy, creator, ENS, Supporter DNFT and Market data on Base only', () => {
  const registry = { tokens: [{ tokenId: '1', kind: 0, metadataCid: qm, name: 'DMTv Supporter', project: 'a-decent-agency/dmtv',
    cids: [{ cid: cid('m'), key: 'animation_url' }], status: 'resolved' }, { tokenId: '0', kind: 1, metadataCid: cid('n'),
    cids: [{ cid: cid('o'), key: 'image' }], status: 'resolved' }] };
  const programs = { decentbusking: { entries: [{ cid: cid('p'), kinds: ['audio'] }, { cid: cid('j'), kinds: ['album'] }] } };
  const manifest = buildManifest({ files, registry, branches, programs, sources: {}, generatedAt: '2026-12-01T00:00:00.000Z' });
  const byCid = Object.fromEntries(manifest.entries.map(entry => [entry.cid, entry]));
  assert.equal(manifest.schema, 'decentcanopy/pin-manifest/v1');
  assert.equal(manifest.schemaVersion, 1);
  assert.deepEqual(byCid[cid('a')].kinds, ['site']);
  assert.deepEqual(byCid[cid('c')].apps, ['decentmarket']);
  assert.ok(!byCid[cid('x')] && !byCid[cid('y')], 'failed pins and non-Base tokens stay out');
  assert.deepEqual(byCid[cid('e')].kinds, ['ens-avatar']);
  assert.deepEqual(byCid[cid('f')].kinds, ['ens-banner']);
  assert.deepEqual(byCid[cid('h')].kinds, ['creator-media']);
  assert.deepEqual(byCid[cid('i')].kinds, ['project-media']);
  assert.deepEqual(byCid[qm].sources, ['decentcanopy', 'dnft-registry'], 'one CID merges every source that references it');
  assert.deepEqual(byCid[cid('k')].kinds, ['code-archive']);
  assert.deepEqual(byCid[cid('l')].kinds, ['project-site']);
  assert.deepEqual(byCid[cid('o')].kinds, ['achievement']);
  assert.ok(!byCid[cid('j')] && !byCid[cid('p')], 'CIDs another live program rewards are not paid twice');
  assert.equal(manifest.apps.decentbusking, undefined);
  const busking = manifest.branches.find(branch => branch.id === 'decentbusking');
  assert.deepEqual([busking.entryCount, busking.kinds, busking.sharedApps, busking.sharedCids],
    [2, { album: 1, audio: 1 }, { decentmarket: 1 }, [cid('j')]], 'the map still sees Busking and what it shares with Market');
  assert.equal(busking.manifestUrl, undefined);
  assert.equal(manifest.branches.find(branch => branch.id === 'decentcanopy').entryCount, manifest.entryCount);
  assert.deepEqual(manifest.branches.find(branch => branch.id === 'bignuten'), { ...branches.branches[2], entryCount: 0 });
  assert.equal(manifest.entryCount, manifest.entries.length);
  assert.throws(() => validateManifest({ ...manifest, entries: [...manifest.entries, manifest.entries[0]], entryCount: manifest.entryCount + 1 }), /Invalid/);
});

test('registry scans reuse Supporter snapshots and immutable metadata and keep unresolved tokens pinnable by metadata CID', async () => {
  const uris = [`ipfs://${qm}`, `ipfs://${cid('q')}`, 'https://example.com/1.json'];
  let fetches = 0;
  const registry = await scanRegistry({
    call: async (method, id) => method === 'nextTokenId' ? 3n : method === 'kindOf' ? 0n : uris[id],
    fetchImpl: async () => { fetches++; return new Response('nope', { status: 504 }); },
    seeds: supporterSeeds({ tokens: [{ chainId: 8453, contract: '0xe63ec9f8228720baac2fd528c0a6d06b3dc5439b', name: 'Seeded',
      metadataUri: `https://ipfs.io/ipfs/${qm}`, image: `ipfs://${cid('r')}`, projects: [{ repo: 'a-decent-agency/dmtv' }] }] }) });
  assert.equal(registry.tokens[0].name, 'Seeded');
  assert.equal(registry.tokens[0].project, 'a-decent-agency/dmtv');
  assert.deepEqual(registry.tokens[0].cids, [{ cid: cid('r'), key: 'image' }]);
  assert.equal(registry.tokens[1].status, 'unresolved');
  assert.equal(registry.tokens[1].metadataCid, cid('q'));
  assert.equal(registry.tokens[2].status, 'not-ipfs');
  assert.equal(fetches, 3, 'only the uncached token tries each gateway');
});

test('the branch registry names one Canopy branch and only HTTPS program links', () => {
  assert.equal(validateBranches(branches).length, 3);
  const swap = (index, patch) => ({ ...branches, branches: branches.branches.map((branch, i) => i === index ? { ...branch, ...patch } : branch) });
  for (const bad of [swap(0, { id: 'canopy' }), swap(1, { joinUrl: 'http://example.com' }), swap(2, { program: 'soon' }),
    swap(2, { affiliation: 'friend' }), swap(1, { id: 'bignuten' }), { ...branches, schema: 'x' }]) {
    assert.throws(() => validateBranches(bad), /invalid|Invalid/);
  }
});

test('a Busking outage keeps the last split instead of moving its CIDs into Canopy rewards', () => {
  const programs = { decentbusking: { entries: [{ cid: cid('j'), kinds: ['album'] }, { cid: cid('p'), kinds: ['audio'] }] } };
  const before = buildManifest({ files, registry: { tokens: [] }, branches, programs, sources: {} });
  const stale = lastKnownProgram(before, 'decentbusking');
  assert.deepEqual([stale.entryCount, stale.kinds], [2, { album: 1, audio: 1 }]);
  const after = buildManifest({ files, registry: { tokens: [] }, branches, programs: { decentbusking: stale }, sources: {} });
  assert.deepEqual(after.entries.map(entry => entry.cid), before.entries.map(entry => entry.cid));
  assert.equal(after.branches.find(branch => branch.id === 'decentbusking').entryCount, 2);
  const legacy = { entries: [{ cid: cid('j'), sources: ['decentbusking', 'decentcanopy'], kinds: ['album'] }, { cid: cid('a'), sources: ['decentcanopy'] }] };
  assert.deepEqual(lastKnownProgram(legacy, 'decentbusking').entries.map(entry => entry.cid), [cid('j')]);
});

test('published ENS readbacks add current sites and art without dropping older pins or taking Busking rewards', () => {
  const programs = { decentbusking: { entries: [{ cid: cid('j'), kinds: ['audio'] }] } };
  const before = buildManifest({ files, registry: { tokens: [] }, branches, programs, sources: {} });
  const ensPublication = { profiles: { 'test.decentagency.eth': { records: {
    contenthash: `ipfs://${cid('q')}`, avatar: `ipfs://${cid('r')}/avatar.png`,
    header: `ipfs://${cid('r')}/header.png`, 'com.github': 'TheJollyLaMa/DecentCanopy',
  } } } };
  const after = buildManifest({ files: { ...files, ensPublication }, registry: { tokens: [] }, branches, programs, sources: {} });
  const byCid = new Map(after.entries.map(entry => [entry.cid, entry]));
  for (const entry of before.entries) assert.ok(byCid.has(entry.cid), entry.cid);
  assert.deepEqual(byCid.get(cid('r')).kinds, ['ens-avatar', 'ens-banner']);
  assert.deepEqual(byCid.get(cid('q')).kinds, ['project-site']);
  assert.deepEqual(after.branches.find(branch => branch.id === 'decentbusking'), before.branches.find(branch => branch.id === 'decentbusking'));
});
