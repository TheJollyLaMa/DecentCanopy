import { CREATOR_USDC } from './vendor/market/supporter-listings.mjs';
import { HASH, MINTER, NFT, SELLER } from './creator-history-index.mjs';
import { walletProvider } from './canopy-wallet.mjs';
import { CREDIT } from './creator-history-proofs.mjs';
import { creditWindow, verifyPage, WITHDRAWN, withBase } from './creator-history-reader.mjs';

export const NATIVE = '0x0000000000000000000000000000000000000000';
export const PAYOUT_ABI = ['function owed(address,address) view returns(uint256)', 'function withdrawFor(address,address)', CREDIT, WITHDRAWN];
const assets = [CREATOR_USDC, NATIVE];
const money = (eth, n, token) => `${eth.formatUnits(n, token === NATIVE ? 18 : 6).replace(/\.0$/, '')} ${token === NATIVE ? 'ETH' : 'USDC'}`;
const earning = {
  creator: ['You sold your own edition', 'Share your project listing. If it sells out, list another copy you hold.'],
  resale: ['You resold a copy', 'Choose another copy in Owned editions → List for sale. You earn when it sells.'],
  royalty: ['Creator royalty', 'A collector resold your work. You earn this royalty on each qualifying Market resale.'],
  fee: ['Market fee', 'This wallet receives the Market fee when a listing sells. This is not a personal sale.'],
};
const escapeText = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
function receiptLine(c, eth, tokens) {
  const token = tokens.find(t => t.chainId === 8453 && t.contract.toLowerCase() === NFT && t.tokenId === c.tokenId);
  const title = token?.name || 'Supporter';
  const project = c.project && !title.toLowerCase().includes(c.project.toLowerCase()) ? `${escapeText(c.project)} · ` : '';
  const date = new Date(c.timestamp * 1000).toLocaleDateString();
  return `<p><strong>${earning[c.role][0]} · ${money(eth,c.amount,c.asset)}</strong><br>` +
    `${project}${c.quantity} × ${escapeText(title)} #${c.tokenId} · ${date} ` +
    `<a class="list-held-link" href="https://basescan.org/tx/${c.tx}#eventlog" target="_blank" rel="noopener">Sale receipt ↗</a></p>`;
}

// Payouts sent from this browser, kept per wallet so the receipts archive outlives the public scan window.
const RECEIPTS = me => `decentcanopy:payout-receipts:${me}`;
export function readPayouts(storage, me) {
  try {
    const list = JSON.parse(storage?.getItem(RECEIPTS(me)) || '[]');
    return Array.isArray(list) ? list.filter(r => HASH.test(r?.tx || '') && assets.some(a => a.toLowerCase() === String(r.asset).toLowerCase()) &&
      /^\d{1,78}$/.test(String(r.amount))) : [];
  } catch { return []; }
}
export function savePayout(storage, me, receipt) {
  try { storage?.setItem(RECEIPTS(me), JSON.stringify([receipt, ...readPayouts(storage, me).filter(r => r.tx !== receipt.tx)].slice(0, 100))); }
  catch { /* private mode: the Base scan still finds recent payouts */ }
}
// One list per payout transaction, newest first; a Base log's amount wins over the browser's note.
export function payoutHistory(local, scanned) {
  const byTx = new Map(scanned.map(r => [r.tx, { tx: r.tx, asset: r.asset, amount: BigInt(r.amount), time: r.time || 0 }]));
  for (const r of local) {
    const tx = r.tx.toLowerCase(), known = byTx.get(tx);
    byTx.set(tx, { tx, asset: String(r.asset).toLowerCase(), amount: known?.amount ?? BigInt(r.amount), time: Number(r.at) || known?.time || 0 });
  }
  return [...byTx.values()].sort((a, b) => b.time - a.time);
}
// 🧾 The archive at the bottom of For You: every payout and past sale receipt this wallet can show.
export function receiptsCard(me, eth, payouts, sales, tokens = []) {
  if (!payouts.length && !sales.length) return null;
  const paid = payouts.map(r => `<li><span aria-hidden="true">💸</span> <strong>${money(eth, r.amount, r.asset)}</strong>` +
    `${r.time ? ` · ${new Date(r.time).toLocaleDateString()}` : ''} <a class="list-held-link" href="https://basescan.org/tx/${r.tx}" target="_blank" rel="noopener">Receipt ↗</a></li>`).join('');
  const sold = sales.map(c => receiptLine(c, eth, tokens)).join('');
  return { wallet: me, key: `sale:receipts:${me}:${payouts[0]?.tx || ''}:${sales[0]?.tx || ''}`, order: 100, ping: '🧾 New payment receipt',
    html: `<article class="cc-card receipts-card"><div class="cc-card-head"><span aria-hidden="true">🧾</span><strong>Payment receipts</strong>
      <button type="button" class="fp-icon-btn" data-cc-info aria-controls="for-you-receipts-about" aria-expanded="false" aria-label="Where these receipts come from">ⓘ</button></div>
      <p id="for-you-receipts-about" class="fp-info" hidden>💸 Payouts sent from this browser and recent Base history · 🏷 verified sale receipts · every line opens on BaseScan</p>
      <div class="receipts-grid">${paid ? `<section><h3>💸 Paid to your wallet</h3><ul class="receipts-list">${paid}</ul></section>` : ''}
      ${sold ? `<section><h3>🏷 Sale receipts</h3><div class="receipts-list">${sold}</div></section>` : ''}</div></article>` };
}

