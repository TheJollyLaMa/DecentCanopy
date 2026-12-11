// ENS text records that list a project's supporters and editions (SupporterList, SupporterTokenEditions).
// Merge-only: they add what is new and never remove what the name's owner already published.
import { COLLECTION, advanceHolders, checkHolders, supportersOf } from './supporter-holders.mjs';
import { creatorTokens, saleConfig } from './supporter-list-held.mjs';
import { ensNameOf } from './primary-ens.mjs';

export const SUPPORTER_LIST = 'SupporterList';
export const SUPPORTER_EDITIONS = 'SupporterTokenEditions';
export const SUPPORTER_KEYS = Object.freeze([SUPPORTER_LIST, SUPPORTER_EDITIONS]);
export const MAX_BYTES = 4096;
const LOOKUPS = 100; // Name lookups per check; a name is optional, so a very long list is listed bare past this.
const ASSET = `eip155:8453/erc1155:${COLLECTION}`;
const WALLET = /^0x[0-9a-f]{40}$/i;
const NAME = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+eth$/;
const GROUP = /^(eip155:\d+\/erc(?:721|1155):0x[0-9a-f]{40})\/(\d+(?:,\d+)*)$/i;
const RPCS = ['https://base-rpc.publicnode.com', 'https://mainnet.base.org'];
const CACHE_MS = 120000;
const bytes = text => new TextEncoder().encode(text).length;
const MARKER_ROOM = 6; // ",+9999"

// "0xwallet" or "0xwallet=name.eth", earliest first. A final "+N" says how many more did not fit.
export function parseSupporters(text) {
  const raw = String(text || '').trim();
  if (!raw) return { entries: [], more: 0 };
  const parts = raw.split(',').map(part => part.trim());
  const tail = parts.at(-1).match(/^\+(\d+)$/);
  if (tail) parts.pop();
  const entries = [];
  for (const part of parts) {
    const [wallet, name = ''] = part.split('=');
    if (!WALLET.test(wallet) || (name && !NAME.test(name))) return null; // Someone else's text: leave it alone.
    entries.push({ wallet: wallet.toLowerCase(), name });
  }
  return { entries, more: tail ? Number(tail[1]) : 0 };
}
export const formatSupporters = ({ entries, more = 0 }) =>
  [...entries.map(({ wallet, name }) => name ? `${wallet}=${name}` : wallet), ...(more ? [`+${more}`] : [])].join(',');

// found: wallets that should be listed, earliest first. names: verified ENS names, only needed for wallets not yet listed.
export function mergeSupporters(live, found, names = new Map()) {
  const current = parseSupporters(live);
  if (!current) return live;
  const listed = new Set(current.entries.map(entry => entry.wallet));
  if (!found.some(wallet => !listed.has(wallet))) return live;
  const total = new Set([...listed, ...found]).size, entries = [...current.entries], seen = new Set(listed);
  for (const wallet of found) {
    if (seen.has(wallet)) continue;
    seen.add(wallet);
    const next = [...entries, { wallet, name: names.get(wallet) || '' }];
    if (bytes(formatSupporters({ entries: next })) + MARKER_ROOM > MAX_BYTES) break;
    entries.push(next.at(-1));
  }
  const more = Math.max(current.more, total - entries.length);
  if (entries.length === current.entries.length && more === current.more) return live; // Full list, nothing new fits: no write.
  return formatSupporters({ entries, more });
}

// "eip155:8453/erc1155:0xcollection/79,85", one group per collection, separated by ";".
export function parseEditions(text) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  const groups = [];
  for (const part of raw.split(';')) {
    const match = part.trim().match(GROUP);
    if (!match) return null;
    groups.push({ asset: match[1].toLowerCase(), ids: match[2].split(',').map(Number) });
  }
  return groups;
}
export const formatEditions = groups => groups.map(({ asset, ids }) => `${asset}/${ids.join(',')}`).join(';');

// found: token ids of this collection. Ids past the size cap are left out, newest first; ids already listed always stay.
export function mergeEditions(live, found) {
  const groups = parseEditions(live);
  if (!groups) return live;
  const mine = groups.find(group => group.asset === ASSET), listed = new Set(mine?.ids);
  const fresh = [...new Set(found.map(Number))].filter(id => Number.isSafeInteger(id) && id >= 0 && !listed.has(id)).sort((a, b) => a - b);
  if (!fresh.length) return live;
  const build = extra => {
    const group = { asset: ASSET, ids: [...new Set([...(mine?.ids || []), ...extra])].sort((a, b) => a - b) };
    return formatEditions(mine ? groups.map(item => item === mine ? group : item) : [...groups, group]);
  };
  while (fresh.length && bytes(build(fresh)) > MAX_BYTES) fresh.pop();
  return fresh.length ? build(fresh) : live;
}

const members = (key, text) => key === SUPPORTER_LIST ? new Set((parseSupporters(text)?.entries || []).map(entry => entry.wallet))
  : new Set((parseEditions(text) || []).flatMap(({ asset, ids }) => ids.map(id => `${asset}/${id}`)));
