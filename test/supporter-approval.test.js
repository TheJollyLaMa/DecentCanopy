'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { Wallet, id } = require('../relay/node_modules/ethers');
const Records = require('../scripts/creator-records');
const { HEAD_URL, loadPublicIndex, verifyPublicProject, prepare } = require('../scripts/prepare-supporter-approval');

const wallet = new Wallet('0x' + '44'.repeat(32));
const revision = 'a'.repeat(40);
const CID = 'bafy' + 'a'.repeat(55);

async function fixture() {
  const record = Records.validate({
    format: 'decentcanopy-creator', version: 1, consent: true, wallet: wallet.address,
    revision: 1, previousCid: null, updatedAt: '2026-10-08T12:00:00.000Z',
    name: 'Forest Maker', bio: '', website: '', avatar: '', location: null,
    projects: [{ key: 'forest', name: 'Forest', description: '', website: '', image: '', status: 'active', archiveId: '' }],
    funding: [], journey: [],
  });
  const message = Records.message(record);
  const entry = {
    record, message, signature: await wallet.signMessage(message), cid: CID, publishedAt: '2026-10-08T12:01:00.000Z',
  };
  return { version: 1, updatedAt: entry.publishedAt, creators: [entry] };
}

function response(body, status = 200) {
  return { ok: status === 200, status, text: async () => JSON.stringify(body) };
}

test('prepares an immutable public snapshot and the exact wallet-bound project approval', async () => {
  const index = await fixture(), calls = [];
  const fetchImpl = async url => {
    calls.push(url);
    return response(url === HEAD_URL ? { sha: revision } : index);
  };
  const result = await prepare(wallet.address, 'forest', fetchImpl);
  const projectId = `decent-project:${wallet.address.toLowerCase()}:forest`;
  const { creatorProjectId } = await import('../scripts/published-creator.mjs');
  assert.equal(result.project.id, projectId);
  assert.equal(creatorProjectId(wallet.address, 'forest', Records), projectId);
  assert.equal(result.project.hash, id(projectId));
  assert.deepEqual(result.proposedApproval.args, [wallet.address.toLowerCase(), projectId, true]);
  assert.equal(result.creator.recordRevision, 1);
  assert.equal(result.source, `https://github.com/TheJollyLaMa/DecentCanopy/blob/${revision}/data/decent-creators.json`);
  assert.deepEqual(calls, [
    HEAD_URL,
    `https://raw.githubusercontent.com/TheJollyLaMa/DecentCanopy/${revision}/data/decent-creators.json`,
    HEAD_URL,
  ]);
});

test('fails closed on invalid signatures, changed records, bad CIDs and duplicate wallets', async () => {
  const index = await fixture(), entry = index.creators[0];
  const cases = [
    { ...entry, signature: await new Wallet('0x' + '55'.repeat(32)).signMessage(entry.message) },
    { ...entry, record: { ...entry.record, name: 'Changed' } },
    { ...entry, cid: 'not-a-cid' },
    { ...entry, publishedAt: 'not-a-date' },
  ];
  for (const bad of cases) {
    assert.throws(() => verifyPublicProject({ ...index, creators: [bad] }, wallet.address, 'forest'));
  }
  assert.throws(() => verifyPublicProject({ ...index, creators: [entry, entry] }, wallet.address, 'forest'), /duplicate/);
  assert.throws(() => verifyPublicProject(index, wallet.address, 'missing'), /not found/);
  assert.throws(() => verifyPublicProject(index, '0x' + '66'.repeat(20), 'forest'), /not found/);
  assert.throws(() => verifyPublicProject(index, wallet.address, '../forest'), /Project key/);
  assert.throws(() => verifyPublicProject({ version: 1, creators: [] }, wallet.address, 'forest'), /index/);
});

