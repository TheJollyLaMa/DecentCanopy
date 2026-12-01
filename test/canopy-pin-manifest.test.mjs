import test from 'node:test';
import assert from 'node:assert/strict';
import { buildManifest, cidOf, scanRegistry, supporterSeeds, validateManifest } from '../scripts/canopy-pin-manifest.mjs';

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

test('the Canopy manifest envelops Canopy, creator, ENS, Supporter DNFT, Market and Busking data on Base only', () => {
  const registry = { tokens: [{ tokenId: '1', kind: 0, metadataCid: qm, name: 'DMTv Supporter', project: 'a-decent-agency/dmtv',
    cids: [{ cid: cid('m'), key: 'animation_url' }], status: 'resolved' }, { tokenId: '0', kind: 1, metadataCid: cid('n'),
    cids: [{ cid: cid('o'), key: 'image' }], status: 'resolved' }] };
  const busking = { entries: [{ cid: cid('p'), kinds: ['audio'], titles: ['Song'] }, { cid: cid('j'), kinds: ['album'], titles: ['Art'] }] };
  const manifest = buildManifest({ files, registry, busking, sources: {}, generatedAt: '2026-12-01T00:00:00.000Z' });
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
  assert.deepEqual(byCid[cid('j')].apps, ['decentbusking', 'decentmarket']);
  assert.equal(manifest.apps.decentbusking, 2);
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
