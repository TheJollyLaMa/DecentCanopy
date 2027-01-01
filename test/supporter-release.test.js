'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const HEAD_SHA = '599241344849af1921f6a9a59431f4b2f300d417';

test('About leads with contribution and pinning actions, not a separate inventory or static checkout', () => {
  const html = read('index.html');
  const about = html.match(/<dialog id="canopy-about-dialog"[\s\S]*?<\/dialog>/)[0];
  const [actions, story] = about.split('DecentCanopy helps communities');
  assert.ok(story?.includes('DecentCanopy grew from'));
  assert.doesNotMatch(html.match(/<header\b[\s\S]*?<\/header>/)[0], /canopy-tools|data-canopy-supporter/);
  const banner = actions.split('class="canopy-about-kicker"')[0];
  assert.match(banner, /about-banner[\s\S]*data-fund-us-open[\s\S]*about-forest-scene[\s\S]*canopy-tools/);
  assert.match(banner, /data-canopy-pinners-open[\s\S]*data-canopy-supporter disabled[\s\S]*data-creator-open[\s\S]*data-first-project-open/);
  for(const label of ['View repository','Open issues','File an Issue']) assert.ok(banner.includes(`aria-label="${label}"`));
  assert.match(actions, /Build the canopy with us[\s\S]*Hold the canopy together/);
  assert.doesNotMatch(html, /id="canopy-supporter-series"|id="canopy-supporter-buy"|DecentCanopy editions/);
  assert.doesNotMatch(read('scripts/payroll-admin.js'), /fundDevAllocation|fundSiblingAllocation/);
  const inventory = JSON.parse(read('data/supporter-dnfts.json'));
  assert.ok(['ok', 'partial', 'unavailable'].includes(inventory.chains['8453'].status));
});

test('caller workflows use one immutable reviewed kit, exact root and approved terms', () => {
  for (const [file, workflow] of [
    ['supporter-release.yml', 'product-supporter-prepare.yml'],
    ['supporter-announce.yml', 'product-supporter-announce.yml'],
  ]) {
    const yaml = read(`.github/workflows/${file}`);
    assert.ok(yaml.includes(`${workflow}@${HEAD_SHA}`));
    assert.ok(yaml.includes(`head_ref: ${HEAD_SHA}`));
    assert.match(yaml, /group: supporter-\$\{\{ github.repository \}\}/);
    assert.doesNotMatch(yaml, /secrets:\s*inherit|PRIVATE_KEY|MNEMONIC/);
  }
  const prepare = read('.github/workflows/supporter-release.yml');
  assert.match(prepare, /site_root: '\.'/);
  assert.match(prepare, /preview_query: '\?canopy=agency'/);
  assert.match(prepare, /quantity: '1000'/);
  assert.match(prepare, /price_usdc: '10000000'/);
  assert.match(prepare, /vars.SUPPORTER_ENS_NAME/);
  assert.match(read('.github/workflows/supporter-announce.yml'), /vars.SUPPORTER_DISCORD_ENABLED == 'true'/);
  assert.ok(fs.existsSync(path.join(__dirname, '../index.html')));
});

test('PR 58 adaptation preserves main BigNuten evidence and independent Canopy identity', () => {
  const data = JSON.parse(read('data/agency-map.json'));
  const bigNuten = data.projects.find(project => project.id === 'big-nuten');
  const live = bigNuten.updates.find(update => update.label === 'v3.3.0 Supporter DNFT live on Base');
  assert.ok(live);
  assert.match(live.detail, /Token 76.*listing 6.*10 USDC/);
  assert.ok(live.evidence.some(item => item.url.endsWith('/pull/417')));
  assert.ok(live.evidence.some(item => item.url.endsWith('/supporter-art-refresh.json')));
  assert.equal(bigNuten.ens, 'bignuten.decentagency.eth');
  const canopy = data.projects.find(project => project.id === 'decent-canopy');
  assert.match(canopy.currentState, /token 79.*listing 9/);
  assert.equal(canopy.ens, 'decentcanopy.decentagency.eth');
});

test('three published editions retain independent mint evidence and separate journey deployment gates', () => {
  const data = JSON.parse(read('data/agency-map.json'));
  for (const id of ['calendar', 'pilgrimages', 'decent-canopy']) {
    const project = data.projects.find(row => row.id === id);
    const proof = project.updates.flatMap(update => update.evidence).find(item => item.url.endsWith('/supporter-minted.json'));
    assert.ok(proof, id);
    assert.ok(proof.url.includes(`/${project.repo}/releases/download/`));
  }
  const pilgrimages = data.projects.find(row => row.id === 'pilgrimages');
  assert.match(pilgrimages.currentState, /v0\.1\.0 is superseded/);
  assert.match(pilgrimages.currentState, /does not activate Base journey contracts/);
});
