'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Identity = require('../scripts/graph-identity');
const Layout = require('../scripts/connection-layout');
const Whole = require('../scripts/whole-canopy');
const ENS = require('../scripts/project-ens');
const Agency = require('../scripts/data-adapter/agency-adapter');
const data = () => JSON.parse(fs.readFileSync(require.resolve('../data/agency-map.json'), 'utf8'));

function resolved(node, options) {
  let finish;
  const done = new Promise(resolve => { finish = resolve; });
  const model = Identity.create({ ens: { nameFor: ENS.nameFor, artworkProfile: async () => ({}) },
    loadImage: async url => ({ src: url }), warn() {}, ...options, changed: () => finish() });
  const state = model.get(node);
  return done.then(() => ({ state, model }));
}

test('project identity never copies a GitHub owner or Discord user portrait', () => {
  const node = { id: 'test', agencyDetails: { ens: 'decentagency.eth',
    discordAvatar: 'https://cdn.discordapp.com/avatars/123/abc.png' }, repoUrl: 'https://github.com/TheJollyLaMa/DecentAgency' };
  const info = Identity.identity(node, ENS);
  assert.equal(info.name, 'decentagency.eth');
  assert.deepEqual(info.fallbacks,{});
  assert.equal(Identity.identity({ name: 'DecentAgency' }, ENS).name, '');
  assert.deepEqual(Identity.identity({ repoUrl: 'https://github.com.evil.test/x/y',
    discordAvatar: 'javascript:alert(1)' }, ENS).fallbacks, {});
  const project = { key: 'k', ens: 'project.eth', repositories: ['https://github.com/owner/repo'] };
  assert.equal(Identity.identity({ creatorProjectKey: 'k', creatorRecord: { wallet: '0x123', projects: [project] } }, ENS).name, 'project.eth');
});

test('ENS artwork wins, banner remains separate, and shared fallback image requests deduplicate', async () => {
  const node = { id: 'p', agencyDetails: { ens: 'project.eth' }, repoUrl: 'https://github.com/owner/repo' };
  const requested = [];
  const { state } = await resolved(node, {
    ens: { ...ENS, artworkProfile: async name => ({ name, avatar: 'https://art.test/a.png', header: 'https://art.test/h.png' }) },
    loadImage: async url => { requested.push(url); return { src: url }; }
  });
  assert.equal(state.avatar, 'https://art.test/a.png');
  assert.equal(state.banner, 'https://art.test/h.png');
  assert.match(state.source, /ENS avatar/);
  assert.deepEqual(requested.sort(), ['https://art.test/a.png', 'https://art.test/h.png']);
  let requests = 0, completed = 0, finish;
  const done = new Promise(resolve => { finish = resolve; });
  const model = Identity.create({ ens: ENS, loadImage: async url => { requests++; return { src: url }; },
    changed: () => { if (++completed === 2) finish(); } });
  model.get({ id: 'a', image:'https://art.test/shared.png' }); model.get({ id: 'b', image:'https://art.test/shared.png' });
  await done;
  assert.equal(requests, 1);
});

test('broken ENS avatar retains its independent banner but never substitutes an owner image', async () => {
  const node = { id: 'p', agencyDetails: { ens: 'project.eth', discordAvatar: 'https://cdn.discordapp.com/avatars/1/a.png' },
    repoUrl: 'https://github.com/owner/repo' };
  const warnings = [];
  const { state } = await resolved(node, {
    ens: { ...ENS, artworkProfile: async () => ({ avatar: 'https://art.test/broken', header: 'https://art.test/banner' }) },
    loadImage: async url => {
      if (url.includes('broken') || url.includes('github.com')) throw new Error('unavailable');
      return { src: url };
    }, warn: (...args) => warnings.push(args)
  });
  assert.equal(state.avatar, '');
  assert.equal(state.banner, 'https://art.test/banner');
  assert.equal(warnings.length, 1);
  assert.equal(state.notices.length, 1);
  const failed = await resolved(node, { ens: { ...ENS, artworkProfile: async () => { throw new Error('RPC unavailable'); } } });
  assert.equal(failed.state.source, '');
  assert.match(failed.state.notices.join(' '), /ENS artwork unavailable/);
  const empty = await resolved({ id: 'unknown' }, {});
  assert.equal(empty.state.image, null);
  assert.equal(empty.state.status, 'ready');
});

