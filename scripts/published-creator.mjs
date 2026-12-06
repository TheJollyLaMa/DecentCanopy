const REPO = 'TheJollyLaMa/DecentCanopy';
const HEAD_URL = `https://api.github.com/repos/${REPO}/commits/main`;
const INDEX_PATH = 'data/decent-creators.json';
const MAX_RESPONSE_BYTES = 5_000_000;

async function publicJson(url, fetchImpl) {
  const response = await fetchImpl(url, {
    // GitHub rejects cross-origin preflights for a caller-set Cache-Control
    // header. Fetch's no-store bypasses the browser cache without that header.
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`Public Canopy source returned HTTP ${response.status}: ${url}`);
  const text = await response.text();
  if (new TextEncoder().encode(text).length > MAX_RESPONSE_BYTES) throw new Error(`Public Canopy response is too large: ${url}`);
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`Public Canopy source returned invalid JSON: ${url}`, { cause: error });
  }
}

export async function loadPublicIndex(fetchImpl = fetch) {
  const head = await publicJson(HEAD_URL, fetchImpl);
  if (!/^[0-9a-f]{40}$/.test(head.sha || '')) throw new Error('Public Canopy main revision was not available.');
  const revision = head.sha;
  const source = `https://github.com/${REPO}/blob/${revision}/${INDEX_PATH}`;
  const index = await publicJson(`https://raw.githubusercontent.com/${REPO}/${revision}/${INDEX_PATH}`, fetchImpl);
  if ((await publicJson(HEAD_URL, fetchImpl)).sha !== revision) {
    throw new Error('Canopy main source changed during verification. Run the check again.');
  }
  return { index, source, revision, observedAt: new Date().toISOString() };
}

export function creatorProjectId(wallet, projectKey, records = globalThis.DecentCreatorRecords) {
  if (!records || typeof records.projectId !== 'function') throw new Error('Canonical creator project identifier unavailable');
  return records.projectId(wallet, projectKey);
}

export async function loadPublishedCreator(wallet, { fetchImpl = fetch, records = globalThis.DecentCreatorRecords,
  verifyMessage = globalThis.ethers?.verifyMessage } = {}) {
  if (!/^0x[0-9a-f]{40}$/i.test(wallet || '') || /^0x0{40}$/i.test(wallet)) throw new Error('Choose a nonzero creator wallet');
  if (!records || typeof records.verifyPublicIndex !== 'function' || !verifyMessage) {
    throw new Error('Canonical creator signature verifier unavailable');
  }
  const snapshot = await loadPublicIndex(fetchImpl);
  const index = records.verifyPublicIndex(snapshot.index, verifyMessage);
  const entries = index.creators.filter(item => item.record.wallet === wallet.toLowerCase());
  if (entries.length !== 1) throw new Error('Exactly one current public creator profile is required; local or bundled display drafts are not evidence');
  return {
    record: entries[0].record,
    publicRecords: index.creators.map(e => e.record),
    sourceRevision: snapshot.revision,
    cid: entries[0].entry.cid,
    source: snapshot.source,
    observedAt: snapshot.observedAt,
  };
}
