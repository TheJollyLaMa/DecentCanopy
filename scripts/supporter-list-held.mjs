// 🏷 List Supporter editions already in the creator's wallet, e.g. a series minted with nothing set "For sale".
import { SELLER_LISTINGS_ABI, CREATOR_USDC } from './vendor/market/supporter-listings.mjs';

const MULTICALL3 = '0xcA11bde05977b3631167028862bE2a173976CA11';
const BASE_RPC = 'https://mainnet.base.org';
const NFT_ABI = ['function nextTokenId() view returns(uint256)', 'function balanceOf(address,uint256) view returns(uint256)',
  'function isApprovedForAll(address,address) view returns(bool)', 'function setApprovalForAll(address,bool)'];
const MINTER_ABI = ['function productCreator(uint256) view returns(address)', 'function productProject(uint256) view returns(bytes32)'];
const MAX_SCAN = 5000;

export function priceUnits(ethers, price) {
  const text = String(price ?? '').trim();
  if (!/^(?:0|[1-9]\d{0,12})(?:\.\d{1,6})?$/.test(text) || !(ethers.parseUnits(text, 6) > 0n)) throw Error('Enter a positive USDC price with at most six decimals.');
  return ethers.parseUnits(text, 6);
}

export function listQuantity(value, held) {
  const text = String(value ?? '').trim();
  if (!/^[1-9]\d{0,19}$/.test(text)) throw Error('Enter how many editions to list.');
  const n = BigInt(text);
  if (n > BigInt(held)) throw Error(`You hold ${held}; list at most that many.`);
  return n;
}

// Token ids this creator minted for this project, with the editions the wallet still holds.
export async function heldEditions({ ethers, provider, config, wallet, projectKey }) {
  const me = wallet.toLowerCase(), project = ethers.id(`decent-project:${me}:${projectKey}`);
  const nft = new ethers.Contract(config.collectionAddress, NFT_ABI, provider);
  const multi = new ethers.Contract(MULTICALL3,
    ['function aggregate3((address target,bool allowFailure,bytes callData)[]) view returns((bool success,bytes returnData)[])'], provider);
  const minter = new ethers.Interface(MINTER_ABI), coll = new ethers.Interface(NFT_ABI);
  const next = Math.min(Number(await nft.nextTokenId()), MAX_SCAN);
  const ids = Array.from({ length: next }, (_, i) => i);
  const run = async calls => {
    const out = [];
    for (let i = 0; i < calls.length; i += 400) out.push(...await multi.aggregate3(calls.slice(i, i + 400)));
    return out;
  };
  const decode = (iface, name, r) => r?.success ? iface.decodeFunctionResult(name, r.returnData)[0] : undefined;
  const meta = await run(ids.flatMap(id => [
    { target: config.minterAddress, allowFailure: true, callData: minter.encodeFunctionData('productCreator', [id]) },
    { target: config.minterAddress, allowFailure: true, callData: minter.encodeFunctionData('productProject', [id]) }]));
  const mine = ids.filter((id, i) => String(decode(minter, 'productCreator', meta[2 * i]) || '').toLowerCase() === me &&
    decode(minter, 'productProject', meta[2 * i + 1]) === project);
  const balances = await run(mine.map(id => ({ target: config.collectionAddress, allowFailure: true,
    callData: coll.encodeFunctionData('balanceOf', [me, id]) })));
  return mine.map((tokenId, i) => ({ tokenId, held: BigInt(decode(coll, 'balanceOf', balances[i]) ?? 0n) })).filter(r => r.held > 0n);
}

async function signerFor(owner) {
  const ethers = window.ethers, raw = window.ethereum, current = window.decentCanopyWallet;
  if (!raw || current?.address?.toLowerCase() !== owner || current.chainId !== 8453) throw Error('Connect this project’s creator wallet on Base.');
  const provider = new ethers.BrowserProvider(raw, 'any');
  const signer = await provider.getSigner(owner);
  const check = async () => {
    const [accounts, chain] = await Promise.all([raw.request({ method: 'eth_accounts' }), raw.request({ method: 'eth_chainId' })]);
    if (accounts?.[0]?.toLowerCase() !== owner || Number(chain) !== 8453) throw Error('Switch back to the creator wallet on Base.');
  };
  await check();
  return { signer, check };
}

export async function listHeld({ ethers = window.ethers, config, owner, tokenId, quantity, unitPrice, notice = () => {} }) {
  const { signer, check } = await signerFor(owner);
  const nft = new ethers.Contract(config.collectionAddress, NFT_ABI, signer);
  const market = new ethers.Contract(config.listingsAddress, SELLER_LISTINGS_ABI, signer);
  if (await market.paused()) throw Error('The Market is paused right now.');
  if (!await market.allowedCollection(config.collectionAddress)) throw Error('This collection is not open on the Market.');
  if (!await nft.isApprovedForAll(owner, config.listingsAddress)) {
    notice('① Allow the Market to hold your listed editions…');
    await check();
    await (await nft.setApprovalForAll(config.listingsAddress, true)).wait(1);
  }
  notice('② Confirm the listing…');
  await check();
  await market.list.staticCall(config.collectionAddress, tokenId, quantity, CREATOR_USDC, unitPrice);
  const tx = await market.list(config.collectionAddress, tokenId, quantity, CREATOR_USDC, unitPrice);
  await tx.wait(1);
  return tx.hash;
}

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function heldCard(row) {
  return `<form class="list-held" data-list-held="${row.tokenId}">
    <strong>🏷 #${row.tokenId} · ${row.held} in your wallet</strong>
    <label>How many<input name="quantity" inputmode="numeric" value="${row.held}"></label>
    <label>USDC each<input name="price" inputmode="decimal" placeholder="5"></label>
    <button type="submit" class="toolbar-btn">List for sale</button>
    <small role="status" data-list-status>The Market keeps 10% of each sale.</small></form>`;
}

export async function mountListHeld(target, { wallet, projectKey, onListed = () => {} }) {
  const owner = wallet.toLowerCase(), ethers = window.ethers;
  if (!target || !ethers || window.decentCanopyWallet?.address?.toLowerCase() !== owner) return;
  const response = await fetch('community-rewards.json', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!response.ok) return;
  const config = (await response.json()).firstProject;
  const provider = new ethers.JsonRpcProvider(BASE_RPC, 8453, { staticNetwork: true });
  let rows;
  try { rows = await heldEditions({ ethers, provider, config, wallet: owner, projectKey }); }
  finally { provider.destroy(); }
  if (!target.isConnected || !rows.length) return;
  target.innerHTML = rows.map(heldCard).join('');
  target.addEventListener('submit', event => {
    const form = event.target.closest('[data-list-held]');
    if (!form) return;
    event.preventDefault();
    const status = form.querySelector('[data-list-status]'), button = form.querySelector('button');
    const row = rows.find(r => String(r.tokenId) === form.dataset.listHeld);
    void (async () => {
      button.disabled = true;
      try {
        const quantity = listQuantity(form.quantity.value, row.held), unitPrice = priceUnits(ethers, form.price.value);
        const hash = await listHeld({ config, owner, tokenId: row.tokenId, quantity, unitPrice, notice: text => { status.textContent = text; } });
        status.innerHTML = `✓ Listed ${quantity} · <a href="https://basescan.org/tx/${esc(hash)}" target="_blank" rel="noopener">receipt</a>`;
        onListed();
      } catch (error) {
        status.textContent = error?.shortMessage || error?.message || 'Listing failed.';
        button.disabled = false;
      }
    })();
  });
}
