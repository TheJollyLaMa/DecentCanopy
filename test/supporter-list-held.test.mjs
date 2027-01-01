import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { ethers } = createRequire(import.meta.url)('../relay/node_modules/ethers');
const { priceUnits, listQuantity, heldCard, listedCard, unlistedHeld, needsListingReview, nudgeCard } = await import('../scripts/supporter-list-held.mjs');
const { autoForSale } = await import('../scripts/supporter-mint-session.mjs');

test('listing held editions validates price and quantity against the wallet balance', () => {
  assert.equal(priceUnits(ethers, '5'), 5_000_000n);
  assert.equal(priceUnits(ethers, '0.25'), 250_000n);
  for (const bad of ['0', '', '-1', '1.1234567', 'abc']) assert.throws(() => priceUnits(ethers, bad), /positive USDC/);
  assert.equal(listQuantity('800', 800n), 800n);
  assert.throws(() => listQuantity('801', 800n), /at most that many/);
  assert.throws(() => listQuantity('0', 800n), /how many/);
  assert.match(heldCard({ tokenId: 85, held: 800n }), /#85 · 800 in your wallet[\s\S]*List for sale/);
});

test('delist cards and the For You nudge only cover what is really held and unlisted', () => {
  const card = listedCard({ listingId: '7"><x', tokenId: 85, quantity: 700n, unitPrice: 5_000_000n, usdc: true }, ethers);
  assert.match(card, /700 on sale · 5\.0 USDC each[\s\S]*data-delist="7&quot;&gt;&lt;x"[\s\S]*Delist/);
  const tokens = [{ tokenId: 85, held: 800n }, { tokenId: 86, held: 0n }, { tokenId: 87, held: 3n }, { tokenId: 88, held: 9n }];
  assert.deepEqual(unlistedHeld(tokens, [{ tokenId: 87n }], new Set(['88'])).map(t => t.tokenId), [85]);
});

test('For You resumes the exact unfinished sale instead of offering another listing', () => {
  const creator = '0x'+'12'.repeat(20), token = { projectKey:'demo',tokenId:90,held:9000n };
  const j = {manifest:{creator,projectKey:'demo',plan:{list:'8999'}},tokenId:'90',completed:{mint:{}}};
  const storage = {getItem:()=>JSON.stringify(j)};
  const resume = needsListingReview(storage, creator, token);
  assert.equal(resume,true);
  assert.doesNotMatch(nudgeCard(token,'Demo',resume),/data-list-held/);
  assert.equal(needsListingReview(storage, creator, {...token,tokenId:91}),false);
  j.completed.list={};
  assert.equal(needsListingReview(storage, creator, token),false);
});

test('For sale fills itself after the Agency gift and airdrop, keeping one for the creator, until the creator types a number', () => {
  assert.equal(autoForSale({ amount: '888', give: true, drop: '', list: '0' }).list, '799');
  assert.equal(autoForSale({ amount: '888', give: true, drop: '10', list: '0' }).list, '789');
  assert.equal(autoForSale({ amount: '1', give: false, drop: '', list: '' }).list, '0');
  assert.equal(autoForSale({ amount: '888', give: true, list: '12', listTouched: true }).list, '12');
});