test('does not fall back to a local index when the public source fails or changes', async () => {
  await assert.rejects(loadPublicIndex(async () => response({}, 503)), /HTTP 503/);
  let heads = 0;
  const index = await fixture();
  await assert.rejects(loadPublicIndex(async url => {
    if (url !== HEAD_URL) return response(index);
    heads++;
    return response({ sha: heads === 1 ? revision : 'b'.repeat(40) });
  }), /changed during verification/);
});

function stewardFixture() {
  const ethers = require('../relay/node_modules/ethers');
  const config = { collectionAddress: '0xe63EC9f8228720bAAC2fD528C0A6d06B3Dc5439B',
    minterAddress: `0x${'22'.repeat(20)}`, listingsAddress: `0x${'33'.repeat(20)}` };
  const features = { firstProject: 'canopy-first-project-v1', supporterContracts: { ...config, chainId: 8453 } };
  const record = { name: 'Forest', projects: [{ key: 'Forest' }] };
  const creator = wallet.address, steward = `0x${'66'.repeat(20)}`, series = Records.projectId(creator, 'Forest');
  const state = { chain: 8453n, authority: true, source: config.minterAddress, authorized: false, approved: false, fee: 1000n, limit: 0n };
  const writes = [], signer = {}, provider = { getNetwork: async () => ({ chainId: state.chain }) };
  const action = (name, check, complete) => Object.assign(async (...args) => {
    check(...args); writes.push(name);
    return { hash: name, wait: async confirmations => { assert.equal(confirmations, 2); complete(); } };
  }, { staticCall: async (...args) => check(...args) });
  const minter = {
    collection: () => config.collectionAddress, paused: () => false,
    hasRole: (role, who) => (role === ethers.ZeroHash && who === steward) ||
      (role === ethers.id('CREATOR_ROLE') && who === creator && state.authorized),
    creatorEditionLimit: who => who === creator ? state.limit : 0n,
    isCreatorProjectApproved: (who, hash) => state.authorized && state.approved && who === creator && hash === ethers.id(series),
    connect: runner => {
      assert.equal(runner, signer);
      return { ...minter, authorizeCreator: action('creator', (...args) => assert.deepEqual(args, [creator, state.want || '100']), () => { state.authorized = true; state.limit = BigInt(state.want || '100'); }),
        setCreatorProjectApproval: action('project', (...args) => assert.deepEqual(args, [creator, series, true]), () => { state.approved = true; }) };
    },
  };
  const byAddress = {
    [config.collectionAddress]: { hasRole: (role, who) => role === ethers.ZeroHash && who === config.minterAddress && state.authority },
    [config.minterAddress]: minter,
    [config.listingsAddress]: { creatorSource: () => state.source, allowedCollection: () => true, useProductCreator: () => true,
      allowedPayToken: () => true, feesConfigured: () => true, paused: () => false,
      creatorSaleFeeBps: () => state.fee, resaleFeeBps: () => 500n, feeRecipient: () => steward },
  };
  function Contract(address, abi, runner) { assert.equal(runner, provider); return byAddress[address]; }
  const options = { config, w: { address: steward, ethers: { ...ethers, Contract }, provider, signer, check: async () => {} },
    creator, key: 'Forest', editionLimit: '100', records: Records, confirm: () => true, notice: () => {},
    loadFeatures: async () => features, loadCreator: async () => ({ record, sourceRevision: revision, cid: CID }) };
  return { options, state, features, writes };
}

test('steward approves only the reviewed case-sensitive project and preserves existing authorization on retry', async () => {
  const { approveReviewedProject } = await import('../scripts/first-project-approval.mjs');
  const f = stewardFixture();
  assert.equal(await approveReviewedProject(f.options), true);
  assert.deepEqual(f.writes, ['creator', 'project']);
  f.state.approved = false;
  assert.equal(await approveReviewedProject(f.options), true);
  assert.deepEqual(f.writes, ['creator', 'project', 'project']);
  await assert.rejects(approveReviewedProject({ ...f.options, key: 'forest' }), /missing from the current signed/);
});

