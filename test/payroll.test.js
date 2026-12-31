const test = require('node:test');
const assert = require('node:assert/strict');

const {
  BOUNTY_LABEL_RE,
  TEST_BOUNTY_LABEL_RE,
  applyAccountAccrual,
  createBountyEntries,
  extractIssueNumbers,
  parseAmountLabel,
  parseAmountLabels,
  pickWhitelistedTester,
  settleEntries,
  splitIdeaCredit,
} = require('../scripts/payroll');

const owner = {
  github: 'TheJollyLaMa',
  walletAddress: '0x807061DF657A7697c04045dA7d16D941861cAABc',
};

function fixture(overrides = {}) {
  return {
    issue: { number: 14, labels: [{ name: 'bounty: 100 ART' }], assignees: [{ login: 'TheJollyLaMa' }], ...overrides.issue },
    pr: { number: 15, user: { login: 'copilot-swe-agent[bot]' }, ...overrides.pr },
    accounts: { contributors: [{ ...owner }], ...overrides.accounts },
    queue: { pending: [], settled: [], ...overrides.queue },
    repoSlug: 'TheJollyLaMa/DecentCanopy',
    queuedAt: '2026-09-16T00:00:00.000Z',
    queuedBy: 'github-actions[bot]',
  };
}

test('accepts exact positive bounty labels for configured currencies', () => {
  assert.equal(parseAmountLabel({ labels: [{ name: 'bounty: 100 ART' }] }).amount, '100');
  assert.equal(parseAmountLabel({ labels: [{ name: 'bounty: 2.5 $ART' }] }).amount, '2.5');
  assert.equal(parseAmountLabel({ labels: [{ name: 'bounty: 3.25 USDC' }] }).currency, 'USDC');
  assert.equal(parseAmountLabel({ labels: [{ name: 'test-bounty: 10 ART' }] }, TEST_BOUNTY_LABEL_RE).amount, '10');
  assert.deepEqual(parseAmountLabels({ labels: [
    { name: 'bounty: 10 ART' },
    { name: 'bounty: 2.50 USDC' },
    { name: 'bounty: 1 ETH' },
  ] }).map(({ amount, currency }) => [amount, currency]), [['10', 'ART'], ['2.5', 'USDC']]);
  assert.match('bounty: 1 ART', BOUNTY_LABEL_RE);
  for (const label of ['bounty: 0 ART', 'bounty: -1 ART', 'bounty: 1 ETH', 'bounty: 1 ART extra', 'bounty: 1e3 ART']) {
    assert.equal(parseAmountLabel({ labels: [{ name: label }] }), null, label);
  }
  assert.throws(() => parseAmountLabels({ labels: [
    { name: 'bounty: 1 USDC' },
    { name: 'bounty: 2 USDC' },
  ] }), /more than one USDC/);
  assert.throws(() => parseAmountLabel({ labels: [{ name: 'bounty: 0.0000001 USDC' }] }), /at most 6 decimal places/);
});

test('combines body, title, linked, and manual issue references', () => {
  assert.deepEqual(extractIssueNumbers({
    body: 'Closes #14 and resolves TheJollyLaMa/DecentCanopy#18',
    title: 'Finish #14 and #22',
    linked: [18, 30],
    override: ['31'],
  }), [31, 14, 18, 22, 30]);
});

test('falls back from an unwhitelisted PR author to a whitelisted assignee', () => {
  const result = createBountyEntries(fixture());
  assert.equal(result.entries.length, 1);
  assert.equal(result.entries[0].contributorGithub, owner.github);
  assert.equal(result.entries[0].currency, 'ART');
});

test('splits exact idea credit into 80/20 role entries', () => {
  const result = createBountyEntries(fixture({ issue: {
    number: 14,
    labels: [{ name: 'bounty: 100 ART' }, { name: 'idea-credit: @TheJollyLaMa' }],
    assignees: [{ login: 'TheJollyLaMa' }],
  } }));
  assert.deepEqual(result.entries.map(entry => [entry.role, entry.amount]), [
    ['implementer', '80'],
    ['idea-originator', '20'],
  ]);
});

