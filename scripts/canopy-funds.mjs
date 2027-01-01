// Canopy's named router funds: balances, public contributions and receipt proof.
// Adapted from TheJollyLaMa/DecentBusking js/fund-contribution.mjs at commit b8d7304 (Apache-2.0; see scripts/vendor/busking/NOTICE).
import { REWARD_ASSETS } from './first-project-settlement.mjs';

export { REWARD_ASSETS };
export const SETTLEMENT_ROUTER = '0x8ecca903e2a6Daa8CCbB933700e4F2C58C44A4B5';
export const BASE_RPC = 'https://mainnet.base.org';
export const FUND_ASSET_ORDER = Object.freeze(['eth', 'usdc', 'ommm']);
export const CANOPY_FUNDS = Object.freeze([
  Object.freeze({ slug: 'dcanopy-pinners', icon: '📌', label: 'Pinners', note: 'Pinner campaigns · nodes holding Canopy data' }),
  Object.freeze({ slug: 'dcanopy-referral', icon: '🤝', label: 'Referrals', note: 'Supporter referral campaigns' }),
  Object.freeze({ slug: 'decentcanopy-promotionals', icon: '🎉', label: 'Promotionals', note: 'First Project and community campaigns' }),
  Object.freeze({ slug: 'decentcanopy-repo-dev', icon: '🛠️', label: 'Development', note: 'canopyrepo-dev-fund · Contributor payroll', asset: 'usdc' }),
]);
export const ROUTER_FUND_ABI = Object.freeze([
  'function paused() view returns(bool)',
  'function funds(bytes32) view returns(string metadataUri,bool active,bool exists)',
  'function fundBalances(bytes32,address) view returns(uint256)',
  'function approvedAssets(address) view returns(bool)',
  'function fundToken(bytes32,address,uint256)',
  'function fundNative(bytes32) payable',
  'event FundFunded(bytes32 indexed fundId,address indexed asset,address indexed funder,uint256 amount)',
]);
const TOKEN_ABI = Object.freeze([
  'function balanceOf(address) view returns(uint256)',
  'function allowance(address,address) view returns(uint256)', 'function approve(address,uint256) returns(bool)',
  'event Transfer(address indexed from,address indexed to,uint256 value)',
]);
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();

export function canopyFund(slug) {
  const fund = CANOPY_FUNDS.find(item => item.slug === slug);
  if (!fund) throw new Error('Choose a Canopy fund');
  return fund;
}
export function fundAsset(id) {
  const asset = REWARD_ASSETS[id];
  if (!asset) throw new Error('Choose ETH, USDC or Ommm');
  return asset;
}
export function contributionUnits(value, assetId) {
  const { decimals, symbol } = fundAsset(assetId);
  const text = String(value ?? '').trim();
  if (!new RegExp(`^(?:0|[1-9]\\d{0,11})(?:\\.\\d{1,${decimals}})?$`).test(text)) {
    throw new Error(`Enter a ${symbol} amount with at most ${decimals} decimal places`);
  }
  const [whole, fraction = ''] = text.split('.');
  const units = BigInt(whole) * 10n ** BigInt(decimals) + BigInt(fraction.padEnd(decimals, '0'));
  if (units <= 0n) throw new Error(`Enter a positive ${symbol} amount`);
  return units;
}
export function formatFundUnits(units, assetId, { maxFraction = 6 } = {}) {
  const { decimals, symbol } = fundAsset(assetId);
  if (!/^\d{1,78}$/.test(String(units ?? ''))) return `— ${symbol}`;
  const value = BigInt(units), scale = 10n ** BigInt(decimals);
  let fraction = String(value % scale).padStart(decimals, '0').slice(0, maxFraction).replace(/0+$/, '');
  if (!fraction && value % scale && value < scale) fraction = String(value % scale).padStart(decimals, '0').replace(/0+$/, '');
  return `${(value / scale).toLocaleString('en-US')}${fraction ? `.${fraction}` : ''} ${symbol}`;
}

