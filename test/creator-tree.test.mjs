import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { ethers } from '../relay/node_modules/ethers/lib.esm/index.js';
import R from '../scripts/creator-records.js';
import W from '../scripts/ledger-weave.js';
import UI from '../scripts/ledger-thread-ui.js';
import { NFT, SELLER, MINTER } from '../scripts/creator-history-index.mjs';
import { supportGraph } from '../scripts/supporter-connections.mjs';
import { agencyEditionOrigins, officeOverlay } from '../scripts/office-projects.mjs';
import { createCreatorTree, editionRoutes } from '../scripts/creator-tree.mjs';
import { profiles, trades, edition } from './fixtures/creator-trees.mjs';
const require = createRequire(import.meta.url), {collect,publicScope} = require('../relay/ledger-threads');
const creator = w => `decent-creator:${w}`;
const tree = (graph,now) => createCreatorTree(graph,{records:R,weave:W,changed:()=>{},now});
const pairs = graph => graph.associations.filter(e => e.type === 'creator-path');
const of = (graph,a,b) => pairs(graph).find(e => [e.source,e.target].sort().join() === [creator(a),creator(b)].sort().join())?.paths || [];

test('pyramid joins specific resources and actors, not an entire connected component; steward handoff preserves identity', async () => {
  const f=await profiles({includeBundled:true}), catalog=structuredClone(require('../data/agency-map.json'));
  const hub='office-project:decent-agency', reference=(from,to)=>({source:W.repoId(from),target:W.repoId(to),
    type:'repository-reference',evidence:[{url:`https://github.com/${from}/issues/1`,label:'Public issue'}]});
  const build=refs=>{
    const fixed=W.project(officeOverlay(f.graph,catalog,{mode:'unavailable',snapshot:null}));
    return {fixed, extra:tree(fixed).project(null,[],null,null,refs)};
  };
  const peerRef=reference('demo/studio','another/studio'), agencyRef=reference('thejollylama/decenthead','another/studio');
  const paths=(g,w)=>g.associations.filter(e=>e.source===hub && e.target===creator(w)).flatMap(e=>e.paths);
  const first=build([peerRef]).extra;
  assert.ok(of(first,f.a,f.c).some(p=>p.kind==='reference'));
  assert.ok(paths(first,f.a).some(p=>p.kind==='repository'));
  assert.deepEqual(paths(first,f.c),[],'Ada’s connection to Busking does not make Cy an Agency connection');
  const second=build([peerRef,agencyRef]).extra;
  assert.equal(second.associations.filter(e=>e.source===hub && e.target===creator(f.c)).length,1);
  assert.deepEqual(paths(second,f.c).map(p=>p.route),[[hub,'office-project:head',agencyRef.source,agencyRef.target,f.project(f.c),creator(f.c)]]);
  assert.deepEqual(paths(second,f.c)[0].links.map(l=>l.url).includes(agencyRef.evidence[0].url),true);
  catalog.projects.find(n=>n.id==='decent-agency').stewardWallet=f.c;
  const handoff=build([]);
  assert.deepEqual(handoff.fixed.associations.filter(e=>e.type==='office-context').map(e=>[e.source,e.target]),[[creator(f.c),hub]]);
  assert.equal(handoff.fixed.projects.find(n=>n.id===hub).officeProject.adoptable,false);
  assert.ok(paths(handoff.extra,f.a).some(p=>p.route.includes(W.BUSKING)),'catalogued project connections outlive a steward change');
});

test('indexed transfers connect the actual recipient to the exact issuer orbit and once per supported project', async () => {
  const {graph} = await profiles({includeBundled:true});
  const fixed = officeOverlay(graph,require('../data/agency-map.json'),{snapshot:null,mode:'unavailable'},require('../data/ens-publication.json'));
  const wallet = '0x405bb3cdf23833bb27bad6629b7cd4f01688235f', jolly = W.BUSKING.split(':')[1];
  const project = 'office-project:decent-outreach';
  const catalog = agencyEditionOrigins(fixed.projects), history = {catalog, index:{platform:[],holders:[
    ['75',wallet,1],['79',wallet,2],['83',wallet,3],['85',wallet,4],['84',jolly,5]]}};
  const projectRoutes = () => {
    const extra = tree(fixed).project(null,[],history);
    return editionRoutes([...fixed.projects,...extra.projects],extra.associations);
  };
  const { hosts, associations } = projectRoutes();
  assert.deepEqual([...hosts.keys()].sort(),['75','79','83'].map(edition));
  assert.deepEqual([...new Set(hosts.values())],[creator(jolly)]);
  assert.deepEqual(associations.filter(e => e.source===creator(wallet)).map(e => e.target),[W.BUSKING,W.CANOPY,project]);
  assert.equal(associations.filter(e => e.type==='issued-by' && e.target===creator(jolly)).length,3);
  history.index.holders.push(['84',wallet,6]);
  assert.deepEqual(projectRoutes().associations.filter(e => e.target===project).map(e => e.editions),[['83','84'].map(edition)]);
});

