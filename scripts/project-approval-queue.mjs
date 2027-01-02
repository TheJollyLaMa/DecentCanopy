// ⚸ Steward approval queue: published Canopy projects not yet approved on the creator minter.
// The steward sees a badge on the admin trees and approves with one tap. The creator gets a ✨ For You card once approved.
import { creatorJournalKey } from './vendor/market/creator-supporter.mjs';
import { mintDrafts } from './mint-draft.mjs';

export const UNCAPPED_EDITIONS = (2n ** 64n - 1n).toString();
const MULTICALL3 = '0xcA11bde05977b3631167028862bE2a173976CA11';
const BASE_RPC = 'https://mainnet.base.org';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const id = (wallet, key) => `${wallet}:${key}`;

export function publishedProjects(index) {
  return (index?.creators || []).flatMap(entry => {
    const r = entry?.record, wallet = String(r?.wallet || '').toLowerCase();
    if (!/^0x[0-9a-f]{40}$/.test(wallet)) return [];
    return (r.projects || []).filter(p => /^[a-zA-Z0-9_-]{1,50}$/.test(p?.key || ''))
      .map(p => ({ wallet, creator: r.name || wallet, avatar: r.avatar || '', key: p.key, name: p.name || p.key }));
  });
}

// One Multicall3 read for every project and creator allowance; a failed subcall leaves that entry unknown (undefined).
export async function readApprovals({ ethers, provider, minter, projects }) {
  const minterIface = new ethers.Interface(['function isCreatorProjectApproved(address,bytes32) view returns(bool)',
    'function creatorEditionLimit(address) view returns(uint64)']);
  const multi = new ethers.Contract(MULTICALL3,
    ['function aggregate3((address target,bool allowFailure,bytes callData)[]) view returns((bool success,bytes returnData)[])'], provider);
  const wallets = [...new Set(projects.map(p => p.wallet))];
  const calls = [...projects.map(p => ({ target: minter, allowFailure: true,
    callData: minterIface.encodeFunctionData('isCreatorProjectApproved', [p.wallet, ethers.id(`decent-project:${p.wallet}:${p.key}`)]) })),
  ...wallets.map(wallet => ({ target: minter, allowFailure: true, callData: minterIface.encodeFunctionData('creatorEditionLimit', [wallet]) }))];
  const results = calls.length ? await multi.aggregate3(calls) : [];
  const decode = (name, result) => result?.success ? minterIface.decodeFunctionResult(name, result.returnData)[0] : undefined;
  const approvals = new Map(projects.map((p, i) => [id(p.wallet, p.key), decode('isCreatorProjectApproved', results[i])]));
  const limits = new Map(wallets.map((wallet, i) => {
    const limit = decode('creatorEditionLimit', results[projects.length + i]);
    return [wallet, limit === undefined ? undefined : BigInt(limit)];
  }));
  return { approvals, limits };
}

// Waiting projects, plus one "lift cap" entry per approved creator still held to an older per-series allowance.
export function approvalQueue(projects, approvals, steward = '', limits = new Map()) {
  const waiting = projects.filter(p => approvals.get(id(p.wallet, p.key)) === false), me = steward.toLowerCase();
  const firstApproved = new Map();
  projects.filter(p => approvals.get(id(p.wallet, p.key)) === true).forEach(p => { if (!firstApproved.has(p.wallet)) firstApproved.set(p.wallet, p); });
  const capped = [...firstApproved.values()]
    .filter(p => limits.get(p.wallet) !== undefined && limits.get(p.wallet) < BigInt(UNCAPPED_EDITIONS))
    .filter(p => !waiting.some(w => w.wallet === p.wallet))
    .map(p => ({ ...p, cap: limits.get(p.wallet).toString() }));
  const all = [...waiting, ...capped];
  return { others: all.filter(p => p.wallet !== me), own: all.filter(p => p.wallet === me) };
}

export function approvedFor(projects, approvals, viewer = '') {
  const me = viewer.toLowerCase();
  return me ? projects.filter(p => p.wallet === me && approvals.get(id(p.wallet, p.key)) === true) : [];
}

