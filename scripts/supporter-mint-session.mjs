import { loadPublishedCreator } from './published-creator.mjs';
import { walletProvider } from './canopy-wallet.mjs';
import { pinLocalFile, verifyPublicPin } from './creator-project-art.mjs';
import { usesCanopyNode } from './canopy-local-node.mjs';
import { editionBytes, editionCid, editionFields, editionSaveMessage, MAX_EDITION_BYTES } from './supporter-edition.mjs';
import { CreatorSupporter, creatorJournalKey, creatorProjectId, CREATOR_MINTER_ABI, checkCreatorContracts, checkCreatorCode } from './vendor/market/creator-supporter.mjs';
import { distribution } from './vendor/market/edition-airdrop.mjs';

export { artwork, editionFields } from './supporter-edition.mjs';
export function offerUnits(price) {
  if (!/^(?:0|[1-9]\d{0,60})(?:\.\d{1,6})?$/.test(price) || !(globalThis.ethers.parseUnits(price,6) > 0n)) throw Error('Enter a positive USDC price with at most six decimal places.');
  return String(globalThis.ethers.parseUnits(price,6));
}
export function royaltyBps(percent) {
  if (percent === '') return 500;
  if (!/^(?:[0-5](?:\.\d{1,2})?|\.\d{1,2})$/.test(percent) || globalThis.ethers.parseUnits(percent,2)>500n)
    throw Error('Enter a creator royalty from 0.00 to 5.00%, with at most two decimal places.');
  return Number(globalThis.ethers.parseUnits(percent,2));
}
// How many editions can still go on sale once the Agency's 1-in-10 gift is set aside.
export function saleRoom(d) {
  if (!/^[1-9]\d*$/.test(String(d.amount ?? ''))) return null;
  const total = BigInt(d.amount), gift = d.give ? total / 10n : 0n, drop = /^\d+$/.test(String(d.drop ?? '')) ? BigInt(d.drop) : 0n;
  const room = total - gift - drop;
  return { total, gift, room: room < 0n ? 0n : room };
}
// Cap "For sale" at what's left after the Agency gift, so the plan always adds up.
export function fitForSale(d) {
  const r = saleRoom(d);
  if (r && /^\d+$/.test(String(d.list ?? '')) && BigInt(d.list) > r.room) d.list = String(r.room);
  return d;
}
// "For sale" follows the mint until the creator types their own number: after the Agency gift and airdrop, one stays with the creator and the rest goes on sale.
export function autoForSale(d) {
  const r = saleRoom(d);
  if (r && !d.listTouched) d.list = String(r.room > 0n ? r.room - 1n : 0n);
  return d;
}
export function mintPlan(d) {
  const plan = distribution(d.amount,d.give,d.list,d.drop);
  if (BigInt(d.amount) > 2n ** 64n - 1n) throw Error('Choose a supported edition count.');
  royaltyBps(d.royalty);
  if (plan.list !== '0') offerUnits(d.price.trim());
  return plan;
}
export function mintWallet(owner) {
  const raw = walletProvider();
  if (!raw || !window.ethers) throw Error('Connect your creator wallet on Base using the header.');
  const provider = new window.ethers.BrowserProvider(raw,'any',{cacheTimeout:-1});
  // Public Base RPC for fee quotes; see baseFeeQuote.
  const feeProvider = new window.ethers.JsonRpcProvider('https://mainnet.base.org',8453,{staticNetwork:true,batchMaxCount:1});
  const check = async () => {
    const [accounts, chain] = await Promise.all([raw.request({method:'eth_accounts'}),raw.request({method:'eth_chainId'})]);
    if (raw !== walletProvider() || accounts?.[0]?.toLowerCase() !== owner || Number(chain) !== 8453 ||
      window.decentCanopyWallet?.address?.toLowerCase() !== owner || window.decentCanopyWallet?.chainId !== 8453)
      throw Error('Switch back to the project creator’s account on Base. No new action was requested.');
  };
  return { provider, feeProvider, check, async getWallet() { await check(); const signer = await provider.getSigner(owner); await check(); return {address:owner,provider,signer,check}; } };
}
export async function currentProject(owner,key) {
  const result = await loadPublishedCreator(owner), p = result.record.projects.find(p=>p.key === key);
  if (!p || result.record.wallet !== owner) throw Error('This project is not in your current signed public profile. Publish it before minting.');
  return {p,cid:result.cid,revision:result.sourceRevision};
}
export async function mintConfig() {
  const r = await fetch('community-rewards.json',{cache:'no-store',signal:AbortSignal.timeout(10000)});
  if (!r.ok) throw Error('Canopy’s Base deployment settings are unavailable.');
  const {firstProject:c, relay} = await r.json();
  if (![c?.collectionAddress,c?.minterAddress,c?.listingsAddress].every(a=>globalThis.ethers.isAddress(a) && a !== globalThis.ethers.ZeroAddress) ||
      !['collection','minter','listings'].every(k=>/^0x[0-9a-f]{64}$/.test(c.runtimeHashes?.[k]))) throw Error('The verified Base deployments are not configured.');
  return {collection:c.collectionAddress,minter:c.minterAddress,listings:c.listingsAddress,runtimeHashes:c.runtimeHashes,relay:relay?.url};
}
export function lockSeries(owner,key,work) {
  if (!navigator.locks) throw Error('This browser needs Web Locks to protect your series across tabs.');
  return navigator.locks.request(creatorJournalKey({creator:owner,projectKey:key}),{ifAvailable:true},lock=>{
    if (!lock) throw Error('This series is open in another tab. Finish there, then reopen here.');
    return work();
  });
}
export const journalKey = (owner,key) => creatorJournalKey({creator:owner,projectKey:key});
export async function restoreSeries(owner,key,w,c,archive='') {
  const journal = journalKey(owner,key);
  if (archive && !/^[0-9a-f-]{36}$/i.test(archive)) throw Error('Invalid series archive.');
  const raw = localStorage.getItem(archive ? `${journal}:archive:${archive}` : journal);
  if (!raw) return null;
  const m = JSON.parse(raw).manifest;
  if (m?.projectId !== creatorProjectId(owner,key) || !['collection','minter','listings'].every(k=>m[k]?.toLowerCase() === c[k].toLowerCase())) throw Error('Saved series does not match this project and its configured contracts. Its journal was retained.');
  await w.check();
  const storage = archive ? {getItem:k=>k===journal ? raw : null, setItem:()=>{throw Error('Archived receipts are read-only.');}} : localStorage;
  const client = new CreatorSupporter(m,{...w,storage,runtimeHashes:c.runtimeHashes});
  await checkCreatorCode(m,w.provider,c.runtimeHashes); await client.verifyProgress(); await w.check();
  return client;
}
// The same creator-role and project checks the mint requires, asked before anything is saved.
export async function stewardApproved(owner,key,w,c) {
  await w.check();
  const eth = globalThis.ethers, minter = new eth.Contract(c.minter,CREATOR_MINTER_ABI,w.provider);
  const [creator, project] = await Promise.all([minter.hasRole(eth.id('CREATOR_ROLE'),owner),
    minter.isCreatorProjectApproved(owner,eth.id(creatorProjectId(owner,key)))]);
  return creator && project;
}
// The edition file and terms, without the steward checks: a design can be saved publicly while it waits for approval.
export async function reviewEdition(owner,key,draft,referral,w,c,firstProjectCampaign='',previousFile) {
  const art = editionFields(draft), plan = mintPlan(draft), id = creatorProjectId(owner,key);
  if (localStorage.getItem(journalKey(owner,key))) throw Error('This project already has a saved series. Close and reopen it to resume.');
  await w.check();
  const {p,cid:profileCid,revision} = await currentProject(owner,key);
  const m = {format:'decentmarket-creator-supporter',version:4,chainId:8453,creator:owner,projectKey:key,projectId:id,
    collection:c.collection,minter:c.minter,listings:c.listings,amount:draft.amount,maxSupply:draft.amount,
    royaltyBps:royaltyBps(draft.royalty),give:draft.give,plan,referral,...(firstProjectCampaign ? {firstProjectCampaign} : {}),
    ...(plan.list !== '0' ? {proposedUnitPrice:offerUnits(draft.price.trim())} : {})};
  await checkCreatorCode(m,w.provider,c.runtimeHashes);
  m.giftRecipient = m.give ? await new globalThis.ethers.Contract(m.minter,CREATOR_MINTER_ABI,w.provider).editionGiftRecipient() : globalThis.ethers.ZeroAddress;
  await w.check();
  // An unrelated main commit must not turn a gateway retry into another public upload.
  const source = previousFile?.profileCid === profileCid ? previousFile.revision : revision;
  const bytes = editionBytes(art,{website:p.website,amount:m.amount,royaltyBps:m.royaltyBps,id,owner,profileCid,revision:source});
  return { manifest:m, profileCid, revision:source, bytes };
}
export async function reviewSeries(owner,key,draft,referral,w,c,firstProjectCampaign='',previousFile) {
  const review = await reviewEdition(owner,key,draft,referral,w,c,firstProjectCampaign,previousFile);
  await checkCreatorContracts(review.manifest,w.provider); await w.check();
  return review;
}
async function pinWithCanopy(metadata, owner, key, w, relay, onStatus, localFailed) {
  const url = relay && new URL(relay);
  if (url?.protocol !== 'https:' || url.username || url.password) throw Error('Community edition saving is not configured.');
  const issuedAt = Date.now(), digest = globalThis.ethers.id(metadata), origin = location.origin;
  const { signer, check } = await w.getWallet();
  onStatus(`${localFailed ? 'Your Desktop did not confirm a pin. ' : ''}Sign the free public save in your wallet. This is not the mint.`);
  const signature = await signer.signMessage(editionSaveMessage({owner,key,origin,issuedAt,digest}));
  await check();
  onStatus('Saving your edition with Canopy…');
  const response = await fetch(new URL('/supporter-editions',url), {
    method:'POST', headers:{'Content-Type':'application/json'}, credentials:'omit', redirect:'error',
    body:JSON.stringify({owner,key,metadata,issuedAt,signature}), signal:AbortSignal.timeout(120000),
  }).catch(cause=>{throw Error('Could not reach the community save service. Keep this review open and retry.',{cause});});
  if (response.status === 404) throw Error('Community edition saving is not available on this relay yet. Nothing was minted.');
  if (!response.headers.get('content-type')?.includes('application/json')) throw Error(`Community save service unavailable (HTTP ${response.status}). Keep this review open and retry.`);
  const result = await response.json();
  if (!response.ok || !editionCid.test(result?.cid)) throw Error(result?.error || 'Canopy could not confirm the public edition save. Please retry.');
  return result.cid;
}
// One free signature (none with IPFS Desktop); an unchanged edition reuses its earlier public save.
export async function saveEdition(review,w,c,cache,onStatus) {
  const { profileCid, bytes } = review, { creator:owner, projectKey:key } = review.manifest;
  const blob = new Blob([bytes],{type:'application/json'});
  await w.check();
  if (bytes !== cache.bytes) {
    let root, localFailed = false;
    if (usesCanopyNode(localStorage,owner)) {
      onStatus('Saving on your IPFS Desktop…');
      try { root = await pinLocalFile(blob,'supporter.json','edition metadata'); }
      catch (error) { console.warn('[Supporter edition] Desktop save unavailable:',error.message); localFailed = true; }
    }
    root ||= await pinWithCanopy(bytes,owner,key,w,c.relay,onStatus,localFailed);
    Object.assign(cache,{bytes,cid:root,profileCid,revision:review.revision});
  }
  onStatus('Checking the saved copy against your review…');
  await verifyPublicPin(blob,cache.cid,'edition metadata');
  if ((await currentProject(owner,key)).cid !== profileCid) throw Error('Your published profile changed. Review the edition again.');
  return cache;
}
export async function prepareSeries(review,w,c,cache,onStatus) {
  const { manifest:m, bytes } = review, { creator:owner, projectKey:key } = m;
  await saveEdition(review,w,c,cache,onStatus);
  await checkCreatorCode(m,w.provider,c.runtimeHashes);
  await checkCreatorContracts(m,w.provider);
  await w.check();
  if (localStorage.getItem(journalKey(owner,key))) throw Error('Series changed in another tab; reopen to resume.');
  m.metadataURI = `ipfs://${cache.cid}`;
  m.editionFile = bytes;
  return new CreatorSupporter(m,{...w,storage:localStorage,runtimeHashes:c.runtimeHashes});
}

const editionDraft = m => m.version === 4 && typeof m.editionFile === 'string'; // Legacy journals still have their original transaction terms.
export function savedEditionDraft(m) {
  if (!editionDraft(m)) return null;
  try {
    const file = JSON.parse(m.editionFile);
    return {name:file.name,description:file.description,image:file.image,back:file.properties?.back_image||'',
      amount:m.amount,give:m.give,list:m.plan.list,drop:m.plan.airdrop,royalty:(m.royaltyBps/100).toFixed(2)};
  } catch { return null; }
}
// Reopening never waits on a gateway; the mint quote does, so unreachable metadata is never minted.
export async function checkSavedEdition(m) {
  if (!editionDraft(m)) return false;
  const blob = new Blob([m.editionFile],{type:'application/json'});
  if (blob.size > MAX_EDITION_BYTES) throw Error('Saved edition file exceeds the supported size. Choose Change this unminted draft.');
  await verifyPublicPin(blob,m.metadataURI.slice(7),'saved edition');
  return true;
}
