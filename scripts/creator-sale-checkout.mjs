import { projectEmblem } from './canopy-emblems.mjs';
import { loadPublishedCreator } from './published-creator.mjs';

const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
const base = Object.freeze({ chainId: 8453, collectionAddress: '0xe63EC9f8228720bAAC2fD528C0A6d06B3Dc5439B',
  minterAddress: '0x3E62Ef3E204799fFD658B37b32Ff8A359c0AF4aD', listingsAddress: '0x77a4D39E1926dB9870De6172aB8079c2CfA68946' });
export function officialEmblem(row) {
  const emblem = projectEmblem(row);
  return row.source === 'Official collection escrow' && same(row.market, '0x31b07b83e99A9bdF379bf40225b8A80d3804C89d') &&
    emblem && row.href === emblem.url && emblem;
}
export function projectBuyerSupported(row) {
  return row.source === 'Creator project listing' && same(row.minter, base.minterAddress) &&
    same(row.collection, base.collectionAddress) && same(row.market, base.listingsAddress);
}
export function matchesQuote(row, q, creator, ethers) {
  return q.listingId === row.listingId && q.tokenId === row.tokenId && q.projectKey === row.projectKey &&
    same(q.seller, creator) && same(q.payToken, row.payToken) && q.symbol === row.symbol && q.decimals === row.decimals &&
    q.quantity === '1' && q.priceUnits === row.priceUnits && ethers.parseUnits(q.total, q.decimals) === BigInt(row.priceUnits);
}

// Reconciliation must remain available even when the last edition has sold
// out. A local journal is never rendered as an offer and cannot authorize a buy.
export function pendingCheckouts(creator) {
  const saved = [];
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(`decentmarket:supporter-purchase:8453:${base.listingsAddress.toLowerCase()}:`) || key.includes(':receipt:')) continue;
      const s = JSON.parse(localStorage.getItem(key));
      if (s?.pending && s.version === 2 && same(s.creator, creator) && same(s.listings, base.listingsAddress) &&
        same(s.minter, base.minterAddress) && same(s.collection, base.collectionAddress)) saved.push(s);
    }
  } catch { /* Storage not available; the buyer will refuse to send without a journal. */ }
  return saved;
}

