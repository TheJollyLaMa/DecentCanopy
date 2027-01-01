import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { projectEmblem, canopySupporters } from '../scripts/canopy-emblems.mjs';
import { SOURCES, readOffice, officeReader } from '../scripts/office-public-feed.mjs';
import { adoptionDraft, agencySupporterEntries, JOLLY, officeOverlay } from '../scripts/office-projects.mjs';

const require = createRequire(import.meta.url), records = require('../scripts/creator-records.js');
const bytes = name => readFileSync(new URL(`../data/${name}.json`, import.meta.url));
const data = name => JSON.parse(bytes(name));
const agency = data('agency-map'), copy = data('office-public-cache'), publication = data('decent-creators');
const feed = { mode: 'cached', snapshot: copy };
const publicGraph = () => records.apply({ projects: [], associations: [] }, publication.creators);

test('Agency supporter batches use the published project and aliases, not similar names or other creators', () => {
  const pub = data('ens-publication'), entries = agencySupporterEntries(pub);
  const editions = name => entries.find(e => e.ens === name)?.supporters.editionIds;
  assert.deepEqual(editions('decentoutreach.decentagency.eth'), [83, 84]);
  assert.equal(editions('dreach.decentagency.eth'), undefined);
  assert.deepEqual(editions('dcal.decentagency.eth'), editions('decentcalendar.decentagency.eth'));
  for (const [name, profile] of Object.entries(pub.profiles)) {
    if (profile.records.supporter) assert.ok(editions(name).includes(Number(profile.records.supporter.split('/').pop())));
  }
  const all = [...new Set(entries.slice(1).flatMap(e => e.supporters.editionIds))];
  assert.deepEqual(editions(pub.parent), all);
  assert.ok(!all.includes(85));
});

test('every documented Office repo survives as a shared resource, as do the two reviewed Base deployments', () => {
  const w=require('../scripts/ledger-weave'), graph=w.project(officeOverlay(publicGraph(),agency,feed));
  const linked=graph.projects.filter(n=>n.officeProject?.repoURL), repos=graph.projects.filter(n=>n.kind==='repository');
  for (const p of linked) {
    const id=`github-repo:${new URL(p.officeProject.repoURL).pathname.slice(1).toLowerCase()}`;
    assert.equal(repos.filter(n=>n.id===id).length,1);
    const es=graph.associations.filter(a=>a.source===p.id && a.target===id && a.type==='repository-link');
    assert.equal(es.length,1); assert.ok(es[0].evidence.length);
  }
  assert.ok(repos.every(n=>!n.creatorRecord && !n.creatorCid));
  const babel=graph.associations.filter(a=>a.target==='github-repo:thejollylama/babelbet');
  assert.equal(new Set(babel.map(e=>e.source)).size,2);
  assert.equal(graph.projects.filter(n=>n.id===w.cid(w.ROUTER)).length,1);
  const uses=graph.associations.filter(e=>e.target===w.cid(w.ROUTER)).map(e=>e.source);
  assert.ok(uses.includes(w.CANOPY) && uses.includes(w.BUSKING));
  assert.ok(graph.associations.some(e=>e.source===w.BUSKING && e.target===w.cid(w.ESCROW)));
});

test('the catalog attests to the exact public data, not arbitrary edits or another signing wallet', async () => {
  const inventory=require('../scripts/base-inventory'), eth=require('../relay/node_modules/ethers');
  const envelope=data('base-ledger-inventory');
  assert.equal(inventory.verify(envelope,eth),envelope.inventory);
  const edited=structuredClone(envelope);
  edited.inventory.links[0].role='Different role';
  assert.throws(()=>inventory.verify(edited,eth),/signature/);
  const other=await eth.Wallet.createRandom().signMessage(inventory.message(envelope.inventory,eth));
  assert.throws(()=>inventory.verify({...envelope,signature:other},eth),/signature/);
});

test('a source repository documents a deployment without becoming its operating project or creating a payment', () => {
  const w=require('../scripts/ledger-weave'), {inventory:d}=data('base-ledger-inventory');
  const base=officeOverlay(publicGraph(),agency,feed), g=w.project(base,d);
  assert.deepEqual(w.scope(g),w.scope(w.project(base)));
  const tip=w.cid('0xaa0207731e9f836273634f7b08ce87ffaa125183');
  const market=g.projects.find(n=>n.officeProject?.id==='market'), big=g.projects.find(n=>n.officeProject?.id==='big-nuten');
  const edge=(from,to,type)=>g.associations.find(a=>a.source===from && a.target===to && a.type===type);
  assert.ok(edge(w.BUSKING,tip,'contract-link'));
  assert.ok(edge(w.repoId('thejollylama/decentmarket'),tip,'repo-contract').evidence.some(p=>
    p.projectId===w.BUSKING && p.when==='Deployment' && p.block===57465793));
  assert.equal(edge(market.id,tip,'contract-link'),undefined);
  assert.equal(g.projects.filter(n=>n.id===tip).length,1);
  assert.equal(g.projects.find(n=>n.id===tip).contract.reader,false);
  const old=w.cid('0x53cef3c2511bd648dc104af8e593b01895a35614');
  assert.ok(edge(big.id,old,'contract-link').evidence.some(p=>p.relation==='historical' && p.when==='Replacement' && p.at.startsWith('2026-09-30')));
  assert.ok(edge(big.id,w.cid(w.ROUTER),'contract-link').evidence.some(p=>p.role.includes('bignuten-health-data-rewards')));
  assert.equal(g.associations.some(a=>a.type==='ledger-payout' || a.type==='ledger-permission'),false);
  assert.equal(g.associations.filter(a=>a.type==='contract-link').flatMap(a=>a.evidence.filter(p=>p.kind==='catalog')).length,d.links.length);
  assert.equal(g.projects.find(n=>n.officeProject?.id==='green-tea-party').ledgerReview.includes('not Base'),true);
});

