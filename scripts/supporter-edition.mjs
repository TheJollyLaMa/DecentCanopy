export const editionCid = /^(?:Qm[1-9A-HJ-NP-Za-km-z]{44}|baf[a-z2-7]{20,100})$/;
export const MAX_EDITION_BYTES = 16 * 1024;

export function artwork(value) {
  if (typeof value === 'string' && value.startsWith('ipfs://') && editionCid.test(value.slice(7))) return value;
  try { const u = new URL(value); if (typeof value === 'string' && u.protocol === 'https:' && !u.username && !u.password && u.href.length <= 2048) return u.href; }
  catch { /* report the field instead of a URL parser error */ }
  throw Error('Choose public HTTPS artwork or an ipfs://CID.');
}

export function editionFields(draft) {
  const name = draft.name?.trim(), description = draft.description?.trim();
  if (!name || name.length > 120 || !description || description.length > 1200) throw Error('Add an edition name and a short description of what people are supporting.');
  return { name, description, image:artwork(draft.image?.trim()), ...(draft.back?.trim() ? {back_image:artwork(draft.back.trim())} : {}) };
}

// Both the reviewing browser and the community publisher must produce exactly these file bytes.
export function editionBytes(art, {website, amount, royaltyBps, id, owner, profileCid, revision}) {
  if (typeof amount !== 'string' || !/^[1-9]\d{0,19}$/.test(amount) || BigInt(amount) >= 2n ** 64n ||
      !Number.isInteger(royaltyBps) || royaltyBps < 0 || royaltyBps > 500 ||
      !editionCid.test(profileCid) || !/^[a-f0-9]{40}$/.test(revision)) throw Error('Invalid Supporter edition terms or profile reference.');
  const bytes = JSON.stringify({name:art.name,description:art.description,image:art.image,...(website ? {external_url:website} : {}),
    attributes:[{trait_type:'supply',value:amount},{trait_type:'chain',value:'Base'},{trait_type:'royalty_bps',value:royaltyBps}],
    properties:{chain:'Base',supply:amount,royalty_bps:royaltyBps,...(art.back_image ? {back_image:art.back_image} : {}),
      decentProjectId:id,creator:owner,canopyProfileCid:profileCid,canopySourceRevision:revision}});
  if (new TextEncoder().encode(bytes).length > MAX_EDITION_BYTES) throw Error('The Supporter edition file is too large. Shorten its description or artwork links.');
  return bytes;
}

export function editionSaveMessage({owner,key,origin,issuedAt,digest}) {
  return `DecentCanopy public Supporter edition save v1\nSave this edition to public IPFS. This does not mint or transfer anything.\nCreator: ${owner}\nProject: ${key}\nChain: Base (8453)\nOrigin: ${origin}\nEdition hash: ${digest}\nIssued at: ${issuedAt}`;
}
