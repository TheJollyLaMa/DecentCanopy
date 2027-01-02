import { artwork, autoForSale, currentProject, editionFields, journalKey, fitForSale, lockSeries, mintConfig, mintPlan, saleRoom, mintWallet, offerUnits, prepareSeries, restoreSeries, reviewEdition, reviewSeries, royaltyBps, saveEdition, savedEditionDraft, checkSavedEdition, stewardApproved } from './supporter-mint-session.mjs';
import { clearMintDraft, readMintDraft, saveMintDraft } from './mint-draft.mjs';
import { prepareAndUpload, walletSigner, UPLOAD_STAGES } from './creator-image-upload.mjs';
import { walletProvider } from './canopy-wallet.mjs';
import { parseRecipients } from './vendor/market/edition-airdrop.mjs';

const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const action = (key,label,light=false) => `<button type="button" data-mint-action="${key}" class="${light?'mint-quiet':'mint-next'}">${esc(label)}</button>`;
const field = (key,title,v,extra='',label='') => `<label${label}>${esc(title)}<input data-field="${key}" value="${esc(v)}" ${extra}></label>`;
const unitField = (key,title,v) => field(key,title,v,'inputmode="numeric" maxlength="20"');
const royaltyInfo = ['💸 Your cut each time a collector resells on Decent Market: 5% of a 20 USDC resale is 1 USDC.',
  '🔒 Set at mint for this series. Your own sales don’t pay it.',
  '⚖️ Higher earns you more per resale; lower leaves resellers more. Other markets may not pay it.'];
