'use strict';
const { id: hashText } = require('ethers');
const records = require('../scripts/creator-records');
const format = import('../scripts/supporter-edition.mjs');
const fail = (status, error) => ({ status, body: { error } });

// Legacy endpoint on purpose: its keys can be scoped to pinFileToIPFS alone (no list, unpin or delete).
async function pinUploadOnly(bytes, token, fetchImpl, { filename = 'supporter.json', name = 'DecentCanopy Supporter edition' } = {}) {
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: 'application/json' }), filename);
  form.append('pinataMetadata', JSON.stringify({ name }));
  form.append('pinataOptions', JSON.stringify({ cidVersion: 1 }));
  const response = await fetchImpl('https://api.pinata.cloud/pinning/pinFileToIPFS', {
    method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form, redirect: 'error', signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw new Error(`Community IPFS pinning failed (HTTP ${response.status}).`);
  return (await response.json()).IpfsHash;
}

function editionPublisher({ token, fetchImpl, repoJson, verifyMessage, now, limited }) {
  const receipts = new Map(), lifetime = 10 * 60 * 1000;
  return async function saveEdition(body, origin, ip) {
    if (!token) return fail(503, 'Community edition saving is not configured yet. Nothing was minted.');
    if (limited(`edition-ip:${ip}`, 20)) return fail(429, 'Too many save requests. Please try again later.');
    const { owner, key, metadata, issuedAt, signature } = body || {};
    const { editionSaveMessage, editionBytes, editionFields, editionCid, MAX_EDITION_BYTES } = await format;
    if (!/^0x[0-9a-f]{40}$/.test(owner) || !/^[\w-]{1,50}$/.test(key) || typeof key !== 'string' ||
        typeof metadata !== 'string' || Buffer.byteLength(metadata) > MAX_EDITION_BYTES ||
        !Number.isSafeInteger(issuedAt) || Math.abs(now()-issuedAt) > lifetime || !/^0x[0-9a-fA-F]{130}$/.test(signature))
      return fail(400, 'A fresh, signed Supporter edition is required.');
    const digest = hashText(metadata);
    try {
      if (verifyMessage(editionSaveMessage({owner,key,origin,issuedAt,digest}),signature).toLowerCase() !== owner)
        return fail(403, 'The signature is not from this project creator.');
    } catch { return fail(403, 'Invalid edition save signature.'); }
    for (const [k,v] of receipts) if (now()-v.at > lifetime) receipts.delete(k);
    const cacheKey = `${owner}:${key}:${digest}`;
    if (receipts.has(cacheKey)) return receipts.get(cacheKey).result;
    if (limited(`edition-wallet:${owner}`, 6)) return fail(429, 'Community edition save limit reached. Try again later.');
    const save = async () => {
      let file;
      try { file = JSON.parse(metadata); } catch { return fail(400, 'Invalid edition file.'); }
      const props = file?.properties;
      if (!/^[a-f0-9]{40}$/.test(props?.canopySourceRevision) || !editionCid.test(props?.canopyProfileCid))
        return fail(400, 'A published project reference is required.');
      const indexPath = 'data/decent-creators.json';
      let project;
      try {
        const [current, reviewed] = await Promise.all([repoJson(indexPath), repoJson(indexPath, props.canopySourceRevision)]);
        for (const index of [reviewed, current]) {
          const entry = records.verifyPublicIndex(index, verifyMessage).creators.find(row => row.record.wallet === owner);
          project = entry?.record.projects.find(p => p.key === key);
          if (!project || entry.entry.cid !== props.canopyProfileCid) return fail(409, 'Your published project changed or could not be found. Review it again.');
        }
      } catch { return fail(503, 'Could not verify the published creator record. Please retry.'); }
      try {
        const art = editionFields({name:file.name,description:file.description,image:file.image,back:props.back_image});
        if (editionBytes(art,{website:project.website,amount:props.supply,royaltyBps:props.royalty_bps,
          id:records.projectId(owner,key),owner,profileCid:props.canopyProfileCid,revision:props.canopySourceRevision}) !== metadata)
          return fail(400, 'Only the reviewed Supporter edition file can be saved.');
      } catch { return fail(400, 'Invalid Supporter artwork or edition details.'); }
      // Counted only for verified creators, so throwaway signers cannot exhaust the shared quota.
      if (limited('edition-global', 120)) return fail(429, 'Community edition save limit reached. Try again later.');
      try {
        const cid = await pinUploadOnly(metadata, token, fetchImpl);
        if (!editionCid.test(cid)) return fail(502, 'The community pin did not return a file ID. Please retry.');
        return { status: 200, body: { cid } };
      } catch { return fail(502, 'The community pin could not be confirmed. Please retry.'); }
    };
    const result = save();
    receipts.set(cacheKey, {at:now(),result});
    const response = await result;
    if (response.status !== 200) receipts.delete(cacheKey);
    return response;
  };
}
module.exports = { editionPublisher, pinUploadOnly };