test('splits currency-denominated idea credit exactly without rounding', () => {
  assert.deepEqual(splitIdeaCredit('0.00000010'), {
    implementer: '0.00000008',
    originator: '0.00000002',
  });
  assert.deepEqual(splitIdeaCredit('2.50', 'USDC'), { implementer: '2', originator: '0.5' });
  assert.throws(() => splitIdeaCredit('0.000001', 'USDC'), /cannot be split exactly/);
});

test('generic idea-credit does not trigger a split', () => {
  const result = createBountyEntries(fixture({ issue: {
    number: 18,
    labels: [{ name: 'bounty: 100 ART' }, { name: 'idea-credit' }],
    assignees: [{ login: 'TheJollyLaMa' }],
  } }));
  assert.equal(result.entries.length, 1);
  assert.equal(result.entries[0].amount, '100');
});

test('deduplicates pending and settled role entries', () => {
  const issue = {
    number: 14,
    labels: [{ name: 'bounty: 100 ART' }, { name: 'idea-credit: @TheJollyLaMa' }],
    assignees: [{ login: 'TheJollyLaMa' }],
  };
  const previous = createBountyEntries(fixture({ issue })).entries;
  const result = createBountyEntries(fixture({ issue, queue: { pending: [previous[0]], settled: [previous[1]] } }));
  assert.equal(result.entries.length, 0);
  assert.equal(result.skippedDuplicates, 2);
});

test('queues ART and USDC independently into the configured repository fund', () => {
  const result = createBountyEntries(fixture({ issue: {
    number: 19,
    labels: [{ name: 'bounty: 25 ART' }, { name: 'bounty: 3.5 USDC' }],
    assignees: [{ login: 'TheJollyLaMa' }],
  } }));
  assert.deepEqual(result.entries.map(entry => [entry.currency, entry.amount, entry.fund]), [
    ['ART', '25', 'decentcanopy-repo-dev'],
    ['USDC', '3.5', 'decentcanopy-repo-dev'],
  ]);
});

test('same issue and contributor may earn separate currencies without duplicate collisions', () => {
  const artEntry = {
    issueRef: 'TheJollyLaMa/DecentCanopy#14',
    contributorGithub: owner.github,
    contributor: owner.walletAddress,
    amount: '1',
    currency: 'ART',
  };
  const usdcEntry = { ...artEntry, amount: '1', currency: 'USDC' };
  const queue = { pending: [artEntry], settled: [] };
  const issue = {
    number: 14,
    labels: [{ name: 'bounty: 1 ART' }, { name: 'bounty: 1 USDC' }],
    assignees: [{ login: 'TheJollyLaMa' }],
  };
  const result = createBountyEntries(fixture({ issue, queue }));
  assert.deepEqual(result.entries.map(entry => entry.currency), ['USDC']);
});

test('selects the commenting assigned tester and rejects ambiguity', () => {
  const accounts = { contributors: [
    { github: 'alice', walletAddress: '0x1111111111111111111111111111111111111111' },
    { github: 'bob', walletAddress: '0x2222222222222222222222222222222222222222' },
  ] };
  assert.equal(pickWhitelistedTester({ assigneeLogins: ['alice', 'bob'], accounts, commenter: 'bob' }).github, 'bob');
  assert.throws(() => pickWhitelistedTester({ assigneeLogins: ['alice', 'bob'], accounts, commenter: 'carol' }), /Multiple assigned testers/);
});

