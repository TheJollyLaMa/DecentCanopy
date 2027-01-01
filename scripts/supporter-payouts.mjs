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
    items.push({ wallet: me, key: `proceeds:${me}:${token}:${amount}`, waiting: true, ping: `💰 ${value} from sales · tap to withdraw`,
      html: `<article class="cc-card"><strong>Sale proceeds · ${value}</strong><p>Credited on Base, not yet in your wallet.</p>
        ${lines}${tips}${status ? `<p>${status}</p>` : ''}
        <button type="button" class="toolbar-btn" data-payout="${token}" data-payee="${me}">Withdraw ${value}</button><small role="status"></small></article>` });
  }
  return items;
}

async function saleDetails(win, me, eth, balances, through) {
  const owed = new Map(assets.map((token,i) => [token.toLowerCase(), balances[i]]));
  const { hints, waiting, left } = await creditWindow(me, eth, through, owed);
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
  return { current, history, tokens };
}

export function mountSaleInbox({ win = window, doc = document } = {}) {
  const dialog = doc.getElementById('canopy-for-you'), store = win.DecentForYouItems ||= new Map();
  const viewer = () => win.decentCanopyWallet?.chainId === 8453 && win.decentCanopyWallet.address?.toLowerCase();
  let generation = 0, pending = false, checking = null;
  const publish = items => { store.set('sale-proceeds', items); win.dispatchEvent(new win.CustomEvent('decentcanopy:for-you-items')); };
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
        ...waiting]);
    }
    if (run !== generation || me !== viewer()) return;
    // Don't rebuild the dialog or scan receipt history every minute for unchanged balances.
    const items = balanceCards(me, eth, balances);
    const credits = previous.filter(item => !item.key.startsWith('sale:'));
    if (passive && credits.length === items.length && credits.every((item, i) => item.key === items[i].key)) return;
    publish(items);
    let details;
    try {
      details = await saleDetails(win, me, eth, balances, through);
    } catch (error) {
      console.warn('[Canopy sale inbox]', error);
      details = { current: [], history: [], tokens: [] };
    }
    if (run !== generation || me !== viewer()) return;
    const cards = balanceCards(me, eth, balances, details);
    for (const c of details.history) {
      cards.push({ wallet: me, key: `sale:${c.tx}:${c.index}`, ping: earning[c.role][0],
        html: `<article class="cc-card"><strong>Sale history · not a balance</strong>${receiptLine(c,eth,details.tokens)}<p>${earning[c.role][1]}</p></article>` });
    }
    publish(cards);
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
      const market = new eth.Contract(SELLER, PAYOUT_ABI, signer);
      if (!await market.owed(me, token)) { status.textContent = 'Already released.'; await refresh(); return; }
      status.textContent = 'Confirm delivery to your wallet…';
      const tx = await market.withdrawFor(me, token);
      status.textContent = `Submitted ${tx.hash}. Checking Base…`; await tx.wait(2);
      await refresh();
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
