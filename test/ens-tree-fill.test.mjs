import test from 'node:test';
import assert from 'node:assert/strict';
import { CITY_DESCRIPTION, CITY_NAME, shortText, treeFillRequests } from '../scripts/ens-tree-fill.mjs';
import { createRequire } from 'node:module';

globalThis.DecentCreatorImages = createRequire(import.meta.url)('../scripts/creator-images.js');

const ALICE = '0x' + 'a'.repeat(40), BOB = '0x' + 'b'.repeat(40), NFT = '0x' + 'c'.repeat(40);
const SITE = 'ipfs://bafybeieqbf5go64lqxu6vk5pkqjsquvxnepqii74zsthyxejla5erx4lxi';
const publication = { parent: 'decentagency.eth', profiles: { 'decentagency.eth': {}, 'taken.decentagency.eth': {} },
  projects: [{ id: 'catalog-1', names: ['dreach.decentagency.eth'] }] };
const creators = [
  { wallet: ALICE.toUpperCase().replace('0X', '0x'), name: 'Alice Ü', bio: 'Builds  gardens.\n Plants seeds.', avatar: 'ipfs://bafkreialice',
    projects: [
      { key: 'garden', name: 'Garden', description: 'A garden.', image: 'javascript:alert(1)', repositories: ['https://github.com/alice/garden'] },
      { key: 'reach', name: 'DReach', description: 'Already named.' },
      { key: 'hut', name: 'Hut', ens: 'hut.decentagency.eth' },
      { key: 'site', name: 'Site Project', website: 'https://site.example/' }] },
  { wallet: BOB, name: 'Taken', bio: '', projects: [] },
  { wallet: 'not-a-wallet', name: 'Nobody' }];
const manifest = { version: 1, links: [
  { kind: 'creator', slug: 'alice', entity: `decent-creator:${ALICE}` },
  { kind: 'project', slug: 'alice/garden', entity: `decent-project:${ALICE}:garden` }] };

test('🌳 fill names the City, each creator and each unnamed project from public Canopy data, held by the Agency', () => {
  const supporters = new Map([[`decent-project:${ALICE}:garden`, `eip155:8453/erc1155:${NFT}/85`]]);
  const { requests, rows, skipped } = treeFillRequests({ publication, creators, manifest, supporters, cityAvatar: 'https://euc.li/decentagency.eth',
    cityPin: SITE, sitePin: name => name === 'site-project.decentagency.eth' ? SITE : '',
    catalogId: (wallet, key) => wallet === ALICE && key === 'reach' ? 'catalog-1' : '' });
  assert.deepEqual(rows.map(row => [row.kind, row.label]), [['city', 'decentcity'], ['creator', 'alice'], ['project', 'garden'], ['project', 'site-project']]);
  assert.ok(requests.every(row => row.project === 'decentagency.eth' && !row.address));
  const [city, alice, garden, site] = requests;
  assert.deepEqual(city, { project: 'decentagency.eth', name: CITY_NAME, contenthash: SITE, records: { description: CITY_DESCRIPTION,
    url: 'https://decentagency.space/', avatar: 'https://euc.li/decentagency.eth' } });
  assert.deepEqual(alice, { project: 'decentagency.eth', name: 'alice.decentagency.eth', wallet: ALICE, records: {
    description: 'Builds gardens. Plants seeds.', avatar: 'ipfs://bafkreialice', url: 'https://decentagency.space/go/alice/', 'com.github': 'alice' } });
  assert.deepEqual(garden.records, { description: 'A garden.', url: 'https://decentagency.space/go/alice/garden/', supporter: `eip155:8453/erc1155:${NFT}/85` });
  assert.ok(!('contenthash' in garden) && !('wallet' in garden), 'Projects get a site only from a protected pin and never the creator wallet');
  assert.deepEqual([site.records.url, site.contenthash], ['https://site.example/', SITE]);
  assert.deepEqual(skipped, [{ name: 'taken.decentagency.eth', title: 'Taken', reason: 'exists' }]);
});

test('🌳 fill falls back to a Canopy deep link, rejects an unsafe slug and skips in-batch collisions', () => {
  const bad = { version: 1, links: [{ kind: 'creator', slug: '../x', entity: `decent-creator:${ALICE}` }] };
  const twins = [{ wallet: ALICE, name: 'Same', projects: [] }, { wallet: BOB, name: 'Same!', projects: [] }];
  const { requests, skipped } = treeFillRequests({ publication, creators: twins, manifest: bad });
  assert.equal(requests[1].records.url, `https://thejollylama.github.io/DecentCanopy/?canopy=creators&view=1&entity=decent-creator%3A${ALICE}&details=1`);
  assert.deepEqual(skipped.map(row => [row.name, row.reason]), [['same.decentagency.eth', 'exists']]);
  assert.ok(!('contenthash' in requests[0]) && !('avatar' in requests[0].records), 'No City pin or avatar means no such record');
  assert.throws(() => treeFillRequests({ publication: { ...publication, parent: 'other.eth' } }), /snapshot/);
});

test('short descriptions cut at a sentence or word and stay within the limit', () => {
  assert.equal(shortText('  One.  Two  '), 'One. Two');
  const long = `${'Word '.repeat(20)}end. ${'More '.repeat(30)}`;
  assert.equal(shortText(long), `${'Word '.repeat(20)}end.`);
  const words = shortText('x'.repeat(10) + ' ' + 'y'.repeat(200));
  assert.ok(words.length <= 140 && words.endsWith('…'));
});

test('🌳 fill never publishes a retired Artizen logo as an avatar, and publishes none if the guard is missing', () => {
  const artfi = [{ wallet: ALICE, name: 'Alice', avatar: 'https://example.org/Artizen_Logo.png',
    projects: [{ key: 'artfi', name: 'ArtFi', image: 'https://euc.li/artfi.thejollylama.eth' }] }];
  const fill = cityAvatar => treeFillRequests({ publication, creators: artfi, cityAvatar }).requests.map(row => row.records.avatar);
  assert.deepEqual(fill('https://euc.li/artfi.thejollylama.eth/h'), [undefined, undefined, undefined]);
  const guard = globalThis.DecentCreatorImages;
  try {
    delete globalThis.DecentCreatorImages;
    assert.deepEqual(fill('https://euc.li/decentagency.eth'), [undefined, undefined, undefined]);
  } finally { globalThis.DecentCreatorImages = guard; }
  assert.deepEqual(fill('https://euc.li/decentagency.eth'), ['https://euc.li/decentagency.eth', undefined, undefined]);
});