test('artwork lookup is independent of contenthash and isolates invalid banner from valid NFT avatar', async () => {
  const resolver = {
    getText: async key => key === 'avatar' ? 'eip155:1/erc721:0x123/1' : 'javascript:bad',
    getAvatar: async () => 'https://art.test/avatar.png',
    getContentHash() { throw new Error('Must not read contenthash for map artwork'); }
  };
  const art = await ENS.readArtwork('project.eth', { getResolver: async () => resolver });
  assert.equal(art.avatar, 'https://art.test/avatar.png');
  assert.equal(art.header, '');
  assert.match(art.notices[0], /ENS header unavailable/);
  await assert.rejects(ENS.readArtwork('project.eth', { getResolver: async () => null }), /no resolver/);
  const broken = await ENS.readArtwork('project.eth', { getResolver: async () => ({
    getText: async key => key === 'avatar' ? 'eip155:1/erc721:0x123/1' : '',
    getAvatar: async () => null
  }) });
  assert.equal(broken.avatar, '');
  assert.match(broken.notices[0], /could not be verified/);
});

test('identity loading bounds concurrency to four and never initiates wallet authorization', async () => {
  let active = 0, max = 0, completed = 0, finish;
  const done = new Promise(resolve => { finish = resolve; });
  const model = Identity.create({
    ens: { ...ENS, artworkProfile: async () => {
      active++; max = Math.max(max, active);
      await new Promise(resolve => setTimeout(resolve, 2)); active--;
      return { avatar: 'https://art.test/a.png' };
    } },
    loadImage: async url => ({ src: url }),
    changed: () => { if (++completed === 12) finish(); }
  });
  for (let i = 0; i < 12; i++) model.get({ id: String(i), agencyDetails: { ens: `p${i}.eth` } });
  await done;
  assert.equal(max, 4);
});

test('identity and image cache refresh at five minutes rather than retaining obsolete ENS art forever', async () => {
  let clock = 1000, calls = 0, images = 0, finish;
  let done = new Promise(resolve => { finish = resolve; });
  const model = Identity.create({
    ens: { ...ENS, artworkProfile: async () => { calls++; return { avatar: 'https://art.test/avatar' }; } },
    loadImage: async url => { images++; return { src: url }; },
    now: () => clock, changed: () => finish()
  });
  test('a late cached ENS response cannot replace the new signed art after a project revision', async () => {
    const wallet = '0x'+'ab'.repeat(20), key = 'p', id = `decent-project:${wallet}:${key}`;
    const node = p => ({id,creatorProjectKey:key,creatorRecord:{wallet,projects:[{key,...p}]}});
    let pending, started; const reading = new Promise(r=>{started=r;});
    const model = Identity.create({loadImage: async url=>({src:url}),warn(){},ens:{...ENS,
      artworkProfile:async()=>{started();return new Promise(r=>{pending=r;});}}});
    const old = model.get(node({ens:'old.eth'})); await reading;
    const next = node({image:'https://new.test/portrait.png'}), fresh = model.get(next); await fresh.ready;
    pending({avatar:'https://old.test/portrait.png',header:'https://old.test/header'}); await old.ready;
    assert.equal(model.get(next),fresh); assert.equal(fresh.image.src,'https://new.test/portrait.png');
    assert.equal(fresh.banner,'');
    const a = model.get({id:'office-project:bean',name:'Bean'}).badge, b = model.get({id:'office-project:bean-2',name:'Bean'}).badge;
    assert.notEqual(a.color,b.color); assert.equal(a.initials,b.initials); assert.match(a.label,/not project artwork/);
  });
  const node = { id: 'p', agencyDetails: { ens: 'project.eth' } };
  const first = model.get(node); await done;
  clock += 299999; assert.equal(model.get(node), first);
  done = new Promise(resolve => { finish = resolve; }); clock++;
  assert.notEqual(model.get(node), first); await done;
  assert.equal(calls, 2); assert.equal(images, 2);
});

test('Head covers all internal projects without inventing external adoption or overwriting existing evidence', () => {
  const d = data(), before = JSON.stringify(d), graph = Agency.transform(d);
  const source = 'agency-project:head';
  for (const project of d.projects.filter(p => p.id !== 'head' && p.kind !== 'initiative' && !p.external)) {
    assert.ok(graph.associations.some(e => e.source === source && e.target === `agency-project:${project.id}`), project.name);
  }
  const foundations = graph.associations.filter(e => e.type === 'foundational-offering');
  assert.ok(foundations.length > 20);
  assert.ok(foundations.every(e => e.relationshipState === 'reported' && /not evidence of adoption/.test(e.note)));
  assert.ok(!foundations.some(e => /:cadcad$|:head$|:decent-agency$/.test(e.target)));
  for (const edge of d.relationships.filter(e => e.source === 'head')) {
    assert.ok(graph.associations.some(e => e.source === source && e.target === `agency-project:${edge.target}` &&
      e.relationshipState === edge.state && e.type === edge.type));
  }
  assert.equal(JSON.stringify(d), before);
  assert.equal(d.projects.find(p => p.id === 'decent-agency').ens, 'decentagency.eth');
  assert.equal(d.projects.find(p => p.id === 'decent-busking').ens, 'decentbusking.decentagency.eth');
  assert.equal(d.projects.find(p => p.id === 'big-nuten').ens, 'bignuten.decentagency.eth');
  for (const mutate of [
    d => { d.projects[0].ens = 'not a name'; },
    d => { d.projects[0].discordAvatar = 'https://evil.test/avatar.png'; },
    d => { d.foundationalProvider = 'cadcad'; },
    d => { d.foundationalProvider = 'unknown'; }
  ]) { const bad = data(); mutate(bad); assert.throws(() => Agency.transform(bad)); }
});

