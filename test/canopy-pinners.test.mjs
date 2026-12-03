import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { branchPinners, canopyWeb, dayStanding, imageSources, networkSummary, pinInLanes, pinnerHealth, pinningBranches, pinOrder, serviceBase,
  validateCanopyManifest, validatePinnerState, pinningCampaignEntries } from '../scripts/canopy-pinners.mjs';
import { CANOPY_CAMPAIGN_KINDS } from '../scripts/canopy-campaign-rules.mjs';
import { pinCommunityManifest, PINNER_POLICY } from '../scripts/vendor/busking/pinner-client.mjs';

const NOW = Date.parse('2026-06-10T12:00:00Z');

test('the pinner map lists open pinning campaigns from both apps, not referrals or drafts', () => {
  const busking = { id: 'busking', title: 'Pin music', template: 'pinner', status: 'published',
    startsAt: '2026-06-09T05:00:00Z', endsAt: '2026-06-23T05:00:00Z' };
  const kind = CANOPY_CAMPAIGN_KINDS.pinner;
  const canopy = { ...busking, id: 'canopy', title: 'Pin Canopy', application: 'decentcanopy',
    qualificationVersion: kind.version, fund: kind.fund, asset: 'eth', rewardUnits: '1000', maxAwards: 2, qualifyingDays: 10 };
  const entries = pinningCampaignEntries([busking, canopy, { ...busking, id: 'draft', status: 'draft' },
    { ...busking, id: 'referral', template: 'musician-referral' }, { ...busking, id: 'ended', endsAt: '2026-06-10T05:00:00Z' }], NOW);
  assert.deepEqual(entries.map(c => c.campaignId), ['canopy', 'busking']);
});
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

test('pinning runs in parallel lanes and keeps every failure', async () => {
  const entries = Array.from({ length: 13 }, (_, index) => ({ cid: cid(index), apps: ['decentmarket'] }));
  let active = 0, peak = 0;
  const progress = [];
  const result = await pinInLanes(entries, async entry => {
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setTimeout(resolve, 2));
    active--;
    if (entry.cid === cid(3)) throw new Error('offline');
    return entry.cid === cid(5) ? { successes: [], failures: [{ cid: entry.cid, error: 'no pin' }] } : { successes: [entry.cid], failures: [] };
  }, { lanes: 4, onProgress: ({ completed, total }) => progress.push(`${completed}/${total}`) });
  assert.equal(peak, 4);
  assert.equal(result.successes.length, 11);
  assert.deepEqual(result.failures.map(failure => failure.error).sort(), ['no pin', 'offline']);
  assert.equal(progress.at(-1), '13/13');
  assert.deepEqual(await pinInLanes([], () => { throw new Error('unused'); }), { successes: [], failures: [] });
  await assert.rejects(pinInLanes(entries, () => {}, { lanes: 0 }), /Invalid pin lanes/);
  assert.throws(() => validateCanopyManifest({ ...manifest({ decentmarket: 2 }), entryCount: 1 }), /Invalid Canopy pin manifest/);
});

test('records pin before site builds and code archives', () => {
  const entries = [{ cid: 'a', kinds: ['project-site'] }, { cid: 'b', kinds: ['dnft-metadata'] }, { cid: 'c', kinds: ['code-archive', 'dnft-image'] },
    { cid: 'd', kinds: ['ens-avatar'] }];
  assert.deepEqual(pinOrder(entries).map(entry => entry.cid), ['b', 'd', 'a', 'c']);
});