test('approving with no cap raises an older low creator allowance without a browser confirm', async () => {
  const { approveReviewedProject } = await import('../scripts/first-project-approval.mjs');
  const { UNCAPPED_EDITIONS } = await import('../scripts/project-approval-queue.mjs');
  const f = stewardFixture();
  Object.assign(f.state, { authorized: true, limit: 100n, want: UNCAPPED_EDITIONS });
  const { confirm, ...options } = f.options;
  assert.equal(await approveReviewedProject({ ...options, editionLimit: UNCAPPED_EDITIONS }), true);
  assert.deepEqual(f.writes, ['creator', 'project']);
  assert.equal(f.state.limit, 2n ** 64n - 1n);
});

test('approval queue counts other creators, keeps the steward own projects apart and tells creators when approved', async () => {
  const { publishedProjects, approvalQueue, approvedFor } = await import('../scripts/project-approval-queue.mjs');
  const steward = `0x${'aa'.repeat(20)}`, artist = `0x${'bb'.repeat(20)}`;
  const projects = publishedProjects({ creators: [
    { record: { wallet: steward.toUpperCase().replace('0X', '0x'), name: 'Steward', projects: [{ key: 'Mine', name: 'Mine' }] } },
    { record: { wallet: artist, name: 'Artist', projects: [{ key: 'Waiting', name: 'W8W' }, { key: 'Done' }, { key: 'Unknown' }, { key: 'bad key!' }] } },
  ] });
  assert.deepEqual(projects.map(p => p.key), ['Mine', 'Waiting', 'Done', 'Unknown']);
  const approvals = new Map([[`${steward}:Mine`, false], [`${artist}:Waiting`, false], [`${artist}:Done`, true]]);
  const queue = approvalQueue(projects, approvals, steward.toUpperCase().replace('0X', '0x'));
  assert.deepEqual(queue.others.map(p => p.name), ['W8W']);
  assert.deepEqual(queue.own.map(p => p.key), ['Mine']);
  assert.deepEqual(approvedFor(projects, approvals, artist).map(p => p.key), ['Done']);
  assert.deepEqual(approvedFor(projects, approvals, ''), []);
});

test('approved creators held to an older allowance get one lift-cap entry, counted with waiting projects', async () => {
  const { approvalQueue, queueHtml, forYouApprovalCard, UNCAPPED_EDITIONS } = await import('../scripts/project-approval-queue.mjs');
  const steward = `0x${'aa'.repeat(20)}`, capped = `0x${'bb'.repeat(20)}`, free = `0x${'cc'.repeat(20)}`, pending = `0x${'dd'.repeat(20)}`;
  const p = (wallet, key) => ({ wallet, creator: `C${wallet.slice(2, 4)}`, key, name: key });
  const projects = [p(capped, 'one'), p(capped, 'two'), p(free, 'three'), p(pending, 'four'), p(pending, 'five'), p(steward, 'mine')];
  const approvals = new Map([[`${capped}:one`, true], [`${capped}:two`, true], [`${free}:three`, true],
    [`${pending}:four`, true], [`${pending}:five`, false], [`${steward}:mine`, true]]);
  const limits = new Map([[capped, 888n], [free, BigInt(UNCAPPED_EDITIONS)], [pending, 100n], [steward, 100n]]);
  const queue = approvalQueue(projects, approvals, steward, limits);
  assert.deepEqual(queue.others.map(x => [x.key, x.cap]), [['five', undefined], ['one', '888']]);
  assert.deepEqual(queue.own.map(x => [x.key, x.cap]), [['mine', '100']]);
  assert.match(queueHtml(queue, () => '#'), /capped at 888 per series[\s\S]*⇡ Lift cap/);
  assert.match(forYouApprovalCard(p(capped, 'one'), 888n), /up to 888 editions per series/);
  assert.match(forYouApprovalCard(p(free, 'three'), BigInt(UNCAPPED_EDITIONS)), /as many editions as you like/);
});