test('layout is deterministic, input-preserving, deduplicates repeated claims, and separates connected communities', () => {
  const nodes = Array.from({ length: 12 }, (_, i) => ({ id: String(i), kind: 'project' }));
  const edges = [];
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) {
    if (Math.floor(i / 4) === Math.floor(j / 4)) edges.push({ source: String(i), target: String(j) });
  }
  const original = JSON.stringify([nodes, edges]), positions = Layout.solve(nodes, edges);
  assert.deepEqual(Layout.solve([...nodes].reverse(), [...edges].reverse()), positions);
  assert.deepEqual(Layout.solve(nodes, [...edges, ...edges, { source: 'missing', target: '0' }]), positions);
  const distance = (a, b) => Math.hypot(positions.get(a).x - positions.get(b).x, positions.get(a).y - positions.get(b).y);
  const linked = edges.reduce((n, e) => n + distance(e.source, e.target), 0) / edges.length;
  const other = [];
  nodes.forEach((a, i) => nodes.slice(i + 1).forEach(b => { if (Math.floor(+a.id / 4) !== Math.floor(+b.id / 4)) other.push(distance(a.id, b.id)); }));
  assert.ok(linked < other.reduce((a, b) => a + b) / other.length * 0.8);
  assert.equal(JSON.stringify([nodes, edges]), original);
  assert.equal(Layout.solve([], []).size, 0);
});

test('real map has finite distinct coordinates and avatar clearance; interpolation honors reduced motion', () => {
  const graph = Agency.transform(data()), positions = Layout.solve(graph.projects, graph.associations);
  assert.equal(positions.size, graph.projects.length);
  for (const [id, p] of positions) {
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
    for (const [other, q] of positions) if (id !== other) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > 45);
  }
  const updated = Layout.solve(graph.projects, [...graph.associations,
    { source: 'agency-project:bean', target: 'agency-project:big-nuten', type: 'could-reuse' }], positions);
  const movements = [...positions].map(([id, point]) => Math.hypot(point.x - updated.get(id).x, point.y - updated.get(id).y));
  assert.ok(Math.max(...movements) < 60, 'one new link should gently rearrange existing nodes');
  assert.ok(movements.reduce((a, b) => a + b) / movements.length < 20);
  for (const [id, point] of updated) for (const [other, target] of updated) {
    if (id !== other) assert.ok(Math.hypot(point.x - target.x, point.y - target.y) > 45,
      'stable updates must retain avatar clearance');
  }
  const from = { x: 0, y: 20 }, to = { x: 200, y: 100 };
  assert.deepEqual(Layout.interpolate(from, to, 0), from);
  assert.deepEqual(Layout.interpolate(from, to, 0.5), { x: 100, y: 60 });
  assert.deepEqual(Layout.interpolate(from, to, 1), to);
  assert.deepEqual(Layout.interpolate(from, to, 0, true), to);
});

test('Whole Canopy masks both endpoints after expansion, including the two observed snapshot shapes', () => {
  for (const [edition,total,links,remaining,kept] of [[10,186,542,68,164],[8,184,533,66,153]]) {
    const nodes = Object.entries({creator:6,project:52,edition,repository:53,contract:65})
      .flatMap(([kind,count])=>Array.from({length:count},(_,i)=>({kind,id:`${kind}${i}`})));
    const edges = Array.from({length:links},(_,i)=>({
      source:nodes[i%remaining].id,
      target:nodes[i<kept ? (i*3+1)%remaining : remaining+i%(total-remaining)].id
    }));
    const hidden = new Set(['repository','contract']);
    const view = Whole.project(nodes,edges,hidden);
    assert.equal(view.nodes.length,remaining);
    assert.deepEqual(view.edges,edges.slice(0,kept));
    for (const first of hidden) {
      const mask = new Set(hidden);
      mask.delete(first);
      const partial = Whole.project(nodes,edges,mask);
      assert.ok(partial.nodes.some(n=>n.kind===first));
      assert.ok(partial.nodes.every(n=>!mask.has(n.kind)));
      mask.clear();
      assert.deepEqual(Whole.project(nodes,edges,mask),{nodes,edges});
    }
    const only = Whole.project(nodes,edges,new Set(['creator','project','repository','contract']));
    assert.equal(only.nodes.length,edition);
    assert.ok(only.nodes.every(n=>n.kind==='edition'));
    assert.deepEqual(Whole.project(nodes,edges,new Set(Object.keys(Whole.layers))),{nodes:[],edges:[]});
  }
});