// A fake IPFS Desktop + gateways: pin/add hangs like a CID nobody advertises on the DHT unless `found` holds it.
function fakeIpfs({ found = [], gateways = {}, lose = [] } = {}) {
  const calls = [], pinned = new Set(), local = new Set();
  const fetchImpl = async (url, options = {}) => {
    const { pathname, searchParams, origin } = new URL(url);
    calls.push(`${origin === 'http://127.0.0.1:5001' ? '' : origin}${pathname}`);
    const cidArg = searchParams.get('arg');
    if (pathname === '/api/v0/pin/add') {
      if (found.includes(cidArg) || local.has(cidArg)) { pinned.add(cidArg); return new Response('{}'); }
      return new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason)));
    }
    if (pathname.startsWith('/ipfs/')) {
      const status = gateways[origin] || 404;
      return new Response(status === 200 ? 'car' : 'no', { status, headers: { 'content-type': status === 200 ? 'application/vnd.ipld.car; version=1' : 'text/html' } });
    }
    if (pathname === '/api/v0/dag/import') {
      const root = calls.at(-2).split('/ipfs/')[1];
      local.add(root);
      if (!lose.includes(root)) pinned.add(root);
      return new Response(JSON.stringify({ Root: { Cid: { '/': root }, PinErrorMsg: '' } }));
    }
    if (pathname === '/api/v0/pin/ls') return new Response(JSON.stringify({ Keys: pinned.has(cidArg) ? { [cidArg]: { Type: 'recursive' } } : {} }));
    throw new Error(`unexpected ${url}`);
  };
  return { calls, fetchImpl };
}

test('a CID nobody advertises is copied from the next gateway instead of holding its lane', async () => {
  const [held, orphan] = [cid(1), cid(2)];
  const ipfs = fakeIpfs({ found: [held], gateways: { 'https://gateway.pinata.cloud': 403, 'https://ipfs.filebase.io': 200 } });
  const options = { provider: 'local', fetchImpl: ipfs.fetchImpl, gatewayAfterMs: 5, pinTimeoutMs: 60000,
    carGatewayUrl: ['https://gateway.pinata.cloud', 'https://ipfs.filebase.io'] };
  const started = Date.now();
  const result = await pinCommunityManifest({ ...options, manifest: { schemaVersion: 1, entries: [{ cid: held }, { cid: orphan }] } });
  assert.deepEqual(result.successes, [held, orphan]);
  assert.ok(Date.now() - started < 5000, 'the hanging pin/add was raced, not waited out');
  assert.ok(!ipfs.calls.includes(`https://gateway.pinata.cloud/ipfs/${held}`), 'held CIDs never touch a gateway');
  assert.deepEqual(ipfs.calls.filter(call => call.includes('/ipfs/')), [`https://gateway.pinata.cloud/ipfs/${orphan}`, `https://ipfs.filebase.io/ipfs/${orphan}`]);
  const missing = fakeIpfs({ gateways: { 'https://gateway.pinata.cloud': 429, 'https://ipfs.filebase.io': 404 } });
  const failed = await pinCommunityManifest({ ...options, pinTimeoutMs: 20, fetchImpl: missing.fetchImpl, manifest: { schemaVersion: 1, entries: [{ cid: orphan }] } });
  assert.match(failed.failures[0].error, /gateway\.pinata\.cloud gateway returned 429, ipfs\.filebase\.io gateway returned 404/);
  const lost = fakeIpfs({ gateways: { 'https://gateway.pinata.cloud': 200 }, lose: [orphan] });
  const repinned = await pinCommunityManifest({ ...options, fetchImpl: lost.fetchImpl, manifest: { schemaVersion: 1, entries: [{ cid: orphan }] } });
  assert.deepEqual(repinned.successes, [orphan], 'a pin missed under load is re-added from the local blocks');
  assert.equal(lost.calls.filter(call => call === '/api/v0/pin/add').length, 2);
});

const registry = JSON.parse(readFileSync(new URL('../data/pinning-branches.json', import.meta.url), 'utf8'));
const counts = { decentcanopy: { entryCount: 159 }, bignuten: { entryCount: 0 },
  decentbusking: { entryCount: 339, kinds: { audio: 321, album: 17 }, sharedApps: { decentmarket: 62 }, sharedCids: [cid(900)] } };
