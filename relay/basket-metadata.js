'use strict';
const { id: hashText } = require('ethers');
const records = require('../scripts/creator-records');
const { pinUploadOnly } = require('./supporter-editions');
const format = import('../scripts/basket-mint.mjs');
const fail = (status, error) => ({ status, body: { error } });
const CID = /^(?:Qm[1-9A-HJ-NP-Za-km-z]{44}|baf[a-z2-7]{20,100})$/;

// Pins DecentBaskets metadata for published Canopy creators with the same upload-only key as Supporter editions.
function basketPublisher({ token, fetchImpl, repoJson, verifyMessage, now, limited }) {
  const receipts = new Map(), lifetime = 10 * 60 * 1000;
  return async function saveBasket(body, origin, ip) {
    if (!token) return fail(503, 'Basket saving is not configured yet. Nothing was minted.');
    if (limited(`basket-ip:${ip}`, 20)) return fail(429, 'Too many save requests. Please try again later.');
    const { owner, metadata, issuedAt, signature } = body || {};
    const { basketSaveMessage, validateBasketMetadata, MAX_BASKET_BYTES } = await format;
    if (!/^0x[0-9a-f]{40}$/.test(owner) || typeof metadata !== 'string' || Buffer.byteLength(metadata) > MAX_BASKET_BYTES ||
        !Number.isSafeInteger(issuedAt) || Math.abs(now() - issuedAt) > lifetime || !/^0x[0-9a-fA-F]{130}$/.test(signature))
      return fail(400, 'A fresh, signed basket file is required.');
    const digest = hashText(metadata);
    try {
      if (verifyMessage(basketSaveMessage({ owner, origin, issuedAt, digest }), signature).toLowerCase() !== owner)
        return fail(403, 'The signature is not from this basket maker.');
    } catch { return fail(403, 'Invalid basket save signature.'); }
    try { validateBasketMetadata(metadata, owner); } catch (error) { return fail(400, error.message); }
    for (const [k, v] of receipts) if (now() - v.at > lifetime) receipts.delete(k);
    const cacheKey = `${owner}:${digest}`;
    if (receipts.has(cacheKey)) return receipts.get(cacheKey).result;
    if (limited(`basket-wallet:${owner}`, 6)) return fail(429, 'Basket save limit reached. Try again later.');
    const save = async () => {
      try {
        const index = await repoJson('data/decent-creators.json');
        if (!records.verifyPublicIndex(index, verifyMessage).creators.some(row => row.record.wallet === owner))
          return fail(403, 'Publish your Canopy creator profile before packing a basket.');
      } catch { return fail(503, 'Could not verify the published creator record. Please retry.'); }
      // Counted only for published creators, so throwaway signers cannot exhaust the shared quota.
      if (limited('basket-global', 120)) return fail(429, 'Basket save limit reached. Try again later.');
      try {
        const cid = await pinUploadOnly(metadata, token, fetchImpl, { filename: 'basket.json', name: 'DecentBaskets basket' });
        if (!CID.test(cid)) return fail(502, 'The community pin did not return a file ID. Please retry.');
        return { status: 200, body: { cid } };
      } catch { return fail(502, 'The community pin could not be confirmed. Please retry.'); }
    };
    const result = save();
    receipts.set(cacheKey, { at: now(), result });
    const response = await result;
    if (response.status !== 200) receipts.delete(cacheKey);
    return response;
  };
}
module.exports = { basketPublisher };
