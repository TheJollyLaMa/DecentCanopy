import test from 'node:test';
import assert from 'node:assert/strict';
import { ethers } from '../relay/node_modules/ethers/lib.esm/index.js';
import { fitForSale, mintPlan, saleRoom } from '../scripts/supporter-mint-session.mjs';
import { baseFeeQuote } from '../scripts/vendor/market/creator-supporter.mjs';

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

const rpc = answers => ({ send: async method => {
  if (!(method in answers)) throw Error(`Unsupported ${method}`);
  return answers[method];
} });

test('Base fee quotes use a 0.001 gwei tip when the wallet has no tip method, never ethers’ 1 gwei default', async () => {
  const fees = await baseFeeQuote(rpc({ eth_getBlockByNumber: { baseFeePerGas: '0x4c4b40' } }));
  assert.deepEqual(fees, { maxFeePerGas: 11_000_000n, maxPriorityFeePerGas: 1_000_000n });
});

test('Base fee quotes follow a higher node-suggested tip and reject blocks without a base fee', async () => {
  const fees = await baseFeeQuote(rpc({ eth_getBlockByNumber: { baseFeePerGas: '0x4c4b40' }, eth_maxPriorityFeePerGas: '0x2faf080' }));
  assert.deepEqual(fees, { maxFeePerGas: 60_000_000n, maxPriorityFeePerGas: 50_000_000n });
  await assert.rejects(baseFeeQuote(rpc({ eth_getBlockByNumber: {} })), /Base gas quote unavailable/);
});
