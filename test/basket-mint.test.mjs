import test from 'node:test';
import assert from 'node:assert/strict';
import { assetRows, approvalsNeeded, basketMetadata, validateBasketMetadata, restoreDraft, draftFile, units, BASKETS } from '../scripts/basket-mint.mjs';

const owner = '0x' + '23'.repeat(20), nft = '0x' + 'e6'.repeat(20), coin = '0x' + '45'.repeat(20), art = '0x' + '67'.repeat(20);
const gif = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
const CID = 'bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy';

test('asset rows are pack() tuples in base units and refuse what the contract or wallet would reject', () => {
  assert.equal(units('0.000002', 6), 2n);
  assert.throws(() => units('1.5', 0), /whole number/);
  assert.deepEqual(assetRows([{ kind: 2, token: nft.toUpperCase().replace('0X', '0x'), id: '70', amount: '2', held: '2' },
    { kind: 0, token: coin, id: '0', amount: String(units('1.25', 6)), decimals: 6 }, { kind: 1, token: art, id: '9', amount: '1' }]),
  [[2, nft, 70n, 2n], [0, coin, 0n, 1250000n], [1, art, 9n, 1n]]);
  assert.throws(() => assetRows([]), /at least one/);
  assert.throws(() => assetRows(Array.from({ length: 33 }, (_, i) => ({ kind: 2, token: nft, id: String(i), amount: '1' }))), /at most 32/);
  assert.throws(() => assetRows([{ kind: 2, token: nft, id: '70', amount: '3', held: '2', title: 'DecentHead' }]), /Only 2 of DecentHead/);
  assert.throws(() => assetRows([{ kind: 2, token: nft, id: '70', amount: '1' }, { kind: 2, token: nft, id: '70', amount: '1' }]), /once/);
  assert.throws(() => assetRows([{ kind: 1, token: art, id: '1', amount: '2' }]), /one at a time/);
  assert.throws(() => assetRows([{ kind: 0, token: coin, id: '5', amount: '1' }]), /token ID 0/);
  assert.throws(() => assetRows([{ kind: 2, token: nft, id: '70', amount: '0' }]), /at least 1/);
});

test('approvals are skipped when the basket contract is already approved or allowed enough', () => {
  const rows = assetRows([{ kind: 2, token: nft, id: '70', amount: '2' }, { kind: 2, token: nft, id: '71', amount: '1' },
    { kind: 0, token: coin, id: '0', amount: '5' }]);
  assert.deepEqual(approvalsNeeded(rows, { [nft]: { approvedForAll: true }, [coin]: { allowance: 5n } }), []);
  assert.deepEqual(approvalsNeeded(rows, { [nft]: { approvedForAll: false }, [coin]: { allowance: 4n } }),
    [{ token: nft, kind: 2, method: 'setApprovalForAll' }, { token: coin, kind: 0, method: 'approve', amount: 5n }]);
  assert.equal(approvalsNeeded(rows, {}).length, 2, 'unknown state asks once per collection');
});

test('basket metadata is public IPFS JSON that the relay accepts only for its maker', () => {
  const rows = assetRows([{ kind: 2, token: nft, id: '70', amount: '2' }]);
  const text = basketMetadata({ name: 'Picnic', image: `https://gateway.pinata.cloud/ipfs/${CID}`, back: `ipfs://${CID}`, maker: owner, rows, titles: ['DecentHead'] });
  const file = JSON.parse(text);
  assert.equal(file.image, `ipfs://${CID}`);
  assert.deepEqual(file.properties.assets, [{ standard: 'ERC-1155', contract: nft, token_id: '70', amount: '2', name: 'DecentHead' }]);
  assert.equal(file.properties.contract, BASKETS);
  assert.equal(validateBasketMetadata(text, owner).name, 'Picnic');
  assert.throws(() => validateBasketMetadata(text, '0x' + '99'.repeat(20)), /this maker/);
  assert.throws(() => validateBasketMetadata(text.replace('"Picnic"', '"Picnic","extra":1'), owner), /reviewed/);
  assert.throws(() => basketMetadata({ name: 'x', image: 'https://example.com/a.png', maker: owner, rows }), /IPFS/);
});

test('drafts restore from autosave and the earlier downloaded file, only for their maker', () => {
  const v1 = { format: 'decent-basket-draft', version: 1, chainId: 8453, maker: owner, name: 'Old basket', image: gif,
    assets: [{ kind: 2, token: nft, id: '70', amount: '1', decimals: 0 }, { kind: 0, token: coin, id: '0', amount: '2', decimals: 6 }], priceUSDCUnits: '12350000' };
  const restored = restoreDraft(JSON.stringify(v1), owner.toUpperCase().replace('0X', '0x'));
  assert.deepEqual([restored.name, restored.image, restored.back, restored.price], ['Old basket', gif, '', '12.35']);
  assert.deepEqual(restored.items.map(i => [i.kind, i.id, i.amount, i.decimals]), [[2, '70', '1', 0], [0, '0', '2', 6]]);
  const saved = draftFile({ owner, name: 'Old basket', description: 'Story', image: gif, items: restored.items, price: 'abc' });
  assert.deepEqual(restoreDraft(saved, owner), { ...restored, description: 'Story', price: '' });
  assert.throws(() => restoreDraft(v1, '0x' + '99'.repeat(20)), /another wallet/);
  assert.throws(() => restoreDraft({ ...v1, chainId: 1 }, owner), /Base basket draft/);
  assert.throws(() => restoreDraft({ ...v1, image: 'javascript:alert(1)' }, owner), /PNG, JPEG/);
  assert.throws(() => restoreDraft({ ...v1, assets: [{ kind: 1, token: nft, id: '1', amount: '3' }] }, owner), /one at a time/);
  assert.throws(() => restoreDraft('not json', owner), /not a basket draft/);
});
