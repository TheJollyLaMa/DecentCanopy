// Adapted from TheJollyLaMa/DecentBusking js/pinner-rewards.mjs at commit b8d7304 (Apache-2.0; see NOTICE).
// Browser helpers for a community IPFS node: pin a manifest, enroll with a signed command and pin the
// ownership marker the shared verifier probes. Weekly-receipt and payroll helpers are intentionally omitted.

export const COMMUNITY_CAR_GATEWAY = 'https://gateway.pinata.cloud';
export const MAX_MANIFEST_ENTRIES = 1000;
const CID = value => /^b[a-z2-7]{20,}$/i.test(value) || /^Qm[1-9A-HJ-NP-Za-km-z]{44}$/.test(value);

// Canopy adaptation: `carGatewayUrl` may list gateways tried in order, `carConnectMs` drops a gateway that does not
// answer, and `gatewayAfterMs` races the gateway copy against a still-searching pin/add, so CIDs nobody advertises on
// the DHT no longer hold a lane for the whole pin timeout. `blockGatewayUrl` lists trustless gateways for single blocks:
// a new build of a site or database shares almost every block with the version the node already holds, so only the
// missing blocks are fetched and hash-checked instead of the whole DAG. The defaults keep Busking's behaviour:
// whole-DAG CARs only, and only after pin/add fails.
export async function pinCommunityManifest({ manifest, provider, pinataJwt = '', ipfsApiUrl = 'http://127.0.0.1:5001',
  carGatewayUrl = COMMUNITY_CAR_GATEWAY, blockGatewayUrl = [], carTimeoutMs = 30 * 60000, carConnectMs = 20000, pinTimeoutMs = 30000,
  gatewayAfterMs = Infinity, fetchImpl = fetch, onProgress = () => {}, pinName = 'DecentCanopy community pin' }) {
  const gateways = (Array.isArray(carGatewayUrl) ? carGatewayUrl : [carGatewayUrl]).filter(Boolean);
  const blockGateways = (Array.isArray(blockGatewayUrl) ? blockGatewayUrl : [blockGatewayUrl]).filter(Boolean).map(value => {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Block gateway must use HTTPS');
    return url.origin;
  });
  if (!manifest || manifest.schemaVersion !== 1 || !Array.isArray(manifest.entries) || manifest.entries.length > MAX_MANIFEST_ENTRIES) {
    throw new Error('Invalid community pin manifest');
  }
  if (!['local', 'pinata'].includes(provider)) throw new Error('Choose IPFS Desktop or your own Pinata account');
  if (provider === 'pinata' && !pinataJwt.trim()) throw new Error('Enter your Pinata API key for this session');
  const successes = [];
  const failures = [];
  for (let index = 0; index < manifest.entries.length; index++) {
    const cid = manifest.entries[index].cid;
    if (!CID(cid)) {
      failures.push({ cid: String(cid), error: 'Invalid CID' });
      onProgress({ completed: index + 1, total: manifest.entries.length, cid });
      continue;
    }
    try {
      if (provider === 'local') {
        const base = localIpfsBase(ipfsApiUrl);
        await pinLocally({ cid, base, gateways, blockGateways, pinTimeoutMs, gatewayAfterMs, carTimeoutMs, carConnectMs, fetchImpl });
        // A busy node can miss a pin while the losing race path is cancelled; the blocks are local, so a re-pin is instant.
        if (!await confirmRecursivePin({ cid, base, fetchImpl })) {
          const again = await fetchImpl(`${base}/api/v0/pin/add?${new URLSearchParams({ arg: cid, recursive: 'true' })}`, {
            method: 'POST', signal: AbortSignal.timeout(30000),
          });
          if (!again.ok || !await confirmRecursivePin({ cid, base, fetchImpl })) {
            throw new Error('IPFS Desktop did not confirm a recursive pin');
          }
        }
      } else {
        const response = await fetchImpl('https://api.pinata.cloud/pinning/pinByHash', {
          method: 'POST', headers: { authorization: `Bearer ${pinataJwt}`, 'content-type': 'application/json' },
          body: JSON.stringify({ hashToPin: cid, pinataMetadata: { name: `${pinName} ${cid}` } }),
          redirect: 'error', signal: AbortSignal.timeout(30000),
        });
        if (!response.ok) throw new Error(`Pinata returned ${response.status}`);
      }
      successes.push(cid);
    } catch (error) { failures.push({ cid, error: error.message }); }
    onProgress({ completed: index + 1, total: manifest.entries.length, cid });
  }
  return { provider, successes, failures };
}

