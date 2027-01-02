// One resolver for Supporter token artwork and metadata, shared by the refresh job and every Canopy panel.
// IPFS art tries the visitor's IPFS Desktop gateway (only when Canopy pinning is on), then public gateways,
// then the metadata's own URL. It never borrows another project's logo: a neutral token placeholder shows
// and the art is retried later.
import { usesCanopyNode } from './canopy-local-node.mjs';

// Public path gateways Canopy already uses (pinners, uploads, pin manifest); all send images and CORS JSON.
// Filebase answers fastest; ipfs.io and dweb.link often rate-limit (HTTP 429), so they come last.
export const IPFS_GATEWAYS = Object.freeze(['https://ipfs.filebase.io/ipfs/', 'https://gateway.pinata.cloud/ipfs/',
  'https://dweb.link/ipfs/', 'https://ipfs.io/ipfs/']);
export const LOCAL_GATEWAY = 'http://127.0.0.1:8080/ipfs/';
export const TOKEN_PLACEHOLDER = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">'
  + '<circle cx="48" cy="48" r="42" fill="#12211d" stroke="#8ad3b1" stroke-width="4" stroke-dasharray="9 7"/>'
  + '<path d="M48 27l5 16 16 5-16 5-5 16-5-16-16-5 16-5z" fill="#8ad3b1" opacity=".75"/></svg>')}`;

const CID = /^(?:Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{20,120})$/;
const segments = rest => {
  const parts = rest.split('/').filter(Boolean).map(part => {
    let decoded;
    try { decoded = decodeURIComponent(part); } catch { return null; }
    return decoded === '.' || decoded === '..' || /[\\\u0000-\u001f]/.test(decoded) ? null : encodeURIComponent(decoded);
  });
  return parts.includes(null) ? null : parts;
};

// `cid[/path]` from ipfs://, a bare CID, or any path/subdomain gateway URL (including dedicated Pinata gateways).
export function ipfsPath(value) {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  let root, rest = '';
  if (text.startsWith('ipfs://')) {
    [root, ...rest] = text.slice(7).replace(/^ipfs\//, '').split(/[?#]/)[0].split('/');
    if (!/^[A-Za-z0-9_-]+$/.test(root || '')) return '';
    rest = rest.join('/');
  } else if (CID.test(text)) root = text;
  else {
    let url;
    try { url = new URL(text); } catch { return ''; }
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return '';
    const path = /^\/ipfs\/([^/]+)(\/.*)?$/.exec(url.pathname), sub = /^([a-z0-9]+)\.ipfs\.[a-z0-9.-]+$/i.exec(url.hostname);
    if (path) [, root, rest = ''] = path;
    else if (sub) { root = sub[1]; rest = url.pathname; }
    if (!CID.test(root || '')) return '';
  }
  const parts = segments(rest);
  return parts ? [root, ...parts].join('/') : '';
}

export function localGatewayEnabled(storage = globalThis.localStorage, wallet = globalThis.decentCanopyWallet?.address) {
  try { return typeof storage?.getItem === 'function' && usesCanopyNode(storage, wallet ? String(wallet).toLowerCase() : wallet); }
  catch { return false; }
}

const direct = value => {
  if (/^data:image\/|^blob:/i.test(value)) return true;
  let url;
  try { url = new URL(value); } catch { return !/^[a-z][a-z0-9+.-]*:|^\/\//i.test(value); }
  return !url.username && !url.password && (url.protocol === 'https:' || url.origin === globalThis.location?.origin);
};

// Ordered, de-duplicated image or metadata URLs for one or more candidate values.
export function artSources(values, { local = false } = {}) {
  const sources = [];
  for (let value of [values].flat()) {
    if (typeof value !== 'string' || !(value = value.trim())) continue;
    const images = globalThis.DecentCreatorImages;
    let mapped = value;
    try { mapped = images?.imageUrl?.(value) ?? value; } catch {}
    if (!mapped) continue; // A retired mark (e.g. the Artizen logo) is never shown.
    const path = ipfsPath(value), bundled = mapped !== value ? mapped : images?.BUNDLED?.[path];
    if (bundled && direct(bundled)) sources.push(bundled); // Canopy's own copy of a known CID.
    if (path) {
      if (local) sources.push(LOCAL_GATEWAY + path);
      sources.push(...IPFS_GATEWAYS.map(gateway => gateway + path));
      if (/^https:\/\//i.test(value) && direct(value)) sources.push(value); // e.g. the creator's own dedicated gateway
    } else if (direct(value)) sources.push(value);
  }
  return [...new Set(sources)];
}

const listen = (img, name, handler) => img.addEventListener ? img.addEventListener(name, handler) : (img[`on${name}`] = handler);

// Shows the first source that loads. When every source fails, shows the neutral token placeholder, asks `resolve`
// once for more candidates (e.g. on-chain metadata) and retries later while the image stays on the page.
export function showArt(img, values, { local = localGatewayEnabled(), placeholder = TOKEN_PLACEHOLDER, resolve = null,
  pendingAlt = '', retryMs = 45000, retries = 3, localTimeoutMs = 6000, timers = globalThis } = {}) {
  let candidates = [values].flat(), sources = [], index = 0, timer = 0, attempt = 0, asked = !resolve;
  const alt = img.alt;
  const showing = () => img.getAttribute?.('src') ?? img.src;
  const clear = () => { if (timer) timers.clearTimeout(timer); timer = 0; };
  const mark = pending => {
    img.classList?.toggle('is-art-placeholder', pending);
    if (pendingAlt) img.alt = pending ? pendingAlt : alt;
    if (img.dataset) { if (pending) img.dataset.artPending = '1'; else delete img.dataset.artPending; }
  };
  const start = () => { clear(); sources = artSources(candidates, { local }); index = 0; next(); };
  function next() {
    clear();
    if (index < sources.length) {
      const src = sources[index++];
      img.src = src;
      // IPFS Desktop may search the network for a block it lacks; public gateways take over after a short wait.
      if (src.startsWith(LOCAL_GATEWAY)) timer = timers.setTimeout(next, localTimeoutMs);
      return;
    }
    img.src = placeholder; mark(true);
    if (asked) return retry();
    asked = true;
    Promise.resolve().then(resolve).then(more => {
      more = [more].flat().filter(Boolean);
      if (more.length) { candidates = [...more, ...candidates]; start(); } else retry();
    }).catch(error => { console.warn('[Canopy token art] Could not read token metadata:', error?.message || error); retry(); });
  }
  function retry() {
    if (attempt < retries) timer = timers.setTimeout(() => { if (img.isConnected !== false) start(); }, retryMs * ++attempt);
  }
  listen(img, 'load', () => { if (showing() !== placeholder) { clear(); mark(false); } });
  listen(img, 'error', () => { if (showing() !== placeholder) next(); });
  start();
  return img;
}

const decodeData = uri => {
  const [header, body = ''] = uri.split(/,(.*)/s);
  if (body.length > 2_000_000) throw new Error('Metadata too large');
  return header.includes(';base64') ? new TextDecoder().decode(Uint8Array.from(atob(body), c => c.charCodeAt(0))) : decodeURIComponent(body);
};
const cache = new Map();
const host = url => { try { return new URL(url).host; } catch { return url; } };

// ERC-1155 metadata from a token URI: data: JSON, or IPFS through the same gateways as the art.
export function readTokenMetadata(uri, tokenId, { fetchImpl = globalThis.fetch, local = false, timeoutMs = 12000,
  maxBytes = 2_000_000, passes = 1, pauseMs = 1500 } = {}) {
  if (typeof uri !== 'string' || !uri.trim()) return Promise.reject(new Error('Token URI missing'));
  uri = uri.trim().replace(/\{id\}/g, BigInt(tokenId).toString(16).padStart(64, '0'));
  const key = `${local}:${uri}`;
  if (!cache.has(key)) {
    const read = (async () => {
      const parse = text => {
        if (text.length > maxBytes) throw new Error('Metadata too large');
        const data = JSON.parse(text);
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid metadata');
        return data;
      };
      if (uri.startsWith('data:application/json')) return parse(decodeData(uri));
      const urls = artSources(uri, { local }).filter(url => /^https?:\/\//.test(url));
      if (!urls.length) throw new Error('Unsupported token URI');
      const failures = [];
      for (let pass = 0; pass < passes; pass++) {
        if (pass) await new Promise(done => setTimeout(done, pauseMs * pass));
        for (const url of urls) {
          try {
            const wait = url.startsWith(LOCAL_GATEWAY) ? Math.min(timeoutMs, 4000) : timeoutMs;
            const response = await fetchImpl(url, { signal: AbortSignal.timeout(wait), credentials: 'omit', referrerPolicy: 'no-referrer' });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return parse(await response.text());
          } catch (error) { failures.push(`${host(url)} ${error?.name === 'TimeoutError' ? 'timeout' : error?.message || error}`); }
        }
      }
      throw new Error(`Metadata unavailable (${[...new Set(failures)].join('; ')})`);
    })();
    cache.set(key, read);
    read.catch(() => cache.delete(key));
  }
  return cache.get(key);
}

// Artwork for a token missing from the snapshot (e.g. minted after the last refresh): read uri(id) on-chain.
export async function chainTokenArt(tokenId, readUri, options = {}) {
  const metadata = await readTokenMetadata(String(await readUri(tokenId)), tokenId, { local: localGatewayEnabled(), ...options });
  return { name: typeof metadata.name === 'string' ? metadata.name : '', image: typeof metadata.image === 'string' ? metadata.image : '',
    back: typeof metadata.properties?.back_image === 'string' ? metadata.properties.back_image : '' };
}
