(function () {
  'use strict';

  // Backup pin helpers. Community pinning rewards moved to the Canopy pinner network (scripts/canopy-pinners.mjs).
  const CID_PATTERN = /^[A-Za-z0-9]{20,120}$/;
  const state = { cid: null };
  const byId = id => document.getElementById(id);

  function setStatus(message) {
    const status = byId('pin-yourself-status');
    if (status) status.textContent = message;
  }

  async function copy(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      setStatus(`${label} copied.`);
    } catch {
      setStatus(`Copy failed; select the ${label.toLowerCase()} and copy it manually.`);
    }
  }

  function showManifest(manifest) {
    if (!manifest || !CID_PATTERN.test(manifest.cid || '')) return;
    state.cid = manifest.cid;
    const cid = byId('pin-yourself-cid');
    const kubo = byId('pin-kubo-command');
    if (cid) cid.textContent = manifest.cid;
    if (kubo) kubo.textContent = `ipfs pin add ${manifest.cid}`;
  }

  function init() {
    const dialog = byId('pin-yourself-dialog');
    dialog?.addEventListener('click', event => {
      if (event.target === dialog) dialog.close();
    });
    byId('pin-copy-cid')?.addEventListener('click', () => state.cid && copy(state.cid, 'CID'));
    byId('pin-copy-kubo')?.addEventListener('click', () => state.cid && copy(`ipfs pin add ${state.cid}`, 'Command'));
    showManifest(window.decentCanopyIpfsManifest);
    window.addEventListener('decentcanopy:ipfs-manifest', event => showManifest(event.detail));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}());