// pin/add searches the DHT and bitswap; the first of it and the verified gateway copy to finish wins and stops the other.
async function pinLocally({ cid, base, gateways, blockGateways = [], pinTimeoutMs, gatewayAfterMs, carTimeoutMs, carConnectMs, fetchImpl }) {
  const stop = new AbortController();
  let timer, wake;
  const network = fetchImpl(`${base}/api/v0/pin/add?${new URLSearchParams({ arg: cid, recursive: 'true' })}`, {
    method: 'POST', signal: AbortSignal.any([AbortSignal.timeout(pinTimeoutMs), stop.signal]),
  }).then(response => { if (!response.ok) throw new Error(`IPFS Desktop returned ${response.status}`); });
  if (!gateways.length && !blockGateways.length) return network;
  const headStart = new Promise(resolve => {
    wake = resolve;
    if (Number.isFinite(gatewayAfterMs)) timer = setTimeout(resolve, Math.max(0, gatewayAfterMs));
  });
  network.catch(() => wake());
  // New uploads are often not advertised to the DHT yet; a CAR import still hash-verifies every block.
  const wholeDag = () => headStart.then(async () => {
    const errors = [];
    for (const gateway of gateways) {
      if (stop.signal.aborted) break;
      try { return await importVerifiedCar({ cid, base, carGatewayUrl: gateway, carTimeoutMs, carConnectMs, fetchImpl, stopSignal: stop.signal }); }
      catch (error) { errors.push(`${new URL(gateway).hostname} ${error.message}`); }
    }
    throw new Error(`verified gateway copy failed: ${errors.join(', ') || 'stopped'}`);
  });
  // A root the node lacks starts the block copy at once; a held root, a brand-new large DAG or any doubt uses the whole CAR.
  const copy = blockGateways.length
    ? copyMissingBlocks({ cid, base, blockGateways, fetchImpl, stopSignal: stop.signal })
      .catch(error => gateways.length ? wholeDag() : Promise.reject(error))
    : wholeDag();
  try { await Promise.any([network, copy]); }
  catch (error) { throw new Error(error.errors.map(reason => reason.message).join('; ')); }
  finally { clearTimeout(timer); stop.abort(); }
}

async function confirmRecursivePin({ cid, base, fetchImpl }) {
  const verify = await fetchImpl(`${base}/api/v0/pin/ls?${new URLSearchParams({ arg: cid, type: 'recursive' })}`, {
    method: 'POST', signal: AbortSignal.timeout(15000),
  });
  if (!verify.ok) return false;
  const pins = (await verify.json()).Keys || {};
  return Object.keys(pins).some(value => value.toLowerCase() === cid.toLowerCase() && pins[value].Type === 'recursive');
}

