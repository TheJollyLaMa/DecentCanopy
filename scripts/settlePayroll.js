const fs = require('fs');
const path = require('path');

const { renderArtFiComment } = require('./commentArt');
const { postIssueComment, repositoryCoordinates } = require('./githubApi');
const { PAYROLL_ASSET_CONFIG, PAYROLL_ROLES, SUPPORTED_CURRENCIES, settleEntries } = require('./payroll');

const ROOT = path.resolve(__dirname, '..');
const QUEUE_PATH = path.join(ROOT, 'payroll-queue.json');
const ACCOUNTS_PATH = path.join(ROOT, 'contributor-accounts.json');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function writeJson(filePath, value) {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function buildSettlementComment({ settledCount, actor, txHash, issueNumber, currency, role }) {
  const body = [
    `✅ Settled ${settledCount} ${currency || 'ART'} ${role ? `${role} ` : ''}payroll entr${settledCount === 1 ? 'y' : 'ies'} by @${actor}.`,
    txHash ? `🔗 Tx: ${txHash}` : '',
  ].filter(Boolean).join('\n');
  return renderArtFiComment(body, issueNumber, 'settlement');
}

// Adapted from TheJollyLaMa/DecentBusking scripts/settlePayroll.js and discord-bot/payment-ledger.js
// (verifyRepositoryPayment): one confirmed Base transaction settles every pending entry it exactly paid.
const PAYROLL_PAID_EVENT = 'event PayrollPaid(bytes32 indexed fundId,address indexed asset,address indexed recipient,uint256 amount,bytes32 workReference,bytes32 repositoryIdHash,bytes32 contributorIdHash,string metadataUri,bytes32 metadataHash)';
const BASE_CHAIN_ID = 8453;
const BASE_RPC_FALLBACKS = ['https://mainnet.base.org', 'https://base.drpc.org'];

function entryRole(entry) {
  return String(entry.role || 'contributor').trim().toLowerCase();
}

function entryCurrency(entry) {
  return String(entry.currency || 'ART').trim().toUpperCase();
}

function validateSettlementInputs({ contributorGithub = '', issueRef = '', role = '', currency = '', txHash = '' }) {
  if (!/^0x[a-fA-F0-9]{64}$/.test(txHash)) throw new Error('tx_hash must be a 32-byte transaction hash');
  if (issueRef && !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+#\d+$/.test(issueRef)) {
    throw new Error('issue_ref must look like owner/repo#123');
  }
  if (role && !PAYROLL_ROLES.has(role)) throw new Error(`unsupported payroll role: ${role}`);
  if (currency && !SUPPORTED_CURRENCIES.includes(currency)) throw new Error(`unsupported payroll asset: ${currency}`);
  if (contributorGithub && !/^[A-Za-z0-9-]+$/.test(contributorGithub)) throw new Error('contributor_github must be a GitHub username');
}

function readSettlementInputs(env = process.env) {
  const inputs = {
    contributorGithub: String(env.INPUT_CONTRIBUTOR_GITHUB || '').trim(),
    issueRef: String(env.INPUT_ISSUE_REF || '').trim(),
    role: String(env.INPUT_ROLE || '').trim().toLowerCase().replace(/^any$/, ''),
    currency: String(env.INPUT_CURRENCY || '').trim().toUpperCase().replace(/^ANY$/, ''),
    txHash: String(env.INPUT_TX_HASH || '').trim(),
  };
  validateSettlementInputs(inputs);
  return inputs;
}

function selectSettlementCandidates(queue, { contributorGithub = '', issueRef = '', role = '', currency = '' } = {}) {
  return (queue.pending || []).filter(entry =>
    (!contributorGithub || String(entry.contributorGithub || '').trim().toLowerCase() === contributorGithub.toLowerCase()) &&
    (!issueRef || String(entry.issueRef || '').trim() === issueRef) &&
    (!role || entryRole(entry) === role) &&
    (!currency || entryCurrency(entry) === currency));
}

async function loadConfirmedReceipt(provider, txHash) {
  if (Number(await provider.send('eth_chainId', [])) !== BASE_CHAIN_ID) throw new Error('Payroll proof is Base-only');
  const receipt = await provider.getTransactionReceipt(txHash);
  if (!receipt || receipt.status !== 1) throw new Error('This transaction is missing or failed on Base');
  const head = await provider.getBlockNumber();
  if (head - receipt.blockNumber + 1 < 2) throw new Error('Wait for two Base confirmations, then run Settle Payroll again');
  if ((await provider.getBlock(receipt.blockNumber))?.hash !== receipt.blockHash) {
    throw new Error('This transaction is not in the canonical Base chain');
  }
  return receipt;
}

// Public Base RPCs rate-limit or prune old blocks, so each one is tried in turn; the last error is reported.
async function loadReceiptFromAnyRpc(providers, txHash) {
  let lastError;
  for (const provider of providers) {
    try {
      return await loadConfirmedReceipt(provider, txHash);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

// Mirrors scripts/payroll-admin.js transactionArguments(): every field the router logged must match the entry.
function provesEntryPayment({ entry, config, receipt, ethers }) {
  const currency = entryCurrency(entry);
  const asset = config.assets?.[currency];
  if (!asset?.address || !ethers.isAddress(entry.contributor || '')) return false;
  const base = `${entry.issueRef}:${entry.contributorGithub}:${entryRole(entry)}`;
  const expected = {
    fundId: ethers.id(entry.fund || config.fundSlug),
    asset: asset.address.toLowerCase(),
    recipient: entry.contributor.toLowerCase(),
    amount: ethers.parseUnits(String(entry.amount), asset.decimals),
    workReference: ethers.id(currency === 'ART' ? base : `${base}:${currency}`),
    repositoryIdHash: ethers.id(String(entry.issueRef).split('#')[0]),
    contributorIdHash: ethers.id(String(entry.contributorGithub).trim()),
  };
  const iface = new ethers.Interface([PAYROLL_PAID_EVENT]);
  const matches = receipt.logs.filter(log => {
    if (String(log.address || '').toLowerCase() !== config.routerAddress.toLowerCase()) return false;
    let event;
    try { event = iface.parseLog(log); } catch { return false; }
    const args = event?.args;
    return event?.name === 'PayrollPaid' && args.fundId === expected.fundId &&
      args.asset.toLowerCase() === expected.asset && args.recipient.toLowerCase() === expected.recipient &&
      args.amount === expected.amount && args.workReference === expected.workReference &&
      args.repositoryIdHash === expected.repositoryIdHash && args.contributorIdHash === expected.contributorIdHash;
  });
  return matches.length === 1;
}

async function settleFromTransaction({ queue, accounts, config, txHash, filters = {}, provider, providers = [provider], ethers, settledAt, settledBy }) {
  const candidates = selectSettlementCandidates(queue, filters);
  if (!candidates.length) throw new Error('No pending payroll entry matches these filters.');
  const receipt = await loadReceiptFromAnyRpc(providers, txHash);
  const exact = Boolean(filters.contributorGithub && filters.issueRef && filters.role && filters.currency);
  const proven = candidates.filter(entry => provesEntryPayment({ entry, config, receipt, ethers }));
  if (exact && proven.length !== candidates.length) {
    throw new Error('This transaction does not exactly pay the selected payroll entry.');
  }
  if (!proven.length) throw new Error('This transaction does not prove payment for any pending payroll entry.');
  const settled = [];
  for (const entry of proven) {
    if (!queue.pending.includes(entry)) continue;
    settled.push(...settleEntries({
      queue,
      accounts,
      contributorGithub: entry.contributorGithub,
      issueRef: entry.issueRef,
      role: entryRole(entry),
      currency: entryCurrency(entry),
      txHash,
      settledAt,
      settledBy,
    }));
  }
  return settled;
}

function groupByIssue(entries) {
  const groups = new Map();
  for (const entry of entries) {
    const key = `${entry.issueRef}|${entryCurrency(entry)}|${entryRole(entry)}`;
    if (!groups.has(key)) groups.set(key, { issueRef: String(entry.issueRef || ''), currency: entryCurrency(entry), role: entryRole(entry), entries: [] });
    groups.get(key).entries.push(entry);
  }
  return [...groups.values()];
}

async function main() {
  const { owner, repo } = repositoryCoordinates();
  const { txHash, ...filters } = readSettlementInputs();
  const queue = readJson(QUEUE_PATH);
  const accounts = readJson(ACCOUNTS_PATH);
  const ethers = require('../relay/node_modules/ethers');
  const network = ethers.Network.from(BASE_CHAIN_ID);
  const providers = [...new Set([PAYROLL_ASSET_CONFIG.rpcUrl, ...BASE_RPC_FALLBACKS].filter(Boolean))]
    .map(url => new ethers.JsonRpcProvider(url, network, { staticNetwork: network }));
  const settledBy = process.env.GITHUB_ACTOR || 'github-actions[bot]';
  let settled;
  try {
    settled = await settleFromTransaction({
      queue, accounts, config: PAYROLL_ASSET_CONFIG, txHash, filters, providers, ethers,
      settledAt: new Date().toISOString(), settledBy,
    });
  } finally {
    providers.forEach(provider => provider.destroy());
  }
  writeJson(QUEUE_PATH, queue);
  writeJson(ACCOUNTS_PATH, accounts);

  for (const group of groupByIssue(settled)) {
    const issueMatch = group.issueRef.match(/#(\d+)$/);
    if (!issueMatch || !group.issueRef.startsWith(`${owner}/${repo}#`)) continue;
    const issueNumber = Number(issueMatch[1]);
    await postIssueComment(owner, repo, issueNumber, buildSettlementComment({
      settledCount: group.entries.length,
      actor: settledBy,
      txHash,
      issueNumber,
      currency: group.currency,
      role: group.role,
    }));
  }
  console.log(`Settled ${settled.length} payroll entr${settled.length === 1 ? 'y' : 'ies'} from ${txHash}.`);
}

if (require.main === module) {
  main().catch(error => {
    console.error(error.stack || error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  buildSettlementComment,
  readSettlementInputs,
  selectSettlementCandidates,
  settleFromTransaction,
  validateSettlementInputs,
};
