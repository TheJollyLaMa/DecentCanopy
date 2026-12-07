// Builds DecentCanopy's pin manifest: every CID that holds Canopy, creator, Supporter DNFT, Market and project data.
// Canopy pinner nodes are probed against random entries. CIDs that another branch's live pinner program already
// rewards (DecentBusking's music and DBusk DNFTs) stay with that program, so no CID is paid for twice; the
// `branches` summary still maps every branch so the Canopy can show the whole ecosystem.
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

export const SCHEMA = 'decentcanopy/pin-manifest/v1';
export const BRANCHES_SCHEMA = 'decentcanopy/pinning-branches/v1';
export const COLLECTION = '0xe63EC9f8228720bAAC2fD528C0A6d06B3Dc5439B';
export const MAX_ENTRIES = 50000;
const GATEWAYS = ['https://gateway.pinata.cloud/ipfs/', 'https://ipfs.io/ipfs/', 'https://dweb.link/ipfs/'];
const RPCS = ['https://mainnet.base.org', 'https://base-rpc.publicnode.com'];
const NFT_ABI = ['function nextTokenId() view returns (uint256)', 'function uri(uint256) view returns (string)',
  'function kindOf(uint256) view returns (uint8)'];
const ROOT = new URL('../', import.meta.url);
const OUTPUT = 'data/canopy-pin-manifest.json';
const BRANCHES = 'data/pinning-branches.json';

const CID = '(Qm[1-9A-HJ-NP-Za-km-z]{44}|baf[a-z2-7]{50,100})';
const CID_FORMS = [new RegExp(`^${CID}$`), new RegExp(`^ipfs://(?:ipfs/)?${CID}(?:[/?#]|$)`),
  new RegExp(`^https://[^/]+/ipfs/${CID}(?:[/?#]|$)`), new RegExp(`^https://${CID}\\.ipfs\\.[^/]+(?:[/?#]|$)`)];

export function cidOf(value) {
  if (typeof value !== 'string' || value.length > 4096) return '';
  for (const form of CID_FORMS) {
    const match = value.trim().match(form);
    if (match) return match[1];
  }
  return '';
}

// Yields IPFS references with the key that named them; foreign URLs that merely contain a CID are ignored.
export function* cidsIn(value, key = '', depth = 0) {
  if (depth > 12) return;
  if (typeof value === 'string') {
    const cid = cidOf(value);
    if (cid) yield { cid, key };
  } else if (Array.isArray(value)) {
    for (const item of value) yield* cidsIn(item, key, depth + 1);
  } else if (value && typeof value === 'object') {
    for (const [name, item] of Object.entries(value)) yield* cidsIn(item, name, depth + 1);
  }
}

