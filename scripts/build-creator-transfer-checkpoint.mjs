// From site root: node scripts/build-creator-transfer-checkpoint.mjs
// Only release-anchored archive windows; these hashes are hints, not history proofs.
import { rename, writeFile } from 'node:fs/promises';
import { ethers } from '../relay/node_modules/ethers/lib.esm/index.js';
import { canopySupporters } from './canopy-emblems.mjs';
import { NFT, HASH, filters, indexLog } from './creator-history-index.mjs';

const req = new ethers.FetchRequest('https://base.gateway.tenderly.co'); req.timeout = 8000;
const p = new ethers.JsonRpcProvider(req, 8453, { staticNetwork: true, batchMaxCount: 1 });
const specs = filters(ethers), rows = new Map(), windows = [];
try {
  if (await p.send('eth_chainId', []) !== '0x2105') throw new Error('Base required');
  for (const item of canopySupporters.slice(0, 32)) {
    try {
      const source = `https://github.com/${item.project}/releases/download/${item.version}/supporter-evidence.json`;
      const response = await fetch(source, { signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error(`Release evidence HTTP ${response.status}`);
      const json = await response.json(), evidence = json.mint || json;
      if (evidence.chainId !== 8453 || evidence.nftContract?.toLowerCase() !== NFT ||
          String(evidence.tokenId) !== item.tokenId || !HASH.test(evidence.mintTxHash)) throw new Error('Not a matching Base edition');
      const mint = await p.getTransactionReceipt(evidence.mintTxHash);
      if (mint?.status !== 1 || !mint.logs.some(l => l.address.toLowerCase() === NFT &&
          l.topics[0] === specs[0].topic0[0])) throw new Error('No collection mint receipt');
      const from = mint.blockNumber, through = from + 499;
      const logs = await p.getLogs({ address: NFT, fromBlock: from, toBlock: through, topics: [specs[0].topic0] });
      const end = await p.getBlock(through);
      if (!logs.some(l => l.transactionHash === mint.hash) || !HASH.test(end?.hash)) throw new Error('Incomplete archive window');
      for (const l of logs) indexLog(rows, specs, l, l.blockNumber);
      windows.push({ from, through, blockHash: end.hash, source });
      console.log(item.name, logs.length, 'transfer logs');
    } catch (error) { console.warn(item.name, error.shortMessage || error.message); }
  }
  if (!windows.length) throw new Error('No usable windows; preserving existing data.');
  const path = 'data/creator-transfer-checkpoint.json';
  await writeFile(`${path}.next`, JSON.stringify({ version: 1, chainId: 8453, collection: NFT, windows, hints: [...rows.values()] }, null, 2) + '\n');
  await rename(`${path}.next`, path);
} finally { p.destroy(); }
