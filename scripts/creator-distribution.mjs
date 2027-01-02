import { NFT } from './supporter-connections.mjs';
import { canopySupporters } from './canopy-emblems.mjs';
import { goManifest } from './creator-qr-rules.mjs';
import { mintWallet, mintConfig, offerUnits } from './supporter-mint-session.mjs';
import { prepareImage, pinLocalFile } from './creator-project-art.mjs';
import { sameWallet, walletProvider } from './canopy-wallet.mjs';
import { usesCanopyNode } from './canopy-local-node.mjs';
import { showArt, chainTokenArt } from './supporter-art.mjs';
import { uploadPublicImage, walletSigner, IMAGE_UPLOAD_SERVICE } from './creator-image-upload.mjs';
import { createBrowserIpfsUploader } from './vendor/busking/ipfs-upload.mjs';
import { baseFeeQuote } from './vendor/market/creator-supporter.mjs';
import { publicationCelebration } from './publish-celebration.mjs';
import { BASKETS, STANDARDS, MAX_ASSETS, units, shownUnits, ipfsUri, assetRows, basketMetadata, basketSaveMessage,
  draftKey, draftFile, restoreDraft, mintBasket } from './basket-mint.mjs';

const balances = ['function balanceOfBatch(address[],uint256[]) view returns(uint256[])'];
const abi = [
  ['function decimals() view returns(uint8)','function balanceOf(address) view returns(uint256)'],
  ['function ownerOf(uint256) view returns(address)'],
  ['function balanceOf(address,uint256) view returns(uint256)']
];
const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
// DecentBusking's batch pin URL is issued only to its owner wallet (TheJollyLaMa).
const BATCH_OWNER = '0x807061df657a7697c04045da7d16d941861caabc';
const PIN_CACHE = 'decentcanopy:basket-pins';
const TOKEN_DRAG = 'application/x-decent-basket-token';
const basketArt = new URL('../assets/creator-canopy/logos/decent-baskets.webp', import.meta.url).href;
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
const short = address => `${address.slice(0,6)}…${address.slice(-4)}`;
const usdc = value => value === null || value === undefined ? '—' : `${shownUnits(value,6)} USDC`;
const STEPS = [['choose','🧺','Choose tokens'],['dress','🎨','Dress the basket'],['price','🏷️','Price'],['mint','🚀','Mint']];
const PROGRESS = [['pin','📌','Pin art and basket file to IPFS'],['approve','✅','Approve the basket contract'],
  ['pack','🧺','Pack your tokens on Base'],['confirm','🔎','Read your basket number']];
const UPLOAD = { prepare:'preparing…', wallet:'✍️ sign the free upload in your wallet (no gas)', upload:'⬆️ uploading…', verify:'checking…', done:'pinned' };

export async function checkedAsset(eth, provider, owner, input, chosen) {
  const kind = input.kind === 'supporter' ? 2 : Number(input.kind);
  const token = input.kind === 'supporter' ? NFT : eth.getAddress(input.token).toLowerCase();
  const id = kind === 0 ? '0' : input.id;
  if (!STANDARDS[kind] || token === eth.ZeroAddress || !/^(0|[1-9]\d{0,77})$/.test(id) || BigInt(id) >= 2n**256n)
    throw Error('Check the Base contract and token ID.');
  if (chosen.some(a => a.token === token && (a.kind !== kind || a.id === id))) throw Error('Already included. Change its amount in the basket.');
  if (chosen.length >= MAX_ASSETS) throw Error(`A basket can contain up to ${MAX_ASSETS} assets.`);
  const asset = new eth.Contract(token, [...abi[kind],'function supportsInterface(bytes4) view returns(bool)'],provider);
  if (kind && !await asset.supportsInterface(kind === 1 ? '0x80ac58cd' : '0xd9b67a26')) throw Error(`Not a ${STANDARDS[kind]} contract.`);
  const decimals = kind === 0 ? Number(await asset.decimals()) : 0;
  const amount = kind === 1 ? 1n : units(input.quantity,decimals);
  const held = kind === 1 ? ((await asset.ownerOf(id)).toLowerCase() === owner ? 1n : 0n) :
    kind === 0 ? await asset.balanceOf(owner) : await asset.balanceOf(owner,id);
  if (held < amount) throw Error('Not enough in your connected wallet. Listed copies are held by the Market.');
  return {kind,token,id,amount:String(amount),decimals,held:String(held)};
}

async function heldOf(eth, provider, owner, {kind, token, id}) {
  const asset = new eth.Contract(token, abi[kind], provider);
  if (kind === 1) return (await asset.ownerOf(id)).toLowerCase() === owner ? 1n : 0n;
  return BigInt(kind === 0 ? await asset.balanceOf(owner) : await asset.balanceOf(owner,id));
}

const mediaUrl = value => {
  if (window.CanopySupporterModel?.mediaUrl) return window.CanopySupporterModel.mediaUrl(value);
  if (typeof value !== 'string') return '';
  if (value.startsWith('ipfs://')) value = `https://ipfs.io/ipfs/${value.slice(7)}`;
  return /^https:\/\//.test(value) ? value : '';
};
const snapshot = () => window.CanopySupporterDNFTs?.load ? window.CanopySupporterDNFTs.load()
  : fetch('data/supporter-dnfts.json',{cache:'no-store',signal:AbortSignal.timeout(15000)}).then(r => r.ok ? r.json() : null);