// Reads every Canopy fund and asset; one failed read marks only that cell unavailable.
export async function readCanopyFunds({ ethers, router, provider, routerAddress = SETTLEMENT_ROUTER } = {}) {
  if (!ethers) throw new Error('Fund reader is not ready');
  if (!router) {
    provider ||= new ethers.JsonRpcProvider(BASE_RPC, 8453, { staticNetwork: true, batchMaxCount: 1 });
    router = new ethers.Contract(routerAddress, ROUTER_FUND_ABI, provider);
  }
  return Promise.all(CANOPY_FUNDS.map(async fund => {
    const id = ethers.id(fund.slug);
    let record;
    try { record = await router.funds(id); }
    catch (error) { return { ...fund, exists: null, active: null, balances: {}, error: error.shortMessage || error.message }; }
    const balances = {};
    if (record.exists) {
      await Promise.all((fund.asset ? [fund.asset] : FUND_ASSET_ORDER).map(async asset => {
        try { balances[asset] = (await router.fundBalances(id, REWARD_ASSETS[asset].address)).toString(); }
        catch { balances[asset] = null; }
      }));
    }
    return { ...fund, exists: record.exists, active: record.active, metadataUri: record.metadataUri, balances, error: '' };
  }));
}

export function verifyFundReceipt({ receipt, slug, assetId, funder, amountUnits, ethers, routerAddress = SETTLEMENT_ROUTER }) {
  if (!receipt || receipt.status !== 1) throw new Error('Contribution is not confirmed successfully');
  const asset = fundAsset(assetId), amount = BigInt(amountUnits);
  const iface = new ethers.Interface([...ROUTER_FUND_ABI, ...TOKEN_ABI]);
  let funded = false, transferred = asset.id === 'eth';
  for (const log of receipt.logs || []) {
    let event;
    try { event = iface.parseLog(log); } catch { continue; }
    if (same(log.address, routerAddress) && event?.name === 'FundFunded' && event.args.fundId === ethers.id(slug) &&
        same(event.args.asset, asset.address) && same(event.args.funder, funder) && event.args.amount === amount) funded = true;
    if (asset.id !== 'eth' && same(log.address, asset.address) && event?.name === 'Transfer' &&
        same(event.args.from, funder) && same(event.args.to, routerAddress) && event.args.value === amount) transferred = true;
  }
  if (!funded || !transferred) throw new Error('Receipt does not prove this fund, asset, sender and exact amount');
  return true;
}

export const journalKey = (address, routerAddress = SETTLEMENT_ROUTER) =>
  `decentcanopy:fund-contribution:8453:${routerAddress.toLowerCase()}:${address.toLowerCase()}`;
export function pendingContribution(storage, address, routerAddress = SETTLEMENT_ROUTER) {
  try { return JSON.parse(storage.getItem(journalKey(address, routerAddress)) || 'null'); } catch { return null; }
}

// Resolves a contribution whose confirmation was interrupted, so nothing is sent twice.
export async function resolvePendingContribution({ ethers, signer, storage, routerAddress = SETTLEMENT_ROUTER }) {
  const address = await signer.getAddress(), key = journalKey(address, routerAddress);
  const operation = pendingContribution(storage, address, routerAddress);
  if (!operation) return { stage: 'none' };
  if (!/^0x[0-9a-f]{64}$/i.test(operation.txHash || '')) {
    throw new Error('Broadcast status is unknown. Check your wallet activity, then clear only if nothing was sent');
  }
  const provider = signer.provider, receipt = await provider.getTransactionReceipt(operation.txHash);
  if (!receipt) {
    if (await provider.getTransaction(operation.txHash)) return { stage: 'pending', ...operation };
    // The wallet sped up or cancelled it: that nonce is spent, so the journaled hash can never confirm.
    if (Number.isInteger(operation.nonce) && await provider.getTransactionCount(address, 'latest') > operation.nonce) {
      storage.removeItem(key);
      return { stage: 'replaced', ...operation };
    }
    return { stage: 'missing', ...operation };
  }
  storage.removeItem(key);
  if (receipt.status !== 1) return { stage: 'reverted', ...operation };
  verifyFundReceipt({ receipt, slug: operation.slug, assetId: operation.assetId, funder: address,
    amountUnits: operation.amountUnits, ethers, routerAddress });
  return { stage: 'confirmed', ...operation };
}