test('the public Office feed uses only anonymous deployed exports and omits restricted cards and cross-repo work', async () => {
  const exportedAt = '2026-11-06T00:23:07.751Z', repo = 'TheJollyLaMa/DecentBusking';
  const row = { title: 'Public card', id: 'public-1', fields: { Project:repo, Kind:'Issue' } };
  const remotes = {
    [SOURCES.board]: { schemaVersion: 1, exportedAt, items: [row, ...['private','bodyRedacted','redacted','isPrivate'].map((flag,i) =>
      ({ ...row, title:'Restricted', id:`hidden-${i}`, [flag]:true }))] },
    [SOURCES.progress]: { schemaVersion: 2, checkedAt: exportedAt, repositories: [] },
    [SOURCES.recall]: { schemaVersion: 2, observedAt: exportedAt, projects: [{ repository:repo, recentMerged:[
      { number:10, title:'Wrong repo', at:exportedAt, url:'https://github.com/other/repo/pull/10' }] }] },
  };
  const seen = [];
  const snap = await readOffice(async (url, opts) => {
    assert.equal(opts.credentials,'omit'); assert.equal(opts.redirect,'error'); seen.push(url);
    return { ok:true, json:async () => remotes[url] };
  });
  assert.deepEqual(seen.sort(),Object.values(SOURCES).sort());
  assert.deepEqual(snap.cards.map(c => c.title),['Public card']);
  assert.equal(new URL(snap.cards[0].url).searchParams.get('card'),'public-1');
  assert.equal(snap.repositories[0].tasks.length,0);
});

test('failure on first or subsequent load retains dated evidence, never a false current observation', async () => {
  const fail = () => { throw Error('no network'); };
  const cached = await officeReader({ live:fail, bundled:async () => copy })();
  assert.equal(cached.mode,'cached');
  assert.equal(cached.snapshot.exportedAt,'2026-11-06T00:23:07.751Z');
  assert.equal(cached.snapshot.observedAt,'2026-12-05T20:38:41.770Z');
  const task = cached.snapshot.repositories.find(r => r.repo === 'thejollylama/decentbusking').tasks
    .find(t => t.url === 'https://github.com/TheJollyLaMa/DecentBusking/pull/604');
  assert.deepEqual([task.status,task.updatedAt],['Merged','2026-12-05T19:13:30Z']);
  let up = true;
  const read = officeReader({ live:async () => up ? copy : fail(), bundled:fail });
  assert.equal((await read()).mode,'public'); up = false;
  assert.deepEqual(await read(),cached);
  assert.deepEqual(await officeReader({ live:fail, bundled:fail })(),{ mode:'unavailable', snapshot:null });
});