async function importVerifiedCar({ cid, base, carGatewayUrl, carTimeoutMs, carConnectMs = carTimeoutMs, fetchImpl, stopSignal }) {
  const gateway = new URL(carGatewayUrl);
  if (gateway.protocol !== 'https:' || gateway.username || gateway.password) throw new Error('CAR gateway must use HTTPS');
  const signal = stopSignal ? AbortSignal.any([AbortSignal.timeout(carTimeoutMs), stopSignal]) : AbortSignal.timeout(carTimeoutMs);
  const connect = new AbortController();
  const timer = setTimeout(() => connect.abort(new Error('gateway did not answer')), carConnectMs);
  const car = await fetchImpl(`${gateway.origin}/ipfs/${cid}?format=car&dag-scope=all`, {
    headers: { accept: 'application/vnd.ipld.car' }, redirect: 'error', signal: AbortSignal.any([signal, connect.signal]),
  }).finally(() => clearTimeout(timer));
  if (!car.ok || !car.body) throw new Error(`gateway returned ${car.status}`);
  if (!(car.headers.get('content-type') || '').startsWith('application/vnd.ipld.car')) throw new Error('gateway did not return a CAR');
  await importCar({ cid, base, car: await car.blob(), signal, fetchImpl });
}

// One dag/import pins the root under Kubo's GC lock, so blocks copied a moment earlier cannot be collected first.
async function importCar({ cid, base, car, signal, fetchImpl }) {
  // Browsers cannot stream request bodies to loopback HTTP/1.1; large Blobs are disk-backed.
  const form = new FormData();
  form.append('file', car, `${cid}.car`);
  const response = await fetchImpl(`${base}/api/v0/dag/import?pin-roots=true`, { method: 'POST', signal, body: form });
  if (!response.ok) throw new Error(`IPFS Desktop import returned ${response.status}`);
  const roots = (await response.text()).trim().split('\n').filter(Boolean).map(line => JSON.parse(line).Root).filter(Boolean);
  if (roots.length !== 1 || roots[0].Cid?.['/']?.toLowerCase() !== cid.toLowerCase()) throw new Error('gateway CAR root does not match');
  if (roots[0].PinErrorMsg) throw new Error(roots[0].PinErrorMsg);
}

// Block copy limits: past these a whole-DAG CAR streams faster than block-by-block requests.
const BLOCK_COPY = Object.freeze({ lanes: 4, checkLanes: 8, maxBlocks: 1024, maxBytes: 16 * 1024 * 1024,
  newDagBytes: 4 * 1024 * 1024, maxBlockBytes: 2 * 1024 * 1024, blockTimeoutMs: 20000, timeoutMs: 2 * 60000 });
const DAG_PB = 0x70, RAW = 0x55;
const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567';
const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

