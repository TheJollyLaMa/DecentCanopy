import { FIRST_PROJECT_VERSION } from './first-project-settlement.mjs';
import { CREATOR_USDC, SELLER_LISTINGS_ABI } from './vendor/market/supporter-listings.mjs';
import { creatorProjectId, loadPublishedCreator } from './published-creator.mjs';

const V02 = '0xe63ec9f8228720baac2fd528c0a6d06b3dc5439b';
const ADDRESS_KEYS = ['collectionAddress', 'minterAddress', 'listingsAddress'];
const ROLE_READ = 'function hasRole(bytes32,address) view returns(bool)';
const MINTER_ABI = [ROLE_READ, 'function collection() view returns(address)', 'function paused() view returns(bool)',
  'function isCreatorProjectApproved(address,bytes32) view returns(bool)', 'function creatorEditionLimit(address) view returns(uint64)',
  'function authorizeCreator(address,uint64)', 'function setCreatorProjectApproval(address,string,bool)'];

export function matchingApprovalDeployment(config, features, ethers) {
  const worker = features?.supporterContracts;
  return features?.firstProject === FIRST_PROJECT_VERSION && worker?.chainId === 8453 &&
    ADDRESS_KEYS.every(key => ethers.isAddress(config?.[key]) && ethers.isAddress(worker[key]) &&
      config[key].toLowerCase() !== ethers.ZeroAddress && config[key].toLowerCase() === worker[key].toLowerCase()) &&
    config.collectionAddress.toLowerCase() === V02 &&
    new Set(ADDRESS_KEYS.map(key => config[key].toLowerCase())).size === ADDRESS_KEYS.length;
}

// Adapt Market's checkCreatorContracts for the step *before* a creator has a role.
export async function readyApprovalMinter(config, features, ethers, provider) {
  if (!matchingApprovalDeployment(config, features, ethers)) throw new Error('Canopy and the First Project worker must match all three Base Supporter contracts');
  if (Number((await provider.getNetwork()).chainId) !== 8453) throw new Error('Check Supporter approvals on Base');
  const collection = new ethers.Contract(config.collectionAddress, [ROLE_READ], provider);
  const minter = new ethers.Contract(config.minterAddress, MINTER_ABI, provider);
  const listings = new ethers.Contract(config.listingsAddress, SELLER_LISTINGS_ABI, provider);
  const [target, authority, mintPaused, source, allowed, useCreator, usdc, configured, salesPaused, primary, resale, recipient] =
    await Promise.all([minter.collection(), collection.hasRole(ethers.ZeroHash, config.minterAddress), minter.paused(),
      listings.creatorSource(config.collectionAddress), listings.allowedCollection(config.collectionAddress),
      listings.useProductCreator(config.collectionAddress), listings.allowedPayToken(CREATOR_USDC), listings.feesConfigured(),
      listings.paused(), listings.creatorSaleFeeBps(), listings.resaleFeeBps(), listings.feeRecipient()]);
  if (target.toLowerCase() !== V02 || !authority || mintPaused) throw new Error('Creator minter is paused, lacks the collection role, or targets another collection');
  if (source.toLowerCase() !== config.minterAddress.toLowerCase() || !allowed || !useCreator || !usdc || !configured ||
      salesPaused || primary !== 1000n || resale !== 500n || recipient.toLowerCase() === ethers.ZeroAddress) {
    throw new Error('Seller listings source, payment or fee settings are not ready for creator minting');
  }
  return minter;
}

export async function approveReviewedProject({ w, config, loadFeatures, creator, key, editionLimit, confirm = () => true, notice,
  loadCreator = loadPublishedCreator, records = globalThis.DecentCreatorRecords }) {
  const projectId = creatorProjectId(creator, key, records), hash = w.ethers.id(projectId);
  if (!/^[1-9]\d{0,19}$/.test(editionLimit) || BigInt(editionLimit) >= 2n ** 64n) throw new Error('Enter a positive uint64 edition allowance');
  const reviewed = await loadCreator(creator);
  if (!reviewed.record.projects.some(p => p.key === key)) throw new Error('Project is missing from the current signed public creator profile');
  if (!confirm(`Authorize ${reviewed.record.name} / ${projectId} for Supporter minting?\nPublic source ${reviewed.sourceRevision}.\nNew creator edition allowance ${editionLimit}; existing creator allowances and lifetime project counts are preserved.\nCreator authorization and project approval are separate wallet transactions.`)) return false;

  const verifiedSigner = async () => {
    const minter = await readyApprovalMinter(config, await loadFeatures(), w.ethers, w.provider);
    if (!await minter.hasRole(w.ethers.ZeroHash, w.address)) throw new Error('Creator-minter administrator role required');
    await w.check();
    return minter.connect(w.signer);
  };
  let minter = await verifiedSigner();
  // A creator approved under an older, lower allowance is raised so new series are not capped.
  if (!await minter.hasRole(w.ethers.id('CREATOR_ROLE'), creator) || BigInt(await minter.creatorEditionLimit(creator)) < BigInt(editionLimit)) {
    await minter.authorizeCreator.staticCall(creator, editionLimit);
    await w.check();
    const tx = await minter.authorizeCreator(creator, editionLimit);
    notice(`Creator authorization submitted: ${tx.hash}. No mint or reward has occurred.`);
    await tx.wait(2);
  }
  const current = await loadCreator(creator);
  if (current.cid !== reviewed.cid || JSON.stringify(current.record) !== JSON.stringify(reviewed.record)) {
    throw new Error('Signed creator publication changed; review the current project before approving it');
  }
  minter = await verifiedSigner();
  if (!await minter.isCreatorProjectApproved(creator, hash)) {
    await minter.setCreatorProjectApproval.staticCall(creator, projectId, true);
    await w.check();
    const tx = await minter.setCreatorProjectApproval(creator, projectId, true);
    notice(`Project approval submitted: ${tx.hash}. No mint or reward has occurred.`);
    await tx.wait(2);
  }
  await w.check();
  if (!await minter.isCreatorProjectApproved(creator, hash)) throw new Error('Project approval is not confirmed on the creator minter');
  return true;
}
