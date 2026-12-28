import { creatorProjectId, loadPublishedCreator } from './published-creator.mjs';

const MINT = [
  'event CreatorProjectLinked(uint256 indexed tokenId,address indexed creator,bytes32 indexed projectHash)',
  'event CreatorProductRegistered(uint256 indexed tokenId,address indexed creator,address indexed royaltyReceiver,uint96 royaltyFeeBps,uint256 maxSupply)',
  'event CreatorEditionMinted(uint256 indexed tokenId,address indexed creator,address indexed to,uint256 amount)',
];
const COLLECTION = [
  'event TokenRegistered(uint256 indexed tokenId,address indexed creator,uint256 maxSupply,uint8 kind,string uri)',
  'event TransferSingle(address indexed operator,address indexed from,address indexed to,uint256 id,uint256 value)',
];
const equal = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
const requireThat = (yes, message) => { if (!yes) throw new Error(message); };
const txHash = s => /^0x[0-9a-f]{64}$/i.test(s || '');

export async function verifyCreatorArrival({ creator, key, hash, config, provider, ethers, loadCreator = loadPublishedCreator, records }) {
  const projectId = creatorProjectId(creator, key, records);
  requireThat(txHash(hash), 'Enter a Base mint receipt, not a listing or token ID.');
  requireThat(Number((await provider.getNetwork()).chainId) === 8453, 'Mint verification requires Base.');
  const [receipt, published] = await Promise.all([provider.getTransactionReceipt(hash), loadCreator(creator)]);
  const project = published.record.projects.find(p => p.key === key);
  requireThat(equal(published.record.wallet, creator) && project, 'This project is not in the current signed creator profile.');
  // Smart accounts relay the mint: MetaMask's DelegationManager changes receipt.to and an ERC-4337 bundler (e.g. Ambire
  // paying gas in tokens) changes receipt.from. The minter's logs (creator = msg.sender, no forwarder) prove the creator below.
  requireThat(receipt && receipt.status === 1 && equal(receipt.hash, hash),
    'No successful Base receipt for this mint.');
  const [head, block] = await Promise.all([provider.getBlockNumber(), provider.getBlock(receipt.blockNumber)]);
  requireThat(head > receipt.blockNumber && equal(block?.hash, receipt.blockHash), 'Waiting for two confirmations in the canonical Base chain. Retry shortly.');
  function events(address, abi) {
    const iface = new ethers.Interface(abi);
    return receipt.logs.filter(l => equal(l.address, address)).map(l => iface.parseLog(l)).filter(Boolean);
  }
  const m = events(config.minterAddress, MINT), c = events(config.collectionAddress, COLLECTION);
  const linked = m.find(e => e.name === 'CreatorProjectLinked' && equal(e.args.creator, creator) && e.args.projectHash === ethers.id(projectId));
  requireThat(linked, 'The receipt does not register a series for this exact project.');
  const id = linked.args.tokenId;
  const registered = m.find(e => e.name === 'CreatorProductRegistered' && e.args.tokenId === id && equal(e.args.creator, creator) && equal(e.args.royaltyReceiver, creator));
  const issued = m.find(e => e.name === 'CreatorEditionMinted' && e.args.tokenId === id && equal(e.args.creator, creator) && equal(e.args.to, creator) && e.args.amount > 0n);
  requireThat(registered && issued && c.some(e => e.name === 'TokenRegistered' && e.args.tokenId === id && e.args.kind === 0n &&
    equal(e.args.creator, config.minterAddress) && e.args.maxSupply === registered.args.maxSupply) &&
    c.some(e => e.name === 'TransferSingle' && e.args.id === id && equal(e.args.operator, config.minterAddress) &&
      equal(e.args.from, ethers.ZeroAddress) && equal(e.args.to, creator) && e.args.value === issued.args.amount),
  'The sidecar and collection did not confirm the same new Supporter editions.');
  return { project, creator: published.record, projectId, hash, tokenId: String(id) };
}

// The sidecar writes productProject only in its atomic register-and-mint path. A
// bounded page of these immutable bindings discovers even unlisted series, without
// trusting browser storage, an explorer index, or the caller's wallet.
export async function readMintPage(config, { ethers, provider, cursor, blockTag }) {
  requireThat(Number((await provider.getNetwork()).chainId) === 8453, 'Read minted series on Base.');
  if (blockTag == null) blockTag = (await provider.getBlockNumber()) - 1;
  const at = { blockTag };
  const collection = new ethers.Contract(config.collectionAddress, ['function nextTokenId() view returns(uint256)'], provider);
  const minter = new ethers.Contract(config.minterAddress, ['function collection() view returns(address)', 'function productProject(uint256) view returns(bytes32)'], provider);
  const [target, upper] = await Promise.all([minter.collection(at), cursor ?? collection.nextTokenId(at)]);
  requireThat(equal(target, config.collectionAddress), 'Creator minter points to a different collection.');
  const count = Number(upper > 32n ? 32n : upper);
  const ids = Array.from({ length: count }, (_, n) => upper - 1n - BigInt(n));
  // eth_call batching still hits public RPC request limits; use a single read-only
  // Multicall3 invocation for this page, at the same confirmed block.
  const multi = new ethers.Contract('0xcA11bde05977b3631167028862bE2a173976CA11',
    ['function aggregate3(tuple(address target,bool allowFailure,bytes callData)[]) view returns(tuple(bool success,bytes returnData)[])'],provider);
  const responses = ids.length ? await multi.aggregate3(ids.map(id => [config.minterAddress, false,
    minter.interface.encodeFunctionData('productProject',[id])]),at) : [];
  const hashes = responses.map(r => minter.interface.decodeFunctionResult('productProject',r.returnData)[0]);
  return { blockTag, cursor: upper - BigInt(count), rows: ids.flatMap((id, n) => hashes[n] === ethers.ZeroHash ? [] :
    [{ tokenId: String(id), projectHash: hashes[n] }]) };
}
