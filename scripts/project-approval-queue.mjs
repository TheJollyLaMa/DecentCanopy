// ⚸ Steward approval queue: published Canopy projects not yet approved on the creator minter.
// The steward sees a badge on the admin trees and approves with one tap. The creator gets a ✨ For You card once approved.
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

// One Multicall3 read for every project; a failed subcall leaves that project unknown (undefined).
export async function readApprovals({ ethers, provider, minter, projects }) {
  const minterIface = new ethers.Interface(['function isCreatorProjectApproved(address,bytes32) view returns(bool)']);
  const multi = new ethers.Contract(MULTICALL3,
    ['function aggregate3((address target,bool allowFailure,bytes callData)[]) view returns((bool success,bytes returnData)[])'], provider);
  const calls = projects.map(p => ({ target: minter, allowFailure: true,
    callData: minterIface.encodeFunctionData('isCreatorProjectApproved', [p.wallet, ethers.id(`decent-project:${p.wallet}:${p.key}`)]) }));
  const results = calls.length ? await multi.aggregate3(calls) : [];
  return new Map(projects.map((p, i) => [id(p.wallet, p.key),
    results[i]?.success ? minterIface.decodeFunctionResult('isCreatorProjectApproved', results[i].returnData)[0] : undefined]));
}

export function approvalQueue(projects, approvals, steward = '') {
  const waiting = projects.filter(p => approvals.get(id(p.wallet, p.key)) === false), me = steward.toLowerCase();
  return { others: waiting.filter(p => p.wallet !== me), own: waiting.filter(p => p.wallet === me) };
}

export function approvedFor(projects, approvals, viewer = '') {
  const me = viewer.toLowerCase();
  return me ? projects.filter(p => p.wallet === me && approvals.get(id(p.wallet, p.key)) === true) : [];
}

export function forYouApprovalCard(p) {
  return `<article class="cc-card approval-for-you"><div class="cc-card-head"><span aria-hidden="true">✦</span>
    <strong>${esc(p.name)} is approved</strong></div>
    <p>Your project can mint Supporters now · as many editions as you like.</p>
    <button type="button" class="toolbar-btn" data-approval-mint="${esc(p.key)}">✦ Mint a Supporter series</button></article>`;
}

function queueCard(p, link) {
  return `<article class="approval-card"><span class="approval-face">${esc(p.creator.slice(0, 1))}</span>
    <span class="approval-who"><strong>${esc(p.name)}</strong><small>${esc(p.creator)}</small></span>
    <a class="approval-look" href="${esc(link(p.wallet, p.key))}" target="_blank" rel="noopener" title="Look over the project" aria-label="Look over ${esc(p.name)}">👀</a>
    <button type="button" class="toolbar-btn" data-approve-project="${esc(p.key)}" data-approve-wallet="${esc(p.wallet)}">⚸ Approve</button></article>`;
}

export function queueHtml({ others, own }, link) {
  const list = others.length ? others.map(p => queueCard(p, link)).join('') : '<p class="fp-muted">🌙 Nobody is waiting</p>';
  const mine = own.length ? `<details class="approval-own"><summary>🙋 Your own projects (${own.length})</summary>${own.map(p => queueCard(p, link)).join('')}</details>` : '';
  return list + mine;
}

export function mountApprovalQueue({ doc = document, win = window, root, minter, steward, viewer, approve, link, fetchIndex }) {
  const store = win.DecentForYouItems ||= new Map();
  let projects = [], approvals = new Map(), reading = null;
  function badge(target, count) {
    if (!target) return;
    let node = target.querySelector(':scope > .approval-badge');
    if (!node && !count) return;
    if (!node) {
      node = doc.createElement('span');
      node.className = 'approval-badge';
      node.setAttribute('role', 'status');
      target.append(node);
    }
    node.textContent = `⚸${count}`;
    node.hidden = !count;
    node.setAttribute('aria-label', `${count} published project${count === 1 ? '' : 's'} waiting for approval`);
  }
  function render() {
    const me = viewer()?.toLowerCase() || '', isSteward = !!me && me === steward().toLowerCase();
    const queue = approvalQueue(projects, approvals, steward());
    if (root) root.innerHTML = reading && !projects.length ? '<p class="fp-muted">⏳ Checking published projects…</p>' : queueHtml(queue, link);
    root?.querySelectorAll('[data-approve-project]').forEach(button => { button.disabled = !isSteward; });
    const count = isSteward ? queue.others.length : 0;
    badge(doc.getElementById('admin-tree-button'), count);
    badge(doc.getElementById('approval-queue-title'), count);
    const mine = approvedFor(projects, approvals, me);
    store.set('project-approval', mine.map(p => ({ wallet: p.wallet, key: `approved:${p.wallet}:${p.key}`,
      html: forYouApprovalCard(p), ping: `✦ ${p.name} is approved · mint time ✨` })));
    win.dispatchEvent(new win.CustomEvent('decentcanopy:for-you-items'));
  }
  async function refresh() {
    const ethers = win.ethers;
    if (!ethers || !ethers.isAddress(minter)) return;
    const run = reading = (async () => {
      const provider = new ethers.JsonRpcProvider(BASE_RPC, 8453, { staticNetwork: true });
      try {
        const next = publishedProjects(await fetchIndex());
        const read = await readApprovals({ ethers, provider, minter, projects: next });
        if (reading === run) { projects = next; approvals = read; }
      } catch (error) { console.warn('[Canopy approval queue]', error); }
      finally { provider.destroy(); if (reading === run) reading = null; render(); }
    })();
    render();
    return run;
  }
  root?.addEventListener('click', event => {
    const button = event.target.closest('[data-approve-project]');
    if (!button || button.disabled) return;
    void (async () => {
      button.disabled = true; button.textContent = '⏳ Approving…';
      try { if (await approve(button.dataset.approveWallet, button.dataset.approveProject)) await refresh(); }
      finally { render(); }
    })();
  });
  doc.addEventListener('click', event => {
    const button = event.target.closest('[data-approval-mint]');
    if (!button) return;
    doc.getElementById('canopy-for-you')?.close();
    void win.CanopySupporterMint?.open(viewer(), button.dataset.approvalMint);
  });
  win.addEventListener('decentcanopy:wallet-change', () => { render(); void refresh(); });
  win.addEventListener('decentcanopy:admin-open', () => void refresh());
  void refresh();
  return { refresh, render };
}
