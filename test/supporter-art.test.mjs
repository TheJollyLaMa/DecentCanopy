import test from 'node:test';
import assert from 'node:assert/strict';
import { IPFS_GATEWAYS, LOCAL_GATEWAY, TOKEN_PLACEHOLDER, artSources, ipfsPath, readTokenMetadata, showArt }
  from '../scripts/supporter-art.mjs';

const cid = 'bafkreiaoxs262oeloihgwcyo2wvdabwyp37w7fbzl4n46yj42dmkbqfx6u';
const basketLogo = 'https://thejollylama.github.io/DecentCanopy/assets/creator-canopy/logos/decent-baskets.webp';

function fakeImage() {
  const listeners = {}, classes = new Set();
  const img = { src: '', alt: 'Token #83', loading: 'lazy', dataset: {}, isConnected: true, tried: [],
    classList: { toggle: (name, on) => on ? classes.add(name) : classes.delete(name), contains: name => classes.has(name) },
    addEventListener: (name, fn) => { listeners[name] = fn; },
    getAttribute: name => name === 'src' ? img.src : null,
    fail() { img.tried.push(img.src); listeners.error(); },
    load() { listeners.load(); } };
  return img;
}
const fakeTimers = () => {
  const pending = [];
  return { pending, setTimeout: (fn, ms) => pending.push({ fn, ms }), clearTimeout: () => {}, run: () => pending.shift()?.fn() };
};

test('token art tries IPFS Desktop first when Canopy pinning is on, then public gateways, then the creator gateway', () => {
  const dedicated = `https://maroon-improved-elk-171.mypinata.cloud/ipfs/${cid}`;
  assert.deepEqual(artSources([`https://ipfs.io/ipfs/${cid}`, dedicated], { local: true }),
    [LOCAL_GATEWAY + cid, ...IPFS_GATEWAYS.map(g => g + cid), dedicated]);
  assert.deepEqual(artSources(`ipfs://${cid}`), IPFS_GATEWAYS.map(g => g + cid), 'no local gateway unless Canopy pinning is on');
  assert.equal(ipfsPath(`https://${cid}.ipfs.dweb.link/a%20b.png`), `${cid}/a%20b.png`);
  assert.equal(ipfsPath(`ipfs://${cid}/../secret`), '');
  assert.deepEqual(artSources(['javascript:alert(1)', 'http://example.org/x.png', '']), []);
});

test('failed token art steps through every gateway and ends on the neutral placeholder, never a project logo', async () => {
  const img = fakeImage(), timers = fakeTimers();
  let asked = 0;
  showArt(img, [`https://ipfs.io/ipfs/${cid}`], { local: false, timers, resolve: async () => { asked++; return ''; } });
  for (let i = 0; i < IPFS_GATEWAYS.length; i++) img.fail();
  assert.deepEqual(img.tried, IPFS_GATEWAYS.map(g => g + cid), 'the next gateway is tried after each failure');
  assert.equal(img.src, TOKEN_PLACEHOLDER);
  assert.notEqual(img.src, basketLogo);
  assert.ok(img.classList.contains('is-art-placeholder'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(asked, 1, 'on-chain metadata is asked for once');
  assert.equal(timers.pending.length, 1, 'the art is retried later');
  timers.run();
  assert.equal(img.src, IPFS_GATEWAYS[0] + cid);
  img.load();
  assert.equal(img.classList.contains('is-art-placeholder'), false);
});

test('a token missing from the snapshot shows the art from its on-chain metadata', async () => {
  const img = fakeImage(), front = 'ipfs://bafkreicbgh3g2o2tt55rrtc4difp5hfohn7nvefbns6egyjtpf2k5kp76y';
  showArt(img, [], { local: false, timers: fakeTimers(), resolve: async () => front });
  assert.equal(img.src, TOKEN_PLACEHOLDER);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(img.src, IPFS_GATEWAYS[0] + front.slice(7));
});

test('an unreachable IPFS Desktop gateway hands over to public gateways after a short wait', () => {
  const img = fakeImage(), timers = fakeTimers();
  showArt(img, `ipfs://${cid}`, { local: true, timers });
  assert.equal(img.src, LOCAL_GATEWAY + cid);
  assert.equal(timers.pending[0].ms, 6000);
  timers.run();
  assert.equal(img.src, IPFS_GATEWAYS[0] + cid);
});

test('token metadata reads try the next gateway and expand ERC-1155 ids', async () => {
  const requests = [];
  const metadata = await readTokenMetadata('ipfs://series/{id}.json', 88, { fetchImpl: async url => {
    requests.push(url);
    if (requests.length === 1) return { ok: false, status: 429 };
    return { ok: true, text: async () => JSON.stringify({ name: 'growecosystems Supporter' }) };
  } });
  const path = `series/${'58'.padStart(64, '0')}.json`;
  assert.deepEqual(requests, IPFS_GATEWAYS.slice(0, 2).map(g => g + path));
  assert.equal(metadata.name, 'growecosystems Supporter');
  await assert.rejects(readTokenMetadata('ipfs://gone', 1, { fetchImpl: async () => ({ ok: false, status: 429 }) }),
    /Metadata unavailable \(.*HTTP 429/);
});