const receipt = (hash,label) => `<a href="https://basescan.org/tx/${esc(hash)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;
const short = a => `${a.slice(0,6)}…${a.slice(-4)}`;
const campaignId = s => /^[\w-]{1,128}$/.test(s || '') ? s : '';
const dialog = document.createElement('dialog');
dialog.className = 'canopy-mint-cards'; dialog.id = 'canopy-mint-cards'; dialog.setAttribute('aria-labelledby','mint-card-title');
dialog.innerHTML = `<div class="mint-ribbon"><small data-mint-crumb></small><button type="button" data-mint-close aria-label="Close Supporter mint">✕</button></div>
  <h2 id="mint-card-title" tabindex="-1"></h2><div data-mint-body></div><p data-mint-status role="status" aria-live="polite"></p>`;
document.body.append(dialog);
const at = sel => dialog.querySelector(sel), body = at('[data-mint-body]'), title = at('h2'), status = at('[data-mint-status]');
let state;
function stage(s, id) { s.stage=id; status.textContent=''; paint(s); title.focus({preventScroll:true}); dialog.scrollTop=0; }
function buttonsDisabled(on) {
  body.inert=on; at('[data-mint-close]').disabled=on; dialog.setAttribute('aria-busy',String(on));
}
function identity(s) {
  const w=window.decentCanopyWallet;
  if (w?.address?.toLowerCase() !== s.owner || w.chainId !== 8453) throw Error('Connect the project creator’s wallet on Base in the Canopy header. No transaction was requested.');
}
function remember(s) { for(const el of body.querySelectorAll('[data-field]')) s.d[el.dataset.field]=el.type==='checkbox'?el.checked:el.value; }
function artProof(value,label,key) {
  let url='', hint='No artwork selected';
  if(value?.trim()) {
    try { url=artwork(value.trim()).replace(/^ipfs:\/\//,'https://ipfs.io/ipfs/'); hint='Loading preview…'; }
    catch(error) { hint=error.message; }
  }
  return `<figure class="mint-proof" data-image-drop="[data-mint-file=${key}]"><figcaption>${label}</figcaption><div class="mint-art"><span>${esc(hint)}</span>${url ? `<img src="${esc(url)}" alt="${label}" referrerpolicy="no-referrer">` : ''}</div></figure>`;
}
function proofs(d) {
  return artProof(d.image,'Token front','image')+(d.back?.trim()?artProof(d.back,'Token back','back'):'');
}
const pickArt = (key,label) => `<button type="button" class="mint-quiet" data-mint-pick="${key}" data-image-drop="[data-mint-file=${key}]">📷 ${label}</button><input type="file" data-mint-file="${key}" accept="image/png,image/jpeg,image/webp,image/gif" hidden>`;
function watchPreviews() {
  for(const img of body.querySelectorAll('.mint-art img')) {
    const note=img.previousElementSibling;
    const update=()=>{img.hidden=!img.naturalWidth; note.hidden=!img.hidden; if(img.hidden) note.textContent='Preview unavailable. Check this image before minting.';};
    img.onload=img.onerror=update;
    if(img.complete) update();
  }
}
function titleCard(s) {
  const d=s.d;
  return `<section aria-label="Collectible artwork" data-image-drop><strong>Collectible artwork</strong><div data-art-proofs>${proofs(d)}</div><p class="mint-hint">${s.project.image?'Keep your project cover or choose a different file.':'Choose the front collectors will see.'} Both sides accept animated GIFs, PNG, JPG or WebP up to 8 MB each. Uploads are public; GIFs are shared unchanged.</p>`+
    pickArt('image','Upload front artwork')+`</section>`+field('name','Edition name',d.name,'maxlength="120"')+
    `<label>What will this edition support?<textarea data-field="description" maxlength="1200" rows="2">${esc(d.description)}</textarea></label>`+
    `<details><summary data-image-drop="[data-mint-file=back]">Artwork links &amp; optional back</summary>${field('image','Front image · HTTPS or IPFS',d.image,'maxlength="2048"',' data-image-drop="[data-mint-file=image]"')}${pickArt('back','Upload optional back')}${field('back','Back image · HTTPS or IPFS',d.back,'maxlength="2048"',' data-image-drop="[data-mint-file=back]"')}</details>`+
    action('plan','Next · editions');
}
const saleInfo=['🏷 How many editions go on the Market right after minting, so supporters can buy them.',
  '🧮 It fills itself: everything minted, minus the Agency gift, any airdrop and 1 kept for you. No math needed.',
  '🤲 Want more for yourself? Lower it. The rest stay in your wallet, and you can list them later from your project panel.',
  '0 lists nothing. Supporters can’t buy until you list.'];
function planCard(s) {
  const d=s.d;
  const donationHint="(we think you'll be a hit and want in on the action!)";
  return `<div class="mint-quantities">${unitField('amount','Mint in total',d.amount)}<div class="mint-for-sale">${unitField('list','For sale now',d.list)}<button type="button" class="mint-info" aria-label="What the For sale number means" aria-expanded="false" aria-controls="mint-sale-info">ⓘ</button></div></div>
    <ul id="mint-sale-info" class="mint-info-text" hidden>${saleInfo.map(t=>`<li>${t}</li>`).join('')}</ul>
    <p class="mint-balance" data-mint-balance></p><div data-mint-price>${field('price','Price per edition · Base USDC',d.price,'inputmode="decimal" maxlength="68"')}</div>
    ${s.referral?'<p class="mint-hint">Selling is optional for this referral.</p>':''}
    <details><summary>Royalty &amp; optional Agency gift</summary><div class="mint-royalty">${field('royalty','Creator royalty · 0.00–5.00%',d.royalty,'inputmode="decimal" maxlength="12" placeholder="5.00 (default)"')}<button type="button" class="mint-info" aria-label="How royalties work" aria-expanded="false" aria-controls="mint-royalty-info">ⓘ</button></div>
    <ul id="mint-royalty-info" class="mint-info-text" hidden>${royaltyInfo.map(t=>`<li>${t}</li>`).join('')}</ul>
    <label class="mint-check" title="${donationHint}"><input type="checkbox" data-field="give" aria-description="${donationHint}"${d.give?' checked':''}> Donate 1 in every 10 minted editions to the Agency <span aria-hidden="true">ⓘ</span></label></details>
    <div class="mint-actions">${action('art','← Artwork',true)}${action('review','Next · review')}</div>`;
}
function updatePlan(s) {
  const d=s.d;
  at('[data-mint-price]').hidden=d.list==='0';
  const line=at('[data-mint-balance]'), r=saleRoom(d);
  if(r && /^\d+$/.test(d.list) && BigInt(d.list)>r.room) {
    line.textContent=`For sale can be at most ${r.room}${r.gift?` · ${r.gift} go to the Agency`:''}.`; return;
  }
  try { const plan=mintPlan({...d,price:'1'});
    line.textContent=`${r?.gift?`🎁 ${r.gift} to the Agency · `:''}🏷 ${plan.list} for sale · 👛 ${plan.keep} stay in your wallet.${plan.list==='0'?' Nothing will be on sale yet.':''}`;
  } catch(error) { line.textContent=error.message; }
}
function fitPlan(s) {
  const before=s.d.list; autoForSale(s.d); fitForSale(s.d);
  const input=at('[data-field="list"]');
  if(input && before!==s.d.list) input.value=s.d.list;
}
function reviewProof(s) {
  const d=s.d,p=mintPlan(d);
  return `<div data-art-proofs>${proofs(d)}</div><strong>${esc(d.name)}</strong><p>${esc(d.description)}</p><div class="mint-balance">Mint ${d.amount} · Keep ${p.keep} · List ${p.list}${p.airdrop!=='0'?` · Gift ${p.airdrop}`:''}</div>
    <p>${d.list!=='0'?`${esc(d.price)} USDC each · 10% primary sale fee. `:''}${(royaltyBps(d.royalty)/100).toFixed(2)}% creator royalty.${d.give?` Agency gift: ${BigInt(d.amount)/10n} editions.`:''}</p>`;
}
// Approved: one press saves, mints and lists. Waiting: the same press only saves, and says so.
function reviewCard(s) {
  const list=s.d.list!=='0';
  if(s.approved) return reviewProof(s)+`<p class="mint-hint">🚀 One press · ✍️ free public save if needed → 👛 mint${list?' → 🏷 list':''} in your wallet.</p>
    <div class="mint-actions">${action('art','Edit edition',true)}${action('finalize',list?'🚀 Mint & list':'🚀 Mint')}</div>`;
  if(s.approved===false) return reviewProof(s)+`<p class="mint-hint">⚸ Waiting on a steward · this saves your design, <strong>not a mint</strong>.<br>🔔 Once approved: ✨ For You → 🚀 Mint &amp; list · one press.</p>
    <div class="mint-actions">${action('art','Edit edition',true)}${action('save','⚸ Save for approval')}</div>`;
  return reviewProof(s)+`<p class="mint-hint">✍️ Free public save first · not a mint. Then confirm ${list?'minting and listing':'the mint'} in your wallet.<br>⚸ Waiting on a steward? Your saved design waits in ✨ For You for one-press 🚀 Mint &amp; list.</p>
    <div class="mint-actions">${action('art','Edit edition',true)}${action('save','Save & continue')}</div>`;
}
const unsent = j => !j.pending && !j.lastRevertedHash && Object.keys(j.completed).length===0;
function transactionCard(s) {
  const client=s.client,m=client.manifest,j=client.session, step=client.nextStep(), terms=m.version===2?m:j.listTerms;
  let result='';
  if(j.completed.mint) result+=`<div class="mint-receipts">✦ #${esc(j.tokenId)} ${receipt(j.completed.mint.hash,'Mint receipt')}${j.completed.list?' · '+receipt(j.completed.list.hash,'Listing #'+j.listingId):''}</div>`;
  if(j.lastRevertedHash) result+=`<p>Your earlier transaction reverted. ${receipt(j.lastRevertedHash,'View receipt')}</p>`;
  if(j.pending) {
    title.textContent='Check your receipt';
    return result+`<p>A ${esc(j.pending.step.split(':')[0])} request is already in progress. Check it here; do not send it again.</p>`+
      (j.pending.hash?receipt(j.pending.hash,'Submitted transaction'):field('hash','Transaction hash from your wallet',s.d.hash,'maxlength="66"'))+action('reconcile','Check receipt');
  }
  if(client.priorListing) {
    const prior=client.priorListing;
    title.textContent='Already listed separately';
    return result+`<p>Offer #${esc(prior.id)} · ${prior.active?`${esc(prior.quantity)} available`:'no longer active'}. No new listing will be sent.</p>
      <p>Use the listing transaction to verify it against this plan. Different terms cannot be counted as this receipt.</p>`+
      field('hash','Listing transaction hash',s.d.hash,'maxlength="66"')+action('import-list','Verify listing receipt')+
      (m.plan.airdrop==='0'?action('archive','Archive this plan…',true):'');
  }
  if(!step && m.plan?.list!=='0' && m.version===4 && !j.completed.list && !j.listTerms) {
    title.textContent='List your editions';
    if(m.proposedUnitPrice) return result+'<p>Minted · listing not yet confirmed</p>'+(s.retry?action('retry','Retry'):'');
    return result+`<p>${m.plan.list} edition(s) from this mint. The Market takes 10% on a creator sale. Nothing is for sale yet.</p>`+
      field('price','Price per edition · Base USDC',s.d.price,'inputmode="decimal"')+action('set-list','Review Market approval');
  }
  if(!step && m.plan?.airdrop && m.plan.airdrop!=='0' && !j.recipients) {
    title.textContent='Who gets an edition?';
    return result+`<p>Give exactly ${m.plan.airdrop} from this series. Each recipient gets a separate wallet confirmation.</p>`+
      `<label>One wallet address and quantity per line<textarea rows="4" data-field="rows" maxlength="3200" placeholder="0x… 2">${esc(s.d.rows)}</textarea></label>`+action('set-drop','Review recipients');
  }
  if(!step) {
    title.textContent='Your series is ready';
    return result+`<p>${j.completed.list?`Your listing of ${esc(terms.listQuantity)} at ${esc(ethers.formatUnits(terms.unitPrice,6))} USDC each was confirmed on Base.`:'The mint is confirmed. To sell editions later, open your project panel · 🏷 List for sale.'}</p>`+
      (j.recipients?.length?`<p>${j.recipients.map((_,i)=>receipt(j.completed[`drop:${i}`].hash,`Gift ${i+1}`)).join(' · ')}</p>`:'')+
      action('archive','Start another series…',true);
  }
  const dropping=step.startsWith('drop:'),row=dropping&&j.recipients[Number(step.slice(5))];
  const summary=step==='mint'?`Mint ${m.amount} edition(s) to ${short(m.creator)}${m.give?`, including an Agency gift of ${BigInt(m.amount)/10n} to ${m.giftRecipient}`:''}. Maximum supply ${m.maxSupply}; royalty ${m.royaltyBps/100}% to the creator.`:
    step==='approve'?`Allow ${m.listings} to move ALL your NFTs in this Supporter collection. This approval does not list or sell them.`:
    step==='list'?`Move ${terms.listQuantity} of #${j.tokenId} into Market escrow for ${ethers.formatUnits(terms.unitPrice,6)} USDC each. Primary sale fee: 10%.`:
    `Send ${row.quantity} of #${j.tokenId} to ${row.address}. This gift cannot be undone.`;
  const guided=m.version===4 && m.plan.list!=='0' && (m.proposedUnitPrice || j.listTerms);
  const label=dropping?'Confirm gift':{mint:guided?'Mint & list':'Confirm mint',approve:guided?'Approve & list':'Confirm operator approval',list:'Confirm listing'}[step];
  title.textContent=dropping?'Give a Supporter edition':{mint:'Review & mint',approve:'Approve the Market',list:'List your editions'}[step];
  if(step==='mint') result+=(s.hasProof?reviewProof(s):`<p>${esc(summary)}</p>`)+`<strong>Edition saved · not minted</strong><details><summary>Mint details</summary>${s.hasProof?`<p>${esc(summary)}</p>`:''}<p>${esc(m.projectId)}</p><p>${esc(m.metadataURI)}</p></details>`;
  else result+=`<p>${esc(summary)}</p>`;
  if(guided && (step==='mint'||step==='approve')) {
    result+=`<p class="mint-balance">🏷 List ${esc(m.plan.list)} at ${esc(ethers.formatUnits(terms?.unitPrice || m.proposedUnitPrice,6))} USDC each · 10% sale fee.</p>
      <p>Separate wallet confirmations: ${step==='mint'?'mint → ':''}Market access if needed → list. Market access covers ALL your NFTs in this Supporter collection. Only the listing receipt confirms the offer.</p>`;
  }
  if(j.completed.mint && !j.completed.list && guided) result+='<strong>Minted · listing not yet confirmed</strong>';
  if(client.quote && client.quote.step===step && Date.now()<client.quote.expires) {
    const q=client.quote;
    result+=`<p class="mint-balance">Base · execution gas cap ${ethers.formatEther(q.gasLimit*q.maxFeePerGas)} ETH. Network data fees are additional.</p>`+
      action('send',`${label} in wallet`);
  } else if(s.retry) result+=action('retry','Retry');
  if(unsent(j)) result+=action('revise','Change this unminted draft',true);
  if(dropping) result+=action('edit-drop','Edit remaining recipients',true);
  return result;
}
function paint(s) {
  if(s!==state) return;
  const crumb=at('[data-mint-crumb]');
  crumb.textContent=`${s.project.name}  /  Supporter series`;
  if (s.stage==='wallet' && s.client.session.pending?.step==='mint') crumb.textContent=`${s.project.name} · Check mint receipt`;
  else if (s.stage==='wallet' && s.client.nextStep()==='mint') crumb.textContent=`${s.project.name} · Saved · not minted`;
  if(s.stage==='art') { title.textContent='Design your edition'; body.innerHTML=titleCard(s); }
  else if(s.stage==='plan') { title.textContent='Divide the editions'; body.innerHTML=planCard(s); updatePlan(s); }
  else if(s.stage==='review') { title.textContent='Review & mint'; body.innerHTML=reviewCard(s); }
  else if(s.stage==='wallet') { body.innerHTML=transactionCard(s); }
  else if(s.stage==='recipients') {
    title.textContent='Edit recipients';body.innerHTML=`<p>Keep already-confirmed rows unchanged.</p><label>Address and quantity<textarea data-field="rows" rows="4">${esc(s.d.rows)}</textarea></label>`+action('set-drop','Save recipient plan')+action('wallet','Back',true);
  } else if(s.stage==='archive') {
    title.textContent='Start another series?'; body.innerHTML='<p>The previous receipts stay saved. This starts a different series for the same project.</p>'+action('new','Archive receipts & start again')+action('wallet','Keep this series',true);
  } else if(s.stage==='revise') {
    title.textContent='Change the draft?'; body.innerHTML='<p>No transaction was sent. The old file stays public. Save your changes before minting.</p>'+action('revise-confirm','Return to design')+action('wallet','Keep this draft',true);
  } else if(s.stage==='restore') {
    title.textContent='Resume your series'; body.innerHTML='<p>Your saved progress must be checked against Base before you can continue.</p>'+action('restore','Check saved series');
  } else { title.textContent='Supporter series unavailable';body.innerHTML='<p>Close this card and reopen it from the project after connecting its creator’s wallet.</p>'; }
  watchPreviews();
}
async function setup(s) {
  identity(s); s.w ||= mintWallet(s.owner); s.c ||= await mintConfig(); await s.w.check();
}
// A passive read (no wallet prompt) so the review button says whether it mints or only saves.
async function readApproval(s) {
  try { await setup(s); s.approved=await stewardApproved(s.owner,s.key,s.w,s.c); } catch { return; }
  if(s===state && s.stage==='review' && !s.busy) paint(s);
}
async function guarded(s,fn) {
  if(!s || s.busy || s!==state) return;
  clearTimeout(s.refresh);
  s.retry=false;
  s.busy=true; buttonsDisabled(true); status.textContent='Checking…';
  try { await fn(); }
  catch(error) {
    if(s!==state) return;
    if(s.client?.progressVerified === false) { s.client=null; s.stage='restore'; }
    if(s.stage==='wallet' && s.client) {
      s.client.quote=null;
      s.retry=!s.client.session.pending && (!!s.client.nextStep() || !finished(s.client));
    }
    paint(s); status.textContent=error.shortMessage || error.message || 'Request failed. No completion verified.';
  } finally { if(s===state) { s.busy=false; buttonsDisabled(false); } }
}
async function estimate(s) {
  const client=s.client;
  if(client.session.pending) return;
  if(client.session.completed.mint && !client.session.completed.list) {
    status.textContent='Checking existing offers and Market access…';
    await client.checkListingPlan();
    if(s!==state) return;
    status.textContent=''; paint(s);
    if(client.priorListing) return;
  }
  const step=client.nextStep();
  if(!step || client.session.pending) return;
  if(step==='mint' && !s.hasProof && client.manifest.version===4) {
    status.textContent='Checking your saved edition on public IPFS…';
    await checkSavedEdition(client.manifest);
    s.hasProof=Boolean(savedEditionDraft(client.manifest));
  }
  status.textContent='Checking the Base network fee…';
  const quote=await client.quoteNext();
  if(state!==s) return;
  status.textContent=''; paint(s);
  s.refresh=setTimeout(()=>refreshEstimate(s),Math.max(0,quote.expires-Date.now()));
}
function refreshEstimate(s) {
  if(!s || state!==s || s.stage!=='wallet' || document.hidden || !s.client?.quote || Date.now()<s.client.quote.expires) return;
  void guarded(s,()=>lockSeries(s.owner,s.key,()=>estimate(s)));
}
document.addEventListener('visibilitychange',()=>refreshEstimate(state));
async function openMint(owner,key,campaign='',trigger=document.activeElement) {
  if(dialog.open) return;
  state?.w?.provider.destroy();
  owner=String(owner || '').toLowerCase();
  const id=`decent-project:${owner}:${key}`;
  const s={owner,key,project:{name:'Project'},stage:'blocked',trigger,d:{},busy:false}; state=s;
  dialog.showModal();
  await guarded(s,async()=>{
    identity(s);
    if(!/^0x[0-9a-f]{40}$/.test(owner) || !/^[\w-]{1,50}$/.test(key || '')) throw Error('Choose a published project.');
    const node=window.GTPData?.getProjectById(id);
    if(node?.creatorDraft) throw Error('Publish your project before minting.');
    const p=(node?.creatorCid && node.creatorRecord?.wallet===owner && node.creatorRecord.projects.find(p=>p.key===key)) || (await currentProject(owner,key)).p;
    s.project=p; s.campaign=campaignId(campaign?.firstProject);
    s.referral=campaignId((typeof campaign==='string' && campaign) || window.canopyReferralForStudio?.(owner));
    s.d={name:`${p.name} Supporter`,description:p.description||'',image:p.image||'',back:'',amount:'2',list:'1',drop:'0',
      price:'10',royalty:'',give:false,rows:'',hash:''};
    if(localStorage.getItem(journalKey(owner,key))) {
      clearMintDraft(localStorage,owner,key);
      stage(s,'restore');
      if(campaign?.resume) {
        status.textContent='Checking saved series on Base…';
        await act(s,'restore');
      }
    } else {
      const draft=readMintDraft(localStorage,owner,key);
      if(draft) {
        Object.assign(s.d,draft.d,{listTouched:true});
        s.pinCache=draft.pin && {...draft.pin};
        s.campaign ||= campaignId(draft.campaign); s.referral ||= campaignId(draft.referral);
      }
      let ready=false;
      try { if(draft) { editionFields(s.d); mintPlan(s.d); ready=true; } } catch {}
      stage(s,ready?'review':'art');
      if(draft) status.textContent='🎨 Your saved design is back.';
      void readApproval(s);
      // ✨ For You after approval: one press mints and lists the saved design.
      if(ready && campaign?.finalize) await act(s,'finalize');
    }
  });
}
function enterCanopy(s) {
  const {manifest:m,session:j}=s.client;
  const extra={creator:m.creator,projectKey:m.projectKey,creatorMint:j.completed.mint.hash};
  if(campaignId(m.referral?.referralCampaignId)) extra.referralCampaignId=m.referral.referralCampaignId;
  if(campaignId(m.firstProjectCampaign)) extra.canopyCampaign=m.firstProjectCampaign;
  if(j.listingId!=null) extra.listingId=j.listingId;
  window.dispatchEvent(new CustomEvent('decentcanopy:show-mint-arrival',{detail:extra}));
}
function finished(client) {
  const {session:j,manifest:m}=client;
  return !!j.completed.mint && !j.pending && !client.nextStep() &&
    (m.version!==4 || ((m.plan.list==='0' || !!j.completed.list) && (m.plan.airdrop==='0' || !!j.recipients)));
}
async function sendPlan(s) {
  const client=s.client, {manifest:m,session:j}=client;
  const progress={mint:'Minting on Base…',approve:'Allowing Market access to the Supporter collection…',list:'Listing your editions on Base…'};
  const sent=new Set();
  while(client.quote) {
    const step=client.quote.step;
    if(sent.has(step)) throw Error('Base has not confirmed the expected Market access. Recheck before continuing.');
    sent.add(step);
    if(step==='approve'||step==='list') {
      await client.checkListingPlan();
      if(client.priorListing || j.completed.list) break;
      if(client.nextStep()!==step) {
        client.quote=null;
        if(step==='list') throw Error('Market access changed. Review approval before continuing.');
        await estimate(s);
        continue;
      }
    }
    status.textContent=progress[step] || 'Confirm the gift in your wallet…';
    await currentProject(s.owner,s.key); await s.w.check();
    if(s!==state || !dialog.open) throw Error('Reopen this series before continuing.');
    const result=await client.execute();
    if(result.completed==='mint') publishEnsReviews();
    if(result.completed==='list') window.dispatchEvent(new CustomEvent('decentcanopy:listings-changed',
      {detail:{wallet:s.owner,seller:s.owner,blockNumber:j.completed.list.blockNumber}}));
    stage(s,'wallet');
    if(!result.completed || m.version!==4 || !['mint','approve'].includes(step) || m.plan.list==='0') break;
    await estimate(s);
  }
  stage(s,'wallet');
  s.arrive=finished(client);
  if(!s.arrive && !client.priorListing && !j.pending && client.nextStep()) await estimate(s);
}
async function act(s,key) {
  remember(s);
  if(key==='finalize') {
    await act(s,'save');
    if(s!==state || !dialog.open || s.stage!=='wallet' || !s.client?.quote) return;
    status.textContent='🚀 Minting & listing your saved design…';
    await lockSeries(s.owner,s.key,()=>sendPlan(s));
    if(s===state && s.arrive) dialog.close();
    return;
  }
  if(key==='art') return stage(s,key);
  if(key==='wallet'||key==='retry') { stage(s,'wallet'); return lockSeries(s.owner,s.key,()=>estimate(s)); }
  if(key==='plan') { if(s.stage==='art') editionFields(s.d); return stage(s,'plan'); }
  if(key==='review'){ fitPlan(s); mintPlan(s.d);return stage(s,'review'); }
  await setup(s);
  const locked=work=>lockSeries(s.owner,s.key,work);
  if(key==='restore') {
    s.client=await locked(()=>restoreSeries(s.owner,s.key,s.w,s.c)); if(!s.client) throw Error('No saved series at this origin.');
    if(s.client.manifest.proposedUnitPrice) s.d.price=ethers.formatUnits(s.client.manifest.proposedUnitPrice,6);
    if(!s.client.session.pending && s.client.nextStep()==='mint') {
      const saved=savedEditionDraft(s.client.manifest);
      if(saved) Object.assign(s.d,saved,{listTouched:true});
    }
  } else if(key==='save') {
    status.textContent='Checking steward approval…';
    if(!await stewardApproved(s.owner,s.key,s.w,s.c)) {
      // Save publicly now so approval leaves only the wallet steps. A failed early save never blocks the wait:
      // the one-press mint retries it, and only verified saves are kept.
      keepDraft(s);
      try {
        await locked(async()=>{
          const review=await reviewEdition(s.owner,s.key,s.d,s.referral?{referralCampaignId:s.referral}:{},s.w,s.c,s.campaign,s.pinCache);
          s.pinCache=await saveEdition(review,s.w,s.c,{...s.pinCache},message=>{status.textContent=message;});
        });
      } catch(error) { console.warn('[Canopy mint] Public save will retry after approval:',error.message); }
      return awaitSteward(s);
    }
    status.textContent='Checking your published project and steward approval…';
    await locked(async()=>{
      const review=await reviewSeries(s.owner,s.key,s.d,s.referral?{referralCampaignId:s.referral}:{},s.w,s.c,s.campaign,s.pinCache);
      s.client=await prepareSeries(review,s.w,s.c,s.pinCache||={},message=>{status.textContent=message;});
    });
    clearMintDraft(localStorage,s.owner,s.key);
    s.hasProof=true;
  } else {
    const client=s.client,m=client.manifest,j=client.session;
    if(key==='import-list') await locked(()=>client.importListing(s.d.hash.trim()));
    else if(key==='set-list') await locked(()=>client.prepareListing(m.plan.list,offerUnits(s.d.price.trim())));
    else if(key==='edit-drop') { s.d.rows=j.recipients.map(r=>`${r.address} ${r.quantity}`).join('\n');return stage(s,'recipients'); }
    else if(key==='set-drop') await locked(()=>client.prepareRecipients(parseRecipients(s.d.rows)));
    else if(key==='reconcile') {
      await locked(async()=>{await client.verifyProgress(); await client.reconcile(j.pending.hash || s.d.hash.trim());});
    } else if(key==='send') {
      if(j.pending) throw Error('Check the existing receipt before continuing.');
      if(!client.quote || Date.now()>=client.quote.expires) return locked(()=>estimate(s));
      return locked(()=>sendPlan(s));
    } else if(key==='archive'||key==='revise') return stage(s,key);
    else if(key==='new'||key==='revise-confirm') {
      await locked(async()=>{
        await client.verifyProgress(); await s.w.check(); client.assertCurrent();
        const k=journalKey(s.owner,s.key);
        if(key==='revise-confirm') {
          if(!unsent(j)) throw Error('This is no longer an unsent draft. Reopen the series to reconcile it.');
        } else {
          if(!finished(client) && !(client.priorListing && !j.pending && m.plan.airdrop==='0')) throw Error('Finish the current wallet steps first.');
          localStorage.setItem(`${k}:archive:${crypto.randomUUID()}`,JSON.stringify(j));
        }
        localStorage.removeItem(k);
      });
      // Gifting is paused for new drafts; only already-saved series can finish reserved gifts.
      if(key==='new') Object.assign(s.d,{amount:'2',list:'1',listTouched:false,give:false});
      s.client=null; s.pinCache=null; s.hasProof=false; s.arrive=false; s.d.drop='0'; return stage(s,'art');
    }
  }
  stage(s,'wallet');
  await locked(()=>estimate(s));
  if((key==='import-list'||key==='reconcile') && s.client.session.completed.mint) {
    publishEnsReviews();
    s.arrive=finished(s.client);
  }
}
let previewTimer;
const keepDraft=s=>saveMintDraft(localStorage,s.owner,s.key,s.d,s.project.name,{pin:s.pinCache,campaign:s.campaign,referral:s.referral});
// Not approved yet: keep the design, celebrate, then show where the approval notice will arrive.
async function awaitSteward(s) {
  remember(s);
  keepDraft(s);
  dialog.close();
  let image='';
  try { image=s.d.image?.trim()?artwork(s.d.image.trim()).replace(/^ipfs:\/\//,'https://ipfs.io/ipfs/'):''; } catch {}
  try {
    const {publicationCelebration}=await import('./publish-celebration.mjs');
    await publicationCelebration({title:`${s.project.name} · Supporter edition`,image,caption:'🎨 Saved · not minted yet · ⚸ waiting for a steward',
      note:'🔔 Once approved: ✨ For You → 🚀 Mint & list · one press',glyphs:['✦','⚸','🔔','✨','🎨','🌱','🎁','🌳'],clearing:'🌲 ✦ ⚸ 🔔 ✨ 🌳 🌲'});
  } catch(error) { console.warn('[Canopy mint waiting]',error); }
  window.dispatchEvent(new CustomEvent('decentcanopy:for-you-guide',{detail:{key:`mint-waiting:${s.owner}:${s.key}`}}));
}
function refreshProofs(s) {
  if(state!==s || s.stage!=='art') return;
  const box=at('[data-art-proofs]');
  remember(s); box.innerHTML=proofs(s.d); watchPreviews();
}
body.addEventListener('input',event=>{
  if(state?.stage==='plan') {
    remember(state);
    if(event.target.dataset.field==='list') state.d.listTouched=true;
    else if(!state.d.listTouched) fitPlan(state);
    updatePlan(state);
  }
  else if(state?.stage==='art' && ['image','back'].includes(event.target.dataset.field)) {
    clearTimeout(previewTimer); previewTimer=setTimeout(refreshProofs,350,state);
  }
});
body.addEventListener('change',event=>{
  const el=event.target, s=state;
  if(s?.stage==='plan') { remember(s); fitPlan(s); updatePlan(s); return; }
  if(!s || s.stage!=='art') return;
  if(['image','back'].includes(el.dataset.field)) {
    clearTimeout(previewTimer); refreshProofs(s);
  }
  const key=el.dataset.mintFile, file=el.files?.[0];
  if(!key || !file) return;
  el.value='';
  void guarded(s,async()=>{
    remember(s); identity(s);
    s.w ||= mintWallet(s.owner);
    await s.w.check();
    const signer=walletSigner(walletProvider(),s.owner);
    const {url}=await prepareAndUpload(file,{address:s.owner,allowGif:true,name:`supporter-${key==='image'?'front':'back'}`,
      signer:{async signMessage(message){await s.w.check(); return signer.signMessage(message);}},
      onStage:stage=>{if(state===s && stage!=='done') status.textContent=UPLOAD_STAGES[stage];}});
    await s.w.check(); if(state!==s) return;
    s.d[key]=url; paint(s); status.textContent='Uploaded to public IPFS and selected for this edition. Nothing has been minted.';
  });
});
body.addEventListener('cancel',event=>{if(event.target.matches('[data-mint-file]')) event.stopPropagation();});
body.addEventListener('click',event=>{
  const info=event.target.closest('.mint-info');
  if(info) {const box=at(`#${info.getAttribute('aria-controls')}`);box.hidden=!box.hidden;info.setAttribute('aria-expanded',String(!box.hidden));return;}
  const pick=event.target.closest('[data-mint-pick]')?.dataset.mintPick;
  if(pick && !state?.busy) {at(`[data-mint-file="${pick}"]`).click();return;}
  const key=event.target.closest('[data-mint-action]')?.dataset.mintAction;
  if(key) void guarded(state,()=>act(state,key));
});
dialog.addEventListener('cancel',event=>{ if(state?.busy) event.preventDefault(); });
at('[data-mint-close]').onclick=()=>{if(!state?.busy) dialog.close();};
dialog.addEventListener('close',()=>{
  if(dialog.open) return;
  const s=state; state=null;
  clearTimeout(s?.refresh);
  if(s?.w) s.w.provider.destroy();
  if(s?.trigger?.isConnected) s.trigger.focus({preventScroll:true});
  window.dispatchEvent(new CustomEvent('decentcanopy:series-closed',{detail:{minted:!!s?.client?.session.completed.mint}}));
  if(s?.arrive && window.decentCanopyWallet?.address?.toLowerCase()===s.owner) enterCanopy(s);
});
function publishEnsReviews() {
  const wallet=window.decentCanopyWallet?.address?.toLowerCase(), items=[];
  const store=window.DecentForYouItems ||= new Map();
  if(/^0x[0-9a-f]{40}$/.test(wallet)) {
    const prefix=`decentmarket:creator-supporter:${wallet}:`;
    try {
      for(const storageKey of Object.keys(localStorage)) {
        if(!storageKey.startsWith(prefix)) continue;
        const match=/^([\w-]{1,50})(?::archive:([a-f0-9-]{36}))?$/i.exec(storageKey.slice(prefix.length));
        if(!match) continue;
        const [,key,archive='']=match;
        let j;
        try { j=JSON.parse(localStorage.getItem(storageKey)); }
        catch(error) { console.warn('[Canopy] Unreadable series journal',error); continue; }
        const hash=j?.completed?.mint?.hash;
        if(j?.format!=='decentmarket-creator-supporter-journal' || !/^0x[a-f0-9]{64}$/i.test(hash) ||
            String(j.manifest?.creator).toLowerCase()!==wallet || j.manifest.projectKey!==key ||
            !/^\d+$/.test(j.tokenId) || localStorage.getItem(`canopy:ens-reviewed:${wallet}:${hash}`)) continue;
        const project=window.GTPData?.getProjectById?.(`decent-project:${wallet}:${key}`);
        const label=`${project?.name || 'Supporter'} #${j.tokenId}`;
        items.push({wallet,key:`ens-review:${hash}`,ping:`${label} · ENS`,
          html:`<article class="cc-card"><strong>🪪 ${esc(label)}</strong>
            <button class="toolbar-btn" type="button" data-series-ens="${key}" data-archive="${archive}" data-hash="${hash}" data-owner="${esc(wallet)}">Review project ENS &amp; version children</button>
            <small role="status"></small></article>`});
      }
    } catch(error) { console.warn('[Canopy] Saved ENS reviews unavailable',error); }
  }
  store.set('series-ens',items);
  window.dispatchEvent(new CustomEvent('decentcanopy:for-you-items'));
}
for(const name of ['decentcanopy:wallet-change','decentcanopy:ready','decentcanopy:series-closed']) window.addEventListener(name,publishEnsReviews);
window.addEventListener('storage',event=>{
  if(!event.key || /^(decentmarket:creator-supporter:|canopy:ens-reviewed:)/.test(event.key)) publishEnsReviews();
});
publishEnsReviews();
document.addEventListener('click',async event=>{
  if(event.target.closest('[data-for-you-refresh]')) publishEnsReviews();
  const button=event.target.closest('[data-series-ens]');
  if(!button || button.disabled) return;
  const {owner,seriesEns:key,hash,archive}=button.dataset, note=button.nextElementSibling;
  let w;
  button.disabled=true; note.textContent='Checking the mint receipt…';
  try {
    identity({owner}); w=mintWallet(owner);
    const config=await mintConfig();
    const client=await lockSeries(owner,key,()=>restoreSeries(owner,key,w,config,archive));
    if(!client || client.session.completed.mint?.hash!==hash || !window.CanopyEnsHome?.tree) throw Error('Reopen the saved series to check this mint.');
    const {manifest:m,session:j}=client;
    await w.check();
    const edition={collection:m.collection,tokenId:String(j.tokenId),mintHash:hash,metadataURI:m.metadataURI};
    await window.CanopyEnsHome.tree({wallet:owner,focusKey:key,edition});
    localStorage.setItem(`canopy:ens-reviewed:${owner}:${hash}`,'1');
    publishEnsReviews();
  } catch(error) { note.textContent=error.shortMessage || error.message; }
  finally { w?.provider.destroy(); button.disabled=false; }
});
document.addEventListener('click',event=>{
  const b=event.target.closest('button[data-creator-studio]');
  if(b) void openMint(b.dataset.creatorWallet,b.dataset.projectKey,b.dataset.campaign,b);
});
window.CanopySupporterMint={open:openMint};