const canopyManifest = () => ({ ...manifest({ decentmarket: 146, decentcanopy: 13 }),
  branches: registry.branches.map(({ manifestUrl, ...branch }) => ({ ...branch, ...counts[branch.id] })) });

test('each pinning branch keeps its own program, counts and safe links', () => {
  const branches = pinningBranches(registry, canopyManifest());
  assert.deepEqual(branches.map(branch => [branch.id, branch.program, branch.entryCount]),
    [['decentcanopy', 'live', 159], ['decentbusking', 'live', 339], ['bignuten', 'planned', 0]]);
  const busking = branches[1];
  assert.equal(busking.joinUrl, 'https://thejollylama.github.io/DecentBusking/?pinning=mine');
  assert.match(busking.stateUrl, /^https:\/\/.+\/api\/pinners$/);
  assert.deepEqual(busking.sharedApps, { decentmarket: 62 });
  const unsafe = pinningBranches({ branches: [{ ...registry.branches[1], joinUrl: 'javascript:alert(1)', url: 'http://example.com' }] }, canopyManifest());
  assert.deepEqual(unsafe.map(branch => branch.id), ['decentcanopy', 'decentbusking']);
  assert.equal(unsafe[1].joinUrl, '');
  assert.equal(unsafe[1].url, '');
  assert.deepEqual(pinningBranches(null, canopyManifest()).map(branch => branch.id), ['decentcanopy', 'decentbusking', 'bignuten']);
  assert.deepEqual(pinningBranches(null, manifest({ decentmarket: 2 })).map(branch => branch.id), ['decentcanopy']);
});

test('the Canopy web is thickest around DecentBusking and DecentMarket', () => {
  const value = canopyManifest();
  const web = canopyWeb(value, pinningBranches(registry, value));
  // The hub is the Canopy, so its own records are not drawn a second time as a smaller ring node.
  assert.deepEqual(web.map(app => app.app), ['decentbusking', 'decentmarket', 'bignuten']);
  const [busking, market, nuten] = web;
  assert.ok(busking.width > market.width);
  assert.equal(busking.strands, 7);
  assert.equal(busking.branch, true);
  assert.equal(busking.share, 1);
  assert.deepEqual(busking.sharedApps, { decentmarket: 62 });
  assert.deepEqual(market.kinds, { 'dnft-metadata': 146 });
  assert.equal(market.branch, false);
  assert.equal(market.ens, 'decentmarket.decentagency.eth');
  assert.deepEqual([nuten.program, nuten.count, nuten.icon, nuten.image], ['planned', 0, '🥜', 'assets/bignuten-avatar.png']);
  assert.equal(pinningBranches({ branches: [{ ...registry.branches[2], image: 'javascript:alert(1)' }] }, value)[1].image, '');
  // A manifest from before the split already listed DecentBusking as a held app; it becomes the branch, not a duplicate.
  const legacy = manifest({ decentbusking: 339, decentmarket: 208 });
  const legacyWeb = canopyWeb(legacy, pinningBranches(registry, legacy));
  assert.equal(legacyWeb.filter(app => app.app === 'decentbusking').length, 1);
  assert.equal(legacyWeb.find(app => app.app === 'decentbusking').branch, true);
});

test('other branches\' pinner states are drawn only when they are well formed', () => {
  const busking = { chainId: 8453, app: 'decentbusking', fund: { exists: true, availableUnits: '16720000' },
    participants: [pinner(), pinner({ wallet: 'not-a-wallet' }), pinner({ status: 'approved' })] };
  const parsed = branchPinners(busking, 'decentbusking');
  assert.equal(parsed.participants.length, 1);
  assert.equal(parsed.potUnits, '16720000');
  assert.equal(branchPinners({ ...busking, app: 'decentcanopy' }, 'decentbusking'), null);
  assert.equal(branchPinners({ ...busking, chainId: 1 }, 'decentbusking'), null);
  assert.equal(branchPinners({ ...busking, fund: { exists: false } }, 'decentbusking').potUnits, '');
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
