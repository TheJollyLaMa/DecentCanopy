// 🔳 One-press QR for a creator or project (issue #243): styled from their art, encoding the Agency short link when
// /go/index.json lists one and the Canopy panel link otherwise. qr-code-styling 1.5.0 (MIT) is vendored and loaded
// only here; 🎨 Customize frames our own qArt-code studio (TheJollyLaMa/qArt-code) with the same link.
import { fetchGoManifest, dominantColor, qrEntity, qrFileName, qrStyle, qrTarget, studioUrl, viewerReferral, withReferral }
  from './creator-qr-rules.mjs';
import { infoTip } from './vendor/busking/pinner-tip.mjs';

const LIBRARY = new URL('./vendor/qr-code-styling/1.5.0/qr-code-styling.js', import.meta.url).href;
const IMAGE_BYTES = 4 * 1024 * 1024;
let library = null, manifest = null;

function loadLibrary(doc, win) {
  if (win.QRCodeStyling) return Promise.resolve(win.QRCodeStyling);
  library ||= new Promise((resolve, reject) => {
    const script = doc.createElement('script');
    script.src = LIBRARY;
    script.onload = () => win.QRCodeStyling ? resolve(win.QRCodeStyling) : reject(new Error('QR library did not start'));
    script.onerror = () => reject(new Error('QR library unavailable'));
    doc.head.append(script);
  }).catch(error => { library = null; throw error; });
  return library;
}

// A missing manifest is retried on the next open; a found one is kept for the session.
async function goManifest(win) {
  manifest ||= fetchGoManifest(win.fetch.bind(win)).then(found => { if (!found) manifest = null; return found; });
  return manifest;
}

// Centre art as a same-origin PNG data URL (keeps PNG export untainted and SVG export self-contained) plus its accent.
async function centreArt(win, doc, src) {
  const href = src && (win.DecentCreatorImages?.imageUrl?.(src) ?? src);
  if (!href) return { image: '', accent: '' };
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 6000);
  try {
    const url = new URL(href, doc.baseURI);
    if (!['https:', 'http:'].includes(url.protocol)) return { image: '', accent: '' };
    const response = await win.fetch(url.href, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    const blob = response.ok ? await response.blob() : null;
    if (!blob || !blob.type.startsWith('image/') || blob.size > IMAGE_BYTES) return { image: '', accent: '' };
    const bitmap = await win.createImageBitmap(blob);
    const canvas = doc.createElement('canvas'), side = 256;
    canvas.width = canvas.height = side;
    const ctx = canvas.getContext('2d');
    const scale = Math.max(side / bitmap.width, side / bitmap.height);
    const w = bitmap.width * scale, h = bitmap.height * scale;
    ctx.drawImage(bitmap, (side - w) / 2, (side - h) / 2, w, h);
    bitmap.close?.();
    return { image: canvas.toDataURL('image/png'), accent: dominantColor(ctx.getImageData(0, 0, side, side).data) };
  } catch { return { image: '', accent: '' }; }
  finally { clearTimeout(timer); }
}

const viewer = win => { const w = win.decentCanopyWallet; return w?.address ? String(w.address).toLowerCase() : ''; };
// The connected viewer's own link from ✨ For You (referral-ongoing.mjs), when they have one.
function myReferral(win) {
  const me = viewer(win);
  const item = me && (win.DecentForYouItems?.get('referral-link') || []).find(i => i.wallet === me && i.link);
  return item ? viewerReferral(item.link) : null;
}

function dialogMarkup(doc, name) {
  const dialog = doc.createElement('dialog');
  dialog.className = 'creator-qr-dialog';
  dialog.setAttribute('aria-labelledby', 'creator-qr-title');
  dialog.innerHTML = `<header class="creator-qr-head"><h2 id="creator-qr-title"><span aria-hidden="true">🔳</span> <span data-qr-name></span></h2>
      <span data-qr-tip></span><button type="button" class="creator-tool" data-qr-close aria-label="Close QR code" title="Close">✕</button></header>
    <div class="creator-qr-body" data-qr-body>
      <div class="creator-qr-stage" data-qr-stage role="img"><span class="creator-qr-wait" aria-hidden="true">⏳</span></div>
      <p class="creator-qr-link"><span aria-hidden="true" data-qr-kind>🔗</span><a data-qr-link target="_blank" rel="noopener noreferrer"></a>
        <button type="button" class="creator-tool" data-qr-copy aria-label="Copy link" title="Copy link">📋</button></p>
      <label class="creator-qr-ref" data-qr-ref-row hidden><input type="checkbox" data-qr-ref> 🤝 add my referral</label>
    </div>
    <div class="creator-qr-studio" data-qr-studio hidden></div>
    <div class="creator-qr-actions" role="group" aria-label="QR actions">
      <button type="button" class="toolbar-btn" data-qr-download="png" disabled>⬇️ PNG</button>
      <button type="button" class="toolbar-btn" data-qr-download="svg" disabled>⬇️ SVG</button>
      <button type="button" class="toolbar-btn" data-qr-customize aria-pressed="false">🎨 Customize</button>
    </div>
    <p class="creator-qr-status" data-qr-status role="status" aria-live="polite"></p>`;
  dialog.querySelector('[data-qr-name]').textContent = name;
  dialog.querySelector('[data-qr-stage]').setAttribute('aria-label', `QR code for ${name}`);
  return dialog;
}