// Walks down from the root, fetching only blocks this node lacks and treating a held block as its whole subtree.
// Each block is SHA-256 checked here and again by Kubo's CAR import. Throws to fall back to the whole-DAG CAR.
async function copyMissingBlocks({ cid, base, blockGateways, fetchImpl, stopSignal }) {
  const given = /^Qm/.test(cid) ? fromBase58(cid) : fromBase32(cid.slice(1).toLowerCase());
  const root = given && cidLink(given);
  if (!root) throw new Error('only sha2-256 dag-pb and raw blocks are copied one by one');
  const quit = new AbortController();
  const signal = AbortSignal.any([stopSignal, quit.signal, AbortSignal.timeout(BLOCK_COPY.timeoutMs)]);
  const held = async link => {
    const response = await fetchImpl(`${base}/api/v0/block/stat?${new URLSearchParams({ arg: link.key, offline: 'true' })}`, {
      method: 'POST', signal,
    });
    const text = await response.text();
    if (response.ok) return true;
    if (response.status === 500 && /not found/i.test(text)) return false;
    throw new Error(`IPFS Desktop block check returned ${response.status}`);
  };
  const download = async link => {
    const errors = [];
    for (const gateway of blockGateways) {
      try {
        const response = await fetchImpl(`${gateway}/ipfs/${link.key}?format=raw`, { headers: { accept: 'application/vnd.ipld.raw' },
          redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(BLOCK_COPY.blockTimeoutMs)]) });
        if (!response.ok || !(response.headers.get('content-type') || '').startsWith('application/vnd.ipld.raw')) {
          await response.body?.cancel();
          throw new Error(response.ok ? 'did not return a raw block' : `returned ${response.status}`);
        }
        const data = new Uint8Array(await response.arrayBuffer());
        if (data.length > BLOCK_COPY.maxBlockBytes || !await sha256Matches(data, link.digest)) throw new Error('returned a block with the wrong hash');
        return data;
      } catch (error) {
        if (signal.aborted) throw error;
        errors.push(`${new URL(gateway).hostname} ${error.message}`);
      }
    }
    throw new Error(errors.join(', '));
  };
  try {
    if (await held(root)) throw new Error('root already held');
    const blocks = [], queued = new Set([root.key]);
    let bytes = 0;
    for (let layer = [root]; layer.length;) {
      const next = [];
      await mapLimit(layer, BLOCK_COPY.lanes, signal, async link => {
        const data = await download(link);
        blocks.push({ cid: link.bytes, data });
        bytes += data.length;
        if (blocks.length > BLOCK_COPY.maxBlocks || bytes > BLOCK_COPY.maxBytes) throw new Error('too many new blocks');
        if (link.codec !== DAG_PB) return;
        const links = dagPbLinks(data);
        const present = await mapLimit(links, BLOCK_COPY.checkLanes, signal, held);
        const missing = links.filter((child, index) => !present[index]);
        // Nothing below this node is held yet, so it is new content, not a new version of something pinned.
        if (missing.length === links.length && missing.reduce((sum, child) => sum + child.tsize, 0) > BLOCK_COPY.newDagBytes) {
          throw new Error('brand-new DAG');
        }
        for (const child of missing) if (!queued.has(child.key)) { queued.add(child.key); next.push(child); }
      });
      layer = next;
    }
    await importCar({ cid, base, car: carFile(given, blocks), signal, fetchImpl });
  } finally { quit.abort(); }
}

async function mapLimit(items, limit, signal, task) {
  const results = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      signal.throwIfAborted();
      const index = next++;
      results[index] = await task(items[index]);
    }
  }));
  return results;
}

async function sha256Matches(data, digest) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return hash.every((byte, index) => byte === digest[index]);
}

// CIDv0 is a bare sha2-256 multihash; CIDv1 here is version 1, a one-byte codec and the same multihash.
function cidLink(bytes, tsize = 0) {
  let codec, digest;
  if (bytes.length === 34 && bytes[0] === 0x12 && bytes[1] === 0x20) [codec, digest] = [DAG_PB, bytes.subarray(2)];
  else if (bytes.length === 36 && bytes[0] === 1 && [DAG_PB, RAW].includes(bytes[1]) && bytes[2] === 0x12 && bytes[3] === 0x20) {
    [codec, digest] = [bytes[1], bytes.subarray(4)];
  } else return null;
  const v1 = Uint8Array.of(1, codec, 0x12, 0x20, ...digest);
  return { key: `b${base32(v1)}`, bytes: v1, codec, digest, tsize };
}

// dag-pb: PBNode field 2 is a PBLink (1 Hash, 2 Name, 3 Tsize) and field 1 is Data; anything else is rejected.
function dagPbLinks(block) {
  const links = [];
  for (let at = 0; at < block.length;) {
    const [key, start] = varint(block, at);
    const [length, body] = varint(block, start);
    if ((key !== 0x0a && key !== 0x12) || body + length > block.length) throw new Error('not a dag-pb block');
    if (key === 0x12) links.push(pbLink(block.subarray(body, body + length)));
    at = body + length;
  }
  return links;
}

