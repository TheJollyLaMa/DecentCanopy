import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { ethers } = createRequire(import.meta.url)('../relay/node_modules/ethers');
const { priceUnits, listQuantity, heldCard } = await import('../scripts/supporter-list-held.mjs');

test('listing held editions validates price and quantity against the wallet balance', () => {
  assert.equal(priceUnits(ethers, '5'), 5_000_000n);
  assert.equal(priceUnits(ethers, '0.25'), 250_000n);
  for (const bad of ['0', '', '-1', '1.1234567', 'abc']) assert.throws(() => priceUnits(ethers, bad), /positive USDC/);
  assert.equal(listQuantity('800', 800n), 800n);
  assert.throws(() => listQuantity('801', 800n), /at most that many/);
  assert.throws(() => listQuantity('0', 800n), /how many/);
  assert.match(heldCard({ tokenId: 85, held: 800n }), /#85 · 800 in your wallet[\s\S]*List for sale/);
});