/** Opens the QR modal in place. `entity` is `decent-creator:<wallet>` or `decent-project:<wallet>:<key>`. */
export async function openCreatorQr({ entity, name = '', image = '', win = window, doc = document } = {}) {
  const id = qrEntity(entity);
  if (!id) throw new Error('Not a Canopy creator or project');
  doc.querySelector('dialog.creator-qr-dialog')?.remove();
  const dialog = dialogMarkup(doc, name || 'Canopy');
  const $ = selector => dialog.querySelector(selector);
  const status = text => { $('[data-qr-status]').textContent = text; };
  doc.body.append(dialog);
  dialog.showModal();
  const close = () => { win.removeEventListener('decentcanopy:for-you-items', referralRow); dialog.close(); dialog.remove(); };
  $('[data-qr-close]').addEventListener('click', close);
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });

  let qr = null, target = null;
  const current = () => withReferral(target.url, $('[data-qr-ref]').checked ? myReferral(win) : null);
  function referralRow() {
    const has = !!myReferral(win);
    if ($('[data-qr-ref-row]').hidden === has) { $('[data-qr-ref-row]').hidden = !has; tip(); }
    if (!has && $('[data-qr-ref]').checked) { $('[data-qr-ref]').checked = false; show(); }
  }
  function tip() {
    const lines = [target?.short ? '🔗 Agency short link · it keeps working when a website moves' : '🔗 Opens this Canopy panel · it switches to an Agency short link once one is listed',
      ...($('[data-qr-ref-row]').hidden ? [] : ['🤝 add my referral adds your own Canopy referral (?canopyReferral=…&ref=…) so creators who join through it credit you']),
      '🛡️ Error correction H and dark-on-white colours keep it scannable with the centre art', '🎨 Customize opens qArt-code here with this link · no wallet or sign-in'];
    $('[data-qr-tip]').replaceChildren(infoTip(doc, lines, 'About this QR code'));
  }
  // The studio frame follows the current link; it is created on the first 🎨 press once the link is known.
  function studio(url) {
    if (!target || $('[data-qr-studio]').hidden) return;
    let frame = $('[data-qr-studio] iframe');
    if (!frame) {
      frame = doc.createElement('iframe');
      frame.title = 'qArt-code studio';
      frame.referrerPolicy = 'no-referrer';
      frame.setAttribute('sandbox', 'allow-scripts allow-downloads allow-forms allow-popups');
      $('[data-qr-studio]').append(frame);
    }
    if (frame.src !== studioUrl(url)) frame.src = studioUrl(url);
  }
  function show(render = true) {
    if (!target) return;
    const url = current(), link = $('[data-qr-link]');
    link.href = url; link.textContent = url.replace(/^https:\/\//, '');
    $('[data-qr-kind]').textContent = target.short ? '🔗' : '🌳';
    if (render) qr?.update({ data: url });
    studio(url);
  }
  $('[data-qr-ref]').addEventListener('change', show);
  win.addEventListener('decentcanopy:for-you-items', referralRow);
  $('[data-qr-copy]').addEventListener('click', async () => {
    try { await win.navigator.clipboard.writeText(current()); status('📋 Copied'); }
    catch { win.prompt('Copy this link:', current()); }
  });
  $('[data-qr-customize]').addEventListener('click', event => {
    const on = event.currentTarget.getAttribute('aria-pressed') !== 'true';
    event.currentTarget.setAttribute('aria-pressed', String(on));
    event.currentTarget.textContent = on ? '🔳 Back' : '🎨 Customize';
    $('[data-qr-body]').hidden = on;
    $('[data-qr-studio]').hidden = !on;
    for (const button of dialog.querySelectorAll('[data-qr-download]')) button.hidden = on;
    if (target) studio(current());
  });
  for (const button of dialog.querySelectorAll('[data-qr-download]')) button.addEventListener('click', async () => {
    try { await qr.download({ name: qrFileName(name), extension: button.dataset.qrDownload }); status(`⬇️ ${button.dataset.qrDownload.toUpperCase()} saved`); }
    catch (error) { status(`⚠️ Download failed · ${error?.message || error}`); }
  });

  tip();
  referralRow();
  try {
    const [QRCodeStyling, found, art] = await Promise.all([loadLibrary(doc, win), goManifest(win), centreArt(win, doc, image)]);
    if (!dialog.isConnected) return dialog;
    target = qrTarget(id, found);
    tip();
    qr = new QRCodeStyling(qrStyle({ data: current(), accent: art.accent, image: art.image }));
    $('[data-qr-stage]').replaceChildren();
    qr.append($('[data-qr-stage]'));
    show(false);
    for (const button of dialog.querySelectorAll('[data-qr-download]')) button.disabled = false;
  } catch (error) {
    console.warn('[Canopy QR]', error);
    $('[data-qr-stage]').replaceChildren(Object.assign(doc.createElement('span'), { className: 'creator-qr-wait', textContent: '⚠️' }));
    status(`⚠️ QR unavailable · ${error?.message || error} · ↻ press 🔳 again`);
  }
  return dialog;
}

/** Click handler for any `[data-qr-entity]` button (creator header, project cards and project panels). */
export function qrButtonClick(button, options = {}) {
  return openCreatorQr({ entity: button.dataset.qrEntity, name: button.dataset.qrName || '', image: button.dataset.qrImage || '', ...options });
}
