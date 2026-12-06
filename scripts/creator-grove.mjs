import { readMintPage, verifyCreatorArrival } from './creator-mint-proof.mjs';
import { canopySupporters } from './canopy-emblems.mjs';

const cfg = async () => {
  const r = await fetch('community-rewards.json', { cache: 'no-store', signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`Supporter configuration unavailable (${r.status}).`);
  const c = (await r.json()).firstProject;
  if (![c?.minterAddress, c?.collectionAddress].every(a => ethers.isAddress(a) && a !== ethers.ZeroAddress)) throw new Error('Base creator minting is not configured.');
  return c;
};
async function readBase(work) {
  if (!window.ethers) throw new Error('Base reader unavailable; reload and try again.');
  const c = await cfg(), req = new ethers.FetchRequest('https://mainnet.base.org'); req.timeout = 12000;
  const provider = new ethers.JsonRpcProvider(req, 8453);
  try { return await work(c, provider); } finally { provider.destroy(); }
}
const el = (name, text, cls) => {
  const x = document.createElement(name);
  if (text) x.textContent = text;
  if (cls) x.className = cls;
  return x;
};
const button = (text, fn) => { const b = el('button', text, 'toolbar-btn'); b.type = 'button'; b.onclick = fn; return b; };
const anchor = (text, href) => { const a = el('a', text); a.href = href; return a; };
const image = src => { const i = new Image(); i.alt = ''; i.referrerPolicy = 'no-referrer'; i.src = src; return i; };
const artRoot = 'assets/creator-canopy/';
const params = new URLSearchParams(location.search);
const receiptReturn = params.has('creatorMint');
let cachedPage;
async function pageAfter(page) {
  const read = () => readBase((c, provider) => readMintPage(c, { provider, ethers, cursor: page?.cursor, blockTag: page?.blockTag }));
  if (page) return read();
  if (!cachedPage || Date.now() - cachedPage.at > 30000) {
    const promise = read(); cachedPage = { at: Date.now(), promise };
    promise.catch(() => { if (cachedPage?.promise === promise) cachedPage = null; });
  }
  return cachedPage.promise;
}
function paged(root, render, emptyMessage) {
  const list = el('div', '', 'grove-list'), status = el('p'); status.setAttribute('role','status');
  let page, total = 0;
  async function load() {
    if (more.disabled || page?.cursor === 0n) return;
    more.disabled = true; status.textContent = 'Checking series on Base…';
    try {
      const next = await pageAfter(page);
      if (!root.isConnected) return;
      const count = render(list, next.rows); total += count; page = next;
      status.textContent = page.cursor ? 'Earlier token IDs haven’t been checked yet.' : (total ? '' : emptyMessage);
      more.textContent = 'Check older series'; more.hidden = !page.cursor;
    } catch (error) { status.textContent = `Series unavailable: ${error.shortMessage || error.message}`; more.textContent = 'Retry'; }
    finally { more.disabled = false; }
  }
  const more = button('Check series', load); root.append(list, status, more);
  void load();
}
window.CanopyMintedSeries = { mount(root) {
  root.querySelectorAll('[data-creator-series]').forEach(target => {
    const wallet = target.dataset.creatorWallet, key = target.dataset.projectKey;
    paged(target, (list, rows) => {
      const id = ethers.id(DecentCreatorRecords.projectId(wallet, key)), matches = rows.filter(r => r.projectHash === id);
      for (const r of matches) list.append(anchor(`Minted Supporter #${r.tokenId} ↗`,
        `https://basescan.org/nft/0xe63ec9f8228720baac2fd528c0a6d06b3dc5439b/${r.tokenId}`));
      return matches.length;
    }, 'No minted Supporter series found for this project.');
  });
} };

const dialog = el('dialog', '', 'creator-grove'), tree = el('div','','grove-tree'), body = el('div','','grove-body');
const title = el('h2'); title.id = 'creator-grove-title'; title.tabIndex = -1; dialog.setAttribute('aria-labelledby',title.id);
const status = el('p'); status.setAttribute('role','status'); const details = el('div'), actions = el('div','','grove-actions');
body.append(title,status,details,actions); dialog.append(tree,body); document.body.append(dialog);
const film = el('dialog','','grove-film'); film.setAttribute('aria-label','Secret Pyramid film');
const video = el('video'); video.controls = true; video.playsInline = true; video.preload = 'none'; video.src = artRoot+'secret-pyramid.mp4';
film.append(video,button('Close film',()=>film.close())); film.onclose=()=>video.pause(); document.body.append(film);
const pyramid = button('',()=>{ film.showModal(); video.play().catch(()=>{ /* native Play control remains available */ }); });
pyramid.className = 'grove-pyramid'; pyramid.setAttribute('aria-label','Play the Secret Pyramid film'); pyramid.append(image(artRoot+'secret-pyramid.webp'));
tree.append(pyramid);
for (const item of canopySupporters) {
  const mark = button('',async()=>{
    try { const { openEmblemOffer } = await import('./canopy-emblem-checkout.mjs'); if(dialog.open) openEmblemOffer(item,mark,'← Back to the canopy'); }
    catch { status.textContent = 'Checkout is unavailable. No purchase was requested.'; }
  });
  mark.className = 'grove-mark'; mark.title = `Review ${item.name} Supporter on Base`; mark.setAttribute('aria-label',mark.title);
  mark.style.left=item.at[0]+'%'; mark.style.top=item.at[1]+'%'; mark.dataset.size=item.size; mark.style.setProperty('--accent',item.accent);
  mark.append(image(item.icon)); tree.append(mark);
}
let epoch = 0;
dialog.addEventListener('close',()=>{ epoch++; tree.removeAttribute('data-arriving'); });
function open(heading) {
  const id = ++epoch;
  tree.querySelector('.grove-seed')?.remove(); tree.removeAttribute('data-arriving'); tree.removeAttribute('data-paused');
  status.textContent = ''; details.replaceChildren(); actions.replaceChildren(); title.textContent = heading;
  if (!dialog.open) dialog.showModal(); title.focus(); return id;
}
async function focus(id) {
  try {
    await GTPData.load();
    const node = GTPData.getProjectById(id);
    if (!node || node.creatorDraft || (!node.creatorCid && !node.officeProject)) throw new Error('Public blip is not in this map yet. Reload the Creators canopy after its index refreshes.');
    dialog.close(); window.dispatchEvent(new CustomEvent('decentcanopy:focus-entity', { detail: id }));
  } catch (err) { status.textContent = err.message; }
}
function explore() {
  open('The project canopy');
  const nodes = GTPData.getProjects().filter(n => !n.creatorDraft && (n.officeProject || n.creatorProjectKey && n.creatorCid))
    .sort((a,b) => a.name.localeCompare(b.name));
  status.textContent = 'Explore creator projects and the A Decent Agency planning board. A project need not have minted an edition.';
  const search = el('input'), list = el('div','','grove-list project-grove-list');
  search.type = 'search'; search.placeholder = 'Find a project'; search.setAttribute('aria-label','Find a canopy project');
  function filter() {
    const found = nodes.filter(n => n.name.toLowerCase().includes(search.value.trim().toLowerCase()));
    list.replaceChildren(...found.map(n => {
      const b = button(n.name,()=>focus(n.id)); b.append(el('small',n.creatorCid ? 'Published by creator' : 'Planning Office')); return b;
    }));
    if (!found.length) list.append(el('p','No matching public projects.'));
  }
  search.oninput = filter; details.append(search,list); filter();
  actions.append(button('Back to map',()=>dialog.close()));
}
async function verifyReturn(context = params, native = false) {
  const id = open('Checking your mint'); status.textContent = 'Verifying the signed project and its Base receipt…';
  actions.append(button('Back to map',()=>dialog.close()));
  const resume = native && button('Return to my series',()=>{
    dialog.close();
    void window.CanopySupporterMint.open(context.get('creator'),context.get('projectKey'));
  });
  if (resume) actions.append(resume);
  try {
    const result = await readBase((config,provider)=>verifyCreatorArrival({config,provider,ethers,
      creator:context.get('creator'),key:context.get('projectKey'),hash:context.get('creatorMint')}));
    if (id !== epoch || !dialog.open) return;
    const {project,creator,hash,tokenId,projectId} = result;
    title.textContent = `${project.name} · a branch of its own`;
    status.textContent = `Supporter #${tokenId} minted on Base. A mint is not a sale or a referral payout.`;
    const seed = button('',()=>focus(projectId)); seed.className = 'grove-seed'; seed.setAttribute('aria-label',`Open ${project.name}`);
    const face = project.image ? image(project.image) : el('span',project.name.slice(0,1));
    seed.append(face); tree.append(seed); tree.dataset.arriving = '';
    details.append(anchor('View mint receipt ↗',`https://basescan.org/tx/${hash}`));
    actions.replaceChildren(button('My creator on the map',()=>focus(`decent-creator:${creator.wallet}`)),
      button('My project',()=>focus(projectId)));
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const pause = button('Pause breeze',()=>{ pause.textContent = tree.toggleAttribute('data-paused') ? 'Resume breeze' : 'Pause breeze'; }); actions.append(pause);
    }
    if (resume) actions.append(resume);
    for (const [key,label] of [['canopyCampaign','Review First Project receipt'],['referralCampaignId','Review referral receipt']]) {
      const campaign = context.get(key);
      if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(campaign || '') || key==='canopyCampaign' && !/^\d+$/.test(context.get('listingId') || '')) continue;
      const claim = new URL(location.href); claim.search = new URLSearchParams({canopyCampaign:campaign,mintTxHash:hash,projectKey:project.key});
      if (key==='canopyCampaign') claim.searchParams.set('listingId',context.get('listingId'));
      actions.append(anchor(label,claim.href));
    }
  } catch(error) {
    if (id !== epoch || !dialog.open) return;
    title.textContent = 'Mint not verified'; status.textContent = error.shortMessage || error.message;
    actions.prepend(button('Check again',()=>verifyReturn(context,native)));
  }
}
const groveOpen = document.getElementById('creator-grove-open');
window.addEventListener('decentcanopy:ready', event=>{
  if (!event.detail.artizen || event.detail.greenTea || params.get('canopy') === 'artizen') return;
  groveOpen.hidden = false; groveOpen.onclick = explore;
  if (params.has('projectCanopy') && !receiptReturn) explore();
});
if (receiptReturn) void verifyReturn();
window.addEventListener('decentcanopy:show-mint-arrival',event=>void verifyReturn(new URLSearchParams(event.detail),true));
