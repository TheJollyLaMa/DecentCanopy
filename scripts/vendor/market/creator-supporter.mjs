const ethers = globalThis.ethers;
import { distribution, reviewRecipients } from './edition-airdrop.mjs';
import { SELLER_LISTINGS_ABI, CREATOR_USDC } from './supporter-listings.mjs';
export { SELLER_LISTINGS_ABI, CREATOR_USDC } from './supporter-listings.mjs';

export const CREATOR_MINTER_ABI = [
  'function collection() view returns(address)',
  'function hasRole(bytes32,address) view returns(bool)', 'function paused() view returns(bool)',
  'function isCreatorProjectApproved(address,bytes32) view returns(bool)',
  'function creatorEditionLimit(address) view returns(uint64)', 'function creatorRoyaltyCapBps() view returns(uint96)',
  'function editionGiftRecipient() view returns(address)',
  'function productCreator(uint256) view returns(address)', 'function productProject(uint256) view returns(bytes32)',
  'function registerAndMintProduct(uint256,uint256,string,address,uint96,bytes32) returns(uint256)',
  'function registerAndMintProductWithGift(uint256,uint256,string,address,uint96,bytes32,address) returns(uint256)',
  'event CreatorProjectLinked(uint256 indexed tokenId,address indexed creator,bytes32 indexed projectHash)',
  'event CreatorProductRegistered(uint256 indexed tokenId,address indexed creator,address indexed royaltyReceiver,uint96 royaltyFeeBps,uint256 maxSupply)',
];
const V02_COLLECTION_ABI = [
  'function hasRole(bytes32,address) view returns(bool)',
  'function balanceOf(address,uint256) view returns(uint256)',
  'function supportsInterface(bytes4) view returns(bool)',
  'function safeTransferFrom(address,address,uint256,uint256,bytes)',
  'function isApprovedForAll(address,address) view returns(bool)', 'function setApprovalForAll(address,bool)',
  'function maxSupply(uint256) view returns(uint256)', 'function creatorOf(uint256) view returns(address)',
  'function uri(uint256) view returns(string)', 'function royaltyInfo(uint256,uint256) view returns(address,uint256)',
  'event TokenRegistered(uint256 indexed tokenId,address indexed creator,uint256 maxSupply,uint8 kind,string uri)',
  'event TransferSingle(address indexed operator,address indexed from,address indexed to,uint256 id,uint256 value)',
  'event ApprovalForAll(address indexed account,address indexed operator,bool approved)',
];
// Read raw fee RPCs instead of getFeeData(): when a wallet omits eth_maxPriorityFeePerGas, ethers substitutes a
// 1 gwei tip, ~1000× Base's usual tip, and the gas cap then exceeded small Base balances.
export const BASE_MIN_TIP = 1_000_000n; // 0.001 gwei
export async function baseFeeQuote(provider) {
  const [block, suggested] = await Promise.all([provider.send('eth_getBlockByNumber', ['latest', false]),
    provider.send('eth_maxPriorityFeePerGas', []).then(BigInt, () => 0n)]);
  const base = BigInt(block?.baseFeePerGas ?? -1);
  requireValue(base >= 0n, 'Base gas quote unavailable');
  const maxPriorityFeePerGas = suggested > BASE_MIN_TIP ? suggested : BASE_MIN_TIP;
  return { maxFeePerGas: base * 2n + maxPriorityFeePerGas, maxPriorityFeePerGas };
}
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const requireValue = (condition, message) => { if (!condition) throw new Error(message); };
const uint = value => typeof value === 'string' && /^(0|[1-9]\d{0,77})$/.test(value) && BigInt(value) < 2n ** 256n;
const nonzero = value => ethers.isAddress(value) && !same(value, ethers.ZeroAddress);
const serial = value => JSON.stringify(value);

