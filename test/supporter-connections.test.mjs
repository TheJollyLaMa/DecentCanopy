import test from 'node:test';
import assert from 'node:assert/strict';
import { ethers } from '../relay/node_modules/ethers/lib.esm/index.js';
import model from '../scripts/supporter-dnft-model.js';
import { canopySupporters } from '../scripts/canopy-emblems.mjs';
import { editionStory } from '../scripts/edition-story.mjs';
import { START, NFT, SELLER, ESCROW, advanceIndex, emptyIndex, purchaseProofs, supportGraph } from '../scripts/supporter-connections.mjs';
import { SELLER_LISTINGS_ABI } from '../scripts/vendor/market/supporter-listings.mjs';

const buyer = `0x${'11'.repeat(20)}`, creator = `0x${'22'.repeat(20)}`, projectId = `decent-project:${creator}:tree`;
const owner = { wallet: creator, name: 'Issuer', projects: [{ key: 'tree', name: 'Tree', repositories: ['https://github.com/thejollylama/decentcanopy'] }] };
const supporter = { wallet: buyer, name: 'Buyer', projects: [] };
const nodes = [owner, supporter].map(r => ({ kind: 'creator', id: `decent-creator:${r.wallet}`, creatorRecord: r, creatorCid: 'public' }));
const canopy = canopySupporters.find(p => p.tokenId === '79');
const tokenURI = `ipfs://${canopy.cid}`, hash = ethers.id('fixture tx'), blockHash = ethers.id('fixture block');
const encode = (address, abi, event, values, index) => ({
  ...new ethers.Interface(abi).encodeEventLog(event, values), address, index, transactionHash: hash,
});
function fixture(market, opts = {}) {
  const side = market === SELLER, mint = '0x3e62ef3e204799ffd658b37b32ff8a359c0af4ad';
  const paid = encode(opts.emitter || market, side ? SELLER_LISTINGS_ABI : [
    'event Purchased(uint256 indexed listingId,address indexed buyer,uint256 amount,address indexed paymentToken,uint256 totalPaid)'],
  'Purchased', side ? [17n, buyer, creator, 1n, ethers.ZeroAddress, 100n] : [17n, buyer, 1n, ethers.ZeroAddress, 100n], 1);
  const delivered = encode(NFT, ['event TransferSingle(address indexed operator,address indexed from,address indexed to,uint256 id,uint256 value)'],
    'TransferSingle', [market, market, opts.to || buyer, opts.token || 79n, 1n], 3);
  const receipt = { status: opts.reverted ? 0 : 1, hash, blockNumber: START, blockHash, logs: opts.gift ? [delivered] : [paid, delivered] };
  const provider = { getNetwork: async () => ({ chainId: 8453n }), getTransactionReceipt: async () => receipt,
    getBlockNumber: async () => START + 10, getBlock: async () => ({ hash: opts.orphan ? hash : blockHash }),
    getLogs: async () => [paid, paid] };
  class Contract {
    listings = async () => ({ nftContract: NFT, tokenId: 79n }); creatorOf = async () => creator;
    uri = async () => tokenURI; getListing = async () => ({ collection: NFT, tokenId: 79n, seller: creator, creator, payToken: ethers.ZeroAddress });
    creatorSource = async () => mint; productCreator = async () => creator; productProject = async () => ethers.id(projectId);
  }
  return { eth: { ...ethers, Contract }, provider };
}
test('both custody markets require a confirmed sale AND its later matching delivery before a supporter gets a line', async () => {
  for (const lane of [SELLER, ESCROW]) {
    const read = opts => {
      const { eth, provider } = fixture(lane, opts);
      return purchaseProofs(hash, provider, eth, new Set([buyer]));
    };
    const p = await read({});
    assert.equal(p.length, 1);
    const graph = supportGraph(nodes, [...p, ...p], ethers);
    const edition = graph.projects[0].id;
    assert.deepEqual(graph.associations.map(e => [e.source, e.type, e.target]), [
      [`decent-creator:${buyer}`, 'purchased-edition', edition], [edition, 'edition-of', projectId],
    ]);
    assert.equal(supportGraph([nodes[0], { ...nodes[1], creatorDraft: true }], p, ethers).projects.length, 0);
    for (const bad of [{ emitter: buyer }, { gift: true }, { orphan: true }, { reverted: true }, { to: creator }, { token: 2n }]) {
      assert.deepEqual(await read(bad), []);
    }
  }
});
test('purchase discovery deduplicates hints and refuses a checkpoint that changed chains or blocks', async () => {
  const { provider, eth } = fixture(ESCROW);
  const index = await advanceIndex(emptyIndex(), provider, eth, 1);
  assert.deepEqual(index.hints, [{ buyer, tx: hash }]);
  await assert.rejects(advanceIndex({ ...index, blockHash: hash }, provider, eth, 1), /canonical/);
  await assert.rejects(advanceIndex(index, { ...provider, getNetwork: async () => ({ chainId: 1n }) }, eth, 1), /Base/);
});
test('edition story never substitutes the latest tag, invents credits, or calls a supporter a collaborator', () => {
  const row = { collection: NFT, tokenId: '79', metadataURI: tokenURI, projectKey: 'tree' };
  const colleague = { ...supporter, projects: [{ key: 'other', repositories: owner.projects[0].repositories }] };
  const story = editionStory(row, null, owner, [owner, supporter], model);
  assert.match(story.releaseURL, /\/releases\/tag\/v0\.1\.0$/);
  assert.match(story.summary, /public preview/); assert.deepEqual(story.people.map(p => p.role), ['Edition creator']);
  assert.equal(editionStory(row, null, owner, [colleague], model).people[1].role, 'Also links this repo');
  const otherEdition = editionStory({ ...row, metadataURI: 'ipfs://different-version' }, null, owner, [], model);
  assert.equal(otherEdition.releaseURL, ''); assert.match(otherEdition.summary, /not published notes/);
});