test('accrues and settles only the selected currency, role, contributor, and issue', () => {
  const accounts = { contributors: [{ ...owner, artPending: 0, artEarned: 0, usdcPending: 0, usdcEarned: 0, issuesClosed: [] }] };
  const target = { issueRef: 'TheJollyLaMa/DecentCanopy#14', contributorGithub: owner.github, contributor: owner.walletAddress, amount: '100', currency: 'ART', role: 'idea-originator' };
  const other = { ...target, issueRef: 'TheJollyLaMa/DecentCanopy#99', amount: '50', role: 'contributor' };
  const otherCurrency = { ...target, amount: '2.25', currency: 'USDC' };
  applyAccountAccrual(accounts, [target, other, otherCurrency]);
  assert.equal(accounts.contributors[0].artPending, 150);
  assert.equal(accounts.contributors[0].usdcPending, 2.25);
  assert.deepEqual(accounts.contributors[0].ideasCredited, [target.issueRef]);
  const queue = { pending: [target, other, otherCurrency], settled: [] };
  const settled = settleEntries({
    queue,
    accounts,
    contributorGithub: owner.github,
    issueRef: target.issueRef,
    role: 'idea-originator',
    currency: 'ART',
    txHash: `0x${'a'.repeat(64)}`,
    settledAt: '2026-09-16T01:00:00.000Z',
    settledBy: owner.github,
  });
  assert.equal(settled.length, 1);
  assert.deepEqual(queue.pending.map(entry => entry.currency), ['ART', 'USDC']);
  assert.equal(queue.settled[0].txHash, `0x${'a'.repeat(64)}`);
  assert.equal(accounts.contributors[0].artPending, 50);
  assert.equal(accounts.contributors[0].artEarned, 100);
  assert.equal(accounts.contributors[0].usdcPending, 2.25);
  assert.equal(accounts.contributors[0].usdcEarned, 0);
});
const ethers = require('../relay/node_modules/ethers');
const { readSettlementInputs, settleFromTransaction } = require('../scripts/settlePayroll');
const PAYROLL_CONFIG = require('../payroll-assets.json');

const routerEvents = new ethers.Interface(['event PayrollPaid(bytes32 indexed fundId,address indexed asset,address indexed recipient,uint256 amount,bytes32 workReference,bytes32 repositoryIdHash,bytes32 contributorIdHash,string metadataUri,bytes32 metadataHash)']);
const builderWallet = '0x1111111111111111111111111111111111111111';
const thinkerWallet = '0x2222222222222222222222222222222222222222';
const payoutHash = `0x${'ab'.repeat(32)}`;

function paidEntry(overrides) {
  return { issueRef: 'TheJollyLaMa/DecentCanopy#223', currency: 'USDC', fund: PAYROLL_CONFIG.fundSlug, ...overrides };
}

function settlementFixture() {
  const implementer = paidEntry({ contributor: builderWallet, contributorGithub: 'builder', role: 'implementer', amount: '8' });
  const originator = paidEntry({ contributor: thinkerWallet, contributorGithub: 'thinker', role: 'idea-originator', amount: '2' });
  const unpaid = paidEntry({ contributor: builderWallet, contributorGithub: 'builder', role: 'implementer', amount: '5', issueRef: 'TheJollyLaMa/DecentCanopy#224' });
  return {
    implementer, originator, unpaid,
    queue: { pending: [implementer, originator, unpaid], settled: [] },
    accounts: { contributors: [
      { github: 'builder', walletAddress: builderWallet, usdcPending: 13, usdcEarned: 0 },
      { github: 'thinker', walletAddress: thinkerWallet, usdcPending: 2, usdcEarned: 0 },
    ] },
  };
}

function routerLog(entry, { router = PAYROLL_CONFIG.routerAddress, ...overrides } = {}) {
  const asset = PAYROLL_CONFIG.assets[entry.currency];
  const reference = `${entry.issueRef}:${entry.contributorGithub}:${entry.role}:${entry.currency}`;
  const values = {
    fundId: ethers.id(PAYROLL_CONFIG.fundSlug), asset: asset.address, recipient: entry.contributor,
    amount: ethers.parseUnits(entry.amount, asset.decimals), workReference: ethers.id(reference),
    repositoryIdHash: ethers.id('TheJollyLaMa/DecentCanopy'), contributorIdHash: ethers.id(entry.contributorGithub),
    metadataUri: 'https://github.com/TheJollyLaMa/DecentCanopy/issues/223', metadataHash: ethers.ZeroHash, ...overrides,
  };
  const { data, topics } = routerEvents.encodeEventLog('PayrollPaid', Object.values(values));
  return { address: router, data, topics };
}

function baseWith(logs, confirmations = 3) {
  const blockHash = ethers.id('block-100');
  return {
    send: async method => (method === 'eth_chainId' ? '0x2105' : null),
    getTransactionReceipt: async () => ({ status: 1, blockNumber: 100, blockHash, logs }),
    getBlockNumber: async () => 99 + confirmations,
    getBlock: async () => ({ hash: blockHash }),
  };
}