test('one inventory retains every wallet-scoped project, exact emblem identities, and planning-only projects without mint credentials', () => {
  const base = publicGraph(), before = JSON.stringify(base), original = JSON.stringify(agency);
  const { projects, associations } = officeOverlay(base, agency, feed);
  const catalog = projects.filter(n => n.officeProject);
  const planning = officeOverlay({ projects: [], associations: [] }, agency, feed).projects;
  assert.equal(planning.length,42);
  const officeIds = nodes => nodes.map(n => n.officeProject.id).sort();
  assert.deepEqual(officeIds(catalog.filter(n => n.officeProject.role !== 'profile')), officeIds(planning));
  const signed = catalog.filter(n => n.creatorRecord), planned = catalog.filter(n => !n.creatorRecord);
  const owned = base.projects.filter(n => n.kind === 'project' && n.creatorRecord?.wallet === JOLLY);
  assert.deepEqual(signed.map(n => n.id).sort(), owned.map(n => n.id).sort());
  const beforeSigning = planning.find(n => n.id === 'office-project:decent-baskets');
  assert.equal(adoptionDraft(beforeSigning, JOLLY).key,'office-decent-baskets');
  assert.equal(adoptionDraft(beforeSigning, '0x'+'a'.repeat(40)), null);
  const baskets = catalog.filter(n => n.officeProject.id === 'decent-baskets');
  assert.deepEqual(baskets.map(n => n.id), [`decent-project:${JOLLY}:office-decent-baskets`]);
  assert.equal(adoptionDraft(baskets[0], JOLLY), null);
  for (const n of signed) {
    assert.equal(n.creatorRecord,base.projects.find(b => b.id === n.id).creatorRecord);
    assert.ok(n.creatorRecord.projects.some(p => p.key === n.creatorProjectKey));
  }
  const signedCanopy = signed.find(n => n.name === 'DecentCanopy');
  assert.equal(new URL(signedCanopy.officeProject.url).origin,'https://decentagency.space');
  assert.notEqual(signedCanopy.officeProject.summary,signedCanopy.description);
  assert.notEqual(signedCanopy.officeProject.image,signedCanopy.image);
  assert.equal(signed.find(n => n.name === 'qArt-code').officeProject.url,'');
  for (const n of planned) {
    assert.equal(n.kind,'project'); assert.equal(n.creatorProjectKey,undefined); assert.equal(n.creatorCid,undefined);
    assert.equal(n.id,`office-project:${n.officeProject.id}`);
  }
  for (const emblem of canopySupporters) {
    const matches = catalog.filter(n => projectEmblem(n.officeProject.edition || {})?.project === emblem.project);
    assert.equal(matches.length,1,emblem.project);
    assert.equal(projectEmblem({ ...matches[0].officeProject.edition, metadataURI:`ipfs://${emblem.cid}x` }),null);
  }
  const umbrella = projects.find(n => n.name === 'A Decent Agency'), cad = projects.find(n => n.name === 'cadCAD');
  assert.ok(associations.some(a => a.source === umbrella.id && a.target === cad.id && a.type === 'office-reference'));
  assert.equal(adoptionDraft(cad,JOLLY),null);
  assert.deepEqual([JSON.stringify(base),JSON.stringify(agency)],[before,original]);
  const archive = data('artizen-archive');
  for (const [file, hash] of [['artizen',archive.snapshotSha256],['artizen-curation',archive.curationSha256]]) {
    assert.equal(createHash('sha256').update(bytes(file)).digest('hex'),hash);
  }
});

test('shared repo never merges different products; reviewed adoption binds only this signer and stable key', () => {
  const graph = publicGraph(), g = officeOverlay(graph,agency,feed);
  const shared = g.projects.filter(n => n.officeProject?.repoURL.endsWith('/artfi'));
  assert.deepEqual(shared.map(n => n.name).sort(),['ArtFi','DecentSettlementsRouter']);
  assert.equal(shared.find(n => !n.creatorRecord).officeProject.tasks.length,0);
  const babel = g.projects.filter(n => n.officeProject?.repoURL.endsWith('/babelbet'));
  assert.equal(babel.length,2); assert.notEqual(babel[0].officeProject.url,babel[1].officeProject.url);
  const planned = g.projects.find(n => n.id === 'office-project:head');
  const other = `0x${'ab'.repeat(20)}`;
  assert.equal(adoptionDraft(planned,other),null); assert.equal(adoptionDraft(shared[0],JOLLY),null);
  const draft = adoptionDraft(planned,JOLLY); assert.equal(draft.key,'office-head');
  const named = { ...planned, officeProject:{ ...planned.officeProject, ens:'dlang.decentagency.eth', website:'https://example.org/dlang' } };
  assert.deepEqual([adoptionDraft(named,JOLLY).ens, adoptionDraft(named,JOLLY).website], ['dlang.decentagency.eth','https://example.org/dlang']);
  const unsafe = { ...planned, officeProject:{ ...planned.officeProject, ens:'Not a name', website:'http://example.org' } };
  assert.deepEqual([adoptionDraft(unsafe,JOLLY).ens, adoptionDraft(unsafe,JOLLY).website], ['','']);
  function node(wallet, key) {
    return { kind:'project', id:`decent-project:${wallet}:${key}`, creatorProjectKey:key, name:planned.name,
      creatorRecord:{ wallet, projects:[{ name:planned.name, key }] } };
  }
  // A different signer may use the very same name AND key; also keep another product of the same signer distinct.
  const adopted = node(JOLLY,draft.key), otherProduct = node(JOLLY,'some-other-head'), otherOwner = node(other,draft.key);
  const after = officeOverlay({ projects:[otherOwner, otherProduct, adopted], associations:[] },agency,feed);
  assert.ok(!after.projects.some(n => n.id === planned.id));
  assert.equal(after.projects.find(n => n.id === otherOwner.id).officeProject,undefined);
  assert.equal(after.projects.find(n => n.id === otherProduct.id).officeProject.edition,undefined);
  assert.equal(after.projects.find(n => n.id === adopted.id).officeProject.edition.project,'thejollylama/decenthead');
});
