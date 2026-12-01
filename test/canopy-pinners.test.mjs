import assert from 'node:assert/strict';
import test from 'node:test';
import { canopyWeb, dayStanding, imageSources, manifestBatches, networkSummary, pinnerHealth, serviceBase, validateCanopyManifest,
  validatePinnerState } from '../scripts/canopy-pinners.mjs';
import { PINNER_POLICY } from '../scripts/vendor/busking/pinner-client.mjs';

const NOW = Date.parse('2026-06-10T12:00:00Z');
const cid = index => `bafkrei${[...index.toString(32)].map(digit => 'abcdefghijklmnopqrstuvwxyz234567'[parseInt(digit, 32)]).join('').padStart(52, 'a')}`;
const pinner = (overrides = {}) => ({ wallet: '0x2222222222222222222222222222222222222222', peerId: '12D3KooWexample', status: 'active',
  successfulChecks: 20, failedChecks: 0, lastVerifiedAt: new Date(NOW - 3600000).toISOString(), lastCheck: { ok: true }, ...overrides });
const state = (overrides = {}) => ({ chainId: 8453, app: 'decentcanopy', routerAddress: '0x8ecca903e2a6daa8ccbb933700e4f2c58c44a4b5',
  ownerWallet: '0x807061df657a7697c04045da7d16d941861caabc', revision: 3, policy: { ...PINNER_POLICY }, participants: [pinner()], ...overrides });
function manifest(apps) {
  const entries = [];
  for (const [app, count] of Object.entries(apps)) {
    for (let i = 0; i < count; i++) entries.push({ cid: cid(entries.length), apps: [app], kinds: [app === 'decentbusking' ? 'audio' : 'dnft-metadata'] });
  }
  return { schema: 'decentcanopy/pin-manifest/v1', schemaVersion: 1, chainId: 8453, generatedAt: '2026-06-10T00:00:00Z',
    entryCount: entries.length, apps, entries };
}

test('only the Canopy instance of the shared verifier is accepted', () => {
  assert.equal(validatePinnerState(state()).revision, 3);
  for (const bad of [state({ app: 'decentbusking' }), state({ chainId: 1 }), state({ routerAddress: '0x0000000000000000000000000000000000000001' }),
    state({ policy: { ...PINNER_POLICY, minimumChecks: 1 } }), state({ participants: [pinner({ status: 'approved' })] })]) {
    assert.throws(() => validatePinnerState(bad), /does not match/);
  }
  assert.equal(serviceBase('https://decentbusking.onrender.com/'), 'https://decentbusking.onrender.com');
  assert.throws(() => serviceBase('http://decentbusking.onrender.com'));
});

test('large manifests pin in batches the vendored pinner accepts', () => {
  const large = manifest({ decentbusking: 1700, decentmarket: 800 });
  assert.deepEqual(manifestBatches(large).map(batch => batch.entries.length), [1000, 1000, 500]);
  assert.ok(manifestBatches(large).every(batch => batch.chainId === 8453 && batch.schemaVersion === 1));
  assert.throws(() => validateCanopyManifest({ ...large, entryCount: 1 }), /Invalid Canopy pin manifest/);
  assert.throws(() => manifestBatches(large, 1001), /Invalid batch size/);
});

test('the Canopy web is thickest around DecentBusking and DecentMarket', () => {
  const web = canopyWeb(manifest({ decentbusking: 339, decentmarket: 208, decentcanopy: 13 }));
  assert.deepEqual(web.map(app => app.app), ['decentbusking', 'decentmarket', 'decentcanopy']);
  assert.ok(web[0].width > web[1].width && web[1].width > web[2].width);
  assert.ok(web[0].strands > web[2].strands);
  assert.equal(web[0].strands, 7);
  assert.deepEqual(web[0].kinds, { audio: 339 });
  assert.equal(web[1].ens, 'decentmarket.decentagency.eth');
});

test('node health and campaign-day standing follow the 20 checks at 90% rule', () => {
  assert.equal(pinnerHealth(pinner(), NOW), 'verified');
  assert.equal(pinnerHealth(pinner({ lastVerifiedAt: new Date(NOW - 2 * 86400000).toISOString() }), NOW), 'unverified');
  assert.equal(pinnerHealth(pinner({ lastCheck: { ok: false } }), NOW), 'degraded');
  assert.equal(pinnerHealth(pinner({ status: 'pending' }), NOW), 'pending');
  assert.deepEqual(networkSummary([pinner(), pinner({ status: 'pending' })], NOW), { enrolled: 2, approved: 1, verified: 1 });
  assert.equal(dayStanding(pinner({ successfulChecks: 19 })).checksOk, false);
  assert.deepEqual(dayStanding(pinner({ successfulChecks: 18, failedChecks: 2 })),
    { total: 20, availabilityPct: 90, checksOk: true, availabilityOk: true });
  assert.equal(dayStanding(pinner({ successfulChecks: 17, failedChecks: 3 })).availabilityOk, false);
});

test('IPFS portraits try the Pinata gateway before rate-limited public gateways', () => {
  assert.deepEqual(imageSources('https://ipfs.io/ipfs/bafyavatar/img/ens/market-avatar.png'),
    ['https://gateway.pinata.cloud/ipfs/bafyavatar/img/ens/market-avatar.png', 'https://ipfs.io/ipfs/bafyavatar/img/ens/market-avatar.png']);
  assert.deepEqual(imageSources('ipfs://ipfs/bafyavatar'), ['https://gateway.pinata.cloud/ipfs/bafyavatar']);
  assert.deepEqual(imageSources('assets/decentcanopy-ens-avatar.jpg'), ['assets/decentcanopy-ens-avatar.jpg']);
  assert.deepEqual(imageSources(null), []);
});