// Project hashes that already have a Supporter series on the creator minter (productProject), in one Multicall.
export async function mintedProjects({ ethers, provider, minter, collection }) {
  const minterIface = new ethers.Interface(['function productProject(uint256) view returns(bytes32)']);
  const next = Number(await new ethers.Contract(collection, ['function nextTokenId() view returns(uint256)'], provider).nextTokenId());
  const multi = new ethers.Contract(MULTICALL3,
    ['function aggregate3((address target,bool allowFailure,bytes callData)[]) view returns((bool success,bytes returnData)[])'], provider);
  const calls = Array.from({ length: next }, (_, i) => ({ target: minter, allowFailure: true, callData: minterIface.encodeFunctionData('productProject', [i]) }));
  const results = calls.length ? await multi.aggregate3(calls) : [];
  if (results.length !== next || results.some(r => !r.success)) throw Error('Base could not check all Supporter series.');
  return new Set(results.map(r => minterIface.decodeFunctionResult('productProject', r.returnData)[0])
    .filter(hash => hash !== ethers.ZeroHash));
}

// The mint nudge is only for approved projects with no Supporter series yet and not dismissed by the creator.
export function mintNudges(mine, { minted = new Set(), hasOffice = () => false, dismissed = new Set(), hash }) {
  return mine.filter(p => !dismissed.has(p.key) && !hasOffice(p.wallet, p.key) && !minted.has(hash(p.wallet, p.key)));
}

// A journal is a reason to resume, never proof that a transaction succeeded.
export function savedSeriesStatus(win, p) {
  try {
    const raw = win.localStorage.getItem(creatorJournalKey({ creator:p.wallet, projectKey:p.key }));
    if (raw === null) return '';
    const j = JSON.parse(raw);
    if (j.format !== 'decentmarket-creator-supporter-journal' || j.manifest?.creator !== p.wallet ||
        j.manifest.projectKey !== p.key || !j.completed) return 'Check saved progress before continuing.';
    if (j.pending || j.completed.mint) return 'Check the Base receipt before continuing. Don’t send again.';
    return j.lastRevertedHash ? 'The previous transaction reverted. Review the saved series.' : 'Edition saved · not minted';
  } catch (error) {
    console.warn('[Canopy approval queue] Cannot read saved progress', error);
    return 'Saved progress unavailable. Check before continuing.';
  }
}

// A design saved while waiting needs no form after approval: one press mints it, then lists it.
function readyDesign(d = {}) {
  const sale = /^[1-9]\d*$/.test(d.list || '') ? `🏷 ${esc(d.list)} for sale${d.price ? ` at ${esc(d.price)} USDC` : ''}` : '👛 all kept in your wallet';
  return `<p>🎨 ${esc(d.name || 'Your saved design')} · 🪙 ${esc(d.amount || '?')} to mint · ${sale}</p>
    <p class="fp-muted">👛 Your wallet confirms the mint${/^[1-9]/.test(d.list || '') ? ', then the listing' : ''}. Nothing to fill in again.</p>`;
}
export function forYouApprovalCard(p, limit, saved = '', design = null) {
  const capped = limit !== undefined && BigInt(limit) < BigInt(UNCAPPED_EDITIONS);
  const finish = !saved && design, listing = /^[1-9]/.test(design?.d?.list || '');
  return `<article class="cc-card approval-for-you${finish ? ' approval-ready' : ''}"><div class="cc-card-head"><span aria-hidden="true">${finish ? '🚀' : '✦'}</span>
    <strong>${esc(p.name)}${saved ? ' · Supporters' : ' is approved'}</strong></div>
    ${saved ? `<p>${esc(saved)}</p>` : finish ? readyDesign(design.d) : `<p>Your project can mint Supporters now · ${capped ? `up to ${esc(limit)} editions per series` : 'as many editions as you like'}.</p>`}
    <button type="button" class="toolbar-btn" data-approval-mint="${esc(p.key)}"${finish ? ' data-finalize="1"' : ''}>${saved ? 'Resume saved series' : finish ? (listing ? '🚀 Mint &amp; list' : '🚀 Mint') : '✦ Mint a Supporter series'}</button>
    <button type="button" class="mint-quiet" data-approval-dismiss="${esc(p.key)}">Not now</button></article>`;
}