export function openProjectCheckout(creator, row, trigger, pending = null) {
  if (!pending && !projectBuyerSupported(row)) throw new Error('Unsupported project deployment');
  if (document.querySelector('[data-project-checkout][open]')) return;
  const expectedBuyer = window.decentCanopyWallet?.address;
  const dialog = document.createElement('dialog');
  dialog.dataset.projectCheckout = '';
  dialog.className = 'creator-sale-dialog'; dialog.setAttribute('aria-label', 'Base project checkout');
  dialog.innerHTML = `<h2>Buy a project Supporter edition</h2><p data-summary></p>
    <p role="status" aria-live="polite"></p><button type="button" data-action class="toolbar-btn">Connect MetaMask on Base</button>
    <section data-recovery hidden><label>Pending transaction hash (if not saved)<input maxlength="66" autocomplete="off"></label>
      <button type="button" data-reconcile class="toolbar-btn">Verify receipt only</button></section>
    <button type="button" data-reset class="toolbar-btn" hidden>Discard previous unsubmitted quote</button>
    <button type="button" data-back class="toolbar-btn">Back to editions</button>`;
  const button = key => dialog.querySelector(`[data-${key}]`), status = dialog.querySelector('[role=status]');
  const action = button('action'), recovery = button('recovery'), input = dialog.querySelector('input');
  const id = pending?.listingId || row.listingId, projectKey = pending?.projectKey || row.projectKey;
  if (pending) dialog.querySelector('h2').textContent = 'Reconcile an earlier wallet request';
  button('summary').textContent = pending ? `Listing #${id} · no new transaction can be sent here.` :
    `${row.title} · one edition of #${row.tokenId} · ${window.ethers.formatUnits(row.priceUnits, row.decimals)} ${row.symbol}, plus Base gas.`;
  status.textContent = 'Connecting does not sign or purchase. A USDC approval, if needed, is a separate wallet step.';
  let busy = false, provider, client, buyer, raw, signer, journalKey, complete = false;
  function showControls() {
    const session = journalKey && JSON.parse(localStorage.getItem(journalKey));
    recovery.hidden = !session?.pending;
    button('reset').hidden = !client || !session || Boolean(session.pending) || Boolean(pending);
    action.hidden = complete || Boolean(buyer && (pending || session?.pending));
    if (buyer) action.textContent = 'Continue in MetaMask';
    if (session?.pending) {
      input.value ||= session.pending.hash || '';
      status.textContent = 'A transaction is pending or unknown. Verify its exact receipt; do not send again.';
    }
  }
  async function check() {
    const [accounts, chain] = await Promise.all([raw.request({ method: 'eth_accounts' }), raw.request({ method: 'eth_chainId' })]);
    if (!dialog.open || (expectedBuyer && !same(expectedBuyer, buyer)) || !same(accounts[0], buyer) || BigInt(chain) !== 8453n || !same(await signer.getAddress(), buyer)) {
      throw new Error('Wallet or network changed. Close and review again on Base.');
    }
  }
  async function work(fn) {
    if (busy) return;
    busy = true;
    dialog.querySelectorAll('button,input').forEach(b => { b.disabled = true; });
    try { await fn(); }
    catch (err) { status.textContent = err.shortMessage || err.message; }
    finally {
      busy = false; dialog.querySelectorAll('button,input').forEach(b => { b.disabled = false; });
      try { showControls(); } catch { action.hidden = true; status.textContent = 'Purchase progress is unreadable; do not resend.'; }
    }
  }
  async function locked(fn) {
    if (!navigator.locks) throw new Error('This browser lacks cross-tab purchase locking; use DecentMarket.');
    return navigator.locks.request(`supporter-purchase:${base.listingsAddress.toLowerCase()}:${buyer.toLowerCase()}:${id}`,
      { ifAvailable: true }, lock => { if (!lock) throw new Error('Another tab is checking this purchase'); return fn(); });
  }
  function result(r) {
    complete = r.completed === 'purchase';
    if (complete) window.dispatchEvent(new Event('decentcanopy:purchase-confirmed'));
    status.textContent = complete ? `Purchase verified on Base: ${r.hash}` : r.completed === 'approve' ?
      `Approval verified: ${r.hash}. Purchase requires a separate confirmation.` : r.reverted ?
        'Transaction reverted; no purchase completed.' : r.pending ? 'Waiting for two canonical confirmations.' : 'Cancelled. No new transaction.';
  }
  async function connect() {
    const legacy = window.ethereum;
    raw = (legacy?.providers || [legacy]).find(p => p?.isMetaMask && !p.isRabby && !p.isBraveWallet && !p.isCoinbaseWallet);
    if (!raw) throw new Error('Enable MetaMask or open this page in its mobile browser.');
    if (!navigator.locks) throw new Error('Use a browser with cross-tab purchase locking.');
    const accounts = await raw.request({ method: 'eth_accounts' });
    const [address] = accounts.length ? accounts : await raw.request({ method: 'eth_requestAccounts' });
    if (!window.ethers.isAddress(address) || BigInt(await raw.request({ method: 'eth_chainId' })) !== 8453n) throw new Error('Select your buyer account on Base in MetaMask and retry.');
    if (pending && !same(pending.buyer, address)) throw new Error('Select the original buyer wallet to reconcile.');
    const { SupporterPurchase, purchaseJournalKey } = await import('./vendor/market/supporter-purchase.mjs');
    provider = new window.ethers.BrowserProvider(raw, 'any');
    signer = await provider.getSigner(address);
    buyer = address;
    journalKey = purchaseJournalKey(base, buyer, id);
    client = new SupporterPurchase({ config: base, creator, projectKey, listingId: id, quantity: pending?.quantity || '1' }, {
      provider, storage: localStorage, getWallet: async () => ({ address: buyer, signer, check }),
      confirm: q => {
        if (pending || !matchesQuote(row, q, creator, window.ethers)) throw new Error('Edition, asset or price changed. Close and refresh the orbit.');
        return true; // The image and Buy button authorize only this exact displayed one-edition quote.
      },
    });
    await check();
    status.textContent = 'Connected. Review the quote before signing anything.';
  }
  const next = () => work(async () => {
    if (!client) await connect();
    if (pending || complete) return;
    if (client.read({ address: buyer }).session?.pending) return;
    const { record } = await loadPublishedCreator(creator);
    if (!record.projects.some(p => p.key === projectKey)) throw new Error('Project is no longer in the current signed publication.');
    status.textContent = 'Checking current terms and custody. Wait for the wallet step and its receipt; do not resend.';
    result(await locked(() => client.execute()));
  });
  action.onclick = next;
  button('reconcile').onclick = () => work(async () => result(await locked(() => client.reconcile(input.value.trim() || undefined))));
  button('reset').onclick = () => work(async () => {
    if (!window.confirm('Discard this unsubmitted quote? No transaction or allowance is revoked.')) return;
    await locked(() => client.reset()); status.textContent = 'Quote archived. Existing token allowances are unchanged.';
  });
  dialog.addEventListener('cancel', e => { if (busy) e.preventDefault(); });
  button('back').onclick = () => dialog.close();
  dialog.addEventListener('close', () => { provider?.destroy(); dialog.remove(); trigger?.focus(); }, { once: true });
  document.body.append(dialog); dialog.showModal();
  if (!pending) void next();
}
