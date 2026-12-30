import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { siblingSource, siblingWorkReferenceText, validateSiblingConfig } from '../scripts/vendor/busking/sibling-payroll.mjs';

test('DecentBusking can read and pay this repo\'s payroll from decentcanopy-repo-dev', () => {
  const config = JSON.parse(readFileSync(new URL('../payroll-assets.json', import.meta.url), 'utf8'));
  const canopy = siblingSource('TheJollyLaMa/DecentCanopy');
  assert.doesNotThrow(() => validateSiblingConfig(config, canopy));
  assert.equal(canopy.fundMetadataUri, `https://thejollylama.github.io/DecentCanopy/payroll-assets.json#${config.fundSlug}`);
  // Same text as workReference() in scripts/payroll-admin.js, so neither panel can pay an entry twice.
  assert.equal(siblingWorkReferenceText({ issueRef: 'TheJollyLaMa/DecentCanopy#223', contributorGithub: 'bertux', role: 'idea-originator' }, canopy),
    'TheJollyLaMa/DecentCanopy#223:bertux:idea-originator');
  assert.equal(siblingWorkReferenceText({ issueRef: 'TheJollyLaMa/DecentCanopy#223', contributorGithub: 'bertux', currency: 'usdc' }, canopy),
    'TheJollyLaMa/DecentCanopy#223:bertux:contributor:USDC');
});
