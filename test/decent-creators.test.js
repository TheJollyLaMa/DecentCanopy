'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const crypto = require('node:crypto');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { Wallet, verifyMessage } = require('../relay/node_modules/ethers');
const Records = require('../scripts/creator-records');
const { publishCreator, pinRecord } = require('../scripts/publishCreator');
const { createRelay } = require('../relay/server');
const { DATA_FILES } = require('../scripts/pinDataBackup');
const NOW = new Date('2026-10-08T12:00:00Z');
const owner = new Wallet('0x' + '44'.repeat(32)), stranger = new Wallet('0x' + '55'.repeat(32));
const CID = 'bafy' + 'a'.repeat(55), CID2 = 'bafy' + 'b'.repeat(55);
function record(overrides = {}) {
  return Records.validate({
    format: 'decentcanopy-creator', version: 1, consent: true, wallet: owner.address,
    revision: 1, previousCid: null, updatedAt: NOW.toISOString(), name: 'Forest Maker',
    bio: 'Building beyond one platform', website: 'https://forest.example', avatar: '', location: null,
    projects: [{ key: 'forest', name: 'Forest', description: 'A new chapter', website: '', image: '', status: 'active', archiveId: 'artizen-project:one' }],
    funding: [{ key: 'grant', name: 'Community grant', projectKey: 'forest', website: '', status: 'applied', amount: null, currency: '', asOf: '2026-10-08', note: '' }],
    journey: [{ key: 'update', date: '2026-10-08', projectKey: 'forest', type: 'progress', note: 'Made a prototype', evidence: '', payout: 'not-shared' }],
    ...overrides,
  });
}
async function signed(r = record(), signer = owner) {
  const message = Records.message(r);
  return { message, signature: await signer.signMessage(message) };
}
test('creator records are canonical, wallet-authorized and portable', async () => {
  const r = record(), envelope = await signed(r);
  assert.deepEqual(Records.verify(envelope, verifyMessage), r);
  assert.throws(() => Records.verify({ ...envelope, message: envelope.message.replace('Forest Maker', 'Not Forest Maker') }, verifyMessage), /authorize/);
  assert.throws(() => Records.parse(envelope.message + ' '), /canonical/);
  assert.throws(() => Records.verify({ ...envelope, signature: '0x' }, verifyMessage), /signature/);
  assert.throws(() => Records.verify(envelope, () => stranger.address), /authorize/);
});
test('live project approval/discovery requires the current pinned signed publication and rejects source changes', async () => {
  const { loadPublishedCreator } = await import('../scripts/published-creator.mjs');
  const r = record(), envelope = await signed(r), sha = 'a'.repeat(40);
  const entry = { ...envelope, record: r, cid: CID, publishedAt: NOW.toISOString() };
  const index = { version: 1, updatedAt: NOW.toISOString(), creators: [entry] };
  const responses = [{ sha }, index, { sha }];
  const dependencies = { records: Records, verifyMessage,
    fetchImpl: async () => ({ ok: true, text: async () => JSON.stringify(responses.shift()) }) };
  assert.deepEqual((await loadPublishedCreator(owner.address, dependencies)).record, r);
  assert.equal(Records.projectId(owner.address, 'forest'), `decent-project:${owner.address.toLowerCase()}:forest`);
  assert.throws(() => Records.projectId(owner.address, '../forest'), /Project key/);
  responses.push({ sha }, index, { sha: 'b'.repeat(40) });
  await assert.rejects(loadPublishedCreator(owner.address, dependencies), /source changed/);
  responses.push({ sha }, { ...index, creators: [{ ...entry, record: record({ name: 'Unsigned replacement' }) }] }, { sha });
  await assert.rejects(loadPublishedCreator(owner.address, dependencies), /does not match/);
  responses.push({ sha }, { ...index, creators: [] }, { sha });
  await assert.rejects(loadPublishedCreator(owner.address, dependencies), /current public creator/);
  responses.push({ sha }, { ...index, creators: [entry, entry] }, { sha });
  await assert.rejects(loadPublishedCreator(owner.address, dependencies), /duplicate/);
  const other = record({ wallet: stranger.address, name: 'Other creator' });
  const otherEntry = { ...(await signed(other, stranger)), record: other, cid: 'invalid-cid', publishedAt: NOW.toISOString() };
  responses.push({ sha }, { ...index, creators: [entry, otherEntry] }, { sha });
  await assert.rejects(loadPublishedCreator(owner.address, dependencies), /invalid signed profile/);
});
test('First Project drafts reject out-of-order UTC dates', async () => {
  const { firstProjectDraft } = await import('../scripts/first-project-campaigns.mjs');
  assert.throws(() => firstProjectDraft('2026-10-08T12:00:00Z', '2026-10-07T12:00:00Z', '2026-10-09T12:00:00Z'), /out of order/);
});
test('First Project drafts keep the USDC base fixed and budget optional rewards for twelve participants', async () => {
  const { firstProjectDraft } = await import('../scripts/first-project-campaigns.mjs');
  const campaign = firstProjectDraft('2026-10-01T12:00:00Z', '2026-10-08T12:00:00Z', '2026-10-15T12:00:00Z', {
    title: 'First Project', ethReward: '0.002', ommmReward: '250',
    supporterContract: '0xe63ec9f8228720baac2fd528c0a6d06b3dc5439b', supporterTokenId: '75',
  });
  assert.equal(campaign.asset, 'usdc');
  assert.equal(campaign.rewardUnits, '5000000');
  assert.equal(campaign.budgetUnits, '60000000');
  assert.deepEqual(campaign.extraRewards, [
    { asset: 'eth', rewardUnits: '2000000000000000', budgetUnits: '24000000000000000' },
    { asset: 'ommm', rewardUnits: '250000000000000000000', budgetUnits: '3000000000000000000000' },
  ]);
  assert.deepEqual(campaign.supporterRewards, [{
    chainId: 8453, contract: '0xe63ec9f8228720baac2fd528c0a6d06b3dc5439b', tokenId: '75', quantity: 1,
  }]);
  assert.match(campaign.terms, /Plus 0\.002 ETH per approved participant/);
  assert.match(campaign.terms, /Supporter #75/);
  assert.equal('ethReward' in campaign, false);
});
test('First Project optional rewards reject invalid precision, limits and incomplete Supporter selections', async () => {
  const { firstProjectDraft } = await import('../scripts/first-project-campaigns.mjs');
  const dates = ['2026-10-01T12:00:00Z', '2026-10-08T12:00:00Z', '2026-10-15T12:00:00Z'];
  assert.throws(() => firstProjectDraft(...dates, { ethReward: '0.0000000000000000001' }), /valid ETH/);
  assert.throws(() => firstProjectDraft(...dates, { ethReward: '101' }), /within the campaign limit/);
  assert.throws(() => firstProjectDraft(...dates, { supporterContract: '0xe63ec9f8228720baac2fd528c0a6d06b3dc5439b' }), /contract and token ID/);
  assert.throws(() => firstProjectDraft(...dates, {
    supporterContract: '0xe63ec9f8228720baac2fd528c0a6d06b3dc5439b', supporterTokenId: '01',
  }), /contract and token ID/);
});
test('First Project shows every promised reward asset and Supporter NFT', async () => {
  const { formatRewardUnits, rewardChips } = await import('../scripts/first-project-campaigns.mjs');
  const chips = rewardChips({ asset: 'usdc', rewardUnits: '5000000',
    extraRewards: [{ asset: 'ommm', rewardUnits: '100000000000000000000' }, { asset: 'eth', rewardUnits: '500000000000000' }, { asset: 'doge', rewardUnits: '1' }],
    supporterRewards: [{ chainId: 8453, contract: '0xe63ec9f8228720baac2fd528c0a6d06b3dc5439b', tokenId: '75', quantity: 1 }] });
  assert.deepEqual(chips.map(c => `${c.icon} ${c.label}`), ['💵 5 USDC', '🕉 100 Ommm', 'Ξ 0.0005 ETH', '✦ Supporter #75']);
  assert.match(chips[3].href, /basescan\.org\/token\/0xe63ec9f8228720baac2fd528c0a6d06b3dc5439b\?a=75$/);
  assert.deepEqual(rewardChips(null, '5'), [{ kind: 'usdc', icon: '💵', label: '5 USDC', proposed: true }]);
  assert.equal(formatRewardUnits('1', 'eth'), '0.000000000000000001 ETH');
});
test('First Project journey marks the next step and an unlaunched minter', async () => {
  const { journeySteps } = await import('../scripts/first-project-campaigns.mjs');
  const states = facts => Object.fromEntries(journeySteps(facts).map(s => [s.id, s.state]));
  assert.deepEqual(states({}), { wallet: 'current', publish: 'todo', join: 'todo', approve: 'todo', mint: 'todo', claim: 'todo' });
  assert.equal(states({ connected: true, published: true, joined: true, approved: null }).approve, 'waiting');
  assert.equal(states({ connected: true, published: true, joined: true, approved: false }).approve, 'current');
  const claimed = journeySteps({ connected: true, published: true, joined: true, approved: true, claim: { status: 'submitted' } });
  assert.ok(claimed.every(s => s.state === 'done'));
  assert.equal(claimed.at(-1).detail, 'submitted');
});
test('consent, URLs, amounts, limits and dates are enforced', () => {
  assert.throws(() => record({ consent: false }), /consent/);
  assert.throws(() => record({ website: 'javascript:alert(1)' }), /HTTPS/);
  assert.throws(() => record({ avatar: 'https://user:password@example.org' }), /credentials/);
  assert.throws(() => record({ location: { label: 'Lisbon', precision: 'city', consent: false } }), /consent/);
  assert.throws(() => record({ projects: Array(21).fill(record().projects[0]) }), /20/);
  assert.throws(() => record({ projects: [{ ...record().projects[0], key: '"><img>' }] }), /keys/);
  assert.throws(() => record({ projects: [{ ...record().projects[0], archiveId: 'artizen-fund:one' }] }), /archived project/);
  assert.throws(() => record({ funding: [{ ...record().funding[0], amount: 10 }] }), /currency/);
  assert.throws(() => record({ journey: [{ ...record().journey[0], date: '2026-02-30' }] }), /valid date/);
  assert.throws(() => record({ journey: [{ ...record().journey[0], projectKey: 'missing' }] }), /missing project/);
});
test('focused project replacement preserves the complete profile, keys and connections', () => {
  const r = record({
    version: 2, rabbitHole: true, funds: [],
    projects: [record().projects[0], { ...record().projects[0], key: 'music', name: 'Music',
      related: [`decent-project:${owner.address.toLowerCase()}:forest`] }],
  });
  test('signed banner links are scoped, replaceable and removable without changing unrelated progress or old bytes', async () => {
    const base = record({ version:2, funds:[] }), before = Records.message(base);
    const note = { ...base.journey[0], key:'ordinary-note', note:'Updated the project banner.', evidence:'https://forest.example/note' };
    const original = { ...base, journey:[...base.journey,note] };
    assert.equal(Records.projectBanner(original,'forest'),'');
    const added = Records.setProjectBanner(original,'forest','https://forest.example/banner.png');
    assert.equal(Records.projectBanner(added,'forest'),'https://forest.example/banner.png');
    const changed = Records.setProjectBanner(added,'forest','https://forest.example/wide.webp');
    const msg = Records.message(changed), signed = { message:msg, signature:await owner.signMessage(msg) };
    const publicRecord = Records.verify(signed,verifyMessage);
    assert.equal(Records.projectBanner(publicRecord,'forest'),'https://forest.example/wide.webp');
    assert.equal(Records.projectBanner(publicRecord,'other'),'');
    assert.equal(publicRecord.journey.length, original.journey.length+1);
    assert.deepEqual(Records.setProjectBanner(publicRecord,'forest','').journey,original.journey);
    assert.equal(Records.message(base),before);
    assert.throws(()=>Records.setProjectBanner(base,'forest','https://user:pass@example.com/art'),/credentials/);
    assert.throws(()=>Records.setProjectBanner(base,'forest','https://127.1/secret'),/local address/);
    assert.throws(()=>Records.setProjectBanner(base,'missing','https://forest.example/banner.png'),/Unknown project/);
  });
  const before = JSON.stringify(r), project = { ...r.projects[0], name: 'Forest updated', image: 'https://forest.example/art.png' };
  const updated = Records.replaceProject(r, project);
  assert.equal(JSON.stringify(r), before);
  assert.equal(updated.projects[0].name, 'Forest updated');
  assert.equal(updated.projects[0].key, r.projects[0].key);
  assert.deepEqual(updated.projects[1], r.projects[1]);
  for (const field of Object.keys(r).filter(key => key !== 'projects')) assert.deepEqual(updated[field], r[field], field);
  assert.throws(() => Records.replaceProject(r, { ...project, key: 'missing' }), /no longer in your profile/);
  assert.throws(() => Records.replaceProject(r, { ...project, website: 'javascript:alert(1)' }), /HTTPS/);
});
test('Artizen experiences make no payout assertion unless explicitly selected', () => {
  const entry = { ...record().journey[0], type: 'artizen-experience' };
  assert.equal(record({ journey: [entry] }).journey[0].payout, 'not-shared');
  for (const payout of ['received', 'partially-received', 'not-received', 'uncertain', 'not-applicable']) {
    assert.equal(record({ journey: [{ ...entry, payout }] }).journey[0].payout, payout);
  }
});
test('publications pin before indexing, enforce version chain and retry idempotently', async () => {
  const index = { version: 1, creators: [] }, envelope = await signed();
  let pins = 0;
  const pin = async () => { pins++; return CID; };
  const args = { envelope, index, verifyMessage, pin, now: NOW };
  const first = await publishCreator(args);
  assert.equal(first.cid, CID); assert.equal(index.creators.length, 1);
  await publishCreator(args); assert.equal(pins, 1);
  const next = record({ revision: 2, previousCid: CID, bio: 'Next milestone' });
  await publishCreator({ ...args, envelope: await signed(next), pin: async () => CID2 });
  assert.equal(index.creators[0].cid, CID2);
  await assert.rejects(publishCreator(args), /newer published/);
  await assert.rejects(publishCreator({ ...args, envelope: await signed(record({ revision: 3, previousCid: CID })) }), /newer published/);
});
test('failed or unauthorized publications cannot change the public index', async () => {
  const index = { creators: [] }, args = { index, envelope: await signed(), verifyMessage, now: NOW };
  await assert.rejects(publishCreator({ ...args, pin: async () => { throw new Error('pin failed'); } }), /pin failed/);
  assert.equal(index.creators.length, 0);
  await assert.rejects(publishCreator({ ...args, envelope: await signed(record(), stranger), pin: async () => CID }), /authorize/);
  await assert.rejects(publishCreator({ ...args, pin: async () => 'invalid' }), /valid IPFS/);
  await assert.rejects(publishCreator({ ...args, archiveIds: new Set(), pin: async () => CID }), /frozen archive/);
  await assert.rejects(publishCreator({ ...args, now: new Date('2026-10-09'), pin: async () => CID }), /expired/);
  assert.equal(index.creators.length, 0);
  await assert.rejects(pinRecord({}, null), /PINATA_JWT/);
});
test('Radar additions and edits require the signing wallet to hold #79 before pinning, not ordinary profile edits or removals', async () => {
  const { reportEntry, signedEntry } = await import('../scripts/radar.mjs');
  const website = 'https://example.org/', name = 'Example';
  const note = reportEntry({ websiteUrl: website, name }, 'learning', 'Open workshop', '');
  const link = signedEntry({ website, name, role: 'spotted', kind: 'organization' }, require('../relay/node_modules/ethers'));
  const index = { creators: [] }, pins = [];
  const publish = async (journey, radarHolder) => {
    const prior = index.creators[0];
    const next = record({ journey, revision: (prior?.record.revision || 0) + 1, previousCid: prior?.cid || null });
    return publishCreator({ index, envelope: await signed(next), verifyMessage, now: NOW, radarHolder,
      pin: async value => { pins.push(value); return pins.length % 2 ? CID : CID2; } });
  };
  const noRead = () => assert.fail('No Radar balance needed');
  await assert.rejects(publish([link], noRead), /profile before sharing/);
  await publish([], noRead);
  await assert.rejects(publish([link], async () => false), /Supporter #79/);
  await assert.rejects(publish([note], async () => { throw Error('offline'); }), /could not verify/);
  assert.equal(pins.length, 1);
  await publish([link, note], async wallet => wallet === owner.address.toLowerCase());
  await assert.rejects(publish([link, { ...note, note: note.note + ' today' }], async () => false), /Supporter #79/);
  await publish([link, note, ...record().journey], noRead);
  await publish([note], noRead);
  assert.equal(pins.length, 4);
});
test('creator overlays leave the archive unchanged and do not imply fund membership', () => {
  const base = { projects: [{ id: 'artizen-project:one', kind: 'project', name: 'Historical project' }], associations: [], activity: [] };
  const before = JSON.stringify(base), r = record();
  const overlaid = Records.apply(base, [{ record: r, cid: CID }]);
  assert.equal(JSON.stringify(base), before);
  assert.equal(overlaid.projects.length, 4);
  assert.equal(overlaid.projects[0], base.projects[0]);
  assert.equal(overlaid.associations.find(e => e.type === 'research-link').target, 'artizen-project:one');
  assert.equal(overlaid.associations.some(e => ['fund-member', 'funded'].includes(e.type)), false);
  assert.equal(overlaid.projects.find(p => p.kind === 'fund').available, null);
  assert.equal(Records.apply(base, [{ record: r, draft: true }]).projects[1].creatorDraft, true);
});
test('relay verifies publications and exposes honest processing, error and published receipts', async () => {
  const calls = [], index = { version: 1, creators: [], publications: [] };
  const relay = createRelay({ token: 'test', repository: 'o/r', verifyMessage, now: () => NOW.getTime(), fetchImpl: async (url, options) => {
    calls.push({ url, options });
    return url.endsWith('/dispatches') ? { status: 204 } : { ok: true, json: async () => index };
  } });
  const envelope = await signed(), response = await relay.submit(envelope, 'test-ip');
  assert.equal(response.status, 202);
  assert.equal(JSON.parse(calls.find(c => c.url.endsWith('/dispatches')).options.body).event_type, 'creator-publish');
  assert.equal((await relay.publicationStatus(response.body.id)).body.status, 'processing');
  index.publications.push({ id: response.body.id, status: 'error', reason: 'pin failed' });
  assert.equal((await relay.publicationStatus(response.body.id)).body.reason, 'pin failed');
  index.creators.push({ record: record(), ...envelope, cid: CID });
  assert.equal((await relay.submit(envelope, 'test-ip')).body.status, 'published');
  assert.equal((await relay.submit(await signed(record({ name: 'Forged' }), stranger), 'test-ip')).status, 400);
});
test('backups include signed profiles and freeze policy', () => {
  const config = require('../community-rewards.json');
  assert.equal(config.airdrop.enabled, false);
  for (const name of ['data/decent-creators.json', 'data/artizen-archive.json', 'community-rewards.json']) assert.ok(DATA_FILES.includes(name));
  assert.equal(require('../data/artizen-archive.json').frozen, true);
  const archive = require('../data/artizen-archive.json');
  const digest = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  assert.equal(digest('data/artizen.json'), archive.snapshotSha256);
  assert.equal(digest('data/artizen-curation.json'), archive.curationSha256);
  assert.ok(!fs.readFileSync('index.html', 'utf8').includes('claim 100 ART'));
  assert.ok(!fs.readFileSync('index.html', 'utf8').includes('scripts/artizen-account.js'));
});
test('community edition HTTP route pins only exact authorized project bytes and reuses a completed or concurrent save', async t => {
  const { id } = require('../relay/node_modules/ethers');
  const { editionBytes, editionSaveMessage } = await import('../scripts/supporter-edition.mjs');
  const r = record(), origin = 'https://canopy.example', sha = 'a'.repeat(40);
  const entry = {record:r,...await signed(r),cid:CID,publishedAt:NOW.toISOString()};
  const index = {version:1,updatedAt:NOW.toISOString(),creators:[entry]};
  const key = r.projects[0].key, art = {name:'Forest',description:'Support the grove 🌱',image:`ipfs://${CID2}`};
  const bytes = editionBytes(art,{owner:r.wallet,id:Records.projectId(r.wallet,key),profileCid:CID,revision:sha,amount:'10',royaltyBps:327});
  const envelope = async (metadata=bytes, signer=owner, issuedAt=+NOW) => ({
    owner:r.wallet,key,metadata,issuedAt,signature:await signer.signMessage(editionSaveMessage({owner:r.wallet,key,origin,issuedAt,digest:id(metadata)})),
  });
  let pins = 0, reads = 0, stale = false, providerDown = false;
  const relay = createRelay({token:'test-github',editionPinToken:'test-pinning',allowedOrigins:[origin],repository:'o/r',
    verifyMessage,now:()=>+NOW,fetchImpl:async(url, init)=>{
      if(url.startsWith('https://api.github.com/')){
        assert.ok([sha,'main'].includes(new URL(url).searchParams.get('ref')));
        reads++;
        return Response.json(stale && url.endsWith('ref=main') ? {...index,creators:[]} : index);
      }
      assert.equal(url,'https://api.pinata.cloud/pinning/pinFileToIPFS');
      assert.equal(init.headers.Authorization,'Bearer test-pinning');assert.equal(init.redirect,'error');
      const file = init.body.get('file');
      assert.equal(file.name,'supporter.json');assert.equal(await file.text(),bytes);
      assert.deepEqual(JSON.parse(init.body.get('pinataOptions')),{cidVersion:1});pins++;
      return Response.json({IpfsHash:CID2},{status:providerDown?503:200});
    }});
  const server = require('node:http').createServer(relay.handle);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const post = (body, site=origin, ip='203.0.113.1') => fetch(`http://127.0.0.1:${server.address().port}/supporter-editions`,{
    method:'POST',headers:{Origin:site,'Content-Type':'application/json','X-Forwarded-For':ip},body:JSON.stringify(body),
  });
  const body = await envelope();
  assert.equal((await post(body,'https://elsewhere.example')).status,403);
  assert.equal((await post(await envelope(bytes,stranger))).status,403);
  assert.equal((await post(await envelope(bytes,owner,+NOW-600001))).status,400);
  assert.equal((await post({...body,metadata:bytes+' '})).status,403);
  assert.equal(reads,0);
  assert.equal((await post(await envelope(bytes.replace('"name":','"extra":1,"name":')))).status,400);
  stale = true;assert.equal((await post(body)).status,409);assert.equal(pins,0);
  stale = false;providerDown = true;assert.equal((await post(body)).status,502);
  providerDown = false;
  for (let i = 0; i < 121; i++) {
    const throwaway = Wallet.createRandom(), from = throwaway.address.toLowerCase(), issuedAt = +NOW;
    const signature = await throwaway.signMessage(editionSaveMessage({owner:from,key,origin,issuedAt,digest:id(bytes)}));
    assert.equal((await post({owner:from,key,metadata:bytes,issuedAt,signature},origin,`198.51.100.${i}`)).status,409);
  }
  const results = await Promise.all([post(body),post(body)]);
  for(const res of results){assert.equal(res.status,200);assert.deepEqual(await res.json(),{cid:CID2});}
  assert.equal((await post(body)).status,200);assert.equal(pins,2,'one failed attempt and one successful pin');
  assert.equal((await post(await envelope(bytes.replace('Forest','Spruce')+' '))).status,400);
  assert.equal((await post(await envelope(bytes.replace('Forest','Birch')+' '))).status,400);
  assert.equal((await post(await envelope(bytes.replace('Forest','Pine')+' '))).status,429);
});
test('basket metadata route pins only signed DecentBaskets files from published creators', async t => {
  const { id } = require('../relay/node_modules/ethers');
  const { basketMetadata, basketSaveMessage, assetRows } = await import('../scripts/basket-mint.mjs');
  const r = record(), origin = 'https://canopy.example';
  const index = {version:1,updatedAt:NOW.toISOString(),creators:[{record:r,...await signed(r),cid:CID,publishedAt:NOW.toISOString()}]};
  const file = maker => basketMetadata({name:'Picnic',image:`ipfs://${CID2}`,maker,rows:assetRows([{kind:2,token:'0x'+'e6'.repeat(20),id:'70',amount:'2'}])});
  const envelope = async (signer=owner, metadata=file(signer.address.toLowerCase())) => {
    const from = signer.address.toLowerCase(), issuedAt = +NOW;
    return {owner:from,metadata,issuedAt,signature:await signer.signMessage(basketSaveMessage({owner:from,origin,issuedAt,digest:id(metadata)}))};
  };
  let pins = 0;
  const relay = createRelay({token:'test-github',editionPinToken:'test-pinning',allowedOrigins:[origin],repository:'o/r',verifyMessage,now:()=>+NOW,
    fetchImpl:async(url, init)=>{
      if (url.startsWith('https://api.github.com/')) return Response.json(index);
      assert.equal(init.body.get('file').name,'basket.json');pins++;
      return Response.json({IpfsHash:CID2});
    }});
  const server = require('node:http').createServer(relay.handle);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const route = `http://127.0.0.1:${server.address().port}/basket-metadata`;
  const post = body => fetch(route,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.deepEqual(await (await fetch(route,{headers:{Origin:origin}})).json(),{ok:true});
  assert.equal((await post(await envelope(stranger))).status,403,'unpublished maker');
  assert.equal((await post(await envelope(owner,file(stranger.address.toLowerCase())))).status,400,'file made for another maker');
  assert.equal((await post({...await envelope(),metadata:file(owner.address.toLowerCase())+' '})).status,403,'bytes changed after signing');
  const ok = await post(await envelope());
  assert.equal(ok.status,200);assert.deepEqual(await ok.json(),{cid:CID2});assert.equal(pins,1);
});
test('workflow entrypoint persists an explicit missing-pinning-secret error without changing profiles', async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'decent-creator-main-'));
  try {
    fs.mkdirSync(path.join(temp, 'data'));
    fs.writeFileSync(path.join(temp, 'data/decent-creators.json'), JSON.stringify({ version: 1, creators: [] }));
    fs.writeFileSync(path.join(temp, 'data/artizen.json'), JSON.stringify({ projects: [] }));
    fs.writeFileSync(path.join(temp, 'data/artizen-curation.json'), JSON.stringify({ projects: [] }));
    const r = record({ projects: [], funding: [], journey: [], updatedAt: new Date().toISOString() });
    const envelope = await signed(r), eventPath = path.join(temp, 'event.json');
    fs.writeFileSync(eventPath, JSON.stringify({ action: 'creator-publish', client_payload: envelope }));
    const result = spawnSync(process.execPath, [path.resolve(__dirname, '../scripts/publishCreator.js')], {
      cwd: temp, encoding: 'utf8',
      env: { ...process.env, PINATA_JWT: '', GITHUB_EVENT_PATH: eventPath, NODE_PATH: path.resolve(__dirname, '../relay/node_modules') },
    });
    assert.equal(result.status, 0, result.stderr);
    const index = JSON.parse(fs.readFileSync(path.join(temp, 'data/decent-creators.json')));
    assert.equal(index.creators.length, 0);
    assert.equal(index.publications[0].status, 'error');
    assert.match(index.publications[0].reason, /PINATA_JWT/);
  } finally {
    for (const name of ['data/decent-creators.json', 'data/artizen.json', 'data/artizen-curation.json', 'event.json']) fs.unlinkSync(path.join(temp, name));
    fs.rmdirSync(path.join(temp, 'data'));
    fs.rmdirSync(temp);
  }
});

test('CID pattern accepts Pinata single-file (bafk…) and directory (bafy…) CIDv1s', () => {
  const { CID } = require('../scripts/creator-records');
  assert.ok(CID.test('bafkreic3vjvdsdcticb6eqvc5bjrekqar5tjr3drtujcsszrj3k3ae45lm'));
  assert.ok(CID.test('bafybeibafwpepqhlhm7tvvetnvkmgqpe36nx4n4pka63z2smqhid253deu'));
  assert.ok(CID.test('QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG'));
  assert.ok(!CID.test('bafk<script>'));
  assert.ok(!CID.test('invalid'));
});