function balanceCards(me, eth, balances, details) {
  const items = [];
  for (const [i, amount] of balances.entries()) if (amount > 0n) {
    const token = assets[i], value = money(eth, amount, token);
    const matches = details?.current.filter(c => c.asset === token.toLowerCase()) || [];
    const remainder = amount - matches.reduce((sum,c) => sum+c.amount, 0n);
    const lines = matches.map(c => receiptLine(c, eth, details.tokens)).join('');
    const tips = [...new Set(matches.map(c => earning[c.role][1]))].map(tip => `<p>${tip}</p>`).join('');
    const status = !details ? 'Checking sale receipts on Base…' : remainder ?
      `Source not yet verified for ${money(eth,remainder,token)}. Receipts may be older or unavailable. Reopen For You to retry.` : '';
    items.push({ wallet: me, key: `proceeds:${me}:${token}:${amount}`, waiting: true, order: -10, ping: `💰 ${value} from sales · tap to withdraw`,
      html: `<article class="cc-card proceeds-card"><div class="cc-card-head"><span aria-hidden="true">💰</span><strong>Sale proceeds · ${value}</strong></div>
        <p>🎉 Credited to you on Base · one press sends it to your wallet.</p>
        ${lines}${tips}${status ? `<p>${status}</p>` : ''}
        <button type="button" class="toolbar-btn proceeds-collect" data-payout="${token}" data-payee="${me}">🎉 Collect ${value} 💰</button><small role="status"></small></article>` });
  }
  return items;
}