export function creatorProjectId(wallet, key) {
  requireValue(nonzero(wallet) && /^[a-zA-Z0-9_-]{1,50}$/.test(key || ''), 'Valid creator wallet and published project key required');
  return `decent-project:${wallet.toLowerCase()}:${key}`;
}
function listingTerms(m, terms) {
  requireValue(uint(terms?.listQuantity) && uint(terms?.unitPrice) && BigInt(terms.unitPrice) > 0n &&
    BigInt(terms.listQuantity) > 0n && BigInt(terms.listQuantity) <= BigInt(m.amount) - (m.give ? BigInt(m.amount) / 10n : 0n),
  'Choose a positive price and a whole quantity within the editions you kept');
  if (m.version === 4) requireValue(terms.listQuantity === m.plan.list, 'Listing quantity must match the reviewed mint distribution plan');
  return terms;
}
export function validateCreatorManifest(m) {
  requireValue(m?.format === 'decentmarket-creator-supporter' && [2, 3, 4].includes(m.version) && m.chainId === 8453 &&
    nonzero(m.creator) && nonzero(m.collection) && nonzero(m.minter) && nonzero(m.listings) &&
    m.projectId === creatorProjectId(m.creator, m.projectKey), 'Creator Supporter manifest/deployment identity is invalid');
  requireValue(/^ipfs:\/\/(Qm[1-9A-HJ-NP-Za-km-z]{44}|baf[a-z2-7]{20,100})$/.test(m.metadataURI || ''), 'Upload the reviewed public metadata to IPFS before minting');
  requireValue(uint(m.amount) && uint(m.maxSupply) &&
    BigInt(m.amount) > 0n && BigInt(m.maxSupply) >= BigInt(m.amount) && typeof m.give === 'boolean' &&
    Number.isInteger(m.royaltyBps) && m.royaltyBps >= 0 && m.royaltyBps <= 1000, 'Mint/list quantities, price or royalty are invalid');
  requireValue(!m.give || nonzero(m.giftRecipient), 'Give requires the explicitly reviewed Agency gift recipient');
  requireValue(!m.give || !same(m.giftRecipient, m.creator), 'The edition gift recipient must be different from the creator');
  if (m.version === 2) listingTerms(m, m); // Existing journals committed to listing terms before mint.
  else requireValue(m.listQuantity === undefined && m.unitPrice === undefined, 'Review listing terms separately after minting');
  if (m.version === 4) {
    const plan = distribution(m.amount, m.give, m.plan?.list, m.plan?.airdrop);
    requireValue(plan.keep === m.plan.keep, 'Saved distribution does not match the mint and gift');
    if (m.proposedUnitPrice !== undefined) listingTerms(m, { listQuantity: plan.list, unitPrice: m.proposedUnitPrice });
  }
  return m;
}
export function creatorJournalKey(m) { return `decentmarket:creator-supporter:${m.creator.toLowerCase()}:${m.projectKey}`; }
export async function checkCreatorCode(m, provider, runtimeHashes) {
  for (const role of ['collection', 'minter', 'listings']) {
    const code = await provider.getCode(m[role]);
    requireValue(code && code !== '0x' && ethers.keccak256(code) === runtimeHashes?.[role],
      `Unexpected Base ${role} bytecode. Stop and check the deployment.`);
  }
}
export async function checkCreatorContracts(m, provider) {
  const collection = new ethers.Contract(m.collection, V02_COLLECTION_ABI, provider);
  const minter = new ethers.Contract(m.minter, CREATOR_MINTER_ABI, provider);
  const listings = new ethers.Contract(m.listings, SELLER_LISTINGS_ABI, provider);
  requireValue(same(await minter.collection(), m.collection) &&
    await collection.hasRole(ethers.ZeroHash, m.minter) &&
    await minter.hasRole(ethers.id('CREATOR_ROLE'), m.creator) &&
    await minter.isCreatorProjectApproved(m.creator, ethers.id(m.projectId)) && !await minter.paused(),
  'A steward must approve both this creator and published project before minting');
  requireValue(BigInt(m.maxSupply) <= await minter.creatorEditionLimit(m.creator) &&
    BigInt(m.royaltyBps) <= await minter.creatorRoyaltyCapBps(), 'Supply or royalty exceeds this creator collection’s on-chain allowance');
  requireValue(!m.give || same(await minter.editionGiftRecipient(), m.giftRecipient), 'Agency gift recipient changed; review it again without losing a pending mint');
  requireValue(await listings.allowedCollection(m.collection) && same(await listings.creatorSource(m.collection), m.minter) &&
    await listings.allowedPayToken(CREATOR_USDC) && await listings.feesConfigured() && !await listings.paused() &&
    await listings.creatorSaleFeeBps() === 1000n && await listings.resaleFeeBps() === 500n &&
    nonzero(await listings.feeRecipient()), 'Seller listings require the approved collection, Base USDC and reviewed 10%/5% fee configuration');
}
export function creatorTransaction(m, session, step) {
  const minter = new ethers.Interface(CREATOR_MINTER_ABI), collection = new ethers.Interface(V02_COLLECTION_ABI),
    listings = new ethers.Interface(SELLER_LISTINGS_ABI);
  if (step === 'mint') return { to: m.minter, value: 0n, data: minter.encodeFunctionData(
    m.give ? 'registerAndMintProductWithGift' : 'registerAndMintProduct',
    [m.amount, m.maxSupply, m.metadataURI, m.creator, m.royaltyBps, ethers.id(m.projectId), ...(m.give ? [m.giftRecipient] : [])]) };
  requireValue(uint(session.tokenId), 'Reconcile the minted token before approving or listing');
  if (step.startsWith('drop:')) {
    const row = reviewRecipients(session.recipients, m)[Number(step.slice(5))];
    requireValue(row, 'Missing reviewed airdrop recipient');
    return { to: m.collection, value: 0n, data: collection.encodeFunctionData('safeTransferFrom',
      [m.creator, row.address, session.tokenId, row.quantity, '0x']) };
  }
  if (step === 'approve') return { to: m.collection, value: 0n,
    data: collection.encodeFunctionData('setApprovalForAll', [m.listings, true]) };
  requireValue(step === 'list', 'Unknown creator mint/list step');
  const terms = listingTerms(m, m.version === 2 ? m : session.listTerms);
  return { to: m.listings, value: 0n, data: listings.encodeFunctionData('list',
    [m.collection, session.tokenId, terms.listQuantity, CREATOR_USDC, terms.unitPrice]) };
}

