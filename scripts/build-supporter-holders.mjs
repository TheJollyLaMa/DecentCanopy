import { readFile, writeFile, rename } from 'node:fs/promises';
import { ethers } from '../relay/node_modules/ethers/lib.esm/index.js';
import { emptyHolders, advanceHolders, platformList } from './supporter-holders.mjs';

const read = async name => JSON.parse(await readFile(new URL(`../${name}`, import.meta.url), 'utf8'));
const file = new URL('../data/supporter-holders.json', import.meta.url);
let index;
try { index = JSON.parse(await readFile(file, 'utf8')); }
catch (error) { if (error.code !== 'ENOENT') throw error; index = emptyHolders(); }
// A rebuild from the start block needs an archive reader: BASE_RPC_URL=<archive endpoint> node scripts/build-supporter-holders.mjs
const req = new ethers.FetchRequest(process.env.BASE_RPC_URL || 'https://base-rpc.publicnode.com');
req.timeout = 15000;
const provider = new ethers.JsonRpcProvider(req, 8453, { cacheTimeout: -1 });
try {
  const config = (await read('community-rewards.json')).firstProject;
  const minter = new ethers.Contract(config.minterAddress, ['function editionGiftRecipient() view returns(address)'], provider);
  const next = await advanceHolders(index, provider, ethers, 32);
  next.platform = platformList({ inventory: (await read('data/base-ledger-inventory.json')).inventory, config, giftRecipient: await minter.editionGiftRecipient() });
  await writeFile(new URL(`${file.href}.tmp`), JSON.stringify(next, null, 2) + '\n');
  await rename(new URL(`${file.href}.tmp`), file);
  console.log(`Base ${next.from}–${next.through}: ${next.holders.length} holder rows, ${next.platform.length} platform addresses.`);
} finally { provider.destroy(); }