// One fund, one asset, exact approval only. Returns after the deposit receipt proves the contribution.
export async function contributeToFund({ ethers, signer, slug, assetId, amountUnits, storage, routerAddress = SETTLEMENT_ROUTER,
  onStep = () => {}, onBroadcast = () => {} }) {
  const fund = canopyFund(slug);
  if (fund.asset && assetId !== fund.asset) throw new Error('Contribute Base USDC to the development fund');
  const asset = fundAsset(assetId), amount = BigInt(amountUnits), id = ethers.id(slug);
  if (amount <= 0n) throw new Error('Enter a positive amount');
  const funder = await signer.getAddress(), key = journalKey(funder, routerAddress);
  if (storage?.getItem(key)) throw new Error('An earlier contribution is unresolved. Check it before sending again');
  if (Number((await signer.provider.getNetwork()).chainId) !== 8453) throw new Error('Contributions are Base-only');
  const router = new ethers.Contract(routerAddress, ROUTER_FUND_ABI, signer);
  if (await signer.provider.getCode(routerAddress) === '0x') throw new Error('Settlement router is not deployed');
  if (await router.paused()) throw new Error('The settlement router is paused');
  const record = await router.funds(id);
  if (!record.exists || !record.active) throw new Error('This fund is not active');
  if (!await router.approvedAssets(asset.address)) throw new Error(`${asset.symbol} is not enabled on the router`);
  const operation = { slug, assetId: asset.id, amountUnits: amount.toString(), txHash: null, at: new Date().toISOString() };
  const send = async call => {
    storage?.setItem(key, JSON.stringify(operation));
    try { return await call(); }
    catch (error) {
      if (error.code === 4001 || error.code === 'ACTION_REJECTED') storage?.removeItem(key);
      throw error;
    }
  };
  let tx;
  if (asset.id === 'eth') {
    if (await signer.provider.getBalance(funder) <= amount) throw new Error('Keep enough Base ETH for the contribution and network gas');
    await router.fundNative.staticCall(id, { value: amount });
    onStep(`Confirm ${formatFundUnits(amount.toString(), 'eth')} in your wallet. Keep extra Base ETH for gas.`);
    tx = await send(() => router.fundNative(id, { value: amount }));
  } else {
    const token = new ethers.Contract(asset.address, TOKEN_ABI, signer);
    if (await token.balanceOf(funder) < amount) throw new Error(`Your wallet holds less than ${formatFundUnits(amount.toString(), asset.id)}`);
    if (await token.allowance(funder, routerAddress) < amount) {
      onStep(`Approve exactly ${formatFundUnits(amount.toString(), asset.id)} for the router (never unlimited).`);
      const approval = await token.approve(routerAddress, amount);
      onBroadcast({ stage: 'approval', txHash: approval.hash });
      if ((await approval.wait())?.status !== 1) throw new Error('Approval did not confirm');
    }
    await router.fundToken.staticCall(id, asset.address, amount);
    onStep(`Confirm the ${asset.symbol} contribution in your wallet.`);
    tx = await send(() => router.fundToken(id, asset.address, amount));
  }
  storage?.setItem(key, JSON.stringify({ ...operation, txHash: tx.hash, nonce: tx.nonce }));
  onBroadcast({ stage: 'deposit', txHash: tx.hash });
  let receipt, txHash = tx.hash;
  try { receipt = await tx.wait(); }
  catch (error) {
    if (error.code !== 'TRANSACTION_REPLACED') throw error;
    if (error.cancelled || !error.receipt) {
      storage?.removeItem(key);
      throw new Error('Your wallet cancelled or replaced this contribution, so nothing was added');
    }
    receipt = error.receipt;
    txHash = error.replacement?.hash || receipt.hash;
    storage?.setItem(key, JSON.stringify({ ...operation, txHash, nonce: tx.nonce }));
  }
  verifyFundReceipt({ receipt, slug, assetId: asset.id, funder, amountUnits: amount, ethers, routerAddress });
  storage?.removeItem(key);
  return { txHash, funder };
}
