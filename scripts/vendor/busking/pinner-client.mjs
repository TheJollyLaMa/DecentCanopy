// Adapted from TheJollyLaMa/DecentBusking js/pinner-rewards.mjs at commit b8d7304 (Apache-2.0; see NOTICE).
// Browser helpers for a community IPFS node: pin a manifest, enroll with a signed command and pin the
// ownership marker the shared verifier probes. Weekly-receipt and payroll helpers are intentionally omitted.

export const COMMUNITY_CAR_GATEWAY = 'https://gateway.pinata.cloud';
export const MAX_MANIFEST_ENTRIES = 1000;
const CID = value => /^b[a-z2-7]{20,}$/i.test(value) || /^Qm[1-9A-HJ-NP-Za-km-z]{44}$/.test(value);

export async function pinCommunityManifest({ manifest, provider, pinataJwt = '', ipfsApiUrl = 'http://127.0.0.1:5001',
  carGatewayUrl = COMMUNITY_CAR_GATEWAY, carTimeoutMs = 30 * 60000, fetchImpl = fetch, onProgress = () => {},
  pinName = 'DecentCanopy community pin' }) {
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
        const query = new URLSearchParams({ arg: cid, recursive: 'true' });
        try {
          const response = await fetchImpl(`${base}/api/v0/pin/add?${query}`, {
            method: 'POST', signal: AbortSignal.timeout(30000),
          });
          if (!response.ok) throw new Error(`IPFS Desktop returned ${response.status}`);
        } catch (pinError) {
          if (!carGatewayUrl) throw pinError;
          // New uploads are often not advertised to the DHT yet; a CAR import still hash-verifies every block.
          try { await importVerifiedCar({ cid, base, carGatewayUrl, carTimeoutMs, fetchImpl }); }
          catch (carError) { throw new Error(`${pinError.message}; verified gateway copy failed: ${carError.message}`); }
        }
        const verify = await fetchImpl(`${base}/api/v0/pin/ls?${new URLSearchParams({ arg: cid, type: 'recursive' })}`, {
          method: 'POST', signal: AbortSignal.timeout(15000),
        });
        if (!verify.ok) throw new Error(`IPFS Desktop pin verification returned ${verify.status}`);
        const pins = (await verify.json()).Keys || {};
        if (!Object.keys(pins).some(value => value.toLowerCase() === cid.toLowerCase() && pins[value].Type === 'recursive')) {
          throw new Error('IPFS Desktop did not confirm a recursive pin');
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

async function importVerifiedCar({ cid, base, carGatewayUrl, carTimeoutMs, fetchImpl }) {
  const gateway = new URL(carGatewayUrl);
  if (gateway.protocol !== 'https:' || gateway.username || gateway.password) throw new Error('CAR gateway must use HTTPS');
  const signal = AbortSignal.timeout(carTimeoutMs);
  const car = await fetchImpl(`${gateway.origin}/ipfs/${cid}?format=car&dag-scope=all`, {
    headers: { accept: 'application/vnd.ipld.car' }, redirect: 'error', signal,
  });
  if (!car.ok || !car.body) throw new Error(`gateway returned ${car.status}`);
  if (!(car.headers.get('content-type') || '').startsWith('application/vnd.ipld.car')) throw new Error('gateway did not return a CAR');
  // Browsers cannot stream request bodies to loopback HTTP/1.1; large Blobs are disk-backed.
  const form = new FormData();
  form.append('file', await car.blob(), `${cid}.car`);
  const response = await fetchImpl(`${base}/api/v0/dag/import?pin-roots=true`, { method: 'POST', signal, body: form });
  if (!response.ok) throw new Error(`IPFS Desktop import returned ${response.status}`);
  const roots = (await response.text()).trim().split('\n').filter(Boolean).map(line => JSON.parse(line).Root).filter(Boolean);
  if (roots.length !== 1 || roots[0].Cid?.['/']?.toLowerCase() !== cid.toLowerCase()) throw new Error('gateway CAR root does not match');
  if (roots[0].PinErrorMsg) throw new Error(roots[0].PinErrorMsg);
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