const lowest = prices => prices.reduce((min, p) => min === null || p < min ? p : min, null);

// The creator's Supporter tokens with front art and their lowest active Market price (Base USDC units).
async function holdings(eth, provider, owner) {
  const catalog = new Map(canopySupporters.map(item => [item.tokenId,
    {id:item.tokenId, title:`${item.name} ${item.version || ''}`.trim(), art:item.icon ? [item.icon] : [],
      price:/priceUSDC=(\d{1,20})/.exec(item.url || '')?.[1] ? BigInt(/priceUSDC=(\d{1,20})/.exec(item.url)[1]) : null}]));
  const [manifest, snap] = await Promise.all([goManifest().catch(() => null), snapshot().catch(() => null)]);
  for (const t of snap?.tokens || []) {
    if (t.chainId !== 8453 || !same(t.contract, NFT) || !/^\d{1,20}$/.test(t.tokenId)) continue;
    const had = catalog.get(t.tokenId), front = mediaUrl(t.image);
    const listed = (t.listings || []).filter(l => l.active && same(l.priceToken, USDC) && /^\d{1,20}$/.test(l.priceAmount || '') &&
      BigInt(l.available || 0) > 0n).map(l => BigInt(l.priceAmount));
    catalog.set(t.tokenId, {id:t.tokenId, title:t.name || had?.title || `Supporter #${t.tokenId}`,
      art:[...(front ? [front] : []), ...(had?.art || [])], price:lowest(listed) ?? had?.price ?? null});
  }
  for (const e of manifest?.editions || []) {
    const token = e.entity?.split(':').at(-1);
    if (!/^\d{1,20}$/.test(token) || e.entity !== `supporter-edition:8453:${NFT}:${token}`) continue;
    if (!catalog.has(token)) catalog.set(token,{id:token, title:e.name || `Supporter #${token}`, art:[], price:null});
  }
  const ids = [...catalog.keys()].sort((a,b) => Number(a) - Number(b));
  const owned = await new eth.Contract(NFT,balances,provider).balanceOfBatch(ids.map(()=>owner),ids);
  return { rows:ids.flatMap((id,i)=>owned[i] ? [{...catalog.get(id),held:BigInt(owned[i])}] : []), partial:!manifest?.editions && !snap };
}

async function imageData(file) {
  const blob = await prepareImage(file,{allowGif:true});
  return new Promise((resolve,reject)=>{
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
}
function dataBlob(url) {
  const [head, body] = url.split(','), bytes = Uint8Array.from(atob(body), c => c.charCodeAt(0));
  return new Blob([bytes],{type:head.slice(5).split(';')[0]});
}
async function defaultFront() {
  const response = await fetch(basketArt);
  if (!response.ok) throw Error('The basket artwork could not load. Choose your own front image.');
  return new Blob([await response.arrayBuffer()],{type:'image/webp'});
}
const digest = async blob => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))]
  .map(b => b.toString(16).padStart(2,'0')).join('');
function pinCache() { try { return JSON.parse(localStorage.getItem(PIN_CACHE) || '{}') || {}; } catch { return {}; } }
function rememberPin(key, uri) {
  const cache = Object.entries({...pinCache(), [key]:uri}).slice(-40);
  try { localStorage.setItem(PIN_CACHE, JSON.stringify(Object.fromEntries(cache))); } catch { /* a re-pin only costs a signature */ }
}
const declined = error => error?.code === 4001 || error?.code === 'ACTION_REJECTED' || /user (rejected|denied)/i.test(error?.message || '');

function info(key, label, text) {
  return `<button type="button" class="basket-i" popovertarget="basket-i-${key}" aria-label="${esc(label)}">ⓘ</button>
    <span popover id="basket-i-${key}" class="basket-pop" role="note"><strong>${esc(label)}</strong>${text}</span>`;
}

