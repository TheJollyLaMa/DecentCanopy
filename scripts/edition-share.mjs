import { NFT, SELLER, ESCROW } from './supporter-connections.mjs';
import { GO_HOME, goManifest, shortSlug } from './creator-qr-rules.mjs';

const uint = value => /^(0|[1-9]\d{0,77})$/.test(value) && BigInt(value) < 2n ** 256n;
export function editionNumber(id) {
  const prefix = `supporter-edition:8453:${NFT}:`;
  const value = typeof id === 'string' && id.startsWith(prefix) ? id.slice(prefix.length) : '';
  return uint(value) ? value : null;
}

export function editionURL(base, row) {
  const tokenId = String(row.tokenId);
  if ((row.collection || '').toLowerCase() !== NFT || !uint(tokenId)) throw Error('Not a Base Supporter edition.');
  const url = new URL(base);
  url.search = new URLSearchParams({canopy:'creators',view:'1',entity:`supporter-edition:8453:${NFT}:${tokenId}`,focus:'1',details:'1'});
  url.hash = '';
  if (row.listingId != null && uint(row.listingId) && [SELLER,ESCROW].includes(row.market?.toLowerCase())) {
    url.searchParams.set('offerMarket',row.market.toLowerCase());
    url.searchParams.set('holderOffer',row.listingId);
  }
  return url.href;
}

export function issuedEditionURL(manifest, direct) {
  const params = new URL(direct).searchParams, entity = params.get('entity'), token = editionNumber(entity);
  if (token === null || manifest?.version !== 1 || !Array.isArray(manifest.editions)) return direct;
  const row = manifest.editions.find(e => e?.entity === entity);
  if (typeof row?.slug !== 'string' || row.asset !== `eip155:8453/erc1155:${NFT}/${token}`) return direct;
  const parts = row.slug.split('/');
  if (parts.length !== 4 || parts[2] !== 'supporter' || parts[3] !== token) return direct;
  const parent = parts.slice(0,2).join('/');
  if (/^office-project:[a-z0-9-]+$/.test(row.parent)) {
    if (!Array.isArray(manifest.catalog) || !manifest.catalog.some(p=>p?.entity===row.parent && p.slug===parent) ||
        parts[0] !== shortSlug(manifest,'decent-creator:0x807061df657a7697c04045da7d16d941861caabc') ||
        !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(parts[1]) || BigInt(token) < 70n || BigInt(token) > 84n) return direct;
  } else if (shortSlug(manifest,row.parent) !== parent) return direct;
  const url = new URL(`${row.slug}/`,GO_HOME);
  for (const key of ['offerMarket','holderOffer']) if (params.has(key)) url.searchParams.set(key,params.get(key));
  return url.href;
}

// null means the edition was shared without pinning a sale; -1 means the
// pinned offer disappeared. Only the former may default to another seller.
export function sharedOfferIndex(params, id, rows) {
  if (params.get('entity') !== id || !(params.has('offerMarket') || params.has('holderOffer'))) return null;
  return rows.findIndex(row => row.market.toLowerCase() === params.get('offerMarket') &&
    row.listingId === params.get('holderOffer'));
}

export function shareEdition(row) {
  const link = document.createElement('a'), label = `Share edition #${row.tokenId}`;
  link.className = 'edition-share'; link.href = editionURL(location.href,row);
  const issued = goManifest().then(manifest => { link.href = issuedEditionURL(manifest,link.href); });
  link.setAttribute('aria-label',label); link.title = `${label} · copy map link`;
  link.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3m-4 4 4-4 4 4M6 11H4v10h16V11h-2"/></svg><span role="status"></span>';
  link.onclick = async event => {
    event.stopPropagation();
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    await issued;
    try { await navigator.clipboard.writeText(link.href); link.lastChild.textContent = 'Copied!'; }
    catch { window.prompt('Copy this edition’s map link:',link.href); }
    setTimeout(()=>{link.lastChild.textContent='';},2200);
  };
  return link;
}