export class CreatorSupporter {
  constructor(manifest, { provider, storage, getWallet, runtimeHashes, feeProvider }) {
    this.manifest = validateCreatorManifest(manifest);
    this.provider = provider; this.storage = storage; this.getWallet = getWallet; this.busy = false;
    this.feeProvider = feeProvider;
    this.runtimeHashes = runtimeHashes;
    const raw = storage.getItem(creatorJournalKey(manifest));
    this.session = raw ? JSON.parse(raw) : {
      format: 'decentmarket-creator-supporter-journal', version: manifest.version, manifest, completed: {}, pending: null,
    };
    requireValue(this.session.format === 'decentmarket-creator-supporter-journal' && this.session.version === manifest.version &&
      serial(this.session.manifest) === serial(manifest) && this.session.completed && typeof this.session.completed === 'object' &&
      !Array.isArray(this.session.completed), 'Creator journal is invalid or belongs to different mint terms; do not discard it');
    if (this.session.recipients) {
      requireValue(manifest.version === 4 && this.session.completed.mint, 'Unexpected airdrop rows before verified mint');
      reviewRecipients(this.session.recipients, manifest);
    }
    const drops = (this.session.recipients || []).map((_, i) => `drop:${i}`);
    for (const key of Object.keys(this.session.completed)) requireValue(['mint', 'approve', 'list', ...drops].includes(key), 'Creator journal contains an unsupported step');
    drops.forEach((key, i) => {
      if (i && this.session.completed[key]) requireValue(this.session.completed[drops[i-1]], 'Missing earlier airdrop receipt');
    });
    if (this.session.completed.approve || this.session.completed.list) requireValue(this.session.completed.mint, 'Creator journal is missing the mint receipt');
    if (this.session.completed.list && manifest.version !== 4) requireValue(this.session.completed.approve, 'Creator journal is missing the approval receipt');
    if (this.session.listTerms) {
      requireValue(manifest.version >= 3 && this.session.completed.mint, 'Unexpected listing terms before mint');
      listingTerms(manifest, this.session.listTerms);
    }
    if (manifest.version >= 3 && this.session.completed.approve) requireValue(this.session.listTerms, 'Missing reviewed listing terms');
    if (this.session.pending) requireValue(this.session.pending.step === this.nextStep() &&
      Number.isSafeInteger(this.session.pending.nonce) && this.session.pending.nonce >= 0, 'Creator pending transaction journal is invalid');
    if (!raw) this.save();
  }
  save() { this.storage.setItem(creatorJournalKey(this.manifest), serial(this.session)); }
  assertCurrent() {
    requireValue(this.storage.getItem(creatorJournalKey(this.manifest)) === serial(this.session), 'Creator progress changed in another tab; resume it first');
  }
  nextStep() {
    if (!this.session.completed.mint) return 'mint';
    if (this.manifest.version === 2 || this.session.listTerms) {
      // An already-approved creator has no approval transaction in this series.
      if (this.manifest.version === 4 && !this.session.completed.list) {
        if (this.session.pending?.step === 'list' || this.session.pending?.step === 'approve') return this.session.pending.step;
        return (this.marketApproved ?? !!this.session.completed.approve) ? 'list' : 'approve';
      }
      if (this.manifest.version !== 4 && !this.session.completed.approve) return 'approve';
      if (!this.session.completed.list) return 'list';
    }
    return this.session.recipients?.map((_, i) => `drop:${i}`).find(step => !this.session.completed[step]) || null;
  }
  async prepareListing(listQuantity, unitPrice) {
    requireValue(this.manifest.version >= 3 && this.session.completed.mint && !this.session.pending &&
      !this.session.completed.approve, 'Verify the mint before reviewing a new listing; never replace pending terms');
    const terms = listingTerms(this.manifest, { listQuantity, unitPrice });
    const w = await this.wallet();
    await this.verifyProgress();
    await w.check();
    this.assertCurrent();
    this.session.listTerms = terms;
    this.quote = null;
    this.save();
  }
  async checkListingPlan() {
    const m = this.manifest, s = this.session;
    if (m.version !== 4 || !s.completed.mint || s.pending || s.completed.list || m.plan.list === '0') return;
    if (!s.listTerms && m.proposedUnitPrice) await this.prepareListing(m.plan.list, m.proposedUnitPrice);
    if (!s.listTerms) return;
    const market = new ethers.Contract(m.listings, SELLER_LISTINGS_ABI, this.provider);
    const collection = new ethers.Contract(m.collection, V02_COLLECTION_ABI, this.provider);
    const [approved, ids] = await Promise.all([collection.isApprovedForAll(m.creator, m.listings), market.sellerListingIds(m.creator)]);
    this.marketApproved = approved;
    // Never resume a second sale over one made from For You, even if it sold out.
    for (let end = ids.length; end > 0; end -= 16) {
      const batch = ids.slice(Math.max(0, end - 16), end);
      const rows = await Promise.all(batch.map(id => market.getListing(id)));
      const i = rows.findIndex(l => same(l.seller, m.creator) && same(l.collection, m.collection) && l.tokenId === BigInt(s.tokenId));
      if (i < 0) continue;
      const id = batch[i];
      this.priorListing = { id: String(id), active: rows[i].active, quantity: String(rows[i].quantity) };
      const filter = market.filters.ListingCreated(id, m.creator, m.collection);
      const from = Math.max(s.completed.mint.blockNumber, await this.provider.getBlockNumber() - 9000);
      const [event] = await market.queryFilter(filter, from);
      if (event && event.args?.tokenId === BigInt(s.tokenId) && same(event.args.payToken, CREATOR_USDC) &&
          event.args.quantity === BigInt(s.listTerms.listQuantity) && event.args.unitPrice === BigInt(s.listTerms.unitPrice)) {
        await this.importListing(event.transactionHash);
      }
      return;
    }
    this.priorListing = null;
  }
  async importListing(hash) {
    const s = this.session;
    requireValue(this.priorListing && !s.pending && !s.completed.list && s.listTerms, 'Check the existing offer first.');
    const w = await this.wallet();
    await this.verifyProgress();
    const tx = await this.provider.getTransaction(hash);
    requireValue(tx, 'Listing transaction not found on Base.');
    const receipt = await this.verifyTransaction(hash, creatorTransaction(this.manifest, s, 'list'), tx.nonce);
    requireValue(receipt?.status === 1, 'Wait for two confirmations of this listing on Base.');
    await w.check(); this.assertCurrent();
    await this.verifyEvents('list', receipt);
    s.completed.list = { hash, nonce: tx.nonce, blockHash: receipt.blockHash, blockNumber: receipt.blockNumber };
    this.save();
    this.priorListing = null;
  }
  async prepareRecipients(rows) {
    requireValue(this.manifest.version === 4 && this.session.completed.mint && !this.session.pending,
      'Do not replace pending airdrop rows');
    const recipients = reviewRecipients(rows, this.manifest), w = await this.wallet();
    (this.session.recipients || []).forEach((row, i) => {
      if (this.session.completed[`drop:${i}`])
        requireValue(same(recipients[i]?.address, row.address) && recipients[i]?.quantity === row.quantity,
          'Already confirmed recipients and quantities must stay in their original rows');
    });
    await this.verifyProgress(); await w.check(); this.assertCurrent();
    this.session.recipients = recipients; this.quote = null; this.save();
  }
  async wallet() {
    const w = await this.getWallet();
    requireValue(same(w.address, this.manifest.creator) && (!w.provider || w.provider === this.provider) &&
      Number((await this.provider.getNetwork()).chainId) === 8453,
      'Connect the published project creator wallet on Base');
    await w.check();
    return w;
  }
  async checkContracts() {
    if (this.manifest.version === 4 || this.runtimeHashes) await checkCreatorCode(this.manifest, this.provider, this.runtimeHashes);
    return checkCreatorContracts(this.manifest, this.provider);
  }
  async preflight(step, w) {
    const m = this.manifest, s = this.session;
    requireValue(!this.priorListing, 'An offer already exists for this series. Check its receipt instead of listing again.');
    if (step.startsWith('drop:')) await checkCreatorCode(m, this.provider, this.runtimeHashes);
    else await this.checkContracts();
    if (m.version === 4 && step !== 'mint') {
      const collection = new ethers.Contract(m.collection, V02_COLLECTION_ABI, this.provider);
      const minter = new ethers.Contract(m.minter, CREATOR_MINTER_ABI, this.provider);
      const [supported, owner, project, stock] = await Promise.all([collection.supportsInterface('0xd9b67a26'),
        minter.productCreator(s.tokenId), minter.productProject(s.tokenId), collection.balanceOf(m.creator, s.tokenId)]);
      requireValue(supported && same(owner, m.creator) && project === ethers.id(m.projectId), 'Exact ERC-1155 project token no longer matches the signed creator');
      const sent = (s.recipients || []).reduce((n, row, i) => n + (s.completed[`drop:${i}`] ? BigInt(row.quantity) : 0n), 0n);
      const needed = BigInt(m.plan.keep) + (s.completed.list ? 0n : BigInt(m.plan.list)) + BigInt(m.plan.airdrop) - sent;
      requireValue(stock >= needed, `Insufficient stock of token #${s.tokenId}: plan needs ${needed}, wallet holds ${stock}`);
    }
    const tx = creatorTransaction(m, s, step), call = { ...tx, from: w.address };
    await this.provider.call(call);
    const gas = await this.provider.estimateGas(call);
    return { tx, gas };
  }
  async quoteNext() {
    this.quote = null;
    const step = this.nextStep(), w = await this.wallet();
    requireValue(step && !this.session.pending, 'Reconcile pending transactions before requesting a new quote');
    await this.verifyProgress();
    const { tx, gas } = await this.preflight(step, w);
    let fees = null;
    for (const p of [this.feeProvider, this.provider]) if (p && !fees) fees = await baseFeeQuote(p).catch(() => null);
    const { maxFeePerGas, maxPriorityFeePerGas } = fees || {};
    requireValue(maxFeePerGas > 0n && typeof maxPriorityFeePerGas === 'bigint' && maxFeePerGas >= maxPriorityFeePerGas, 'Base gas quote unavailable');
    await w.check(); this.assertCurrent();
    return this.quote = { step, tx, gasLimit: (gas * 120n + 99n) / 100n, maxFeePerGas, maxPriorityFeePerGas, expires: Date.now() + 60_000 };
  }
  async verifyTransaction(hash, expected, nonce) {
    requireValue(/^0x[0-9a-f]{64}$/i.test(hash || ''), 'Enter a wallet transaction hash to reconcile');
    const tx = await this.provider.getTransaction(hash);
    requireValue(tx && same(tx.hash, hash) && Number(tx.chainId) === 8453 && same(tx.from, this.manifest.creator) && same(tx.to, expected.to) &&
      tx.data.toLowerCase() === expected.data.toLowerCase() && tx.value === 0n && tx.nonce === nonce,
    'Transaction does not match this exact creator mint/list step and saved nonce');
    const receipt = await this.provider.getTransactionReceipt(hash);
    if (!receipt || await this.provider.getBlockNumber() - receipt.blockNumber + 1 < 2) return null;
    requireValue(same(receipt.hash, hash) && [0, 1].includes(receipt.status) && /^0x[0-9a-f]{64}$/i.test(receipt.blockHash),
      'Incomplete or mismatched Base receipt; do not send again');
    requireValue((await this.provider.getBlock(receipt.blockNumber))?.hash === receipt.blockHash, 'Creator transaction is no longer in the canonical Base block');
    return receipt;
  }
  async verifyEvents(step, receipt) {
    const m = this.manifest;
    const parse = (address, abi) => receipt.logs.filter(log => same(log.address, address))
      .map(log => new ethers.Interface(abi).parseLog(log)).filter(Boolean);
    if (step === 'mint') {
      const minterEvents = parse(m.minter, CREATOR_MINTER_ABI);
      const collectionEvents = parse(m.collection, V02_COLLECTION_ABI);
      const linked = minterEvents.find(e => e.name === 'CreatorProjectLinked' && same(e.args.creator, m.creator) &&
        e.args.projectHash === ethers.id(m.projectId));
      requireValue(linked, 'Mint receipt lacks this creator/project binding');
      const tokenId = linked.args.tokenId;
      requireValue(minterEvents.some(e => e.name === 'CreatorProductRegistered' && e.args.tokenId === tokenId &&
        same(e.args.creator, m.creator) && same(e.args.royaltyReceiver, m.creator) &&
        e.args.royaltyFeeBps === BigInt(m.royaltyBps) && e.args.maxSupply === BigInt(m.maxSupply)),
      'Mint receipt lacks the exact creator royalty and supply terms');
      requireValue(collectionEvents.some(e => e.name === 'TokenRegistered' && e.args.tokenId === tokenId &&
        same(e.args.creator, m.minter) && e.args.maxSupply === BigInt(m.maxSupply) &&
        e.args.kind === 0n && e.args.uri === m.metadataURI), 'Collection receipt does not register the reviewed Product metadata');
      const gifted = m.give ? BigInt(m.amount) / 10n : 0n;
      requireValue(collectionEvents.some(e => e.name === 'TransferSingle' && same(e.args.operator, m.minter) &&
        same(e.args.from, ethers.ZeroAddress) &&
        same(e.args.to, m.creator) && e.args.id === tokenId && e.args.value === BigInt(m.amount) - gifted),
      'Mint receipt does not deliver the expected editions to the creator');
      if (gifted) requireValue(collectionEvents.some(e => e.name === 'TransferSingle' && same(e.args.operator, m.minter) &&
        same(e.args.from, ethers.ZeroAddress) &&
        same(e.args.to, m.giftRecipient) && e.args.id === tokenId && e.args.value === gifted), 'Gift receipt does not match the reviewed recipient and edition count');
      const collection = new ethers.Contract(m.collection, V02_COLLECTION_ABI, this.provider);
      const [registeredCreator, maxSupply, metadataURI, royalty] = await Promise.all([
        collection.creatorOf(tokenId), collection.maxSupply(tokenId), collection.uri(tokenId), collection.royaltyInfo(tokenId, 10_000),
      ]);
      requireValue(same(registeredCreator, m.minter) && maxSupply === BigInt(m.maxSupply) &&
        metadataURI === m.metadataURI && same(royalty[0], m.creator) && royalty[1] === BigInt(m.royaltyBps),
      'Existing collection state does not match the sidecar’s creator, supply, metadata and royalty events');
      this.session.tokenId = tokenId.toString();
    } else if (step.startsWith('drop:')) {
      const row = this.session.recipients[Number(step.slice(5))];
      requireValue(parse(m.collection, V02_COLLECTION_ABI).some(e => e.name === 'TransferSingle' &&
        same(e.args.operator, m.creator) && same(e.args.from, m.creator) && same(e.args.to, row.address) &&
        e.args.id === BigInt(this.session.tokenId) && e.args.value === BigInt(row.quantity)), 'Receipt lacks the exact ERC-1155 recipient, token and quantity');
    } else if (step === 'approve') requireValue(parse(m.collection, V02_COLLECTION_ABI).some(e => e.name === 'ApprovalForAll' &&
      same(e.args.account, m.creator) && same(e.args.operator, m.listings) && e.args.approved), 'Approval receipt does not authorize the configured seller listings');
    else {
      const events = parse(m.listings, SELLER_LISTINGS_ABI);
      const terms = listingTerms(m, m.version === 2 ? m : this.session.listTerms);
      const created = events.find(e => e.name === 'ListingCreated' && (!this.priorListing || String(e.args.listingId) === this.priorListing.id) && same(e.args.seller, m.creator) &&
        same(e.args.collection, m.collection) && e.args.tokenId === BigInt(this.session.tokenId) &&
        e.args.quantity === BigInt(terms.listQuantity) && same(e.args.payToken, CREATOR_USDC) &&
        e.args.unitPrice === BigInt(terms.unitPrice) && e.args.feeBps === 1000n);
      requireValue(created, 'Listing receipt does not match the exact seller, project token, quantity, price and fee');
      if (m.version === 4) requireValue(parse(m.collection, V02_COLLECTION_ABI).some(e => e.name === 'TransferSingle' &&
        same(e.args.operator, m.listings) && same(e.args.from, m.creator) && same(e.args.to, m.listings) &&
        e.args.id === BigInt(this.session.tokenId) && e.args.value === BigInt(terms.listQuantity)),
      'Listing receipt lacks the exact ERC-1155 transfer into seller listings custody');
      this.session.listingId = created.args.listingId.toString();
    }
  }
  async verifyProgress() {
    this.progressVerified = false;
    for (const step of ['mint', 'approve', 'list', ...(this.session.recipients || []).map((_, i) => `drop:${i}`)]) {
      const completed = this.session.completed[step];
      if (!completed) continue;
      const receipt = await this.verifyTransaction(completed.hash, creatorTransaction(this.manifest, this.session, step), completed.nonce);
      requireValue(receipt && Number(receipt.status) === 1 && receipt.blockHash === completed.blockHash &&
        receipt.blockNumber === completed.blockNumber, 'Saved creator receipt is unavailable or reorganized; do not mint/list again');
      await this.verifyEvents(step, receipt);
    }
    this.progressVerified = true;
  }
  async reconcile(hash = this.session.pending?.hash) {
    const pending = this.session.pending;
    requireValue(pending, 'No pending creator transaction to reconcile');
    const w = await this.wallet();
    const receipt = await this.verifyTransaction(hash, creatorTransaction(this.manifest, this.session, pending.step), pending.nonce);
    await w.check();
    this.assertCurrent();
    if (!receipt) { pending.hash = hash; this.save(); return { pending: true }; }
    if (Number(receipt.status) !== 1) {
      this.session.lastRevertedHash = hash; this.session.pending = null; this.save();
      return { reverted: true };
    }
    await this.verifyEvents(pending.step, receipt);
    this.session.completed[pending.step] = { hash, nonce: pending.nonce, blockHash: receipt.blockHash, blockNumber: receipt.blockNumber };
    this.session.pending = null; this.save();
    return { completed: pending.step, tokenId: this.session.tokenId, listingId: this.session.listingId };
  }
  async execute() {
    requireValue(!this.busy, 'Creator transaction step is busy');
    this.busy = true;
    const quote = this.quote; this.quote = null;
    try {
      const w = await this.wallet();
      await this.verifyProgress();
      if (this.session.pending) return this.reconcile();
      const step = this.nextStep();
      requireValue(step, this.session.completed.list ? 'This series has already been minted and listed' : 'Mint complete. Review optional listing terms first');
      const { tx: expected, gas } = await this.preflight(step, w);
      let fees = { gasLimit: gas * 120n / 100n };
      if (this.manifest.version === 4 || quote) {
        requireValue(quote?.step === step && same(quote.tx.to, expected.to) && quote.tx.data === expected.data &&
          gas <= quote.gasLimit && Date.now() < quote.expires, 'Request and review a fresh quote for this exact wallet step');
        const { gasLimit, maxFeePerGas, maxPriorityFeePerGas } = quote;
        fees = { gasLimit, maxFeePerGas, maxPriorityFeePerGas };
        requireValue(await this.provider.getBalance(w.address) >= gasLimit * maxFeePerGas, 'Insufficient Base ETH for the quoted execution gas; data fees are additional');
      }
      this.assertCurrent();
      const nonce = await this.provider.getTransactionCount(w.address, 'pending');
      await w.check();
      this.assertCurrent();
      if (quote) requireValue(Date.now() < quote.expires, 'Quote expired. Request and review a fresh quote.');
      this.session.pending = { step, nonce }; this.save();
      let tx;
      try { tx = await w.signer.sendTransaction({ ...expected, chainId: 8453, nonce, ...fees }); }
      catch (error) {
        if (error.code === 4001 || (error.code === 'ACTION_REJECTED' && error.reason === 'rejected')) {
          this.session.pending = null; this.save();
        }
        throw error;
      }
      this.session.pending.hash = tx.hash;
      try { this.save(); } catch (error) { throw new Error(`Creator transaction ${tx.hash} was sent but journal persistence failed: ${error.message}. Reconcile that hash; do not send again.`); }
      try { await tx.wait(2, 45000); }
      catch (error) { if (error.code === 'TIMEOUT') return { pending: true }; throw error; }
      return this.reconcile();
    } finally { this.busy = false; }
  }
}