test('wrong Base deployment, revoked collection authority and changed Market terms stop the first signature', async () => {
  const { approveReviewedProject } = await import('../scripts/first-project-approval.mjs');
  for (const [change, error] of [
    [f => { f.features.supporterContracts.listingsAddress = null; }, /match all three/],
    [f => { f.state.chain = 1n; }, /on Base/],
    [f => { f.state.authority = false; }, /collection role/],
    [f => { f.state.source = f.options.config.collectionAddress; }, /Seller listings/],
    [f => { f.state.fee = 999n; }, /fee settings/],
  ]) {
    const f = stewardFixture(); change(f);
    await assert.rejects(approveReviewedProject(f.options), error);
    assert.deepEqual(f.writes, []);
  }
});

test('a changed worker or signed publication between receipts does not authorize the project', async () => {
  const { approveReviewedProject } = await import('../scripts/first-project-approval.mjs');
  for (const drift of ['worker', 'publication']) {
    const f = stewardFixture();
    const options = { ...f.options,
      loadFeatures: () => f.writes.length && drift === 'worker' ? null : f.features,
      loadCreator: async () => {
        const published = await f.options.loadCreator();
        return f.writes.length && drift === 'publication' ? { ...published, record: { ...published.record, projects: [] } } : published;
      } };
    await assert.rejects(approveReviewedProject(options), drift === 'worker' ? /match all three/ : /publication changed/);
    assert.deepEqual(f.writes, ['creator']);
    assert.equal(f.state.approved, false);
  }
});

test('the approved-project mint nudge skips projects that already have a series and can be dismissed', async () => {
  const { mintNudges, forYouApprovalCard } = await import('../scripts/project-approval-queue.mjs');
  const { officeEdition } = await import('../scripts/office-projects.mjs');
  const jolly = '0x807061df657a7697c04045da7d16d941861caabc', other = '0x' + '5'.repeat(40);
  const hash = (w, k) => id(`decent-project:${w}:${k}`);
  const mine = [{ wallet: jolly, key: '0e78af11-6bb7-4907-aeb4-23f6ce3ed0e6', name: 'DecentCanopy' },
    { wallet: other, key: 'minted', name: 'Minted' }, { wallet: other, key: 'hidden', name: 'Hidden' }, { wallet: other, key: 'fresh', name: 'Fresh' }];
  assert.ok(officeEdition(jolly, mine[0].key), 'DecentCanopy carries its catalogued Supporter emblem');
  const left = mintNudges(mine, { minted: new Set([hash(other, 'minted')]), dismissed: new Set(['hidden']),
    hasOffice: (w, k) => !!officeEdition(w, k), hash });
  assert.deepEqual(left.map(p => p.key), ['fresh']);
  assert.match(forYouApprovalCard(mine[3]), /data-approval-dismiss="fresh"[^>]*>Not now/);
});

test('For You distinguishes a saved edition from a pending receipt, scoped to creator and project', async () => {
  const { savedSeriesStatus, forYouApprovalCard } = await import('../scripts/project-approval-queue.mjs');
  const p = { wallet: '0x'+'2'.repeat(40), key: 'garden', name: 'Garden' };
  const journal = { format:'decentmarket-creator-supporter-journal', manifest:{creator:p.wallet,projectKey:p.key}, completed:{} };
  const win = { localStorage:{ getItem:key => key===`decentmarket:creator-supporter:${p.wallet}:${p.key}` ? JSON.stringify(journal) : null } };
  const card = project => forYouApprovalCard(project, undefined, savedSeriesStatus(win,project));
  assert.match(card(p), /saved · not minted[\s\S]*Resume saved series/);
  assert.match(card({...p,key:'grove'}), /Mint a Supporter series/);
  journal.pending = {step:'mint'};
  assert.match(card(p), /Check the Base receipt/);
  assert.doesNotMatch(card(p), /not minted|Mint a Supporter series/);
});

