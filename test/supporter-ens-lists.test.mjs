import assert from 'node:assert/strict';
import test from 'node:test';
import { ethers } from '../relay/node_modules/ethers/lib.esm/index.js';
import { COLLECTION, START, addHolders, advanceHolders, emptyHolders, platformList, supportersOf, transferRows } from '../scripts/supporter-holders.mjs';
import { MAX_BYTES, SUPPORTER_EDITIONS, SUPPORTER_LIST, listNote, mergeEditions, mergeSupporters, parseEditions, parseSupporters, projectEditions,
  supporterRecords, verifiedNames } from '../scripts/supporter-ens-lists.mjs';

const [CREATOR, ALICE, BOB, CAROL, ESCROW] = ['a', 'b', 'c', 'd', 'e'].map(letter => `0x${letter.repeat(40)}`);
const wallet = number => `0x${number.toString(16).padStart(40, '0')}`;
const mixed = address => address.toUpperCase().replace('0X', '0x');
const ASSET = `eip155:8453/erc1155:${COLLECTION}`;
const OTHER_ASSET = `eip155:10/erc1155:0x${'9'.repeat(40)}`;
const bytes = text => new TextEncoder().encode(text).length;

const events = new ethers.Interface([
  'event TransferSingle(address indexed operator,address indexed from,address indexed to,uint256 id,uint256 value)',
  'event TransferBatch(address indexed operator,address indexed from,address indexed to,uint256[] ids,uint256[] values)',
  'event Approval(address indexed owner,address indexed spender,uint256 value)',
]);
const log = (name, args, blockNumber, extra = {}) => ({ ...events.encodeEventLog(name, args), blockNumber, ...extra });
const hash = block => `0x${block.toString(16).padStart(64, '0')}`;
const chain = ({ head, chainId = 8453n, logs = [], reorg = false }) => {
  const calls = [];
  return { calls,
    async getNetwork() { return { chainId }; },
    async getBlockNumber() { return head; },
    async getBlock(block) { return { hash: reorg && calls.length ? hash(block + 1) : hash(block) }; },
    async getLogs({ fromBlock, toBlock }) { calls.push([fromBlock, toBlock]); return logs.filter(entry => entry.blockNumber >= fromBlock && entry.blockNumber <= toBlock); } };
};

test('holder rows come from single and batch transfers, skipping burns, removed logs and other events', () => {
  const logs = [
    log('TransferSingle', [ESCROW, ethers.ZeroAddress, ALICE, 79, 1], 10),
    log('TransferBatch', [ESCROW, ESCROW, BOB, [80, 81], [1, 1]], 11),
    log('TransferSingle', [ALICE, ALICE, ethers.ZeroAddress, 79, 1], 12),
    log('TransferSingle', [ESCROW, ethers.ZeroAddress, CAROL, 82, 1], 13, { removed: true }),
    log('Approval', [ALICE, BOB, 1], 14),
    log('TransferSingle', [ESCROW, ALICE, CAROL, 80, 0], 15),
    log('TransferBatch', [ESCROW, ALICE, CAROL, [82, 83], [0, 1]], 16),
  ];
  assert.deepEqual(transferRows(logs, ethers), [{ id: '79', to: ALICE, block: 10 }, { id: '80', to: BOB, block: 11 }, { id: '81', to: BOB, block: 11 }, { id: '83', to: CAROL, block: 16 }]);
});

test('a curated Agency edition includes a gift recipient without a purchase or signed project', async () => {
  const records = await supporterRecords({ wallet: CREATOR, editionIds: [83, 84] }, {}, {
    index: async () => ({ ...emptyHolders(), platform: [ESCROW], holders: [['83', CREATOR, 1], ['83', ESCROW, 2], ['83', BOB, 3], ['85', CAROL, 4]] }),
    editions: assert.fail, names: async () => new Map(),
  });
  assert.deepEqual(records, { [SUPPORTER_EDITIONS]: `${ASSET}/83,84`, [SUPPORTER_LIST]: BOB });
});

test('supporters are everyone who ever held the editions, earliest first, without platform wallets or the creator', () => {
  const rows = addHolders([], [{ id: '79', to: ESCROW, block: 5 }, { id: '79', to: BOB, block: 9 }, { id: '80', to: ALICE, block: 7 },
    { id: '79', to: BOB, block: 12 }, { id: '79', to: CREATOR, block: 4 }, { id: '90', to: CAROL, block: 3 }, { id: '80', to: BOB, block: 8 }]);
  assert.deepEqual(rows, [['79', ESCROW, 5], ['79', BOB, 9], ['80', ALICE, 7], ['79', CREATOR, 4], ['90', CAROL, 3], ['80', BOB, 8]]);
  const index = { ...emptyHolders(), platform: [ESCROW], holders: rows };
  assert.deepEqual(supportersOf(index, [79, 80], [mixed(CREATOR)]), [ALICE, BOB]);
  assert.deepEqual(supportersOf(index, [90], []), [CAROL]);
});