function settleWith(fixture, logs, filters = {}, confirmations) {
  return settleFromTransaction({
    queue: fixture.queue, accounts: fixture.accounts, config: PAYROLL_CONFIG, txHash: payoutHash, filters,
    provider: baseWith(logs, confirmations), ethers, settledAt: '2026-12-31T00:00:00.000Z', settledBy: 'TheJollyLaMa',
  });
}

test('one batch payout hash settles every entry it paid and leaves the rest pending', async () => {
  const fixture = settlementFixture();
  const { implementer, originator, unpaid } = fixture;
  const settled = await settleWith(fixture, [routerLog(implementer), routerLog(originator), routerLog(unpaid, { router: thinkerWallet })]);
  assert.deepEqual(settled.map(entry => entry.role), ['implementer', 'idea-originator']);
  assert.ok(settled.every(entry => entry.txHash === payoutHash));
  assert.deepEqual(fixture.queue.pending, [unpaid]);
  assert.equal(fixture.accounts.contributors[0].usdcPending, 5);
  assert.equal(fixture.accounts.contributors[0].usdcEarned, 8);
});

test('a hash that paid a different amount, recipient or entry settles nothing', async () => {
  for (const logs of [
    [routerLog(settlementFixture().implementer, { amount: ethers.parseUnits('7', 6) })],
    [routerLog(settlementFixture().implementer, { recipient: thinkerWallet })],
    [routerLog(settlementFixture().implementer, { workReference: ethers.id('TheJollyLaMa/DecentCanopy#999:builder:implementer:USDC') })],
  ]) {
    const fixture = settlementFixture();
    await assert.rejects(settleWith(fixture, logs), /does not prove payment/);
    assert.equal(fixture.queue.pending.length, 3);
    assert.equal(fixture.queue.settled.length, 0);
  }
});

test('settlement needs only the hash; filters narrow it, and unconfirmed payouts wait', async () => {
  assert.deepEqual(readSettlementInputs({ INPUT_TX_HASH: payoutHash, INPUT_ROLE: 'any', INPUT_CURRENCY: 'any' }),
    { contributorGithub: '', issueRef: '', role: '', currency: '', txHash: payoutHash });
  assert.throws(() => readSettlementInputs({}), /32-byte transaction hash/);

  const fixture = settlementFixture();
  const logs = [routerLog(fixture.implementer), routerLog(fixture.originator)];
  const exact = { contributorGithub: 'thinker', issueRef: 'TheJollyLaMa/DecentCanopy#223', role: 'idea-originator', currency: 'USDC' };
  await assert.rejects(settleWith(fixture, logs, exact, 1), /two Base confirmations/);
  await assert.rejects(settleWith(fixture, logs, { ...exact, contributorGithub: 'builder', role: 'implementer', issueRef: 'TheJollyLaMa/DecentCanopy#224' }),
    /does not exactly pay/);
  const settled = await settleWith(fixture, logs, exact);
  assert.deepEqual(settled.map(entry => entry.contributorGithub), ['thinker']);
  assert.equal(fixture.queue.pending.length, 2);
});

test('a rate-limited Base RPC falls through to the next one', async () => {
  const fixture = settlementFixture();
  const limited = { send: async () => { throw Object.assign(new Error('server response 403 Forbidden'), { code: 'SERVER_ERROR' }); } };
  const settled = await settleFromTransaction({
    queue: fixture.queue, accounts: fixture.accounts, config: PAYROLL_CONFIG, txHash: payoutHash,
    providers: [limited, baseWith([routerLog(fixture.implementer)])], ethers, settledAt: '2026-12-31T00:00:00.000Z', settledBy: 'TheJollyLaMa',
  });
  assert.equal(settled.length, 1);
  await assert.rejects(settleFromTransaction({
    queue: fixture.queue, accounts: fixture.accounts, config: PAYROLL_CONFIG, txHash: payoutHash, providers: [limited], ethers,
  }), /403/);
});