async function saleDetails(win, me, eth, balances, through) {
  const owed = new Map(assets.map((token,i) => [token.toLowerCase(), balances[i]]));
  const { hints, waiting, left, withdrawals = [] } = await creditWindow(me, eth, through, owed);
  // Older checkpoint receipts can explain past earnings, but cannot prove an
  // outstanding share across a gap in the withdrawal history.
  if (hints.length < 12 && [...left.values()].some(n => n > 0n) && win.fetch) {
    try {
      const response = await win.fetch('data/supporter-purchases.json', { signal: AbortSignal.timeout(6000) });
      if (!response.ok) throw Error('Purchase checkpoint unavailable.');
      const index = await response.json();
      if (index.chainId !== 8453 || !Array.isArray(index.hints)) throw Error('Invalid purchase checkpoint.');
      for (const { tx } of index.hints.slice(-12).reverse()) {
        if (HASH.test(tx) && !hints.some(h => h.tx === tx.toLowerCase())) hints.push({tx:tx.toLowerCase()});
        if (hints.length === 12) break;
      }
    } catch (error) { console.warn('[Canopy older sales]', error); }
  }
  const { credits } = await verifyPage(hints, me, eth);
  const current = [], history = [];
  for (const c of credits.sort((a,b) => b.block-a.block || b.index-a.index)) {
    if (!owed.has(c.asset) || c.block > through) continue;
    const log = waiting.get(`${c.tx}:${c.index}`);
    if (log?.block === c.block && log.asset === c.asset && log.amount === c.amount && left.get(c.asset) >= 0n) current.push(c);
    else history.push(c);
  }
  let tokens = [];
  if (credits.length && win.CanopySupporterDNFTs) {
    try { tokens = (await win.CanopySupporterDNFTs.load()).tokens; }
    catch (error) { console.warn('[Canopy sale titles]', error); }
  }
  const projects = win.GTPData?.getProjects().filter(n => n.creatorProjectKey && n.creatorCid && !n.creatorDraft);
  if (credits.length && projects?.length) {
    try {
      const ids = [...new Set(credits.map(c=>c.tokenId))];
      const hashes = await withBase(eth, provider => {
        const minter = new eth.Contract(MINTER, ['function productProject(uint256) view returns(bytes32)'], provider);
        return Promise.all(ids.map(id=>minter.productProject(id, {blockTag:through})));
      });
      for (const c of credits) {
        const hash = hashes[ids.indexOf(c.tokenId)];
        c.project = projects.find(n => n.creatorRecord?.wallet === c.creator && eth.id(n.id) === hash)?.name;
      }
    } catch (error) { console.warn('[Canopy sale projects]', error); }
  }
  let payouts = withdrawals.slice(0, 12);
  if (payouts.length) {
    try {
      const blocks = [...new Set(payouts.map(w => w.block))];
      const found = await withBase(eth, provider => Promise.all(blocks.map(n => provider.getBlock(n))));
      payouts = payouts.map(w => ({ ...w, time: Number(found[blocks.indexOf(w.block)]?.timestamp || 0) * 1000 }));
    } catch (error) { console.warn('[Canopy payout dates]', error); }
  }
  return { current, history, tokens, withdrawals: payouts };
}