function pbLink(bytes) {
  let hash, tsize = 0;
  for (let at = 0; at < bytes.length;) {
    let key, value;
    [key, at] = varint(bytes, at);
    if (key === 0x18) { [tsize, at] = varint(bytes, at); continue; }
    if (key !== 0x0a && key !== 0x12) throw new Error('not a dag-pb link');
    [value, at] = varint(bytes, at);
    if (at + value > bytes.length) throw new Error('not a dag-pb link');
    if (key === 0x0a) hash = bytes.subarray(at, at + value);
    at += value;
  }
  const link = hash && cidLink(hash, tsize);
  if (!link) throw new Error('only sha2-256 dag-pb and raw links are copied one by one');
  return link;
}

function varint(bytes, at) {
  let value = 0;
  for (let shift = 0; shift < 63; shift += 7) {
    if (at >= bytes.length) break;
    const byte = bytes[at++];
    value += (byte & 127) * 2 ** shift;
    if (byte < 128) return [value, at];
  }
  throw new Error('bad varint');
}

function varintBytes(value) {
  const out = [];
  for (; value >= 128; value = Math.floor(value / 128)) out.push((value % 128) | 128);
  out.push(value);
  return Uint8Array.from(out);
}

// CARv1: a dag-cbor header {roots: [root], version: 1}, then varint-framed CID + block sections.
function carFile(root, blocks) {
  const ascii = text => [...text].map(character => character.charCodeAt(0));
  const header = Uint8Array.of(0xa2, 0x65, ...ascii('roots'), 0x81, 0xd8, 0x2a, 0x58, root.length + 1, 0, ...root,
    0x67, ...ascii('version'), 1);
  return new Blob([varintBytes(header.length), header, ...blocks.flatMap(({ cid, data }) => [varintBytes(cid.length + data.length), cid, data])],
    { type: 'application/vnd.ipld.car' });
}

function base32(bytes) {
  let out = '', bits = 0, value = 0;
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) { bits -= 5; out += BASE32[(value >>> bits) & 31]; }
    value &= (1 << bits) - 1;
  }
  return bits ? out + BASE32[(value << (5 - bits)) & 31] : out;
}

function fromBase32(text) {
  const bytes = [];
  let bits = 0, value = 0;
  for (const character of text) {
    const digit = BASE32.indexOf(character);
    if (digit < 0) return null;
    value = (value << 5) | digit;
    bits += 5;
    if (bits >= 8) { bits -= 8; bytes.push((value >>> bits) & 255); value &= (1 << bits) - 1; }
  }
  return Uint8Array.from(bytes);
}

function fromBase58(text) {
  let value = 0n;
  for (const character of text) {
    const digit = BASE58.indexOf(character);
    if (digit < 0) return null;
    value = value * 58n + BigInt(digit);
  }
  const bytes = [];
  for (; value > 0n; value >>= 8n) bytes.unshift(Number(value & 255n));
  for (const character of text) { if (character !== '1') break; bytes.unshift(0); }
  return Uint8Array.from(bytes);
}

export function localIpfsBase(value) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    url.username || url.password) throw new Error('Local IPFS must be loopback');
  return url.toString().replace(/\/$/, '');
}

