import { readFile, writeFile, rename } from 'node:fs/promises';
import { ethers } from '../relay/node_modules/ethers/lib.esm/index.js';
import { emptyIndex, advanceIndex } from './supporter-connections.mjs';

const file = new URL('../data/supporter-purchases.json', import.meta.url);
let index;
try { index = JSON.parse(await readFile(file, 'utf8')); }
catch (error) { if (error.code !== 'ENOENT') throw error; index = emptyIndex(); }
const req = new ethers.FetchRequest(process.env.BASE_RPC_URL || 'https://base-rpc.publicnode.com');
req.timeout = 15000;
const provider = new ethers.JsonRpcProvider(req, 8453, { cacheTimeout: -1 });
try {
  const next = await advanceIndex(index, provider, ethers, 32);
  await writeFile(new URL(`${file.href}.tmp`), JSON.stringify(next, null, 2) + '\n');
  await rename(new URL(`${file.href}.tmp`), file);
  console.log(`Base ${next.from}–${next.through}: ${next.hints.length} purchase candidates.`);
} finally { provider.destroy(); }