// A design saved while the steward has not approved the project yet.
export function forYouPendingCard(draft) {
  return `<article class="cc-card approval-for-you mint-waiting-card"><div class="cc-card-head"><span aria-hidden="true">⏳</span>
    <strong>${esc(draft.project || draft.key)} · waiting for a steward</strong></div>
    <p>🎨 Saved · <strong>not minted yet</strong> · ⚸ in the steward queue</p>
    <p>🚀 Once approved, one press right here mints &amp; lists it</p>
    <p class="fp-muted">Find it anytime: ☥ right ankh → ✨ For You</p></article>`;
}

// Saved designs whose project is not approved yet, skipping any project that already has a series.
export function pendingDrafts(drafts, approvals, wallet, minted = null, hash = () => '') {
  return drafts.filter(d => approvals.get(id(wallet, d.key)) !== true && !minted?.has(hash(wallet, d.key)));
}

function queueCard(p, link) {
  return `<article class="approval-card"><span class="approval-face">${esc(p.creator.slice(0, 1))}</span>
    <span class="approval-who"><strong>${esc(p.cap ? p.creator : p.name)}</strong><small>${p.cap ? `Approved · capped at ${esc(p.cap)} per series` : esc(p.creator)}</small></span>
    <a class="approval-look" href="${esc(link(p.wallet, p.key))}" target="_blank" rel="noopener" title="Look over the project" aria-label="Look over ${esc(p.name)}">👀</a>
    <button type="button" class="toolbar-btn" data-approve-project="${esc(p.key)}" data-approve-wallet="${esc(p.wallet)}">${p.cap ? '⇡ Lift cap' : '⚸ Approve'}</button></article>`;
}

export function queueHtml({ others, own }, link) {
  const list = others.length ? others.map(p => queueCard(p, link)).join('') : '<p class="fp-muted">🌙 Nobody is waiting</p>';
  const mine = own.length ? `<details class="approval-own"><summary>🙋 Your own projects (${own.length})</summary>${own.map(p => queueCard(p, link)).join('')}</details>` : '';
  return list + mine;
}