test('platform wallets come from the ledger inventory, the sale contracts and the gift wallet', () => {
  assert.deepEqual(platformList({ inventory: { links: [{ address: mixed(BOB) }, { address: ALICE }, { address: 'not an address' }, {}] },
    config: { collectionAddress: ALICE, minterAddress: ESCROW }, giftRecipient: CAROL }), [ALICE, BOB, CAROL, ESCROW]);
  assert.deepEqual(platformList(), []);
});

test('the holder index advances in chunks from its checkpoint and refuses a chain it cannot trust', async () => {
  const mint = log('TransferSingle', [ESCROW, ethers.ZeroAddress, ALICE, 79, 1], START + 50000);
  const reader = chain({ head: START + 100002, logs: [mint] });
  const next = await advanceHolders(emptyHolders(), reader, ethers, 3);
  assert.deepEqual(reader.calls, [[START, START + 39999], [START + 40000, START + 79999], [START + 80000, START + 100000]]);
  assert.deepEqual([next.through, next.blockHash, next.holders], [START + 100000, hash(START + 100000), [['79', ALICE, START + 50000]]]);

  const resumed = chain({ head: START + 100002 });
  const step = await advanceHolders({ ...emptyHolders(), through: START + 40000, blockHash: hash(START + 40000) }, resumed, ethers, 1);
  assert.deepEqual([resumed.calls, step.through], [[[START + 40001, START + 80000]], START + 80000]);

  await assert.rejects(advanceHolders(emptyHolders(), chain({ head: START + 10, chainId: 1n }), ethers, 1), /Expected Base/);
  await assert.rejects(advanceHolders({ ...emptyHolders(), through: START + 5, blockHash: hash(1) }, chain({ head: START + 100 }), ethers, 1), /not canonical/);
  await assert.rejects(advanceHolders({ ...emptyHolders(), through: START + 500, blockHash: hash(START + 500) }, chain({ head: START + 100 }), ethers, 1), /behind/);
  await assert.rejects(advanceHolders(emptyHolders(), chain({ head: START + 100, reorg: true }), ethers, 1), /changed during/);
});

test('supporter text parses with names and an overflow count, and is refused when it is not ours', () => {
  assert.deepEqual(parseSupporters(`${ALICE}=alice.eth,${BOB},+7`), { entries: [{ wallet: ALICE, name: 'alice.eth' }, { wallet: BOB, name: '' }], more: 7 });
  assert.deepEqual(parseSupporters(''), { entries: [], more: 0 });
  assert.equal(parseSupporters(mixed(ALICE)).entries[0].wallet, ALICE);
  for (const foreign of ['hello world', `${ALICE}=not a name`, `${ALICE}=alice.com`, `+3,${ALICE}`]) assert.equal(parseSupporters(foreign), null);
});

test('a supporter list only grows: new wallets are appended, names only for them, nothing is removed or rewritten', () => {
  const live = `${ALICE}=alice.eth,${BOB}`;
  assert.equal(mergeSupporters(live, [CAROL, ALICE], new Map([[CAROL, 'carol.eth'], [ALICE, 'changed.eth']])), `${live},${CAROL}=carol.eth`);
  assert.equal(mergeSupporters(live, [CAROL]), `${live},${CAROL}`, 'a listed wallet the index no longer returns stays');
  const hand = `${mixed(ALICE)},+2`;
  assert.equal(mergeSupporters(hand, [ALICE]), hand, 'nothing new returns the text as it was written');
  assert.equal(mergeSupporters('my fans', [ALICE]), 'my fans');
  assert.equal(mergeSupporters('', []), '');
});

test('a full supporter list stays inside the record budget and counts what did not fit', () => {
  const many = Array.from({ length: 200 }, (_, i) => wallet(i + 1));
  const first = mergeSupporters('', many), parsed = parseSupporters(first);
  assert.ok(bytes(first) <= MAX_BYTES);
  assert.ok(parsed.more > 0);
  assert.equal(parsed.entries.length + parsed.more, 200);
  assert.equal(mergeSupporters(first, many), first, 'nothing more fits, so there is nothing to write');
  assert.equal(parseSupporters(mergeSupporters(first, [...many, wallet(201)])).more, parsed.more + 1);
});

test('edition text keeps other collections, sorts ids and never rewrites what is already listed', () => {
  assert.equal(mergeEditions('', [85, 79, 79]), `${ASSET}/79,85`);
  assert.equal(mergeEditions(`${OTHER_ASSET}/1,2;${ASSET}/79`, [85, 70]), `${OTHER_ASSET}/1,2;${ASSET}/70,79,85`);
  assert.equal(mergeEditions(`${OTHER_ASSET}/1,2`, [5]), `${OTHER_ASSET}/1,2;${ASSET}/5`);
  assert.equal(mergeEditions(`${ASSET}/85,79`, [79]), `${ASSET}/85,79`);
  assert.equal(mergeEditions('my editions', [79]), 'my editions');
  assert.deepEqual(parseEditions(`${OTHER_ASSET}/1,2;${ASSET}/79`), [{ asset: OTHER_ASSET, ids: [1, 2] }, { asset: ASSET, ids: [79] }]);
});