// A short line for the save list instead of a long value.
export function listNote(key, value, current = '') {
  if (!SUPPORTER_KEYS.includes(key)) return '';
  const now = members(key, value), before = members(key, current), added = [...now].filter(item => !before.has(item)).length;
  const more = key === SUPPORTER_LIST ? parseSupporters(value)?.more || 0 : 0, noun = key === SUPPORTER_LIST ? 'supporter' : 'edition';
  return `${now.size} ${noun}${now.size === 1 ? '' : 's'}${before.size && added ? ` · ${added} new` : ''}${more ? ` · ${more} over the limit` : ''}`;
}

const reads = new Map();
function cached(key, read) {
  const hit = reads.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise;
  const promise = read().catch(error => { reads.delete(key); throw error; });
  reads.set(key, { at: Date.now(), promise });
  return promise;
}
const getJson = async path => {
  const response = await fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`${path} unavailable`);
  return response.json();
};
async function withBase(ethers, task) {
  let reason;
  for (const rpc of RPCS) {
    const request = new ethers.FetchRequest(rpc);
    request.timeout = 8000;
    const provider = new ethers.JsonRpcProvider(request, 8453, { cacheTimeout: -1 });
    try { return await task(provider); } catch (error) { reason = error; } finally { provider.destroy(); }
  }
  throw reason;
}

// The checked-in index plus whatever happened since (a couple of chunks), so a new buyer shows up before CI catches up.
export const loadHolders = ({ ethers }) => cached('holders', async () => {
  const index = checkHolders(await getJson('data/supporter-holders.json'));
  return withBase(ethers, provider => advanceHolders(index, provider, ethers, 2)).catch(() => index);
});

const readSeries = (wallet, projectKeys, ethers) => cached(`series:${wallet}:${projectKeys.join(',')}`, () => withBase(ethers,
  async provider => creatorTokens({ ethers, provider, config: await cached('config', saleConfig), wallet, projectKeys })));
const readSnapshot = () => cached('snapshot', () => getJson('data/supporter-dnfts.json'));

// Token ids of this collection that belong to the project (scope.key) or to every project of the creator.
// Only exact links count: a signed Office emblem, a series the creator minted for the project, or (creator lists) tokens the wallet created.
export async function projectEditions({ wallet, key, projectKeys = [] }, { ethers, series = readSeries, snapshot = readSnapshot }) {
  const ids = new Set(), office = globalThis.CanopyOfficeProjects?.officeEdition;
  for (const projectKey of key ? [key] : projectKeys) {
    const emblem = office?.(wallet, projectKey);
    if (emblem?.tokenId != null) ids.add(Number(emblem.tokenId));
  }
  if (projectKeys.length) for (const row of await series(wallet, projectKeys, ethers)) if (!key || row.projectKey === key) ids.add(Number(row.tokenId));
  if (!key) {
    const mine = new RegExp(`^8453:${COLLECTION}:(\\d+)$`, 'i');
    for (const id of (await snapshot()).byCreator?.[wallet.toLowerCase()] || []) { const match = String(id).match(mine); if (match) ids.add(Number(match[1])); }
  }
  return [...ids].filter(Number.isSafeInteger);
}

// Verified primary names (the reverse record must resolve forward); wallets without one are listed bare.
export async function verifiedNames(wallets, lookup = wallet => ensNameOf(globalThis, wallet)) {
  const names = new Map(), queue = [...wallets];
  await Promise.all(Array.from({ length: Math.min(5, queue.length) }, async () => {
    for (let wallet; (wallet = queue.shift());) {
      const name = String(await lookup(wallet) || '').toLowerCase();
      if (NAME.test(name) && name.length <= 80) names.set(wallet, name);
    }
  }));
  return names;
}

// scope: { wallet, key?, projectKeys }. live: the name's current text records. Returns the records Canopy would set.
export async function supporterRecords(scope, live = {}, deps = {}) {
  if (!scope?.wallet) return {};
  const { index = loadHolders, editions = projectEditions, names = verifiedNames } = deps;
  const [holders, tokens] = await Promise.all([index(deps), scope.editionIds ?? editions(scope, deps)]);
  const found = supportersOf(holders, tokens, [scope.wallet]), parsed = parseSupporters(live[SUPPORTER_LIST]);
  const listed = new Set(parsed?.entries.map(entry => entry.wallet));
  const fresh = found.filter(wallet => !listed.has(wallet)).slice(0, LOOKUPS);
  const verified = parsed && fresh.length ? await names(fresh) : new Map();
  const records = {}, list = mergeSupporters(live[SUPPORTER_LIST] || '', found, verified), minted = mergeEditions(live[SUPPORTER_EDITIONS] || '', tokens);
  if (list) records[SUPPORTER_LIST] = list;
  if (minted) records[SUPPORTER_EDITIONS] = minted;
  return records;
}