test('one edge explains distinct signed paths; same names, generic assets, Office references and drafts do not join people', async () => {
  for (const mutual of [false,true]) {
    const {a,b,c,graph,index,project} = await profiles({sharedRepo:mutual,mutual});
    const subject = tree(graph), extra = subject.project();
    assert.equal(pairs(extra).length,1); assert.deepEqual(of(extra,a,c),[]);
    const routes = of(extra,a,b), association = routes.find(p=>p.kind==='project');
    assert.ok(association); assert.match(association.detail,mutual ? /Both signers/ : /Bea listed Common name.*Only that side/);
    assert.deepEqual(new Set(association.route),new Set([creator(a),creator(b),project(a),project(b)]));
    assert.deepEqual(routes.filter(p=>p.kind==='contract').map(p=>p.route[2]),[W.cid(W.ROUTER)]);
    assert.deepEqual(routes.filter(p=>p.kind==='repository').map(p=>p.route[2]), mutual ? ['github-repo:demo/studio'] : []);
    assert.deepEqual(association.links.length, mutual ? 2 : 1);
    const copy = structuredClone(index); copy.creators[1].record.projects[0].name = 'Not signed';
    assert.throws(()=>R.verifyPublicIndex(copy,ethers.verifyMessage),/signed publication/);
    const draft = W.project(R.apply({projects:[],associations:[]},index.creators.map(e=>e.record.wallet===b ? {...e,draft:true} : e)));
    assert.deepEqual(pairs(tree(draft).project()),[]);
    const missing = {...graph, projects:graph.projects.filter(n=>n.id!==creator(a))};
    assert.deepEqual(pairs(tree(missing).project()),[]);
    const extraOffice = officeOverlay(graph,require('../data/agency-map.json'),{snapshot:null,mode:'unavailable'});
    // Even a planning-only repo annotation on Cy's namesake is not in Cy's signed profile.
    extraOffice.projects = extraOffice.projects.map(n => n.id === project(c) ? {...n,officeProject:{
      id:'fixture',repoURL:'https://github.com/demo/studio',sourceURL:'https://office.test/'}} : n);
    assert.deepEqual(of(tree(W.project(extraOffice)).project(),a,c),[]);
  }
});

test('only project-attributed receipt logs reach the project signer; a shared router is not the payer', async () => {
  const f = await profiles({includeBundled:true}), {rpc,pay,add,now} = require('./fixtures/base-threads.cjs').fixture();
  const n = rpc.head-3;
  pay(f.b,'dbusk-pinners',n,1); pay(f.b,'dbusk-live-performers',n,2);
  add('ContributorApprovalUpdated',[f.b,ethers.id('permission'),true],n,3);
  add('PerformancePaid',[ethers.id('unknown booking'),f.b,12n,ethers.id('terms')],n,4);
  const feed = await collect({provider:rpc,watch:publicScope(f.index,ethers.verifyMessage),now:()=>now});
  const {edges} = UI.observe(f.graph,feed,null,ethers,now);
  const subject = tree(f.graph), extra = subject.project(null,edges), steward = W.BUSKING.split(':')[1];
  const receipts = of(extra,steward,f.b).filter(p=>p.kind==='receipt');
  assert.deepEqual(receipts.map(r=>r.label).sort(),['Paid from IPFS pinning fund','Paid from Live performers fund']);
  assert.ok(receipts.every(r=>r.route.join() === [creator(steward),W.BUSKING,W.cid(W.ROUTER),creator(f.b)].join()));
  assert.deepEqual(receipts.map(r=>r.links[0].label).sort(),['Base receipt · log 1','Base receipt · log 2']);
  assert.ok(!of(extra,f.a,f.b).some(p=>p.kind==='receipt'));
  assert.ok(!of(subject.project(null,[]),steward,f.b).some(p=>p.kind==='receipt'));
  assert.equal(edges.flatMap(e=>e.evidence).length,4,'original contract-level evidence remains intact');
});

test('two explicit references to a third signed project share only that project, not its other resources', async () => {
  const {a,b,c,project,graph} = await profiles({sharedReference:true}), routes = of(tree(graph).project(),a,b);
  const shared = routes.find(p=>p.kind==='project');
  assert.equal(shared.label,'Same referenced project');
  assert.deepEqual(new Set(shared.route),new Set([creator(a),project(a),project(c),project(b),creator(b)]));
  assert.ok(!routes.some(p=>p.kind==='repository'));
});

