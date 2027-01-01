'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Share = require('../scripts/share-view');
test('shared view roundtrips search, selection, fund, filters, toggles and world-space camera', () => {
  const state = { q: 'Akasha & community 🌲', entity: 'artizen-project:123', fund: 'artizen-fund:45',
    track: 'Projects', status: 'all', focus: true, lines: false, details: true, x: -123.25, y: 54.3, z: 2.1 };
  const url = Share.create('https://decentcanopy.eth.limo/?canopy=artizen&check=debug#old', state);
  assert.deepEqual(Share.read(url), state);
  assert.equal(new URL(url).searchParams.get('canopy'), 'artizen');
  assert.equal(new URL(url).searchParams.get('check'), null);
  assert.equal(new URL(url).hash, '');
});
test('shared links preserve Pages, path gateways, subdomain gateways and app modes', () => {
  for (const base of ['https://example.org/DecentCanopy/', 'https://gateway.test/ipfs/bafyexample/index.html',
    'https://bafyexample.ipfs.test/', 'https://decentcanopy.eth.limo/']) {
    const url = Share.create(`${base}?mode=app`, { q: 'Akasha', lines: true });
    assert.equal(new URL(url).pathname, new URL(base).pathname);
    assert.equal(new URL(url).origin, new URL(base).origin);
    assert.equal(new URL(url).searchParams.get('mode'), 'app');
  }
});
test('invalid shared input surfaces errors and normal URLs have no view to restore', () => {
  assert.equal(Share.read('https://example.org/?q=normal'), null);
  for (const query of ['view=2', 'view=1&x=NaN', 'view=1&focus=yes', 'view=1&x=0&y=0&z=99',
    'view=1&x=0&y=0&z=-1', 'view=1&x=&y=0&z=1', 'view=1&q=' + 'a'.repeat(501)]) {
    assert.throws(() => Share.read(`https://example.org/?${query}`));
  }
});
test('agency capability lenses roundtrip and reject invalid or non-agency use', () => {
  for (const lens of ['all', 'offers', 'needs', 'crossovers']) {
    assert.deepEqual(Share.read(Share.create('https://example.org/?canopy=agency', { lens })), { lens });
  }
  assert.throws(() => Share.create('https://example.org/?canopy=agency', { lens: 'invented' }));
  assert.throws(() => Share.create('https://example.org/?canopy=creators', { lens: 'needs' }));
});
test('Whole Canopy links preserve independent layers, empty views and the camera at phone overview zoom', () => {
  for (const base of ['https://example.org/','https://example.org/?canopy=creators']) {
    for (const layout of ['classic','mandala']) for (const layers of ['creator,project,edition','none','edition']) {
      const state={layout,layers,lines:false,x:23,y:-110,z:.21,track:'creator'};
      assert.deepEqual(Share.read(Share.create(base,state)),state);
    }
    assert.deepEqual(Share.read(Share.create(base,{entity:'legacy'})),{entity:'legacy'});
    for (const layers of ['creator,creator','project,','invalid']) assert.throws(()=>Share.create(base,{layers}));
    assert.throws(()=>Share.create(base,{layout:'random'}));
  }
  assert.throws(()=>Share.create('https://example.org/?canopy=radar',{layers:'project'}));
  assert.throws(()=>Share.create('https://example.org/?canopy=agency',{layout:'mandala'}));
});
