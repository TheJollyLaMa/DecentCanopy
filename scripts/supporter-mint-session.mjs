import { loadPublishedCreator } from './published-creator.mjs';
import { pinPublicBlob, verifyPublicPin } from './creator-project-art.mjs';
import { CreatorSupporter, creatorJournalKey, creatorProjectId, CREATOR_MINTER_ABI, checkCreatorContracts, checkCreatorCode } from './vendor/market/creator-supporter.mjs';
import { distribution } from './vendor/market/edition-airdrop.mjs';

const cid = /^(?:Qm[1-9A-HJ-NP-Za-km-z]{44}|baf[a-z2-7]{20,100})$/;
export function artwork(value) {
  if (value.startsWith('ipfs://') && cid.test(value.slice(7))) return value;
  try { const u = new URL(value); if (u.protocol === 'https:' && !u.username && !u.password && value.length <= 2048) return u.href; }
  catch { /* report the field instead of a URL parser error */ }
  throw Error('Choose public HTTPS artwork or an ipfs://CID.');
}
export function editionFields(draft) {
  const name = draft.name.trim(), description = draft.description.trim();
  if (!name || name.length > 120 || !description || description.length > 1200) throw Error('Add an edition name and a short description of what people are supporting.');
  return { name, description, image:artwork(draft.image.trim()), ...(draft.back?.trim() ? {back_image:artwork(draft.back.trim())} : {}) };
}
export function offerUnits(price) {
  if (!/^(?:0|[1-9]\d{0,60})(?:\.\d{1,6})?$/.test(price) || !(globalThis.ethers.parseUnits(price,6) > 0n)) throw Error('Enter a positive USDC price with at most six decimal places.');
  return String(globalThis.ethers.parseUnits(price,6));
}
export function mintPlan(d) {
  const plan = distribution(d.amount,d.give,d.list,d.drop);
  if (BigInt(d.amount) > 2n ** 64n - 1n || ![0,250,500,750,1000].includes(Number(d.royalty))) throw Error('Choose a supported edition count and royalty.');
  if (plan.list !== '0') offerUnits(d.price.trim());
  return plan;
}
export function mintWallet(owner) {
  const raw = window.ethereum;
  if (!raw || !window.ethers) throw Error('Connect your creator wallet on Base using the header.');
  const provider = new window.ethers.BrowserProvider(raw,'any',{cacheTimeout:-1});
  const check = async () => {
    const [accounts, chain] = await Promise.all([raw.request({method:'eth_accounts'}),raw.request({method:'eth_chainId'})]);
    if (raw !== window.ethereum || accounts?.[0]?.toLowerCase() !== owner || Number(chain) !== 8453 ||
      window.decentCanopyWallet?.address?.toLowerCase() !== owner || window.decentCanopyWallet?.chainId !== 8453)
      throw Error('Switch back to the project creator’s account on Base. No new action was requested.');
  };
  return { provider, check, async getWallet() { await check(); const signer = await provider.getSigner(owner); await check(); return {address:owner,provider,signer,check}; } };
}
export async function currentProject(owner,key) {
  const result = await loadPublishedCreator(owner), p = result.record.projects.find(p=>p.key === key);
  if (!p || result.record.wallet !== owner) throw Error('This project is not in your current signed public profile. Publish it before minting.');
  return {p,cid:result.cid,revision:result.sourceRevision};
}
export async function mintConfig() {
  const r = await fetch('community-rewards.json',{cache:'no-store',signal:AbortSignal.timeout(10000)});
  if (!r.ok) throw Error('Canopy’s Base deployment settings are unavailable.');
  const c = (await r.json()).firstProject;
  if (![c?.collectionAddress,c?.minterAddress,c?.listingsAddress].every(a=>globalThis.ethers.isAddress(a) && a !== globalThis.ethers.ZeroAddress) ||
      !['collection','minter','listings'].every(k=>/^0x[0-9a-f]{64}$/.test(c.runtimeHashes?.[k]))) throw Error('The verified Base deployments are not configured.');
  return {collection:c.collectionAddress,minter:c.minterAddress,listings:c.listingsAddress,runtimeHashes:c.runtimeHashes};
}
export function lockSeries(owner,key,work) {
  if (!navigator.locks) throw Error('This browser needs Web Locks to protect your series across tabs.');
  return navigator.locks.request(creatorJournalKey({creator:owner,projectKey:key}),{ifAvailable:true},lock=>{
    if (!lock) throw Error('This series is open in another tab. Finish there, then reopen here.');
    return work();
  });
}
export const journalKey = (owner,key) => creatorJournalKey({creator:owner,projectKey:key});
export async function restoreSeries(owner,key,w,c) {
  const raw = localStorage.getItem(journalKey(owner,key));
  if (!raw) return null;
  const m = JSON.parse(raw).manifest;
  if (m?.projectId !== creatorProjectId(owner,key) || !['collection','minter','listings'].every(k=>m[k]?.toLowerCase() === c[k].toLowerCase())) throw Error('Saved series does not match this project and its configured contracts. Its journal was retained.');
  await w.check();
  const client = new CreatorSupporter(m,{...w,storage:localStorage,runtimeHashes:c.runtimeHashes});
  await checkCreatorCode(m,w.provider,c.runtimeHashes); await client.verifyProgress(); await w.check();
  return client;
}
export async function reviewSeries(owner,key,draft,referral,w,c,firstProjectCampaign='') {
  const art = editionFields(draft), plan = mintPlan(draft), id = creatorProjectId(owner,key);
  if (localStorage.getItem(journalKey(owner,key))) throw Error('This project already has a saved series. Close and reopen it to resume.');
  await w.check();
  const {p,cid:profileCid,revision} = await currentProject(owner,key);
  const m = {format:'decentmarket-creator-supporter',version:4,chainId:8453,creator:owner,projectKey:key,projectId:id,
    collection:c.collection,minter:c.minter,listings:c.listings,amount:draft.amount,maxSupply:draft.amount,
    royaltyBps:Number(draft.royalty),give:draft.give,plan,referral,...(firstProjectCampaign ? {firstProjectCampaign} : {}),
    ...(plan.list !== '0' ? {proposedUnitPrice:offerUnits(draft.price.trim())} : {})};
  await checkCreatorCode(m,w.provider,c.runtimeHashes);
  m.giftRecipient = m.give ? await new globalThis.ethers.Contract(m.minter,CREATOR_MINTER_ABI,w.provider).editionGiftRecipient() : globalThis.ethers.ZeroAddress;
  await checkCreatorContracts(m,w.provider); await w.check();
  const metadata = {name:art.name,description:art.description,image:art.image,...(p.website ? {external_url:p.website} : {}),
    attributes:[{trait_type:'supply',value:m.amount},{trait_type:'chain',value:'Base'},{trait_type:'royalty_bps',value:m.royaltyBps}],
    properties:{chain:'Base',supply:m.amount,royalty_bps:m.royaltyBps,...(art.back_image ? {back_image:art.back_image} : {}),
      decentProjectId:id,creator:owner,canopyProfileCid:profileCid,canopySourceRevision:revision}};
  return { manifest:m, profileCid, blob:new Blob([JSON.stringify(metadata)],{type:'application/json'}) };
}
export async function prepareSeries(review,w,c,fileCid) {
  const { manifest:m, profileCid, blob } = review, { creator:owner, projectKey:key } = m;
  await w.check();
  if (fileCid !== undefined) {
    if ((await currentProject(owner,key)).cid !== profileCid) throw Error('Your published profile changed. Review the edition again and pin the new file.');
    await checkCreatorCode(m,w.provider,c.runtimeHashes);
    await checkCreatorContracts(m,w.provider);
  }
  const pinned = fileCid === undefined ? await pinPublicBlob(blob,'supporter.json','edition metadata')
    : await verifyPublicPin(blob,fileCid,'edition metadata');
  const root = new URL(pinned).pathname.split('/').pop();
  if (!cid.test(root)) throw Error('No verified IPFS metadata CID returned. No mint was prepared.');
  m.metadataURI = `ipfs://${root}`;
  await w.check();
  if (localStorage.getItem(journalKey(owner,key))) throw Error('Series changed in another tab; reopen to resume.');
  return new CreatorSupporter(m,{...w,storage:localStorage,runtimeHashes:c.runtimeHashes});
}
