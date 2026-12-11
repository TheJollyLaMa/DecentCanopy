import test from 'node:test';
import assert from 'node:assert/strict';
import { ethers } from '../relay/node_modules/ethers/lib.esm/index.js';
import { fitForSale, mintPlan, saleRoom } from '../scripts/supporter-mint-session.mjs';

globalThis.ethers = ethers;

const plan = over => ({ amount: '100', give: true, list: '100', drop: '0', royalty: '5.00', price: '1', ...over });

test('For sale is capped at the mint minus the Agency gift', () => {
  const d = fitForSale(plan());
  assert.equal(d.list, '90');
  assert.deepEqual(mintPlan(d), { keep: '0', list: '90', airdrop: '0' });
  assert.equal(saleRoom(d).gift, 10n);
});

test('a For sale count that already fits is left alone, and no gift leaves the whole mint', () => {
  assert.equal(fitForSale(plan({ list: '40' })).list, '40');
  assert.equal(fitForSale(plan({ give: false })).list, '100');
  assert.equal(fitForSale(plan({ amount: '' })).list, '100');
});