export function mountSaleInbox({ win = window, doc = document } = {}) {
  const dialog = doc.getElementById('canopy-for-you'), store = win.DecentForYouItems ||= new Map();
  const viewer = () => win.decentCanopyWallet?.chainId === 8453 && win.decentCanopyWallet.address?.toLowerCase();
  let generation = 0, pending = false, checking = null, scanned = { me: '', payouts: [], sales: [], tokens: [] };
  const publish = items => { store.set('sale-proceeds', items); win.dispatchEvent(new win.CustomEvent('decentcanopy:for-you-items')); };
  const archive = me => {
    const last = scanned.me === me ? scanned : { payouts: [], sales: [], tokens: [] };
    const card = receiptsCard(me, win.ethers, payoutHistory(readPayouts(win.localStorage, me), last.payouts), last.sales, last.tokens);
    return card ? [card] : [];
  };
  async function refresh(passive = false) {
    const me = viewer(), eth = win.ethers, run = ++generation;
    if (!eth?.isAddress(me)) return publish([]);
    const previous = (store.get('sale-proceeds') || []).filter(item => item.wallet === me);
    let balances, through;
    try {
      balances = await withBase(eth, async provider => {
        through = await provider.getBlockNumber();
        const market = new eth.Contract(SELLER, PAYOUT_ABI, provider);
        return Promise.all(assets.map(token => market.owed(me, token, { blockTag: through })));
      });
    } catch (error) {
      console.warn('[Canopy sale credits]', error);
      if (run !== generation || me !== viewer()) return;
      const waiting = previous.filter(item => item.waiting);
      return publish([{ wallet: me, key: `proceeds-unavailable:${me}`, ping: 'Sale proceeds could not be checked',
        html: `<p>Sale proceeds could not be checked. ${waiting.length ? 'Showing the last known balance. ' : ''}Reopen For You to retry.</p>` },
        ...waiting, ...archive(me)]);
    }
    if (run !== generation || me !== viewer()) return;
    // Don't rebuild the dialog or scan receipt history every minute for unchanged balances.
    const items = balanceCards(me, eth, balances);
    const credits = previous.filter(item => !item.key.startsWith('sale:'));
    if (passive && credits.length === items.length && credits.every((item, i) => item.key === items[i].key)) return;
    publish([...items, ...archive(me)]);
    let details;
    try {
      details = await saleDetails(win, me, eth, balances, through);
    } catch (error) {
      console.warn('[Canopy sale inbox]', error);
      details = null;
    }
    if (run !== generation || me !== viewer()) return;
    if (details) scanned = { me, payouts: details.withdrawals, sales: details.history, tokens: details.tokens };
    publish([...balanceCards(me, eth, balances, details || { current: [], history: [], tokens: [] }), ...archive(me)]);
  }
  dialog?.addEventListener('click', async event => {
    const b = event.target.closest('[data-payout]');
    if (!b || pending) return;
    const me = b.dataset.payee, token = b.dataset.payout, eth = win.ethers, status = b.nextElementSibling;
    let provider;
    generation++;
    pending = b.disabled = true;
    try {
      if (viewer() !== me || ![CREATOR_USDC,NATIVE].includes(token)) throw Error('Reconnect the recipient on Base.');
      provider = new eth.BrowserProvider(walletProvider(win), 'any');
      const signer = await provider.getSigner(me);
      if ((await provider.getNetwork()).chainId !== 8453n || (await signer.getAddress()).toLowerCase() !== me) throw Error('Select the recipient on Base.');
      const market = new eth.Contract(SELLER, PAYOUT_ABI, signer), amount = await market.owed(me, token);
      if (!amount) { status.textContent = 'Already released.'; await refresh(); return; }
      status.textContent = 'Confirm delivery to your wallet…';
      const tx = await market.withdrawFor(me, token);
      status.textContent = `Submitted ${tx.hash}. Checking Base…`; await tx.wait(2);
      savePayout(win.localStorage, me, { tx: tx.hash.toLowerCase(), asset: token.toLowerCase(), amount: String(amount), at: Date.now() });
      status.textContent = '🎉 In your wallet';
      const value = money(eth, amount, token);
      const image = dialog?.querySelector('.fp-avatar img')?.src || '';
      const party = import('./publish-celebration.mjs').then(m => m.publicationCelebration({ host: dialog, image, title: `💰 ${value} is in your wallet`,
        caption: '🎉 Proceeds collected', note: '🧾 Receipt saved at the bottom of For You',
        glyphs: ['💰', '🪙', '✨', '🎉', '🌱', '⚸', '💸', '🎁'], clearing: '🌲 💰 🪙 ✨ 🎉 🌳 🌲' }))
        .catch(error => console.warn('[Canopy payout celebration]', error));
      await Promise.all([refresh(), party]);
      const receipts = (store.get('sale-proceeds') || []).find(item => item.key.startsWith(`sale:receipts:${me}:`));
      if (receipts && dialog.open) win.dispatchEvent(new win.CustomEvent('decentcanopy:for-you-open', { detail: { focus: receipts.key } }));
    } catch (error) { status.textContent = error.shortMessage || error.message; }
    finally { provider?.destroy(); pending = b.disabled = false; }
  });
  let checkedAt = 0;
  const check = (passive = false) => {
    checkedAt = Date.now();
    const result = refresh(passive);
    checking = result;
    return result.finally(() => { if (checking === result) checking = null; });
  };
  dialog?.addEventListener('toggle', () => { if (dialog.open && !pending) void check(); });
  win.addEventListener('decentcanopy:wallet-change', () => { publish([]); void check(); });
  const recheck = () => {
    if (viewer() && !doc.hidden && !pending && !checking && Date.now() - checkedAt >= 5000) void check(true);
  };
  win.addEventListener('focus', recheck);
  doc.addEventListener('visibilitychange', recheck);
  win.setInterval(recheck, 60000);
  void check();
}
