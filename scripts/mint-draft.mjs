// A Supporter edition designed before a steward approved the project. Kept in this browser so the
// creator never redesigns it: For You shows it as waiting, then as ready to mint once approved.
const FIELDS = ['name', 'description', 'image', 'back', 'amount', 'list', 'price', 'royalty', 'give'];
const PREFIX = 'decentcanopy:mint-draft:';
const CID = /^(?:Qm[1-9A-HJ-NP-Za-km-z]{44}|baf[a-z2-7]{20,100})$/, CAMPAIGN = /^[\w-]{1,128}$/;
export const mintDraftKey = (owner, key) => `${PREFIX}${String(owner).toLowerCase()}:${key}`;

// The public save (pin) is only a shortcut: minting re-checks its bytes on a public gateway before use.
function savedPin(pin) {
  return typeof pin?.bytes === 'string' && pin.bytes.length <= 16384 && CID.test(pin.cid) && CID.test(pin.profileCid) &&
    /^[a-f0-9]{40}$/.test(pin.revision) ? { bytes: pin.bytes, cid: pin.cid, profileCid: pin.profileCid, revision: pin.revision } : undefined;
}

export function saveMintDraft(storage, owner, key, d, project, { pin, campaign, referral } = {}) {
  const fields = Object.fromEntries(FIELDS.filter(f => d[f] !== undefined).map(f => [f, d[f]]));
  storage.setItem(mintDraftKey(owner, key), JSON.stringify({ v: 1, project: String(project || ''), savedAt: Date.now(), d: fields,
    ...(savedPin(pin) ? { pin: savedPin(pin) } : {}), ...(CAMPAIGN.test(campaign || '') ? { campaign } : {}),
    ...(CAMPAIGN.test(referral || '') ? { referral } : {}) }));
}

export function readMintDraft(storage, owner, key) {
  try {
    const saved = JSON.parse(storage.getItem(mintDraftKey(owner, key)) || 'null');
    if (saved?.v !== 1 || !saved.d || typeof saved.d !== 'object') return null;
    const d = Object.fromEntries(FIELDS.filter(f => f in saved.d).map(f => [f, f === 'give' ? saved.d[f] === true : String(saved.d[f] ?? '')]));
    return { project: String(saved.project || ''), savedAt: Number(saved.savedAt) || 0, d, pin: savedPin(saved.pin),
      campaign: CAMPAIGN.test(saved.campaign || '') ? saved.campaign : '', referral: CAMPAIGN.test(saved.referral || '') ? saved.referral : '' };
  } catch { return null; }
}

export function clearMintDraft(storage, owner, key) {
  try { storage.removeItem(mintDraftKey(owner, key)); } catch { /* private mode */ }
}

// Project keys with a saved draft for this wallet, newest first.
export function mintDrafts(storage, owner) {
  const prefix = `${PREFIX}${String(owner).toLowerCase()}:`, found = [];
  try {
    for (let i = 0; i < storage.length; i++) {
      const name = storage.key(i);
      if (!name?.startsWith(prefix)) continue;
      const key = name.slice(prefix.length), draft = /^[\w-]{1,50}$/.test(key) && readMintDraft(storage, owner, key);
      if (draft) found.push({ key, ...draft });
    }
  } catch { /* storage unavailable */ }
  return found.sort((a, b) => b.savedAt - a.savedAt);
}
