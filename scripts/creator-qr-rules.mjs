// Pure parts of the 🔳 creator/project QR (issue #243): which link to encode, the optional referral and scannable
// styling. The styling follows TheJollyLaMa/qArt-code index.html (qr-code-styling options; our own studio).
import { parseReferralParams } from './canopy-campaign-rules.mjs';

export const CANOPY_HOME = 'https://thejollylama.github.io/DecentCanopy/';
export const GO_HOME = 'https://decentagency.space/go/';
export const GO_MANIFEST = `${GO_HOME}index.json`;
export const QART_STUDIO = 'https://thejollylama.github.io/qArt-code/';
export const MIN_CONTRAST = 7;
export const DEFAULT_ACCENT = '#19372f';
const ENTITY = /^decent-(creator|project):(0x[0-9a-fA-F]{40})(?::([^\s:/?#]{1,128}))?$/;
const SEGMENT = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const HEX = /^#([0-9a-f]{6})$/i;

/** `decent-creator:<wallet>` or `decent-project:<wallet>:<key>` with the wallet lowercased, otherwise ''. */
export function qrEntity(value) {
  const m = ENTITY.exec(String(value ?? '').trim());
  if (!m || (m[1] === 'project') !== !!m[3]) return '';
  return `decent-${m[1]}:${m[2].toLowerCase()}${m[3] ? `:${m[3]}` : ''}`;
}

/** Use the Office's issued path, never the display name or a supplied redirect URL. */
export function shortSlug(manifest, entity) {
  const want = qrEntity(entity);
  if (!want || manifest?.version !== 1 || !Array.isArray(manifest.links)) return '';
  const kind = want.startsWith('decent-creator:') ? 'creator' : 'project';
  const hit = manifest.links.find(l => l?.kind === kind && qrEntity(l.entity) === want);
  if (typeof hit?.slug !== 'string') return '';
  const parts = hit.slug.split('/');
  if (parts.length !== (kind === 'creator' ? 1 : 2) || !parts.every(s => SEGMENT.test(s))) return '';
  if (kind === 'project') {
    const owner = `decent-creator:${want.split(':')[1]}`;
    if (shortSlug(manifest, owner) !== parts[0]) return '';
  }
  return hit.slug;
}

export function shortLink(manifest, entity) {
  const slug = shortSlug(manifest, entity);
  return slug ? `${GO_HOME}${slug}/` : '';
}

/** The Canopy panel link the short link stands in for. */
export function deepLink(entity, home = CANOPY_HOME) {
  const id = qrEntity(entity);
  if (!id) throw new Error('Not a Canopy creator or project');
  const url = new URL(home);
  url.search = new URLSearchParams({ canopy: 'creators', view: '1', entity: id, details: '1' }).toString();
  url.hash = '';
  return url.href;
}

export function qrTarget(entity, manifest, home = CANOPY_HOME) {
  const short = shortLink(manifest, entity);
  return { url: short || deepLink(entity, home), short: !!short };
}

/** Reads `/go/index.json` once; null when it is missing, invalid, offline or slower than `timeout` ms. */
export async function fetchGoManifest(fetchImpl = globalThis.fetch, { timeout = 4000, url = GO_MANIFEST } = {}) {
  const controller = new AbortController();
  let timer;
  const late = new Promise(resolve => { timer = setTimeout(() => { controller.abort(); resolve(null); }, timeout); });
  const read = (async () => {
    const response = await fetchImpl(url, { signal: controller.signal, credentials: 'omit', cache: 'no-cache' });
    if (!response?.ok) return null;
    const body = await response.json();
    return body?.version === 1 && Array.isArray(body.links) ? body : null;
  })().catch(() => null);
  try { return await Promise.race([read, late]); } finally { clearTimeout(timer); }
}

// Share one directory between the panel clipboard and QR studio; retry after an outage.
let directory, loading;
export const cachedShortLink = entity => shortLink(directory, entity);
export function goManifest(win = window) {
  loading ||= fetchGoManifest(win.fetch.bind(win)).then(found => {
    directory = found;
    if (!found) loading = null;
    return found;
  });
  return loading;
}

/** The viewer's own Canopy referral from the link `referralLink()` built for them, or null. */
export function viewerReferral(link) {
  try {
    const found = parseReferralParams(new URL(link).search);
    const ref = found?.referrer || found?.referrerName;
    return ref ? { campaignId: found.campaignId, ref } : null;
  } catch { return null; }
}

/** Adds the existing `canopyReferral` + `ref` pair to a target, keeping its other params. */
export function withReferral(url, referral) {
  const target = new URL(url);
  if (referral?.campaignId && referral.ref) {
    target.searchParams.set('canopyReferral', referral.campaignId);
    target.searchParams.set('ref', referral.ref);
  }
  return target.href;
}

const rgb = hex => HEX.test(hex || '') ? [0, 2, 4].map(i => parseInt(hex.slice(1 + i, 3 + i), 16)) : null;
const hex = c => `#${c.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
const mix = (a, b, t) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t));

/** WCAG relative luminance of a `#rrggbb` colour. */
export function luminance(value) {
  const [r, g, b] = rgb(value).map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
/** Darkens `color` toward black until it reaches `min` contrast against `background`. */
export function darkenTo(color, background, min = MIN_CONTRAST) {
  let out = rgb(color) ? color.toLowerCase() : DEFAULT_ACCENT;
  for (let step = 1; contrast(out, background) < min && step <= 20; step++) out = mix(rgb(color) ? color : DEFAULT_ACCENT, '#000000', step / 20);
  return out;
}

/** The most saturated hue family in RGBA pixels as `#rrggbb`; '' for grey, black, white or transparent art. */
export function dominantColor(pixels) {
  const bins = Array.from({ length: 12 }, () => ({ weight: 0, sum: [0, 0, 0], count: 0 }));
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const [r, g, b, a] = [pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3]];
    const max = Math.max(r, g, b), min = Math.min(r, g, b), s = max ? (max - min) / max : 0;
    if (a < 128 || s < 0.25 || max < 40 || (max > 245 && s < 0.35)) continue;
    const d = max - min;
    const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    const bin = bins[Math.floor(h * 2) % 12];
    bin.weight += s; bin.count++;
    bin.sum[0] += r; bin.sum[1] += g; bin.sum[2] += b;
  }
  const best = bins.reduce((a, b) => b.weight > a.weight ? b : a);
  return best.count ? hex(best.sum.map(v => v / best.count)) : '';
}

/** qr-code-styling options: error correction H, dark-on-white colours from the creator's accent and an optional centre image. */
export function qrStyle({ data, accent = '', image = '', size = 640 } = {}) {
  const background = '#ffffff';
  const dots = darkenTo(rgb(accent) ? accent : DEFAULT_ACCENT, background);
  const deep = darkenTo(mix(dots, '#000000', 0.45), background);
  return {
    width: size, height: size, margin: Math.round(size * 0.08), type: 'canvas', data: String(data || ''),
    ...(image ? { image } : {}),
    qrOptions: { errorCorrectionLevel: 'H' },
    dotsOptions: { type: 'extra-rounded', gradient: { type: 'linear', rotation: Math.PI / 4,
      colorStops: [{ offset: 0, color: dots }, { offset: 1, color: deep }] } },
    cornersSquareOptions: { type: 'extra-rounded', color: deep },
    cornersDotOptions: { type: 'dot', color: dots },
    backgroundOptions: { color: background },
    imageOptions: { crossOrigin: 'anonymous', margin: Math.round(size / 80), imageSize: 0.35, hideBackgroundDots: true },
  };
}

/** The qArt-code studio prefilled with this link (its `?data=` param). */
export function studioUrl(data) {
  const url = new URL(QART_STUDIO);
  url.searchParams.set('data', String(data || '').slice(0, 1000));
  return url.href;
}

export const qrFileName = name => `${String(name || 'canopy').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'canopy'}-qr`;
