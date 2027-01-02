import { NFT } from './supporter-connections.mjs';
import { canopySupporters } from './canopy-emblems.mjs';
import { goManifest } from './creator-qr-rules.mjs';
import { mintWallet, offerUnits } from './supporter-mint-session.mjs';
import { prepareImage } from './creator-project-art.mjs';
import { sameWallet, walletProvider } from './canopy-wallet.mjs';

const standards = ['ERC-20','ERC-721','ERC-1155'];
const balances = ['function balanceOfBatch(address[],uint256[]) view returns(uint256[])'];
const abi = [
  ['function decimals() view returns(uint8)','function balanceOf(address) view returns(uint256)'],
  ['function ownerOf(uint256) view returns(address)'],
  ['function balanceOf(address,uint256) view returns(uint256)']
];

// DecentAirdrop 67d5737: amounts are exact decimal strings, never JS numbers.
function units(text, decimals) {
  if (!/^\d{1,78}(\.\d{1,78})?$/.test(text)) throw Error('Use a positive decimal quantity.');
  const [whole, part=''] = text.split('.');
  if (part.length > decimals) throw Error(`Use at most ${decimals} decimal places.`);
  const amount = BigInt(whole + part.padEnd(decimals,'0'));
  if (!amount || amount >= 2n**256n) throw Error('Quantity is zero or too large.');
  return amount;
}

export async function checkedAsset(eth, provider, owner, input, chosen) {
  const kind = input.kind === 'supporter' ? 2 : Number(input.kind);
  const token = input.kind === 'supporter' ? NFT : eth.getAddress(input.token).toLowerCase();
  const id = kind === 0 ? '0' : input.id;
  if (!standards[kind] || token === eth.ZeroAddress || !/^(0|[1-9]\d{0,77})$/.test(id) || BigInt(id) >= 2n**256n)
    throw Error('Check the Base contract and token ID.');
  if (chosen.some(a => a.token === token && (a.kind !== kind || a.id === id))) throw Error('Already included. Remove that row to change its quantity.');
  if (chosen.length >= 32) throw Error('A basket can contain up to 32 assets.');
  const asset = new eth.Contract(token, [...abi[kind],'function supportsInterface(bytes4) view returns(bool)'],provider);
  if (kind && !await asset.supportsInterface(kind === 1 ? '0x80ac58cd' : '0xd9b67a26')) throw Error(`Not a ${standards[kind]} contract.`);
  const decimals = kind === 0 ? Number(await asset.decimals()) : 0;
  const amount = kind === 1 ? 1n : units(input.quantity,decimals);
  const held = kind === 1 ? ((await asset.ownerOf(id)).toLowerCase() === owner ? 1n : 0n) :
    kind === 0 ? await asset.balanceOf(owner) : await asset.balanceOf(owner,id);
  if (held < amount) throw Error('Not enough in your connected wallet. Listed copies are held by the Market.');
  return {kind,token,id,amount:String(amount),decimals};
}