test('editions past the record budget are dropped newest first while listed ids stay', () => {
  const listed = Array.from({ length: 300 }, (_, i) => 1000 + i);
  const merged = mergeEditions(`${ASSET}/${listed.join(',')}`, Array.from({ length: 2000 }, (_, i) => 5000 + i));
  const ids = parseEditions(merged)[0].ids;
  assert.ok(bytes(merged) <= MAX_BYTES);
  assert.deepEqual(ids.slice(0, 300), listed);
  assert.ok(ids.length > 300 && ids.length < 2300);
  assert.deepEqual(ids.slice(300), Array.from({ length: ids.length - 300 }, (_, i) => 5000 + i));
});

test('list notes summarise a change instead of printing the record', () => {
  assert.equal(listNote(SUPPORTER_LIST, `${ALICE},${BOB}`, ALICE), '2 supporters · 1 new');
  assert.equal(listNote(SUPPORTER_LIST, ALICE), '1 supporter');
  assert.equal(listNote(SUPPORTER_LIST, `${ALICE},+4`, ALICE), '1 supporter · 4 over the limit');
  assert.equal(listNote(SUPPORTER_EDITIONS, `${ASSET}/79,85`, `${ASSET}/79`), '2 editions · 1 new');
  assert.equal(listNote('description', 'x'), '');
});

test('project editions use exact links only; the creator list adds every project and the tokens the wallet created', async () => {
  const series = async () => [{ tokenId: 85, projectKey: 'seeds', held: 800n }, { tokenId: 86, projectKey: 'other', held: 5n }];
  const snapshot = async () => ({ byCreator: { [CREATOR]: [`10:0x${'e'.repeat(40)}:7`, `8453:${COLLECTION}:70`, `8453:0x${'f'.repeat(40)}:71`, `8453:${mixed(COLLECTION)}:72`] } });
  globalThis.CanopyOfficeProjects = { officeEdition: (_wallet, key) => key === 'seeds' ? { tokenId: '79' } : null };
  try {
    const project = await projectEditions({ wallet: CREATOR, key: 'seeds', projectKeys: ['seeds', 'other'] }, { ethers, series, snapshot });
    assert.deepEqual(project.sort((a, b) => a - b), [79, 85]);
    const master = await projectEditions({ wallet: CREATOR, projectKeys: ['seeds', 'other'] }, { ethers, series, snapshot });
    assert.deepEqual(master.sort((a, b) => a - b), [70, 72, 79, 85, 86]);
    await assert.rejects(projectEditions({ wallet: CREATOR, key: 'seeds', projectKeys: ['seeds'] },
      { ethers, series: async () => { throw new Error('rpc down'); }, snapshot }), /rpc down/);
  } finally { delete globalThis.CanopyOfficeProjects; }
});

test('only well-formed ENS names are shown next to wallets', async () => {
  const given = { [ALICE]: 'Alice.eth', [BOB]: '<img src=x>.eth', [CAROL]: 'carol.com', [ESCROW]: '' };
  assert.deepEqual([...await verifiedNames(Object.keys(given), address => given[address])], [[ALICE, 'alice.eth']]);
});

test('supporter records list the buyers of the editions and the editions, looking up names only for new wallets', async () => {
  const index = { ...emptyHolders(), platform: [ESCROW],
    holders: [['79', ESCROW, 1], ['79', ALICE, 2], ['79', CREATOR, 3], ['80', BOB, 4], ['79', BOB, 5], ['99', CAROL, 6]] };
  const asked = [];
  const deps = { index: async () => index, editions: async () => [79, 80], names: async wallets => { asked.push(...wallets); return new Map([[ALICE, 'alice.eth']]); } };
  const scope = { wallet: CREATOR, key: 'seeds', projectKeys: ['seeds', 'other'] };

  const records = await supporterRecords(scope, {}, deps);
  assert.deepEqual(records, { [SUPPORTER_LIST]: `${ALICE}=alice.eth,${BOB}`, [SUPPORTER_EDITIONS]: `${ASSET}/79,80` });
  assert.deepEqual(asked, [ALICE, BOB]);

  asked.length = 0;
  assert.deepEqual(await supporterRecords(scope, records, deps), records);
  assert.deepEqual((await supporterRecords(scope, { [SUPPORTER_LIST]: 'my fans' }, deps))[SUPPORTER_LIST], 'my fans');
  assert.deepEqual(asked, [], 'already listed or foreign text needs no name lookups');

  assert.deepEqual(await supporterRecords(scope, {}, { ...deps, index: async () => ({ ...index, holders: [] }), editions: async () => [] }), {});
  assert.deepEqual(await supporterRecords({}, {}, deps), {});
});