const repoOf = value => {
  const match = String(value || '').match(/^(?:https:\/\/github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i);
  return match ? `${match[1]}/${match[2]}`.toLowerCase() : '';
};
const appOf = repo => { const name = repo.split('/')[1] || ''; return name.endsWith('.github.io') ? 'decentagency' : name; };
const assetKind = key => /avatar/i.test(key) ? 'ens-avatar' : /banner|header/i.test(key) ? 'ens-banner'
  : /archive|artifact|code/i.test(key) ? 'code-archive' : /site/i.test(key) ? 'project-site'
    : /audio|song|track|animation/i.test(key) ? 'dnft-media' : 'dnft-image';

function collector() {
  const entries = new Map();
  const add = (cid, { kind, title, app, project, source }) => {
    if (!cid) return;
    const entry = entries.get(cid) || { cid, kinds: [], titles: [], apps: [], projects: [], sources: [] };
    for (const [field, value, limit] of [['kinds', kind, 12], ['titles', String(title || '').trim().slice(0, 120), 5],
      ['apps', app, 12], ['projects', project, 24], ['sources', source, 6]]) {
      if (value && !entry[field].includes(value) && entry[field].length < limit) entry[field].push(value);
    }
    entries.set(cid, entry);
  };
  return { add, entries: () => [...entries.values()].map(entry => ({ ...entry,
    kinds: entry.kinds.sort(), apps: entry.apps.sort(), projects: entry.projects.sort(), sources: entry.sources.sort() }))
    .sort((a, b) => a.cid.localeCompare(b.cid)) };
}

export function canopyEntries(files, add) {
  const source = 'decentcanopy';
  const canopy = { app: 'decentcanopy', project: 'thejollylama/decentcanopy', source };
  add(cidOf(files.site?.cid), { ...canopy, kind: 'site', title: 'DecentCanopy site' });
  add(cidOf(files.backup?.cid), { ...canopy, kind: 'canopy-database', title: 'DecentCanopy data backup' });
  for (const pin of files.agencyPins?.pins || []) {
    if (pin?.status !== 'pinned') continue;
    const project = repoOf(pin.source?.repo);
    add(cidOf(pin.cid), { kind: 'agency-site', title: pin.label, app: appOf(project), project, source });
  }
  for (const deployment of files.ensDeployments?.deployments || []) {
    const project = repoOf(deployment.repo), base = { title: deployment.name, app: appOf(project), project, source };
    add(cidOf(deployment.siteCid), { ...base, kind: 'project-site' });
    for (const { cid, key } of cidsIn(deployment.records || {})) add(cid, { ...base, kind: assetKind(key) });
  }
  for (const [name, profile] of Object.entries(files.ensPublication?.profiles || {})) {
    const records = profile.records, project = repoOf(records['com.github']);
    const base = { title: name, app: appOf(project) || 'decentagency', project, source };
    add(cidOf(records.contenthash), { ...base, kind: 'project-site' });
    for (const key of ['avatar', 'header']) add(cidOf(records[key]), { ...base, kind: assetKind(key) });
  }
  for (const entry of files.creators?.creators || []) {
    const record = entry.record || {}, base = { ...canopy, project: '', title: record.name };
    add(cidOf(entry.cid), { ...base, kind: 'creator-profile' });
    add(cidOf(record.previousCid), { ...base, kind: 'creator-profile' });
    for (const project of record.projects || []) {
      const repo = repoOf(project.repo || project.github || project.website);
      for (const { cid } of cidsIn(project)) add(cid, { ...base, kind: 'project-media', title: project.name || record.name, project: repo });
    }
    const { projects, previousCid, ...profile } = record;
    for (const { cid } of cidsIn(profile)) add(cid, { ...base, kind: 'creator-media' });
  }
  for (const publication of files.creators?.publications || []) add(cidOf(publication.cid), { ...canopy, project: '', kind: 'creator-profile' });
  for (const token of files.supporterDnfts?.tokens || []) {
    if (token.chainId !== 8453) continue;
    for (const project of token.projects?.length ? token.projects.map(item => repoOf(item.repo)) : ['']) {
      const base = { title: token.name, app: 'decentmarket', project, source };
      add(cidOf(token.metadataUri), { ...base, kind: 'dnft-metadata' });
      add(cidOf(token.image), { ...base, kind: 'dnft-image' });
      for (const { cid, key } of cidsIn(token.properties || {})) add(cid, { ...base, kind: assetKind(key) });
    }
  }
  for (const repository of files.repositoryActivity?.repositories || []) {
    const supporter = repository.release?.supporter;
    if (supporter?.chainId !== 8453) continue;
    const project = repoOf(repository.repo);
    add(cidOf(supporter.metadataURI), { kind: 'dnft-metadata', title: `${repository.repo} ${repository.release.tag} Supporter`,
      app: 'decentmarket', project, source });
  }
}

export function registryEntries(registry, add) {
  for (const token of registry?.tokens || []) {
    const base = { title: token.name || `DNFT #${token.tokenId}`, app: 'decentmarket', project: token.project || '', source: 'dnft-registry' };
    add(token.metadataCid, { ...base, kind: 'dnft-metadata' });
    for (const { cid, key } of token.cids || []) add(cid, { ...base, kind: token.kind === 1 ? 'achievement' : assetKind(key) });
  }
}

export function validateManifest(manifest) {
  if (manifest?.schema !== SCHEMA || manifest.schemaVersion !== 1 || manifest.chainId !== 8453 ||
      !Array.isArray(manifest.entries) || !manifest.entries.length || manifest.entries.length > MAX_ENTRIES ||
      manifest.entryCount !== manifest.entries.length) throw new Error('Canopy pin manifest is invalid');
  const seen = new Set();
  for (const entry of manifest.entries) {
    if (cidOf(entry?.cid) !== entry.cid || seen.has(entry.cid) || !Array.isArray(entry.kinds) || !entry.kinds.length ||
        !Array.isArray(entry.apps) || !Array.isArray(entry.sources) || !entry.sources.length) throw new Error(`Invalid manifest entry ${entry?.cid}`);
    seen.add(entry.cid);
  }
  return manifest;
}

const SLUG = /^[a-z0-9][a-z0-9-]{1,40}$/;
const HTTPS = value => { try { return new URL(value).protocol === 'https:'; } catch { return false; } };
export function validateBranches(registry) {
  const branches = registry?.schema === BRANCHES_SCHEMA && Array.isArray(registry.branches) ? registry.branches : null;
  if (!branches?.length || branches.length > 40 || branches.filter(branch => branch?.id === 'decentcanopy').length !== 1) {
    throw new Error('Pinning branch registry is invalid');
  }
  const seen = new Set();
  for (const branch of branches) {
    if (!SLUG.test(branch.id || '') || seen.has(branch.id) || typeof branch.label !== 'string' || !branch.label ||
        typeof branch.icon !== 'string' || !branch.icon || !HTTPS(branch.url) || !['agency', 'ally'].includes(branch.affiliation) ||
        !['live', 'planned', 'none'].includes(branch.program) ||
        ['manifestUrl', 'stateUrl', 'joinUrl'].some(key => branch[key] !== undefined && !HTTPS(branch[key]))) {
      throw new Error(`Invalid pinning branch ${branch?.id}`);
    }
    seen.add(branch.id);
  }
  return branches;
}

const tally = (list, field) => {
  const counts = {};
  for (const entry of list) for (const value of entry[field] || []) counts[value] = (counts[value] || 0) + 1;
  return counts;
};

// `programs` maps a branch id to the CIDs its own live pinner program rewards.
export function buildManifest({ files, registry, branches, programs = {}, sources, generatedAt = new Date().toISOString() }) {
  const { add, entries } = collector();
  canopyEntries(files, add);
  registryEntries(registry, add);
  const all = entries(), heldBy = new Map();
  for (const [id, program] of Object.entries(programs)) {
    if (id === 'decentcanopy') continue;
    for (const entry of program?.entries || []) {
      const cid = cidOf(entry?.cid);
      if (cid && !heldBy.has(cid)) heldBy.set(cid, id);
    }
  }
  const list = all.filter(entry => !heldBy.has(entry.cid));
  const apps = tally(list, 'apps');
  const summary = validateBranches(branches).map(branch => {
    const { manifestUrl, ...rest } = branch;
    if (branch.id === 'decentcanopy') return { ...rest, entryCount: list.length, apps };
    const program = programs[branch.id];
    if (!program) return { ...rest, entryCount: 0 };
    const shared = all.filter(entry => heldBy.get(entry.cid) === branch.id);
    return { ...rest, entryCount: program.entryCount ?? program.entries.length, kinds: program.kinds || tally(program.entries, 'kinds'),
      sharedApps: tally(shared, 'apps'), sharedCids: shared.map(entry => entry.cid) };
  });
  return validateManifest({ schema: SCHEMA, schemaVersion: 1, chainId: 8453, generatedAt, entryCount: list.length,
    sources, apps, branches: summary, registry, entries: list });
}

async function fetchJson(url, fetchImpl, limit = 2_000_000) {
  const response = await fetchImpl(url, { redirect: 'follow', signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const text = await response.text();
  if (text.length > limit) throw new Error('response exceeds its size limit');
  return JSON.parse(text);
}

// Canopy's Supporter DNFT snapshot already holds these tokens' metadata, so they need no gateway read.
export function supporterSeeds(snapshot) {
  return (snapshot?.tokens || []).filter(token => token.chainId === 8453 && token.contract === COLLECTION.toLowerCase())
    .map(token => ({ metadataCid: cidOf(token.metadataUri), name: String(token.name || '').slice(0, 120),
      project: repoOf(token.projects?.[0]?.repo), status: 'resolved',
      cids: [...cidsIn({ image: token.image, properties: token.properties || {} })].slice(0, 32) }))
    .filter(token => token.metadataCid);
}

// Metadata CIDs are immutable, so resolved tokens are reused from the previous manifest instead of refetched.
export async function scanRegistry({ call, fetchImpl = fetch, previous, seeds = [], concurrency = 4 }) {
  const known = new Map([...seeds, ...(previous?.tokens || [])].filter(token => token.status === 'resolved')
    .map(token => [token.metadataCid, token]));
  const count = Number(await call('nextTokenId'));
  if (!Number.isSafeInteger(count) || count < 0 || count > 10000) throw new Error('DNFT registry size is out of range');
  const tokens = new Array(count);
  let next = 0;
  const worker = async () => {
    while (next < count) {
      const tokenId = next++;
      tokens[tokenId] = await readToken(tokenId);
    }
  };
  async function readToken(tokenId) {
    const [uri, kind] = await Promise.all([call('uri', tokenId), call('kindOf', tokenId)]);
    const metadataCid = cidOf(uri), cached = known.get(metadataCid);
    if (!metadataCid) return { tokenId: String(tokenId), kind: Number(kind), metadataCid: '', cids: [], status: 'not-ipfs' };
    if (cached) return { ...cached, tokenId: String(tokenId), kind: Number(kind) };
    let metadata = null;
    for (const gateway of GATEWAYS) {
      try { metadata = await fetchJson(`${gateway}${uri.replace(/^ipfs:\/\/(ipfs\/)?/, '')}`, fetchImpl); break; }
      catch { /* try the next public gateway */ }
    }
    const repo = repoOf(metadata?.properties?.repo || metadata?.properties?.product?.repo_url);
    return { tokenId: String(tokenId), kind: Number(kind), metadataCid,
      name: typeof metadata?.name === 'string' ? metadata.name.slice(0, 120) : '', project: repo,
      cids: metadata ? [...cidsIn(metadata)].filter(item => item.cid !== metadataCid).slice(0, 32) : [],
      status: metadata ? 'resolved' : 'unresolved' };
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, count) }, worker));
  return { chainId: 8453, contract: COLLECTION.toLowerCase(), tokens };
}