test('mandala uses recorded groups, one shared point, a separate unassigned area and outer resource lanes', () => {
  const creators=['a','b','c','d','e','f'].map(id=>({id,kind:'creator'}));
  const projects=Array.from({length:24},(_,i)=>({id:`p${i}`,kind:'project'}));
  const nodes=[...creators,...projects,{id:'shared',kind:'project'},{id:'catalog',kind:'project'},
    {id:'repo',kind:'repository'},{id:'base',kind:'contract'}];
  const edges=[
    ...projects.map(n=>({source:'a',target:n.id,type:'creator-associated'})),
    {source:'a',target:'shared',type:'creator-associated'},
    {source:'shared',target:'b',type:'creator-associated'},
    {source:'c',target:'catalog',type:'supports-project'},
    {source:'p1',target:'repo',type:'repository-link'},
    {source:'p1',target:'base',type:'contract-link'}
  ];
  const layout=(ns,es)=>Whole.mandala(ns,es,1,Layout.solve,398);
  const pos=layout(nodes,edges);
  assert.equal(pos.size,nodes.length);
  assert.deepEqual(layout([...nodes].reverse(),[...edges].reverse()),pos);
  const distance=(a,b={x:0,y:0})=>Math.hypot(a.x-b.x,a.y-b.y);
  assert.ok(distance(pos.get('shared'),{x:(pos.get('a').x+pos.get('b').x)/2,y:(pos.get('a').y+pos.get('b').y)/2})<30);
  assert.ok(distance(pos.get('catalog'))<distance(pos.get('c')));
  assert.ok(distance(pos.get('repo'))>distance(pos.get('p1')));
  assert.ok(distance(pos.get('base'))>distance(pos.get('repo')));
  for (const n of projects) assert.ok(distance(pos.get(n.id),pos.get('a'))<distance(pos.get(n.id),pos.get('d')));
  const added=layout([...nodes,{id:'new',kind:'project'}],[...edges,{source:'a',target:'new',type:'creator-associated'}]);
  assert.ok(distance(added.get('d'),pos.get('d'))<10);
  for (const [id,p] of pos) for (const [other,q] of pos) if (id!==other) assert.ok(distance(p,q)>0);
});

test('validated Agency refresh updates shared selectors atomically, retains prior graph on failure, and detects unchanged snapshots', async () => {
  let current = data(), fail = false;
  const sandbox = {
    window: { location: { search: '?canopy=agency' }, GTPAgencyDataAdapter: Agency },
    URL, URLSearchParams, AbortSignal, console,
    GTPModeRouter: { getModeInfo: () => ({ mode: 'prototype' }) },
    fetch: async () => ({ ok: !fail, status: fail ? 503 : 200, json: async () => current })
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../scripts/data-adapter/agency-adapter.js'), 'utf8'), sandbox);
  sandbox.window.GTPAgencyDataAdapter = sandbox.GTPAgencyDataAdapter;
  for (const file of ['data-adapter/interface.js', 'data-layer.js']) {
    vm.runInNewContext(fs.readFileSync(require.resolve(`../scripts/${file}`), 'utf8'), sandbox);
  }
  await sandbox.GTPData.load();
  assert.equal(await sandbox.GTPData.refreshAgency(), false);
  current.projects.push({ id: 'new-project', name: 'New project' });
  assert.equal(await sandbox.GTPData.refreshAgency(), true);
  assert.ok(sandbox.GTPData.getProjectById('agency-project:new-project'));
  assert.ok(sandbox.GTPData.getAssociations().some(e => e.source === 'agency-project:head' && e.target === 'agency-project:new-project'));
  const old = JSON.stringify(sandbox.GTPData.getProjects());
  current.projects[0].ens = 'invalid';
  await assert.rejects(sandbox.GTPData.refreshAgency(), /ENS/);
  assert.equal(JSON.stringify(sandbox.GTPData.getProjects()), old);
  fail = true;
  await assert.rejects(sandbox.GTPData.refreshAgency(), /503/);
  assert.equal(JSON.stringify(sandbox.GTPData.getProjects()), old);
});
