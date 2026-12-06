// Run explicitly; never run when browsing, signing, building the site, or pinning it.
import { writeFile } from 'node:fs/promises';
import { readOffice } from './office-public-feed.mjs';
const copy = await readOffice();
await writeFile(new URL('../data/office-public-cache.json', import.meta.url), `${JSON.stringify(copy, null, 2)}\n`);
console.log(`Public board ${copy.exportedAt}; recall ${copy.observedAt}; repository check ${copy.checkedAt}.`);