// Keeps the last known split so an outage never moves another program's CIDs (and their rewards) into the Canopy.
// Manifests built before the split listed that program's CIDs as entries from its source.
export function lastKnownProgram(previous, id) {
  const last = previous?.branches?.find(item => item.id === id);
  const entries = last ? (last.sharedCids || []).map(cid => ({ cid }))
    : (previous?.entries || []).filter(entry => entry.sources?.includes(id)).map(entry => ({ cid: entry.cid, kinds: entry.kinds }));
  return { entries, entryCount: last?.entryCount ?? entries.length, kinds: last?.kinds };
}

const read = async name => JSON.parse(await fs.readFile(new URL(name, ROOT), 'utf8'));
const optional = async name => { try { return await read(name); } catch { return null; } };
const comparable = manifest => JSON.stringify({ ...manifest, generatedAt: null,
  sources: Object.fromEntries(Object.entries(manifest.sources || {}).map(([key, value]) => [key, { ...value, attemptedAt: null }])) });

export async function main({ fetchImpl = fetch } = {}) {
  let previous = null;
  try { previous = validateManifest(await read(OUTPUT)); } catch { /* first build or unreadable snapshot */ }
  const [site, backup, agencyPins, ensDeployments, creators, supporterDnfts, repositoryActivity, ensPublication] = await Promise.all([
    'ipfs-site.json', 'data/ipfs-backup.json', 'data/agency-pins.json', 'data/ens-project-deployments.json',
    'data/decent-creators.json', 'data/supporter-dnfts.json', 'data/repository-activity.json', 'data/ens-publication.json'].map(optional));
  const branchRegistry = await read(BRANCHES), branches = validateBranches(branchRegistry);
  const attemptedAt = new Date().toISOString(), sources = {}, programs = {};
  for (const branch of branches.filter(item => item.id !== 'decentcanopy' && item.program === 'live' && item.manifestUrl)) {
    try {
      const value = await fetchJson(branch.manifestUrl, fetchImpl, 10_000_000);
      if (value?.schemaVersion !== 1 || value.chainId !== 8453 || !Array.isArray(value.entries)) throw new Error('unexpected manifest shape');
      programs[branch.id] = { entries: value.entries.filter(entry => cidOf(entry?.cid)) };
      sources[branch.id] = { status: 'ok', attemptedAt, entries: programs[branch.id].entries.length };
    } catch (error) {
      programs[branch.id] = lastKnownProgram(previous, branch.id);
      sources[branch.id] = { status: 'stale', attemptedAt, entries: programs[branch.id].entryCount, error: error.message.slice(0, 200) };
    }
  }
  let registry;
  try {
    const require = createRequire(new URL('../relay/package.json', import.meta.url));
    const { Contract, JsonRpcProvider } = require('ethers');
    const providers = RPCS.map(url => new JsonRpcProvider(url, 8453, { staticNetwork: true, batchMaxCount: 1 }));
    try {
      const call = async (method, ...args) => {
        let failure;
        for (const provider of providers) {
          try { return await new Contract(COLLECTION, NFT_ABI, provider)[method](...args); }
          catch (error) { failure = error; }
        }
        throw failure;
      };
      registry = await scanRegistry({ call, fetchImpl, previous: previous?.registry, seeds: supporterSeeds(supporterDnfts) });
      const unresolved = registry.tokens.filter(token => token.status === 'unresolved').length;
      sources['dnft-registry'] = { status: unresolved ? 'partial' : 'ok', attemptedAt, tokens: registry.tokens.length, unresolved };
    } finally { providers.forEach(provider => provider.destroy()); }
  } catch (error) {
    registry = previous?.registry || { chainId: 8453, contract: COLLECTION.toLowerCase(), tokens: [] };
    sources['dnft-registry'] = { status: 'stale', attemptedAt, tokens: registry.tokens.length, error: error.message.slice(0, 200) };
  }
  sources.decentcanopy = { status: 'ok', attemptedAt };
  const manifest = buildManifest({ files: { site, backup, agencyPins, ensDeployments, creators, supporterDnfts, repositoryActivity, ensPublication },
    registry, branches: branchRegistry, programs, sources });
  if (previous && comparable(previous) === comparable(manifest)) {
    console.log(`Canopy pin manifest unchanged (${manifest.entryCount} entries)`);
    return previous;
  }
  await fs.writeFile(new URL(OUTPUT, ROOT), JSON.stringify(manifest, null, 2) + '\n');
  console.log(`Canopy pin manifest: ${manifest.entryCount} entries`, manifest.apps,
    Object.fromEntries(manifest.branches.map(branch => [branch.id, branch.entryCount])));
  return manifest;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