function open(owner, tab = 'drop') {
  const dialog = document.createElement('dialog');
  dialog.className = 'creator-distribution';
  dialog.setAttribute('aria-label','Creator distribution');
  dialog.innerHTML = `<nav>
      <button data-tab="drop" aria-pressed="true"><img src="assets/creator-canopy/logos/airdrop-wheel.webp" alt="">Airdrop</button>
      <button data-tab="basket" aria-pressed="false"><img src="${basketArt}" alt="">Baskets</button>
      <button data-close aria-label="Close distribution">✕</button></nav>
    <section data-drop><small data-loading aria-live="polite">Loading Decent Airdrop…</small>
      <iframe inert title="Decent Airdrop on Base" referrerpolicy="no-referrer"
        sandbox="allow-scripts allow-forms allow-same-origin" src="https://thejollylama.github.io/DecentAirdrop/"></iframe></section>
    <form class="basket-studio" hidden novalidate>
      <header class="basket-hero"><img src="${basketArt}" alt="">
        <div><h2>DecentBaskets</h2><p>Pack tokens you hold into one NFT on Base.</p></div>
        ${info('about','About DecentBaskets',`One basket NFT holds 1–32 of your tokens. Transfer or sell it sealed, or unpack it to get the originals back.
          <a href="https://basescan.org/address/${BASKETS}#code" target="_blank" rel="noopener noreferrer">📜 Verified contract</a>`)}
      </header>
      <ol class="basket-roadmap">${STEPS.map(([key,icon,label],i) => `<li data-road="${key}"><a href="#basket-${key}">
        <span class="basket-road-icon" aria-hidden="true">${icon}</span><span>${i+1} · ${label}</span></a></li>`).join('')}</ol>
      <section class="basket-step" id="basket-choose">
        <h3><span class="basket-num">1</span>🧺 Choose tokens ${info('choose','Choosing tokens',`Drag a square into the basket, tap it, or focus it and press Enter.
          Only copies in your wallet count; listed copies are held by the Market. Nothing moves until you mint.`)}</h3>
        <div class="basket-pick">
          <div class="basket-tray-wrap"><p class="basket-kicker">Your tokens on Base</p>
            <ul class="basket-tray" aria-label="Your tokens"></ul><small data-inventory aria-live="polite"></small></div>
          <div class="basket-drop" data-basket-drop aria-label="Basket">
            <p class="basket-empty">🧺 Drop tokens here<small>or tap a square</small></p>
            <table class="basket-table" hidden><caption class="sr-only">Tokens in your basket</caption>
              <thead><tr><th scope="col"><span class="sr-only">Art</span></th><th scope="col">Title</th><th scope="col">Token</th>
                <th scope="col">Regular price</th><th scope="col">Amount</th><th scope="col"><span class="sr-only">Remove</span></th></tr></thead>
              <tbody></tbody></table>
            <small class="basket-count" data-count></small>
          </div>
        </div>
        <details class="basket-more"><summary>＋ Another Base token</summary>
          <div class="basket-line">
            <label>Asset<select name="kind"><option value="supporter">Supporter</option>
              <option value="0">ERC-20</option><option value="1">ERC-721</option><option value="2">ERC-1155</option></select></label>
            <label hidden>Base contract<input name="token" placeholder="0x…" autocomplete="off"></label>
            <label>Token ID<input name="id" inputmode="numeric" autocomplete="off"></label>
            <label>Quantity<input name="quantity" value="1" inputmode="decimal" autocomplete="off"></label>
            <button type="button" data-add>＋ Add</button>
          </div></details>
      </section>
      <section class="basket-step" id="basket-dress">
        <h3><span class="basket-num">2</span>🎨 Dress the basket ${info('dress','Basket art',`The front shows on the Market and in wallets; the back is optional.
          The neon basket is used until you choose your own. PNG, JPEG, WebP or GIF.`)}</h3>
        <div class="basket-dress">
          <div class="basket-faces">${['front','back'].map(side => `<div class="basket-face" data-image-drop>
            <img data-preview="${side}" alt="${side === 'front' ? 'Front' : 'Back'} preview" ${side === 'back' ? 'hidden' : ''}>
            <span class="basket-face-label">${side === 'front' ? '🖼️ Front' : '🔄 Back · optional'}</span>
            <label class="basket-face-pick">📷 Choose<input type="file" name="${side}" accept="image/png,image/jpeg,image/webp,image/gif"></label>
            <button type="button" class="basket-face-clear" data-clear="${side}" hidden aria-label="Remove ${side} image">✕</button></div>`).join('')}</div>
          <div class="basket-words">
            <label>Name<input name="title" maxlength="80" required placeholder="e.g. Founders’ picnic" autocomplete="off"></label>
            <label>Story <small>(optional)</small><textarea name="description" maxlength="1000" rows="3"></textarea></label>
          </div>
        </div>
      </section>
      <section class="basket-step" id="basket-price">
        <h3><span class="basket-num">3</span>🏷️ Price ${info('price','Price and royalty',`Set a Base USDC price to list the basket as it mints, or leave it blank to keep it unlisted.
          Your first sale pays no Agency fee. Later resales of the packed basket pay 10% to DecentAgency; each token inside keeps its own royalty.`)}</h3>
        <div class="basket-price"><label>Base USDC<input name="price" inputmode="decimal" placeholder="Unlisted" autocomplete="off"></label>
          <small data-price-hint></small></div>
      </section>
      <section class="basket-step" id="basket-mint">
        <h3><span class="basket-num">4</span>🚀 Mint ${info('mint','What one press does',`Pins the art and basket file to IPFS, approves the basket contract only if it is not approved yet,
          then packs your tokens into one basket NFT on Base. Your wallet asks you to confirm each step; nothing moves until the pack confirms.`)}</h3>
        <ol class="basket-progress" hidden>${PROGRESS.map(([key,icon,label]) => `<li data-progress="${key}" data-state="idle">
          <span aria-hidden="true">${icon}</span><span>${label}</span><small></small></li>`).join('')}</ol>
        <button type="submit" class="basket-mint" data-mint>🚀 Mint basket</button>
        <p class="basket-draft-row"><small data-autosave>💾 Autosaves on this device</small>
          <a href="#" data-save-file>⤓ Save draft file</a>
          <label class="basket-open">↥ Open draft file<input type="file" data-open-draft accept="application/json,.json"></label></p>
      </section>
    </form><p role="status" aria-live="polite"></p>`;
  const $ = sel => dialog.querySelector(sel), form = $('form'), fields = form.elements;
  const frame = $('iframe');
  // The form can paint before its wallet and row handlers have loaded.
  frame.addEventListener('load', () => {
    frame.inert = false;
    $('[data-loading]').hidden = true;
  }, { once:true });
  document.body.append(dialog);
  const status = $('[role=status]'), tray = $('.basket-tray'), tbody = $('tbody'), mintButton = $('[data-mint]');
  const state = { name:'', description:'', front:'', back:'', price:'', items:[] }, tokens = new Map();
  let wallet, loading = false, ready = false, busy = false, minted = null, saveTimer;
  const current = window.decentCanopyWallet, provider = walletProvider();
  const close = () => dialog.close();
  const changed = () => {
    if (!sameWallet(current,window.decentCanopyWallet) || provider!==walletProvider()) close();
  };
  const say = text => { status.textContent = text; };
  // The header orb sits behind this modal, so the Baskets link offers the same connect press here.
  const connectButton = () => Object.assign(document.createElement('button'), { type:'button', className:'basket-connect',
    textContent:'🔗 Connect wallet', onclick:async () => {
      if (window.CanopyWalletAccounts?.available?.().length) return document.getElementById('wallet-connect-button')?.click();
      const { walletAppRow } = await import('./wallet-app-links.mjs');
      $('[data-inventory]').replaceChildren(walletAppRow(document));
    } });
  $('[data-close]').onclick = close;
  window.addEventListener('decentcanopy:wallet-change',changed);
  dialog.onclose = () => {
    window.removeEventListener('decentcanopy:wallet-change',changed);
    clearTimeout(saveTimer);
    wallet?.provider.destroy();
    dialog.remove();
  };
  const check = async () => {
    if (!owner) throw Error('Connect a wallet on Base to pack your tokens.');
    wallet ||= mintWallet(owner);
    await wallet.check();
    if (!dialog.open) throw Error('Basket closed.');
  };

  const meaningful = () => state.items.length || state.name || state.description || state.front || state.back || state.price;
  function persist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const note = $('[data-autosave]');
      try {
        if (meaningful()) localStorage.setItem(draftKey(owner), JSON.stringify(draft()));
        else localStorage.removeItem(draftKey(owner));
        note.textContent = '💾 Saved on this device';
      } catch { note.textContent = '⚠️ Autosave is full here. Use ⤓ Save draft file.'; }
    }, 250);
    roadmap();
  }
  const draft = () => draftFile({owner, name:state.name, description:state.description, image:state.front, back:state.back,
    items:state.items, price:state.price});

  function roadmap() {
    const done = { choose:state.items.length > 0, dress:!!state.name.trim(), price:!!state.price || (state.items.length > 0 && !!state.name.trim()), mint:!!minted };
    const next = STEPS.find(([key]) => !done[key])?.[0];
    for (const li of dialog.querySelectorAll('[data-road]')) {
      li.dataset.state = done[li.dataset.road] ? 'done' : li.dataset.road === next ? 'current' : 'todo';
      li.querySelector('a').toggleAttribute('aria-current', li.dataset.road === next);
    }
    mintButton.textContent = state.price && !minted ? '🚀 Mint & list basket' : '🚀 Mint basket';
    const known = state.items.filter(i => same(i.token, NFT) && tokens.get(i.id)?.price != null);
    const total = known.reduce((sum, i) => sum + tokens.get(i.id).price * BigInt(i.amount), 0n);
    $('[data-price-hint]').textContent = known.length ? `Regular prices add up to ${usdc(total)}${known.length < state.items.length ? ' for the listed tokens' : ''}.` : '';
  }

  const titleOf = item => item.title || tokens.get(item.id)?.title || (same(item.token, NFT) ? `Supporter #${item.id}` : `${STANDARDS[item.kind]} ${short(item.token)}`);
  // Supporter art only: a missing image shows a neutral token mark, never another project's logo.
  const chainArt = id => () => chainTokenArt(id, i => new window.ethers.Contract(NFT, ['function uri(uint256) view returns(string)'], wallet.provider).uri(i))
    .then(art => art.image);
  function artImage(urls, label, resolve) {
    const img = document.createElement('img');
    img.alt = label; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer'; img.draggable = false;
    return showArt(img, urls, { resolve });
  }

  function renderTray() {
    tray.replaceChildren(...[...tokens.values()].map(token => {
      const li = document.createElement('li'), button = document.createElement('button');
      button.type = 'button'; button.className = 'basket-token'; button.draggable = true; button.dataset.token = token.id;
      button.title = `${token.title} · #${token.id} · ${token.held} held`;
      button.setAttribute('aria-label', `Add ${token.title}, token #${token.id}, ${token.held} held`);
      button.append(artImage(token.art, '', chainArt(token.id)));
      button.insertAdjacentHTML('beforeend', `<span class="basket-token-id">#${esc(token.id)}</span><span class="basket-token-held">×${esc(token.held)}</span>`);
      button.onclick = () => addToken(token.id);
      button.ondragstart = event => {
        event.dataTransfer.setData(TOKEN_DRAG, token.id);
        event.dataTransfer.setData('text/plain', `#${token.id}`);
        event.dataTransfer.effectAllowed = 'copy';
      };
      li.append(button);
      return li;
    }));
    markTray();
  }
  const markTray = () => { for (const b of tray.querySelectorAll('[data-token]'))
    b.classList.toggle('is-packed', state.items.some(i => same(i.token, NFT) && i.id === b.dataset.token)); };

  function renderBasket() {
    tbody.replaceChildren(...state.items.map(item => {
      const tr = document.createElement('tr'), title = titleOf(item), held = item.held;
      const price = same(item.token, NFT) ? tokens.get(item.id)?.price ?? null : null;
      tr.innerHTML = `<td class="basket-thumb"></td><td class="basket-title">${esc(title)}</td>
        <td class="basket-id">${item.kind === 0 ? STANDARDS[0] : `#${esc(item.id)}`}</td><td class="basket-regular">${usdc(price)}</td>
        <td class="basket-amount"></td><td><button type="button" class="basket-remove" aria-label="Remove ${esc(title)} from the basket">✕</button></td>`;
      tr.querySelector('td').append(artImage([item.art, ...(tokens.get(item.id)?.art || [])], '', same(item.token, NFT) ? chainArt(item.id) : null));
      const cell = tr.querySelector('.basket-amount');
      if (item.kind === 1) cell.innerHTML = '<span class="basket-fixed">1</span>';
      else {
        const input = document.createElement('input');
        Object.assign(input, { value:shownUnits(item.amount,item.decimals), inputMode:item.decimals ? 'decimal' : 'numeric', autocomplete:'off' });
        input.setAttribute('aria-label', `Amount of ${title}`);
        if (held !== undefined) input.title = `${shownUnits(held,item.decimals)} in your wallet`;
        input.onchange = () => setAmount(item, input);
        cell.append(input);
      }
      if (held !== undefined) cell.insertAdjacentHTML('beforeend', `<small class="${BigInt(item.amount) > BigInt(held) ? 'basket-short' : ''}">of ${esc(shownUnits(held,item.decimals))}</small>`);
      tr.querySelector('.basket-remove').onclick = () => {
        state.items.splice(state.items.indexOf(item),1); renderBasket(); persist(); say(`Removed ${title}.`);
      };
      return tr;
    }));
    $('.basket-table').hidden = !state.items.length;
    $('.basket-empty').hidden = !!state.items.length;
    $('[data-count]').textContent = state.items.length ? `${state.items.length}/${MAX_ASSETS} assets` : '';
    markTray(); roadmap();
  }

  function setAmount(item, input) {
    try {
      let amount = units(input.value, item.decimals), note = '';
      if (item.held !== undefined && amount > BigInt(item.held) && BigInt(item.held) > 0n) {
        amount = BigInt(item.held); note = ` Capped at the ${shownUnits(amount,item.decimals)} in your wallet.`;
      }
      item.amount = String(amount);
      input.value = shownUnits(amount, item.decimals);
      input.removeAttribute('aria-invalid');
      say(`${titleOf(item)} × ${input.value}.${note}`);
    } catch (error) { input.setAttribute('aria-invalid','true'); say(error.message); }
    renderBasket(); persist();
  }

  function addToken(id) {
    const token = tokens.get(id), had = state.items.find(i => same(i.token, NFT) && i.id === id);
    if (!token) return;
    if (had) {
      tbody.querySelectorAll('tr')[state.items.indexOf(had)]?.querySelector('input')?.focus();
      return say(`${token.title} is already in the basket. Change its amount there.`);
    }
    if (state.items.length >= MAX_ASSETS) return say(`A basket holds at most ${MAX_ASSETS} assets.`);
    state.items.push({kind:2, token:NFT, id, amount:'1', decimals:0, title:token.title, art:token.art.find(u => /^https:/.test(u)) || '', held:String(token.held)});
    renderBasket(); persist();
    say(`🧺 Added ${token.title} #${id}.`);
  }

  const drop = $('[data-basket-drop]');
  drop.addEventListener('dragover', event => {
    if (![...event.dataTransfer.types].includes(TOKEN_DRAG)) return;
    event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; drop.classList.add('is-over');
  });
  drop.addEventListener('dragleave', event => { if (!drop.contains(event.relatedTarget)) drop.classList.remove('is-over'); });
  drop.addEventListener('drop', event => {
    const id = event.dataTransfer.getData(TOKEN_DRAG);
    drop.classList.remove('is-over');
    if (!id) return;
    event.preventDefault(); addToken(id);
  });

  // Fresh wallet balances for the basket rows; a shortfall is shown and blocks the mint instead of changing amounts.
  async function refreshHeld() {
    await check();
    const ids = state.items.filter(i => same(i.token, NFT)).map(i => i.id);
    const owned = ids.length ? await new window.ethers.Contract(NFT,balances,wallet.provider).balanceOfBatch(ids.map(()=>owner),ids) : [];
    for (const item of state.items) {
      const at = same(item.token, NFT) ? ids.indexOf(item.id) : -1;
      item.held = String(at >= 0 ? BigInt(owned[at]) : await heldOf(window.ethers, wallet.provider, owner, item));
      if (at >= 0 && tokens.has(item.id)) tokens.get(item.id).held = BigInt(item.held);
    }
  }
  async function syncHeld() {
    for (const item of state.items) if (same(item.token, NFT) && tokens.has(item.id)) item.held = String(tokens.get(item.id).held);
    await Promise.all(state.items.filter(i => i.held === undefined).map(async i => {
      i.held = String(await heldOf(window.ethers, wallet.provider, owner, i));
    })).catch(error => console.warn('[DecentBaskets] Balance refresh:', error.message));
    renderBasket();
  }

  async function inventory() {
    if (loading) return;
    const note = $('[data-inventory]');
    if (!owner) return note.replaceChildren('Connect a wallet on Base to see your tokens. ', connectButton());
    loading = true;
    note.textContent = '🔎 Looking up your Base Supporters…';
    try {
      await check();
      const {rows,partial} = await holdings(window.ethers,wallet.provider,owner);
      await check();
      tokens.clear();
      for (const row of rows) tokens.set(row.id, row);
      renderTray();
      ready = true;
      await syncHeld();
      note.textContent = partial ? 'Directory unavailable. Only catalog tokens shown; add others below.' :
        rows.length ? '' : 'No Supporter copies in this wallet. Add another Base token below.';
      void livePrices();
    } catch (error) { loading=false; note.textContent=error.shortMessage || error.message; }
  }
  // Live Market rows override the snapshot price when the Canopy sale globals are loaded.
  async function livePrices() {
    if (!window.CanopySupporterModel || !window.CanopySupporterDNFTs) return;
    try {
      const { readOrbit } = await import('./creator-sale-inventory.mjs');
      const { rows } = await readOrbit(owner);
      for (const token of tokens.values()) {
        const live = lowest(rows.filter(r => r.tokenId === token.id && same(r.collection || NFT, NFT) && r.decimals === 6).map(r => BigInt(r.priceUnits)));
        if (live !== null) token.price = live;
      }
      if (dialog.open) renderBasket();
    } catch (error) { console.warn('[DecentBaskets] Live listing prices unavailable:', error.message); }
  }

  function kindChanged() {
    const kind = fields.kind.value;
    fields.token.parentElement.hidden = kind === 'supporter';
    fields.id.parentElement.hidden = kind === '0';
    fields.quantity.parentElement.hidden = kind === '1';
  }
  fields.kind.onchange = kindChanged;
  $('[data-add]').onclick = async event => {
    const button = event.currentTarget;
    button.disabled=true; say('Checking your Base balance…');
    const input = Object.fromEntries(new FormData(form));
    try {
      await check();
      const asset = await checkedAsset(window.ethers,wallet.provider,owner,input,state.items);
      await check();
      state.items.push({...asset, title:asset.token === NFT ? tokens.get(asset.id)?.title || '' : '', art:''});
      renderBasket(); persist();
      say('🧺 Added. It stays in your wallet until you mint.');
    } catch (error) { say(error.shortMessage || error.message); }
    finally { button.disabled=false; }
  };

  function paintFaces() {
    const front = $('[data-preview=front]'), back = $('[data-preview=back]');
    front.src = state.front || basketArt;
    back.hidden = !state.back; if (state.back) back.src = state.back;
    $('[data-clear=front]').hidden = !state.front; $('[data-clear=back]').hidden = !state.back;
  }
  for (const input of [fields.front,fields.back]) input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      const data = await imageData(file);
      if (input.files[0] !== file) return;
      state[input.name] = data; paintFaces(); persist(); say(`🎨 ${input.name === 'front' ? 'Front' : 'Back'} art ready.`);
    } catch (error) { say(error.message); }
    finally { input.value = ''; }
  };
  for (const button of dialog.querySelectorAll('[data-clear]')) button.onclick = () => {
    state[button.dataset.clear] = ''; paintFaces(); persist();
  };
  fields.title.oninput = () => { state.name = fields.title.value.trim(); persist(); };
  fields.description.oninput = () => { state.description = fields.description.value.trim(); persist(); };
  fields.price.oninput = () => { state.price = fields.price.value.trim(); persist(); };

  function apply(d, source) {
    Object.assign(state, { name:d.name, description:d.description, front:d.image, back:d.back, price:d.price,
      items:d.items.map(item => ({...item, held:undefined})) });
    fields.title.value = d.name; fields.description.value = d.description; fields.price.value = d.price;
    paintFaces(); renderBasket();
    if (source === 'file') {
      persist(); say('📂 Draft restored. Check the amounts, then mint.');
      if (ready) void syncHeld();
    }
  }
  async function openDraft(file) {
    if (!file) return;
    if (!/json/i.test(file.type) && !/\.json$/i.test(file.name)) return say('Drop a basket draft (.json) here, or images on the Front and Back squares.');
    try { apply(restoreDraft(await file.text(), owner), 'file'); } catch (error) { say(`📂 ${error.message}`); }
  }
  $('[data-open-draft]').onchange = event => { void openDraft(event.target.files[0]); event.target.value = ''; };
  const carriesFiles = event => [...(event.dataTransfer?.types || [])].includes('Files');
  // Runs before the page-wide image drop guard, which would otherwise refuse a JSON draft dropped outside an image zone.
  dialog.addEventListener('dragover', event => {
    if (form.hidden || !carriesFiles(event) || event.target.closest?.('[data-image-drop]')) return;
    event.preventDefault(); event.dataTransfer.dropEffect = 'copy';
  });
  dialog.addEventListener('drop', event => {
    if (form.hidden || !carriesFiles(event) || event.target.closest?.('[data-image-drop]')) return;
    event.preventDefault(); void openDraft(event.dataTransfer.files[0]);
  });
  $('[data-save-file]').onclick = event => {
    event.preventDefault();
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(draft())],{type:'application/json'}));
    link.download = 'decent-basket.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    say('⤓ Draft file saved. Drop it here any time to continue.');
  };
  try {
    const saved = localStorage.getItem(draftKey(owner));
    if (saved) apply(restoreDraft(saved, owner), 'autosave');
  } catch (error) { console.warn('[DecentBaskets] Saved draft skipped:', error.message); }
  paintFaces(); roadmap();

  for (const tab of dialog.querySelectorAll('[data-tab]')) tab.onclick = () => {
    for (const b of dialog.querySelectorAll('[data-tab]')) b.setAttribute('aria-pressed',String(b===tab));
    form.hidden = tab.dataset.tab !== 'basket'; $('[data-drop]').hidden = !form.hidden;
    status.hidden = form.hidden;
    if (!form.hidden) void inventory();
  };
  if (tab === 'basket') $('[data-tab=basket]').click();

  const progress = (key, value, detail) => {
    const li = $(`[data-progress="${key}"]`), note = li.querySelector('small');
    li.dataset.state = value;
    note.textContent = value === 'wallet' ? '✍️ confirm in your wallet' : value === 'sent' ? '⏳ waiting for Base…'
      : value === 'skipped' ? 'already approved · skipped' : value === 'done' && key === 'approve' ? `${detail} approved` : value === 'done' && key === 'confirm' ? `#${detail}` : '';
    if (value === 'sent' || value === 'done' && key === 'pack') {
      const hash = typeof detail === 'string' && /^0x[0-9a-f]{64}$/i.test(detail) ? detail : '';
      if (hash) note.insertAdjacentHTML('beforeend', ` <a href="https://basescan.org/tx/${hash}" target="_blank" rel="noopener noreferrer">BaseScan ↗</a>`);
    }
  };
  const pinNote = text => { $('[data-progress="pin"] small').textContent = text; };

  async function pinImage(blob, label) {
    const key = await digest(blob), cached = pinCache()[key];
    if (cached) return cached;
    let uri = '';
    if (usesCanopyNode(localStorage, owner)) {
      pinNote(`${label} · on your IPFS Desktop…`);
      try { uri = `ipfs://${await pinLocalFile(blob, `basket-${label.toLowerCase()}`, 'basket artwork')}`; }
      catch (error) { console.warn('[DecentBaskets] Desktop pin unavailable:', error.message); }
    }
    if (!uri) {
      try {
        uri = ipfsUri(await uploadPublicImage(blob, { address:owner, signer:walletSigner(walletProvider(), owner), name:`basket-${label.toLowerCase()}`,
          onStage:stage => pinNote(`${label} · ${UPLOAD[stage] || stage}`) }));
      } catch (error) {
        throw Error(declined(error) ? 'You declined the free upload signature. Nothing was minted.' : `The ${label.toLowerCase()} art could not be pinned: ${error.message} Nothing was minted.`);
      }
    }
    rememberPin(key, uri);
    return uri;
  }
  async function pinMetadata(text) {
    const blob = new Blob([text],{type:'application/json'}), key = await digest(blob), cached = pinCache()[key];
    if (cached) return cached;
    let uri = '';
    if (usesCanopyNode(localStorage, owner)) {
      pinNote('Basket file · on your IPFS Desktop…');
      try { uri = `ipfs://${await pinLocalFile(blob, 'basket.json', 'basket file')}`; }
      catch (error) { console.warn('[DecentBaskets] Desktop pin unavailable:', error.message); }
    }
    const signer = walletSigner(walletProvider(), owner);
    try {
      const relay = uri ? null : await mintConfig().then(c => c.relay).catch(() => null);
      const route = relay && new URL('/basket-metadata', relay);
      if (route?.protocol === 'https:' && await fetch(route,{credentials:'omit',signal:AbortSignal.timeout(8000)}).then(r => r.ok, () => false)) {
        const issuedAt = Date.now(), origin = location.origin;
        pinNote('Basket file · ✍️ sign the free save in your wallet (no gas)');
        const signature = await signer.signMessage(basketSaveMessage({owner, origin, issuedAt, digest:window.ethers.id(text)}));
        pinNote('Basket file · saving with Canopy…');
        const response = await fetch(route,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',redirect:'error',
          body:JSON.stringify({owner,metadata:text,issuedAt,signature}),signal:AbortSignal.timeout(120000)});
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw Error(result.error || `Canopy save returned HTTP ${response.status}.`);
        uri = ipfsUri(result.cid);
      } else if (!uri && same(owner, BATCH_OWNER)) {
        pinNote('Basket file · ✍️ sign the free upload in your wallet (no gas)');
        const upload = createBrowserIpfsUploader({provider:'pinata', serviceUrl:IMAGE_UPLOAD_SERVICE, signer, address:owner, origin:location.origin});
        uri = ipfsUri((await upload.batch([new File([text],'basket.json',{type:'application/json'})]))[0]);
      }
    } catch (error) {
      throw Error(declined(error) ? 'You declined the free save signature. Nothing was minted.' : `The basket file could not be pinned: ${error.message} Nothing was minted.`);
    }
    if (!uri) throw Error('Canopy could not pin the basket file. Open IPFS Desktop with Canopy pinning (🌳 Pin the Canopy), then press Mint again. Nothing was minted.');
    rememberPin(key, uri);
    return uri;
  }
  async function quoteFees() {
    const fallback = new window.ethers.JsonRpcProvider('https://base-rpc.publicnode.com',8453,{staticNetwork:true,batchMaxCount:1});
    try {
      for (const p of [fallback, wallet.feeProvider, wallet.provider]) {
        const quote = await baseFeeQuote(p).catch(() => null);
        if (quote) return quote;
      }
      return {};
    } finally { fallback.destroy(); }
  }

  form.onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    if (minted) return say(`Basket #${minted.id} is already minted. Close this window to start another.`);
    busy = true; mintButton.disabled = true; form.setAttribute('aria-busy','true');
    const list = $('.basket-progress');
    list.hidden = false;
    for (const li of list.children) { li.dataset.state = 'idle'; li.querySelector('small').textContent = ''; }
    let step = 'pin';
    try {
      if (!state.items.length) throw Error('Add at least one token in step 1.');
      if (!state.name) { fields.title.focus(); throw Error('Name your basket in step 2.'); }
      const price = state.price ? BigInt(offerUnits(state.price)) : 0n;
      say('🔎 Checking your wallet on Base…');
      await refreshHeld();
      renderBasket();
      const rows = assetRows(state.items), titles = state.items.map(titleOf);
      const w = await wallet.getWallet();
      say('🚀 Minting… keep this window open.');
      const result = await mintBasket({ ethers:window.ethers, provider:w.provider, signer:w.signer, owner, rows, price, fees:quoteFees, check:w.check,
        pin:async () => {
          const front = await pinImage(state.front ? dataBlob(state.front) : await defaultFront(), 'Front');
          const back = state.back ? await pinImage(dataBlob(state.back), 'Back') : '';
          pinNote('Basket file…');
          return pinMetadata(basketMetadata({ name:state.name, description:state.description, image:front, back, maker:owner, rows, titles }));
        } }, (key, value, detail) => { step = key; progress(key, value, detail); });
      // Done: forget the draft, close the window, celebrate, then fly the map to the maker's blip and its new basket.
      minted = result;
      clearTimeout(saveTimer);
      try { localStorage.removeItem(draftKey(owner)); } catch { /* storage unavailable: nothing was saved */ }
      const title = `🧺 ${state.name} · Basket #${result.id}`, image = state.front || basketArt;
      Object.assign(state, { name:'', description:'', front:'', back:'', price:'', items:[] });
      form.reset();
      close();
      await publicationCelebration({ title, image,
        caption:result.listed ? `🏷️ Listed at ${usdc(BigInt(result.listed))} · flying to your blip…` : '🧺 Minted · flying to your blip…',
        glyphs:['🧺','🌱','⚸','✨','🎁','🌳','🪴','🚀'], clearing:'🌲 🧺 ⚸ 🎁 🧺 🌳 🌲' })
        .catch(error => console.warn('[Canopy basket celebration]', error));
      window.dispatchEvent(new CustomEvent('decentcanopy:celebrate-entity', { detail:`decent-creator:${owner}` }));
      window.dispatchEvent(new CustomEvent('decentcanopy:baskets-changed', { detail:{ maker:owner, id:String(result.id) } }));
    } catch (error) {
      const li = $(`[data-progress="${step}"]`);
      if (li && li.dataset.state !== 'idle') li.dataset.state = 'failed';
      say(`⚠️ ${error.shortMessage || error.message}`);
      renderBasket();
    } finally {
      busy = false; mintButton.disabled = false; form.removeAttribute('aria-busy');
    }
  };
  dialog.showModal();
  return dialog;
}

// ?open=baskets opens the Baskets tab in one press: packing for a connected wallet, otherwise the connect state.
export const linksToBaskets = search => new URLSearchParams(search).get('open') === 'baskets';

if (typeof document !== 'undefined') {
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-distribute]');
    if (button && !document.querySelector('.creator-distribution')) open(button.dataset.distribute.toLowerCase());
  });
  if (linksToBaskets(location.search)) {
    const owner = () => (window.decentCanopyWallet?.address || '').toLowerCase();
    let linked, shown = owner();
    // A restored or newly connected wallet reopens the linked tab for that wallet, until the person closes it.
    // Registered before the dialog's own listener, which closes it on a wallet change.
    window.addEventListener('decentcanopy:wallet-change', () => {
      if (!linked.open || owner() === shown) return;
      linked.close();
      linked = open(shown = owner(), 'basket');
    });
    linked = open(shown, 'basket');
  }
}