test('a design saved before steward approval waits in For You, then returns as ready to mint', async () => {
  const { saveMintDraft, readMintDraft, mintDrafts, clearMintDraft } = await import('../scripts/mint-draft.mjs');
  const { pendingDrafts, forYouPendingCard, forYouApprovalCard } = await import('../scripts/project-approval-queue.mjs');
  const data = new Map(), storage = { get length() { return data.size; }, key: i => [...data.keys()][i] ?? null,
    getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: k => data.delete(k) };
  const me = '0x' + '2'.repeat(40), other = '0x' + '3'.repeat(40);
  const pin = { bytes: '{"name":"Garden"}', cid: 'baf' + 'a'.repeat(55), profileCid: 'baf' + 'b'.repeat(55), revision: 'c'.repeat(40) };
  saveMintDraft(storage, me.toUpperCase(), 'garden', { name: 'Garden Supporter', image: 'ipfs://x', amount: '5', give: true, rows: 'private' }, 'Garden <3>',
    { pin: { ...pin, extra: 'dropped' }, campaign: 'first-1', referral: 'not a campaign!' });
  saveMintDraft(storage, other, 'elsewhere', { name: 'Other' }, 'Other');
  storage.setItem(`decentcanopy:mint-draft:${me}:broken`, '{');
  const saved = readMintDraft(storage, me, 'garden');
  assert.deepEqual(saved.d, { name: 'Garden Supporter', image: 'ipfs://x', amount: '5', give: true });
  assert.deepEqual([saved.pin, saved.campaign, saved.referral], [pin, 'first-1', ''], 'the public save survives the steward wait');
  saveMintDraft(storage, me, 'bad-pin', { name: 'B' }, 'B', { pin: { ...pin, cid: 'https://evil.example' } });
  assert.equal(readMintDraft(storage, me, 'bad-pin').pin, undefined);
  clearMintDraft(storage, me, 'bad-pin');
  const drafts = mintDrafts(storage, me);
  assert.deepEqual(drafts.map(d => d.key), ['garden']);
  const hash = (w, k) => id(`decent-project:${w}:${k}`);
  assert.deepEqual(pendingDrafts(drafts, new Map([[`${me}:garden`, false]]), me).map(d => d.key), ['garden']);
  assert.deepEqual(pendingDrafts(drafts, new Map(), me).map(d => d.key), ['garden'], 'an index lag still shows the wait');
  assert.deepEqual(pendingDrafts(drafts, new Map([[`${me}:garden`, true]]), me), []);
  assert.deepEqual(pendingDrafts(drafts, new Map(), me, new Set([hash(me, 'garden')]), hash), []);
  const card = forYouPendingCard(drafts[0]);
  assert.match(card, /Garden &lt;3&gt; · waiting for a steward[\s\S]*not minted yet[\s\S]*ankh → ✨ For You/);
  const garden = { key: 'garden', name: 'Garden' }, design = { d: { name: 'Garden <Supporter>', amount: '5', list: '3', price: '2' } };
  assert.match(forYouApprovalCard(garden, undefined, '', design),
    /approval-ready[\s\S]*Garden &lt;Supporter&gt; · 🪙 5 to mint · 🏷 3 for sale at 2 USDC[\s\S]*data-finalize="1">🚀 Mint &amp; list</);
  assert.match(forYouApprovalCard(garden, undefined, '', { d: { amount: '5', list: '0' } }), /all kept in your wallet[\s\S]*>🚀 Mint</);
  assert.doesNotMatch(forYouApprovalCard(garden, undefined, 'Edition saved · not minted', design), /data-finalize/, 'a saved series resumes instead');
  clearMintDraft(storage, me, 'garden');
  assert.equal(readMintDraft(storage, me, 'garden'), null);
});