export async function readLocalPinnerIdentity({ ipfsApiUrl = 'http://127.0.0.1:5001', fetchImpl = fetch } = {}) {
  const response = await fetchImpl(`${localIpfsBase(ipfsApiUrl)}/api/v0/id`, {
    method: 'POST', signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`IPFS Desktop identity unavailable (${response.status})`);
  const { ID, Addresses = [] } = await response.json();
  if (typeof ID !== 'string' || ID.length < 40 || ID.length > 128) throw new Error('Invalid IPFS Desktop peer identity');
  if (!Array.isArray(Addresses) || Addresses.length > 100 || Addresses.some(address => typeof address !== 'string' || address.length > 1024)) {
    throw new Error('Invalid IPFS Desktop peer addresses');
  }
  return { peerId: ID, peerAddresses: Addresses };
}

export async function diagnosePinnerNode({ ipfsApiUrl = 'http://127.0.0.1:5001', fetchImpl = fetch } = {}) {
  const response = await fetchImpl(`${localIpfsBase(ipfsApiUrl)}/api/v0/swarm/addrs/autonat`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`IPFS reachability check failed (${response.status})`);
  const value = await response.json();
  if (!['Public', 'Private', 'Unknown'].includes(value.reachability)) throw new Error('IPFS returned an unknown reachability response');
  return value.reachability;
}

export async function inspectLocalPinnerSetup({ peerId, ownershipCid, ipfsApiUrl = 'http://127.0.0.1:5001', fetchImpl = fetch }) {
  if (!/^[A-Za-z0-9]{20,128}$/.test(ownershipCid || '')) throw new Error('Invalid registered ownership marker');
  const { peerId: localPeer } = await readLocalPinnerIdentity({ ipfsApiUrl, fetchImpl });
  if (localPeer !== peerId) throw new Error('IPFS Desktop is running a different peer than your registered node. Switch to the registered node or deliberately enroll the replacement.');
  const response = await fetchImpl(`${localIpfsBase(ipfsApiUrl)}/api/v0/pin/ls?${new URLSearchParams({ arg: ownershipCid })}`, {
    method: 'POST', signal: AbortSignal.timeout(15000),
  });
  const value = await response.json();
  if (!response.ok) {
    if (response.status === 500 && value.Message?.includes('not pinned')) {
      return { peerMatches: true, markerPinned: false, reachability: await diagnosePinnerNode({ ipfsApiUrl, fetchImpl }) };
    }
    throw new Error(`Ownership marker inspection failed (${response.status})`);
  }
  const markerPinned = ['recursive', 'direct'].includes(value.Keys?.[ownershipCid]?.Type);
  return { peerMatches: true, markerPinned, reachability: await diagnosePinnerNode({ ipfsApiUrl, fetchImpl }) };
}

export async function pinPinnerOwnership({ ownership, ipfsApiUrl = 'http://127.0.0.1:5001', fetchImpl = fetch }) {
  if (!ownership || !/^[A-Za-z0-9]{20,128}$/.test(ownership.cid || '') ||
    typeof ownership.contentBase64 !== 'string' || ownership.contentBase64.length > 1024) throw new Error('Invalid pinner ownership marker');
  const bytes = Uint8Array.from(atob(ownership.contentBase64), character => character.charCodeAt(0));
  const form = new FormData();
  // The file name is not part of the CID; only the raw-leaf bytes are.
  form.append('file', new Blob([bytes]), 'decentcanopy-pinner-ownership');
  const query = new URLSearchParams({ pin: 'true', 'cid-version': '1', 'raw-leaves': 'true', chunker: 'size-262144' });
  const response = await fetchImpl(`${localIpfsBase(ipfsApiUrl)}/api/v0/add?${query}`, {
    method: 'POST', body: form, signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`Ownership marker pin failed (${response.status})`);
  const value = JSON.parse((await response.text()).trim().split('\n').at(-1));
  if (value.Hash !== ownership.cid) throw new Error('IPFS Desktop returned a different ownership marker CID');
}

export const PINNER_POLICY = Object.freeze({ fundShareBps: 10000, minimumChecks: 20,
  minimumAvailabilityBps: 9000, staleAfterMs: 86400000 });

export const PINNER_APPS = Object.freeze({ decentbusking: 'DecentBusking', decentcanopy: 'DecentCanopy' });

export function buildPinnerCommandMessage({ action, address, wallet, peerId, peerAddresses, revision, nonce, issuedAt, origin },
  app = 'decentcanopy') {
  if (!PINNER_APPS[app]) throw new Error('Unknown pinner application');
  return `${PINNER_APPS[app]} pinner command v1\n${JSON.stringify({ action, address: String(address).toLowerCase(),
    wallet: String(wallet).toLowerCase(), peerId, revision, nonce, issuedAt, origin,
    ...(peerAddresses === undefined ? {} : { peerAddresses }) })}`;
}