async function holdings(eth, provider, owner) {
  const catalog = new Map(canopySupporters.map(item => [item.tokenId,item]));
  const manifest = await goManifest();
  for (const e of manifest?.editions || []) {
    const token = e.entity?.split(':').at(-1);
    if (!/^\d{1,20}$/.test(token) || e.entity !== `supporter-edition:8453:${NFT}:${token}`) continue;
    if (!catalog.has(token)) catalog.set(token,{name:e.name,tokenId:token});
  }
  const ids = [...catalog.keys()];
  const owned = await new eth.Contract(NFT,balances,provider).balanceOfBatch(ids.map(()=>owner),ids);
  return { rows:ids.flatMap((id,i)=>owned[i] ? [{...catalog.get(id),held:owned[i]}] : []), partial:!manifest?.editions };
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

const basketArt = new URL('../assets/creator-canopy/logos/decent-baskets.webp', import.meta.url).href;

async function defaultFront() {
  const response = await fetch(basketArt);
  if (!response.ok) throw Error('The basket artwork could not load. Choose your own front image.');
  return imageData(new File([await response.arrayBuffer()],'decent-baskets.webp',{type:'image/webp'}));
}

function open(owner) {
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
    <form hidden>
      <h2>DecentBaskets</h2>
      <p>Design a local draft. Packing and sales are not live. No approvals or uploads.</p>
      <fieldset><legend>1 · Choose from your wallet</legend>
        <div class="basket-choices"></div>
        <small data-inventory></small>
        <div class="basket-line">
          <label>Asset<select name="kind"><option value="supporter">Supporter</option>
            <option value="0">ERC-20</option><option value="1">ERC-721</option><option value="2">ERC-1155</option></select></label>
          <label hidden>Base contract<input name="token" placeholder="0x…"></label>
          <label>Token ID<input name="id" inputmode="numeric"></label>
          <label>Quantity<input name="quantity" value="1" inputmode="decimal"></label>
          <button type="button" data-add>＋ Add</button>
        </div>
        <ol></ol>
      </fieldset>
      <fieldset><legend>2 · Dress the basket</legend>
        <label>Name<input name="title" maxlength="120" required></label>
        <div class="basket-line">${['Front · neon basket, or choose yours','Back (optional)'].map((label,i)=>`<label data-image-drop>${label}
          <input type="file" name="${i?'back':'front'}" accept="image/png,image/jpeg,image/webp,image/gif"><img hidden alt="${i?'Back':'Front'} preview"></label>`).join('')}</div>
      </fieldset>
      <fieldset><legend>3 · Set your own price</legend>
        <label>Base USDC · leave blank to keep packed<input name="price" inputmode="decimal"></label>
        <small>Transfer sealed or unpack the originals. Packed resales here pay 10% to the Agency. Original royalties stay with each asset.</small>
      </fieldset>
      <button type="submit">↓ Download basket draft</button>
    </form><p role="status"></p>`;
  const $ = sel => dialog.querySelector(sel), form = $('form'), fields = form.elements;
  const frame = $('iframe');
  // The form can paint before its wallet and row handlers have loaded.
  frame.addEventListener('load', () => {
    frame.inert = false;
    $('[data-loading]').hidden = true;
  }, { once:true });
  document.body.append(dialog);
  const status = $('[role=status]'), assets = [], images = new Map();
  let wallet, loading = false;
  const current = window.decentCanopyWallet, provider = walletProvider();
  const close = () => dialog.close();
  const changed = () => {
    if (!sameWallet(current,window.decentCanopyWallet) || provider!==walletProvider()) close();
  };
  $('[data-close]').onclick = close;
  window.addEventListener('decentcanopy:wallet-change',changed);
  dialog.onclose = () => {
    window.removeEventListener('decentcanopy:wallet-change',changed);
    wallet?.provider.destroy();
    dialog.remove();
  };
  const check = async () => {
    wallet ||= mintWallet(owner);
    await wallet.check();
    if (!dialog.open) throw Error('Basket closed.');
  };
  function kindChanged() {
    const kind = fields.kind.value;
    fields.token.parentElement.hidden = kind === 'supporter';
    fields.id.parentElement.hidden = kind === '0';
    fields.quantity.parentElement.hidden = kind === '1';
  }
  fields.kind.onchange = kindChanged;
  async function inventory() {
    if (loading) return;
    loading = true;
    const note = $('[data-inventory]');
    note.textContent = 'Looking up your Base Supporters…';
    try {
      await check();
      const {rows,partial} = await holdings(window.ethers,wallet.provider,owner);
      await check();
      for (const row of rows) {
        const button = document.createElement('button');
        button.type = 'button';
        if (row.icon) {
          const img = document.createElement('img'); img.src=row.icon; img.alt=''; button.append(img);
        }
        button.append(`${row.name} · ${row.held} held`);
        button.onclick = () => {
          fields.kind.value='supporter'; kindChanged(); fields.id.value=row.tokenId; fields.quantity.value='1';
          fields.quantity.focus();
        };
        $('.basket-choices').append(button);
      }
      note.textContent = partial ? 'Directory unavailable. Only catalog emblems shown; enter any ID below.' :
        rows.length ? 'Select an edition or enter another asset.' : 'No catalog copies held. Enter an asset below.';
    } catch (error) { loading=false; note.textContent=error.shortMessage || error.message; }
  }
  for (const tab of dialog.querySelectorAll('[data-tab]')) tab.onclick = () => {
    for (const b of dialog.querySelectorAll('[data-tab]')) b.setAttribute('aria-pressed',String(b===tab));
    form.hidden = tab.dataset.tab !== 'basket'; $('[data-drop]').hidden = !form.hidden;
    status.hidden = form.hidden;
    if (!form.hidden) { void inventory(); void showDefaultFront(); }
  };
  $('[data-add]').onclick = async event => {
    const button = event.currentTarget;
    button.disabled=true; status.textContent='Checking your Base balance…';
    const input = Object.fromEntries(new FormData(form));
    try {
      await check();
      const asset = await checkedAsset(window.ethers,wallet.provider,owner,input,assets);
      await check();
      assets.push(asset);
      const li = document.createElement('li'), remove = document.createElement('button');
      li.append(`${asset.token === NFT ? 'Supporter' : `${standards[asset.kind]} ${asset.token}`}${asset.kind ? ` #${asset.id}` : ''} × ${asset.kind===1?'1':input.quantity} `);
      remove.type='button'; remove.textContent='Remove';
      remove.onclick=()=>{assets.splice(assets.indexOf(asset),1); li.remove();};
      li.append(remove); $('ol').append(li);
      status.textContent='Added to the draft. Still in your wallet.';
    } catch (error) { status.textContent=error.shortMessage || error.message; }
    finally { button.disabled=false; }
  };
  async function showDefaultFront() {
    if (images.has('front') || fields.front.files[0]) return;
    try {
      const data = await defaultFront(), preview = fields.front.nextElementSibling;
      if (images.has('front') || fields.front.files[0] || !dialog.open) return;
      images.set('front',data); preview.src=data; preview.hidden=false;
    } catch (error) { status.textContent=error.message; }
  }
  for (const input of [fields.front,fields.back]) input.onchange = async () => {
    const file=input.files[0], preview=input.nextElementSibling;
    images.delete(input.name); preview.hidden=true;
    if (!file) { if (input===fields.front) void showDefaultFront(); return; }
    try {
      const data=await imageData(file);
      if (input.files[0]!==file) return;
      images.set(input.name,data); preview.src=data; preview.hidden=false; status.textContent='';
    } catch (error) { status.textContent=error.message; }
  };
  form.onsubmit = async event => {
    event.preventDefault();
    try {
      await check();
      if (!assets.length || !fields.title.value.trim()) throw Error('Add a held asset and name your basket.');
      if (!images.has('front') || (fields.back.files.length && !images.has('back'))) throw Error('Wait for a valid artwork preview.');
      const draft = {format:'decent-basket-draft',version:1,chainId:8453,maker:owner,name:fields.title.value.trim(),
        image:images.get('front'),back_image:images.get('back'),assets,priceUSDCUnits:fields.price.value ? offerUnits(fields.price.value) : '0'};
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([JSON.stringify(draft)],{type:'application/json'}));
      link.download='decent-basket.json'; link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      status.textContent='Draft exported locally. No assets moved.';
    } catch (error) { status.textContent=error.message; }
  };
  dialog.showModal();
}

if (typeof document !== 'undefined') document.addEventListener('click',event=>{
  const button=event.target.closest('[data-distribute]');
  if (button && !document.querySelector('.creator-distribution')) open(button.dataset.distribute.toLowerCase());
});
