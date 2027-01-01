import { COMMUNITY_CAR_GATEWAY, localIpfsBase } from './vendor/busking/pinner-client.mjs';

export function publicImage(value) {
  if (!value.trim()) return '';
  let url;
  try { url = new URL(value); } catch { /* report the field, not a browser parsing error */ }
  if (url?.protocol !== 'https:' || url.username || url.password || url.href.length > 2048) {
    throw new Error('Enter a public HTTPS artwork URL without credentials.');
  }
  return url.href;
}

export async function prepareImage(file, { allowGif = false, shape } = {}) {
  if (file.size > 8 * 1024 * 1024) throw new Error('Choose an image of 8 MB or less.');
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const match = (start, bytes) => bytes.every((n, i) => header[start + i] === n);
  const gif = allowGif && /^GIF8[79]a$/.test(String.fromCharCode(...header.slice(0, 6)));
  if (!(gif || match(0, [255,216,255]) || match(0, [137,80,78,71,13,10,26,10]) ||
      (match(0, [82,73,70,70]) && match(8, [87,69,66,80])))) {
    throw new Error(allowGif ? 'Choose a GIF, PNG, JPG or WebP image.' : 'Choose a PNG, JPG or WebP image.');
  }
  const original = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = original; await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight;
    // The browser has already decoded the photo; drawing it into a ≤1200 px canvas is cheap, so 48–108 MP phone photos are fine.
    if (!w || !h || w * h > 120e6) throw new Error('Choose an image of 120 megapixels or less.');
    // Canvas exports only a single frame. Publish the decoded GIF's original bytes.
    if (gif) return file.slice(0, file.size, 'image/gif');
    let crop = { x:0, y:0, width:w, height:h };
    if (shape) {
      const { frameImage } = await import('./creator-image-frame.mjs');
      crop = await frameImage(img, shape);
      if (!crop) return null;
    }
    const scale = Math.min(1, 1200 / Math.max(crop.width, crop.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(crop.width * scale)); canvas.height = Math.max(1, Math.round(crop.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser cannot prepare your image.');
    ctx.drawImage(img, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', .9));
    if (!blob) throw new Error('The image could not be prepared.');
    return blob;
  } finally { URL.revokeObjectURL(original); }
}

// No relay credentials or guessed CID. Publish bytes only after the separate "Pin publicly" action.
export async function pinPreparedImage(blob, { fetchImpl = fetch } = {}) {
  return pinPublicBlob(blob,'project-art','artwork',fetchImpl);
}
export async function pinPublicBlob(blob, filename, label, fetchImpl = fetch) {
  const cid = await pinLocalFile(blob, filename, label, fetchImpl);
  return verifyPublicPin(blob, cid, label, fetchImpl);
}
export async function pinLocalFile(blob, filename, label, fetchImpl = fetch) {
  const api = `${localIpfsBase('http://127.0.0.1:5001')}/api/v0`, body = new FormData();
  body.append('file', blob, filename);
  const request = (url, options) => fetchImpl(url, { credentials: 'omit', redirect: 'error',
    signal: AbortSignal.timeout(30000), ...options });
  let cid;
  try {
    const add = await request(`${api}/add?pin=true&cid-version=1`, { method: 'POST', body });
    if (!add.ok) throw new Error(`IPFS Desktop returned ${add.status}.`);
    cid = (await add.json()).Hash;
    if (!/^baf[a-z2-7]{20,100}$/.test(cid || '')) throw new Error('IPFS Desktop did not return a valid CID.');
    const pins = await request(`${api}/pin/ls?arg=${cid}&type=recursive`, { method: 'POST' });
    if (!pins.ok || (await pins.json()).Keys?.[cid]?.Type !== 'recursive') throw new Error('Recursive pin not confirmed.');
  } catch (error) {
    const hint = label === 'artwork' ? 'Keep your draft or host the prepared file yourself.'
      : 'Keep this card open. Check that IPFS Desktop is running and allows this Canopy origin, then retry. No wallet transaction was requested.';
    throw new Error(`Could not confirm the ${label} pin on your IPFS Desktop node: ${error.message} ${hint}`);
  }
  return cid;
}

export async function verifyPublicPin(blob, cid, label, fetchImpl = fetch) {
  if (!/^(?:baf[a-z2-7]{20,100}|Qm[1-9A-HJ-NP-Za-km-z]{44})$/.test(cid)) throw new Error('Paste the IPFS file CID, not a folder or URL.');
  const url = `${COMMUNITY_CAR_GATEWAY}/ipfs/${cid}`;
  try {
    const response = await fetchImpl(url, { cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(30000) });
    if (!response.ok || Number(response.headers.get('content-length')) > blob.size) throw new Error();
    const reader = response.body.getReader(), expected = new Uint8Array(await blob.arrayBuffer());
    let offset = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (offset + value.length > expected.length || !value.every((b, i) => expected[offset+i] === b)) {
        await reader.cancel(); throw new Error();
      }
      offset += value.length;
    }
    if (offset !== expected.length) throw new Error();
  } catch {
    const hint = label === 'artwork' ? 'No URL was filled in.' : label === 'saved edition' ? 'Your saved progress was kept. Open IPFS Desktop or wait a minute and retry, or choose Change this unminted draft.' : 'No mint was prepared. Keep this card open and retry Save & continue.';
    throw new Error(`The public gateway hasn’t returned the matching ${label} at ${cid}. ${hint}`);
  }
  return url;
}