test('purchase, gift receipt and fresh held balance are independent; only an exact supported edition acquires a path', async () => {
  const f = await profiles(), {proofs,rows,block} = await trades(f);
  let now = Date.now();
  const purchases = supportGraph(f.graph.projects,proofs,ethers), subject = tree(f.graph,()=>now);
  const buyer = f.graph.projects.find(n=>n.id===creator(f.b)), visit = subject.visit(buyer);
  const observations = [{chainId:8453,contract:NFT,block,blockTime:Math.floor(now/1000)}];
  const result = {wallet:f.b,observations,checkedAt:new Date(now).toISOString(),holdings:['901','902','903'].map(tokenId=>({block,quantity:'2',token:{
    chainId:8453,contract:NFT,tokenId,creator:f.a,name:'Common name',projects:[{repo:'demo/studio'}]}}))};
  const paths = () => of(subject.project(purchases),f.a,f.b);
  assert.deepEqual(paths().filter(p=>p.kind==='purchase').map(p=>p.route),[[creator(f.b),edition('902'),f.project(f.a),creator(f.a)]]);
  visit.activity(rows);
  assert.ok(!paths().some(p=>p.kind==='holding'),'a receipt does not establish a current balance');
  visit.balances(result);
  const holdings = paths().filter(p=>p.kind==='holding');
  assert.equal(holdings.length,2);
  assert.match(holdings.find(p=>p.route.includes(edition('902'))).detail,/Separate receipt evidence: purchase/);
  const gift = holdings.find(p=>p.route.includes(edition('901')));
  assert.match(gift.detail,/Separate receipt evidence: gift/); assert.deepEqual(gift.route,[creator(f.b),edition('901'),creator(f.a)]);
  assert.equal(holdings.some(p=>p.route.includes(edition('903'))),false,'bare transfer is not gift or origin');
  const listing = {tokenId:'903',collection:NFT,minter:MINTER,market:SELLER,projectKey:'studio',source:'Creator project listing'};
  const inventory = {record:f.index.creators[0].record,expiresAt:now+2000,rows:[listing]};
  visit.inventory(f.a,inventory);
  assert.match(paths().find(p=>p.route.includes(edition('903'))).detail,/How it was acquired is unknown/);
  now+=2001;
  assert.ok(!paths().some(p=>p.route.includes(edition('903'))),'stale origin removed');
  for (const bad of [{wallet:f.c},{observations:[]},{checkedAt:null},{checkedAt:new Date(now-90001).toISOString()},{observations:[{...observations[0],block:block-1}]},
    {observations:[{...observations[0],chainId:10}]},{holdings:result.holdings.map(h=>({...h,quantity:'0'}))},
    {observations:[{...observations[0],blockTime:0}]},{observations:[{...observations[0],blockTime:observations[0].blockTime+300}]}]) {
    visit.balances({...result,...bad}); assert.ok(!paths().some(p=>p.kind==='holding'));
  }
  visit.balances(result); now+=90000;
  assert.ok(!paths().some(p=>p.kind==='holding')); assert.ok(paths().some(p=>p.kind==='purchase'));
  subject.visit(buyer); visit.balances(result); now-=90000;
  assert.ok(!paths().some(p=>p.kind==='holding'),'late result from superseded read ignored');
  subject.clear(); assert.ok(!of(subject.project(null),f.a,f.b).some(p=>['holding','purchase'].includes(p.kind)));
  assert.deepEqual(purchases.associations.map(e=>e.type),['purchased-edition','edition-of']);
});

test('reviewed releases distinguish signed project from issuer-only and reject stale or mismatched snapshot identity', async () => {
  const {graph,b} = await profiles({includeBundled:true}), now=Date.now(), date=new Date(now).toISOString();
  const fixed = W.project(officeOverlay(graph,require('../data/agency-map.json'),{snapshot:null,mode:'unavailable'}));
  const steward = W.CANOPY.split(':')[1], subject = tree(fixed,()=>now), visit = subject.visit(fixed.projects.find(n=>n.id===creator(b)));
  const snapshot = require('../data/supporter-dnfts.json'), observation = {chainId:8453,contract:NFT,block:123,blockTime:Math.floor(now/1000)};
  const read = (id, patch={}, status='partial', attemptedAt=date) => {
    const token={...snapshot.tokens.find(t=>t.chainId===8453 && t.tokenId===id),metadataStatus:'ok',...patch};
    visit.balances({wallet:b,observations:[observation],checkedAt:date,holdings:[{token,block:123,quantity:'1'}]},
      {chains:{8453:{status,attemptedAt}}});
    return of(subject.project(),steward,b).filter(p=>p.kind==='holding').map(p=>p.route);
  };
  assert.deepEqual(read('79'),[[creator(b),edition('79'),W.CANOPY,creator(steward)]]);
  assert.deepEqual(read('70'),[[creator(b),edition('70'),creator(steward)]],'an Office card is not a signed project');
  assert.deepEqual(read('79',{name:'DecentCanopy',metadataUri:'ipfs://not-the-release'}),[]);
  assert.deepEqual(read('79',{metadataStatus:'stale'}),[]);
  assert.deepEqual(read('79',{chainId:10}),[]);
  assert.deepEqual(read('79',{},'stale'),[]);
  assert.deepEqual(read('79',{},'ok',new Date(now-86400000).toISOString()),[]);
});