export function mountApprovalQueue({ doc = document, win = window, root, minter, collection, steward, viewer, approve, link, fetchIndex }) {
  const store = win.DecentForYouItems ||= new Map();
  let projects = [], extra = [], approvals = new Map(), limits = new Map(), minted = null, reading = null, recheck = 0;
  const drafts = me => me ? mintDrafts(win.localStorage, me) : [];
  const dismissKey = me => `decentcanopy:approval-nudge-dismissed:${me}`;
  const dismissed = me => { try { return new Set(JSON.parse(win.localStorage.getItem(dismissKey(me)) || '[]')); } catch { return new Set(); } };
  function badge(target, count) {
    if (!target) return;
    let node = target.querySelector(':scope > .approval-queue-badge');
    if (!node && !count) return;
    if (!node) {
      node = doc.createElement('span');
      node.className = 'approval-badge approval-queue-badge';
      node.setAttribute('role', 'status');
      target.append(node);
    }
    node.textContent = `⚸${count}`;
    node.hidden = !count;
    node.setAttribute('aria-label', `${count} creator project${count === 1 ? '' : 's'} waiting for approval or a cap lift`);
  }
  function render() {
    const me = viewer()?.toLowerCase() || '', isSteward = !!me && me === steward().toLowerCase();
    const queue = approvalQueue(projects, approvals, steward(), limits);
    if (root) root.innerHTML = reading && !projects.length ? '<p class="fp-muted">⏳ Checking published projects…</p>' : queueHtml(queue, link);
    root?.querySelectorAll('[data-approve-project]').forEach(button => { button.disabled = !isSteward; });
    const count = isSteward ? queue.others.length : 0;
    badge(doc.getElementById('admin-tree-button'), count);
    badge(doc.getElementById('approval-queue-title'), count);
    // Until the series read finishes, show nothing rather than a nudge that may be wrong.
    const hash = (wallet, key) => win.ethers.id(`decent-project:${wallet}:${key}`), designs = drafts(me);
    const known = [...projects, ...extra.filter(p => !projects.some(q => q.wallet === p.wallet && q.key === p.key))];
    const mine = minted ? mintNudges(approvedFor(known, approvals, me), { minted, dismissed: dismissed(me),
      hasOffice: (wallet, key) => !!win.CanopyOfficeProjects?.officeEdition?.(wallet, key), hash }) : [];
    store.set('project-approval', mine.map(p => {
      const saved = savedSeriesStatus(win, p), design = designs.find(d => d.key === p.key);
      return { wallet: p.wallet, key: `approved:${p.wallet}:${p.key}`, html: forYouApprovalCard(p, limits.get(p.wallet), saved, design),
        ping: saved ? `${p.name} · ${saved}` : design ? `🚀 ${p.name} is approved · one press to mint & list` : `✦ ${p.name} is approved · mint time ✨` };
    }));
    const pending = pendingDrafts(designs, approvals, me, minted, hash);
    store.set('project-pending', pending.map(d => ({ wallet: me, key: `mint-waiting:${me}:${d.key}`,
      html: forYouPendingCard(d), ping: `⏳ ${d.project || d.key} · waiting for a steward` })));
    // Check again every two minutes while a saved design waits, so the approval notice arrives without a reload.
    if (recheck) { win.clearTimeout(recheck); recheck = 0; }
    if (pending.length) recheck = win.setTimeout(function again() {
      if (doc.hidden || reading) recheck = win.setTimeout(again, 120000); else void refresh();
    }, 120000);
    win.dispatchEvent(new win.CustomEvent('decentcanopy:for-you-items'));
  }
  async function refresh() {
    const ethers = win.ethers;
    if (!ethers || !ethers.isAddress(minter)) return;
    const run = reading = (async () => {
      const provider = new ethers.JsonRpcProvider(BASE_RPC, 8453, { staticNetwork: true });
      try {
        const next = publishedProjects(await fetchIndex()), me = viewer()?.toLowerCase() || '';
        // The public index can lag a new publication; saved designs are checked on Base directly.
        const more = drafts(me).filter(d => !next.some(p => p.wallet === me && p.key === d.key))
          .map(d => ({ wallet: me, creator: me, avatar: '', key: d.key, name: d.project || d.key }));
        const read = await readApprovals({ ethers, provider, minter, projects: [...next, ...more] });
        const series = ethers.isAddress(collection || '') ? await mintedProjects({ ethers, provider, minter, collection }) : null;
        if (reading === run) { projects = next; extra = more; ({ approvals, limits } = read); minted = series; }
      } catch (error) { if (reading === run) minted = null; console.warn('[Canopy approval queue]', error); }
      finally { provider.destroy(); if (reading === run) reading = null; render(); }
    })();
    render();
    return run;
  }
  root?.addEventListener('click', event => {
    const button = event.target.closest('[data-approve-project]');
    if (!button || button.disabled) return;
    void (async () => {
      button.disabled = true; button.textContent = button.textContent.includes('Lift') ? '⏳ Lifting…' : '⏳ Approving…';
      try { if (await approve(button.dataset.approveWallet, button.dataset.approveProject)) await refresh(); }
      finally { render(); }
    })();
  });
  doc.addEventListener('click', event => {
    const key = event.target.closest('[data-approval-dismiss]')?.dataset.approvalDismiss, me = viewer()?.toLowerCase() || '';
    if (!key || !me) return;
    try { win.localStorage.setItem(dismissKey(me), JSON.stringify([...dismissed(me), key].slice(-50))); } catch { /* private mode: hides until reload */ }
    render();
  });
  doc.addEventListener('click', event => {
    const button = event.target.closest('[data-approval-mint]');
    if (!button) return;
    doc.getElementById('canopy-for-you')?.close();
    void win.CanopySupporterMint?.open(viewer(), button.dataset.approvalMint, { resume:true, finalize:button.dataset.finalize === '1' });
  });
  doc.addEventListener('click', event => { if (event.target.closest('[data-for-you-refresh]')) void refresh(); });
  win.addEventListener('decentcanopy:series-closed', event => {
    if (event.detail?.minted) { minted = null; void refresh(); }
    else if (drafts(viewer()?.toLowerCase() || '').some(d => !approvals.has(id(viewer().toLowerCase(), d.key)))) void refresh();
    else render();
  });
  win.addEventListener('storage', event => {
    if (event.key?.startsWith('decentmarket:creator-supporter:') || event.key?.startsWith('decentcanopy:mint-draft:')) render();
  });
  win.addEventListener('decentcanopy:wallet-change', () => { render(); void refresh(); });
  win.addEventListener('decentcanopy:admin-open', () => void refresh());
  void refresh();
  return { refresh, render };
}
