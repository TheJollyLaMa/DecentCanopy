import { inbound } from '../engine.mjs';
import { advance, clock, consumeMint, launchCampaign, members, minted, mockMint, openStudio, plan, runKey, schedule, series } from './studio.mjs';
import { campaign, campaigns, channelFor, clipFor, compose, hold, isSeries, profile } from '../campaigns.mjs';
import { monthGrid } from './dcal.mjs';
import { icon } from './icons.mjs';
import { settingsView, mountSettings, leaveSettings, readingUrl, isRecording } from './settings.mjs';
import { space, signedIn, gate, refreshGate, gateWallet, unlock, sync, enteringByLink, landing, connectDialog, mountContactBook, editCard, contactActions, refreshProjectContacts, projectsView, mountProjects, campaignsBoardView, mountCampaignsBoard, connectionSettings,mountAccountVoices,mountAccessAdmin,studioKey,keyAccess,api } from './creator.mjs';
import {draftBook} from './drafts.mjs';
import {importDialog} from './contact-import.mjs';
import { reviewView, mountReview } from './review.mjs';
import { mountAnkhs } from './ankh.mjs';
import { mountHead, headWallet } from './head.mjs';
import { supporterBuyURL, supporterScanURL, walletMark } from './links.mjs';
import {wireApiResources} from './api-resources.mjs';
import {activeHolder,googleEmail,holderPanel,hostIdentity,showHolderEntry,watchIdentity} from './holder-panel.mjs';

const $ = selector => document.querySelector(selector);
const main = $('#main'), modal = $('#modal'), gateBox = $('#gate');
wireApiResources();
const backdrop=$('.pyramid-backdrop video'),motion=matchMedia('(prefers-reduced-motion: reduce)');
function backdropPlayback(){
  if(motion.matches||document.hidden){backdrop.pause();return;}
  if(!backdrop.hasAttribute('src'))backdrop.src='./assets/pyramid-loop.mp4';
  backdrop.play().catch(err=>{if(!['NotAllowedError','AbortError'].includes(err.name))console.warn('Background video unavailable:',err.name);});
}
motion.addEventListener('change',backdropPlayback);
document.addEventListener('visibilitychange',backdropPlayback);
backdropPlayback();
let storageKey;
const esc = value => String(value).replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[ch]);
const access = { payroll:'GitHub payroll', features:'Feature rollouts', app:'App access' };
const states = { new:'Ready', texted:'Awaiting reply', replied:'Replied', opted_out:'Opted out', needs_human:'Handoff', no_consent:'No consent', vm_dropped:'VM complete', vm_failed:'VM failed' };
const labels = { MINT_SCHEDULED:'Mint scheduled', SERIES_MINTED:'Supporter series minted', SMS_DELIVERED:'Mock SMS delivered', VM_COMPLETED:'Voicemail completed', VM_FAILED:'Voicemail failed', OPT_OUT_RECORDED:'Opt-out recorded', REPLY_RECEIVED:'Supporter replied', HUMAN_HANDOFF:'Human handoff', ACCESS_UPDATED:'Wallet access updated', TICK_FINISHED:'Scheduler checked', REPLY_WHILE_OPTED_OUT:'Reply while opted out' };
Object.assign(labels,{ COMMUNITY_EVENT:'Community event triggered', COMMUNITY_RECEIPT:'Mock campaign receipt', COMMUNITY_HELD:'Outreach held', COMMUNITY_DEFERRED:'Outreach deferred' });
let seed, store, month, tab = location.hash === '#settings' ? 'settings' : 'book', examplePage='studio', query = '', exampleQuery = '', toastTimer;
const pretty = (date, opts) => new Date(date).toLocaleString('en-US', { timeZone:'UTC', ...opts });
const shortDate = date => pretty(date, { month:'short', day:'numeric' });
const time = date => date.slice(11, 16);
const today = () => clock(store).slice(0,10);
const currentMonth = () => new Date(`${today().slice(0,7)}-01T12:00Z`);
const all = () => [...store.contacts.values()];
const receipts = () => store.rows.filter(r => r.details.receipt);
const getSeries = id => series.find(p => p.id === id);
const getDate = p => minted(store,p.id)?.timestamp || plan(store,p.id);
const btn = (act, text, glyph, id = '', cls = 'btn') => `<button class="${cls}" data-action="${act}" data-id="${esc(id)}">${glyph ? icon(glyph) : ''}${text}</button>`;
const info = (act, label) => `<button class="info" data-action="${act}" aria-label="${label}">${icon('info')}</button>`;
const tag = c => `<span class="state ${['opted_out','no_consent','vm_failed'].includes(c.status) ? 'held' : ''}">${esc(states[c.status])}</span>`;
const stamp = p => `<span class="stamp ${p.id}">${icon(p.id)}</span>`;
const label = str => `<span class="eyebrow">${str}</span>`;
const selected = id => members(store,id);
document.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });
$('#connect-pyramid').onclick = () => {
  if(holderPanel()&&!signedIn){gateBox.scrollIntoView();return;}
  connectDialog(dialog);
};
mountHead({about});
const pyramidState=()=>{
  const b=$('#connect-pyramid'),identity=hostIdentity(),w=identity?.address||gateWallet(),on=!!w;
  b.classList.toggle('pyramid-connected',on);b.title=on?'Wallet connected':'Connect';
  b.setAttribute('aria-label',!signedIn?'Connect to creator workspace':on?'Wallet connected: workspace and wallet':'Workspace and wallet: connect wallet');
  headWallet(on?w:'',identity?.ens);
};
if(hostIdentity())parent.addEventListener('dreach:identity',pyramidState);
addEventListener('dreach:wallet',()=>{pyramidState();mountAnkhs();refreshGate();});
modal.querySelector('.x').onclick = () => modal.close();

function notice(text) {
  $('#notice').textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('#notice').textContent = ''; }, 4500);
}
function stopAudio() { modal.querySelector('audio')?.pause(); }
modal.addEventListener('close',()=>{stopAudio();modal.classList.remove('about-modal');});
document.addEventListener('visibilitychange',() => { if (document.hidden) stopAudio(); });
function dialog(title, intro, body) {
  stopAudio();modal.classList.remove('about-modal');
  $('#modal-body').innerHTML = `${label(intro)}<h2 id="modal-title">${esc(title)}</h2>${body}`;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
// Supporter gate: nothing below the head, and no head menu, until the pyramid wallet holds the entry Supporter.
let painted=false,staleView=false;
const gateOut=(href,text)=>`<a class="gate-link" href="${esc(href)}" target="_blank" rel="noreferrer">${text} ↗</a>`;
function gateView(){
  const w=gateWallet(),id=studioKey();
  const say=!signedIn?`Open the pyramid to enter your workspace, then connect a wallet that holds Supporter #${id}.`
    :!w?`Open the pyramid and connect a wallet that holds Supporter #${id}. One free signature, no transaction.`
    :gate?.error?esc(gate.error):`${walletMark(w)} doesn’t hold Supporter #${id} on Base yet.`;
  return `<section class="gate-door">
    <div class="gate-art" aria-hidden="true"><span class="gate-halo"></span><img src="./assets/pyramid-connect.webp" alt=""><span class="gate-medal">☥ #${id}</span></div>
    ${label('SUPPORTER ENTRY &middot; BASE')}<h1 id="gate-title">Supporter #${id} opens Decent OutReach</h1>
    <p class="gate-say">${say}</p>
    <div class="gate-actions"><button type="button" class="btn finalize" data-gate="pyramid">${icon('wallet')}Open the pyramid</button>${signedIn&&w?'<button type="button" class="btn" data-gate="check">Check again</button>':''}</div>
    <p class="gate-links">${gateOut(supporterBuyURL(id),`Supporter #${id} on DecentMarket`)}${gateOut(supporterScanURL(id),'See it on BaseScan')}</p>
  </section>`;
}
function showGate(){
  const body=document.body;
  if(!body.classList.contains('locked')){
    body.classList.add('locked');
    // Stop the mic and any playback before hiding the studio.
    if(main.querySelector('#creator-reel, #personal-form')||$('#voice-prep')?.open||isRecording()){leaveSettings();staleView=true;}
    main.querySelectorAll('audio,video').forEach(m=>m.pause());
    if(modal.open&&!modal.querySelector('.wallet-connect, #enter'))modal.close();
  }
  main.hidden=true;gateBox.hidden=false;gateBox.innerHTML=gateView();
  mountAnkhs();pyramidState();
}
function enterStudio(){
  const first=!painted;
  document.body.classList.remove('locked');
  gateBox.hidden=true;gateBox.replaceChildren();main.hidden=false;
  if(!first&&!staleView){mountAnkhs();pyramidState();return;}
  painted=true;staleView=false;
  if(first&&!location.hash&&!signedIn?.holder){const saved=draftBook(space.user.id).get('page');if(['projects','outreach','review','settings'].includes(saved))tab=saved;}
  try{render();}catch(err){main.textContent=`Cannot open studio: ${err.message}`;console.error(err);}
}
// Campaigns and Brainstorm each open with their own Supporter; without it the tab shows where to get the key.
const lockedArea=()=>!gate?.open?'':signedIn?.holder&&['book','projects'].includes(tab)&&!keyAccess().studio?'studio':
  tab==='outreach'&&!keyAccess().campaigns?'campaigns':tab==='outreach'&&signedIn?.holder&&!signedIn.email?'email':tab==='review'&&!keyAccess().enter?'brainstorm':'';
let shownLock='';
function keysView(area){
  if(signedIn?.holder){
    const id=gate.keys[area];
    return `<section class="panel"><h2>${area==='studio'?'Contacts and Projects':area==='campaigns'?'Campaigns':'Brainstorm'}</h2><p>${id?`Supporter #${esc(id)} is required on Base.`:'The DReach Supporter has not been configured yet.'}</p>${id?gateOut(supporterBuyURL(id),`View Supporter #${esc(id)}`):''}</section>`;
  }
  const k=gate.keys,a=keyAccess(),id=area==='campaigns'?k.campaigns:k.brainstorm;
  const say=area==='campaigns'?`Go get the keys: Supporter #${esc(id)} opens Campaigns. Contacts and Projects stay open with Supporter #${esc(k.studio)}.`
    :a.join?`You hold Supporter #${esc(k.join)}, so a brainstorm opens here when its host lets you in. Supporter #${esc(id)} opens the studio any time and starts sessions.`
    :`Go get the keys: Supporter #${esc(id)} opens the Brainstorm studio and starts sessions.${k.join!==id?` Supporter #${esc(k.join)} lets you into a session a host opens for you.`:''}`;
  const links=[id,...(area==='brainstorm'&&!a.join&&k.join!==id?[k.join]:[])];
  return `<div class="gate keys-gate"><section class="gate-door" aria-labelledby="keys-title">
    <div class="gate-art" aria-hidden="true"><span class="gate-halo"></span><img data-api-src="/api/supporter-image/${esc(id)}" data-cover alt=""><span class="gate-medal">☥ #${esc(id)}</span></div>
    ${label('SUPPORTER KEY &middot; BASE')}<h1 id="keys-title">Supporter #${esc(id)} opens ${area==='campaigns'?'Campaigns':'the Brainstorm studio'}</h1>
    <p class="gate-say">${say}</p>
    <div class="gate-actions"><button type="button" class="btn" data-keys="check">Check again</button></div>
    <p class="gate-links">${links.map(n=>gateOut(supporterBuyURL(n),`Supporter #${esc(n)} on DecentMarket`)).join('')}${gateOut(supporterScanURL(id),'See it on BaseScan')}</p>
  </section></div>`;
}
function keyMarks(){
  const a=keyAccess(),k=gate?.keys||{},open=!!gate?.open;
  for(const [t,need,id] of [['outreach',open&&!a.campaigns,k.campaigns],['review',open&&!a.enter,k.brainstorm]]){
    const b=document.querySelector(`.head-tabs [data-tab=${t}]`);if(!b)continue;
    let m=b.querySelector('.tab-key');
    if(!m){m=document.createElement('span');m.className='tab-key';b.append(m);}
    m.hidden=!need;m.innerHTML=need?(id?`<span aria-hidden="true">☥${esc(id)}</span><span class="sr-only">, needs Supporter #${esc(id)}</span>`:'<span>Coming soon</span>'):'';
  }
}
addEventListener('dreach:gate',()=>{
  if(!(gate?.open&&space)){showGate();return;}
  enterStudio();keyMarks();
  if(painted&&lockedArea()!==shownLock)render();
});
main.addEventListener('click',async e=>{
  const b=e.target.closest('[data-keys=check]');if(!b)return;
  b.disabled=true;b.textContent='Checking Base…';
  await refreshGate();
  if(b.isConnected){b.disabled=false;b.textContent='Check again';notice('This wallet still doesn’t hold that Supporter.');}
});
gateBox.addEventListener('click',async e=>{
  const b=e.target.closest('[data-gate]');
  if(!b)return;
  if(b.dataset.gate==='pyramid'){connectDialog(dialog);return;}
  b.disabled=true;b.textContent='Checking Base…';
  const open=await refreshGate();
  notice(open?`Supporter #${studioKey()} found. Opening Decent OutReach.`:gate?.error||(gateWallet()?`This wallet still doesn’t hold Supporter #${studioKey()}.`:'Connect a wallet at the pyramid first.'));
  if(!open)gateBox.querySelector('[data-gate=check]')?.focus();
});
function commit(action, msg) {
  const next = openStudio(seed, [...store.rows]);
  action(next);
  sessionStorage.setItem(storageKey, JSON.stringify(next.rows));
  store = next;
  render();
  notice(msg);
}
function seriesCard(p) {
  const done = minted(store,p.id), at = getDate(p);
  return `<button class="series-card ${p.id}" data-action="series" data-id="${p.id}" draggable="${!done}" aria-label="Open ${p.name} series">
    ${stamp(p)}<span class="series-copy">${label(`${p.code} &nbsp; / &nbsp; SUPPORTER SERIES`)}<strong>${p.name}</strong>
    <small>${icon('book')}${selected(p.id).length} supporters <span class="sep">&middot;</span> ${icon('calendar')}${shortDate(at)}</small></span>
    <span class="card-end"><span class="state">${done ? 'Minted' : 'Planned'}</span>${icon(done ? 'next' : 'grip')}</span></button>`;
}
function calendar() {
  const cells = monthGrid(month);
  return `<section class="panel calendar"><div class="section-title"><div>${label('02 / PLANNER')}<h2>DCal ${info('cal-help','How DCal works')}</h2></div>
    <span class="tiny">UTC</span></div>
    <div class="month-nav"><strong>${pretty(month,{month:'long',year:'numeric'})}</strong><div>
    <button class="iconbtn" data-action="prev" aria-label="Previous month">${icon('prev')}</button>
    <button class="iconbtn" data-action="next" aria-label="Next month">${icon('next')}</button></div></div>
    <div class="grid">${['S','M','T','W','T','F','S'].map(d => `<span class="dow">${d}</span>`).join('')}${cells.map(d => {
      const day = d.toISOString().slice(0,10), entries = series.filter(p => getDate(p).startsWith(day));
      return `<button class="day ${d.getUTCMonth() !== month.getUTCMonth() ? 'dim' : ''} ${day === today() ? 'today' : ''}" data-action="day" data-id="${day}" aria-label="${day}${entries.map(p => `, ${p.name}`).join('')}">${d.getUTCDate()}<span class="dots">${entries.map(p => `<i class="${p.id}"></i>`).join('')}</span></button>`;
    }).join('')}</div><div class="legend"><span><i class="canopy"></i> Canopy</span><span><i class="market"></i> Market</span></div></section>`;
}
function studioView() {
  return `<section class="hero"><div>${label('<span class="spark"></span> AGENCY FIELD TOOLS &nbsp;/&nbsp; 001')}
    <h1>Mock <em>scheduler.</em></h1><p>Fictional contacts and mint events. No real delivery.</p></div>
    <span class="image-caption">FIG. 01 &nbsp;/&nbsp; SECRET PYRAMID</span></section>
    <div class="metrics">${[[all().length,'Mock contacts','book','mock-contacts'],[series.length,'Mock series','layers','presets'],[receipts().length,'Mock receipts','mail','activity']].map(([n,title,glyph,act]) =>
      `<button data-action="${act}"><span class="metric-icon">${icon(glyph)}</span><strong>${n}</strong><span>${title}</span></button>`).join('')}</div>
    <div class="workspace"><section class="panel presets" id="presets"><div class="section-title"><div>${label('01 / MOCK CAMPAIGNS')}<h2>Mock series ${info('series-help','How mock series work')}</h2></div></div>
    ${series.map(seriesCard).join('')}
    <div class="clock"><div>${label('SIMULATION CLOCK')}<strong>${icon('clock')}${shortDate(clock(store))} &middot; ${time(clock(store))} UTC</strong></div>
    <div>${btn('step','+1 min','','1','mini')}${btn('step','+1 hr','','60','mini')}</div></div></section>${calendar()}</div>`;
}
function mockContactRows() {
  const contacts = all().filter(c =>
    [c.wallet,c.email,c.phone,c.name,profile(c).alias,getSeries(c.project).name].some(v => v.toLowerCase().includes(exampleQuery.toLowerCase().trim())));
  return contacts.map(c => `<button class="record" data-action="contact" data-id="${c.id}"><span class="avatar ${c.project}">${c.id.padStart(2,'0')}</span>
    <span><strong>${esc(profile(c).alias)} · ${esc(c.name)}</strong><small>${esc(c.wallet.slice(0,8))}&hellip;${esc(c.wallet.slice(-4))}</small></span>
    <span class="record-project">${esc(getSeries(c.project).name)}</span>${tag(c)}${icon('next')}</button>`).join('') || '<p class="empty">No matching mock contacts.</p>';
}
const showContacts = () => { if ($('#records')) mountContactBook($('#records'), query); };
function bookView() {
  return `<div class="pagehead">${label('1 / CONTACTS')}<h1>Contacts.</h1><p>Add or edit the people you will select for a project. Adding a contact does not send anything.</p></div><section class="panel">
    <div class="section-title contact-tools">${contactActions()}<button class="btn" data-tab="projects">${icon('next')}Next: Projects</button></div>
    <div class="tools"><label class="search">${icon('search')}<input id="query" type="search" placeholder="Find a contact, wallet or Google label" aria-label="Find a contact, wallet or Google label" value="${esc(query)}"></label></div>
    <div id="records"></div></section>`;
}
const ran = p => isSeries(p.id) ? minted(store,p.id) : store.byKey.get(runKey(p));
function campaignsView() {
  return `<div class="pagehead">${label('FICTIONAL SCENARIOS')}<h1>Campaign presets.</h1></div>
    <div class="campaign-grid">${campaigns.map(p => `<button class="campaign-tile panel" data-action="campaign" data-id="${p.id}">
    <span class="campaign-top"><span class="metric-icon">${icon(p.icon)}</span><span class="tiny">${ran(p) ? 'TRIGGERED' : 'PRESET'}</span></span>
    ${label(p.project)}<strong>${esc(p.title)}</strong><small>${esc(p.event)} · ${p.audience.length} contacts</small></button>`).join('')}</div>`;
}
function examplesView() {
  const pages=[['studio','Scheduler'],['campaigns','Campaign presets'],['contacts','Mock contacts'],['activity','Mock activity'],['voice','Fixed voice demo']];
  const controls=`<div class="pagehead"><h1>Examples.</h1><p>Older fictional scenarios, separate from your projects and contacts. Mock events never send messages.</p></div>
    <div class="chips example-nav">${pages.map(([id,name])=>`<button class="chip" data-action="example-page" data-id="${id}" aria-pressed="${examplePage===id}">${name}</button>`).join('')}${btn('reset','Reset examples','reset','','mini')}</div>`;
  return controls+(examplePage==='studio'?studioView():examplePage==='campaigns'?campaignsView():examplePage==='activity'?activityView():examplePage==='voice'?settingsView():
    `<section class="panel"><label class="search">${icon('search')}<input id="mock-query" type="search" aria-label="Search mock contacts" value="${esc(exampleQuery)}"></label><div id="mock-records">${mockContactRows()}</div></section>`);
}
const audioPlayer = file => `<audio controls preload="metadata" aria-label="Cached stock voice preview" src="./assets/voice/${esc(file)}"></audio>`;
function campaignPlayer(p,c,script) {
  if (!script) return '';
  const own = readingUrl(`${p.id}-${c.id}`,script);
  const stock = clipFor(p,c,script);
  return own ? `<audio controls aria-label="Personal AI voice preview" src="${esc(own)}"></audio><small>Personal AI voice · no call placed</small>` :
    stock ? `${audioPlayer(stock)}<small>Stock AI voice · no call placed</small>` : '<small>Transcript only · no clip loaded</small>';
}
function showCampaign(args) {
  const [id, contactId, preferred] = args.split(':');
  const p = campaign(id), c = store.contacts.get(contactId || p.audience[0]);
  const channel = preferred || channelFor(p,c), reason = hold(p,c,channel);
  const choices = isSeries(id) ? ['sms','voice','email'] : id === 'busk' ? ['voice','email'] : ['email'];
  const draft = reason ? null : compose(p,c,channel);
  dialog(p.title,`${esc(p.project)} / MOCK CAMPAIGN`, `<div class="line"><strong>${esc(p.event)}</strong><span class="tiny">${ran(p) ? 'TRIGGERED' : 'PRESET'}</span></div>
    <h3>Project list</h3><div class="chips">${p.audience.map(cid =>
    `<button class="chip" data-action="campaign" data-id="${p.id}:${cid}" aria-pressed="${cid === c.id}">${esc(profile(store.contacts.get(cid)).alias)}</button>`).join('')}</div>
    <h3>Message preview</h3><div class="chips">${choices.map(ch =>
    `<button class="chip" data-action="campaign" data-id="${p.id}:${c.id}:${ch}" aria-pressed="${ch === channel}">${{sms:'Text',voice:'Voicemail',email:'Email'}[ch]}</button>`).join('')}</div>
    ${reason ? `<p class="hint">Held · ${esc(reason)}</p>` : `<div class="draft">${draft.subject ? `<strong>${esc(draft.subject)}</strong>` : ''}
    <p>${esc(draft.body || draft.script)}</p>${campaignPlayer(p,c,draft.script)}</div>`}
    <small>${isSeries(id) ? 'Trigger: mock text, then voicemail if unanswered.' : 'Trigger: one mock receipt per eligible contact, using their opted-in channel.'}</small>
    <div class="modal-actions">${ran(p) ? btn('activity','View activity','activity') : btn('launch','Simulate event','play',p.id,'btn primary')}
    ${btn('contact','Contact card','book',c.id)}</div>`);
}
function activityView() {
  const rows = [...store.rows].reverse().filter(r => labels[r.event]);
  return `<div class="pagehead">${label('EXAMPLE EVENTS ONLY')}<h1>Mock activity.</h1></div><section class="panel"><div class="section-title"><h2>Event trail</h2><span class="tiny">${rows.length} ENTRIES</span></div>
  ${rows.map(r => `<button data-action="receipt" data-id="${r.seq}" class="record log"><span class="log-icon">${icon(r.details.receipt ? 'mail' : r.event === 'MINT_SCHEDULED' ? 'calendar' : 'activity')}</span><span><strong>${labels[r.event]}</strong>
  <small>${esc([r.details.campaign && campaign(r.details.campaign).project,r.details.payload?.channel,r.contact_id && store.contacts.get(r.contact_id).name].filter(Boolean).join(' · ') || (r.details.project ? getSeries(r.details.project).name : 'Studio clock'))}</small></span><span class="log-time">${shortDate(r.timestamp)} &middot; ${time(r.timestamp)}</span>${icon('next')}</button>`).join('')}</section>`;
}
function render() {
  mountAnkhs();pyramidState();
  if (!space) { main.innerHTML=landing();return; }
  if (main.querySelector('#creator-reel, #personal-form')) leaveSettings();
  document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false'));
  keyMarks();shownLock=lockedArea();
  if (shownLock) {
    if(shownLock==='email'){void googleEmail(main,async()=>{const wallet=await activeHolder();if(!await unlock(wallet))throw Error('The active workspace changed. Reopen DReach.');await sync();render();});return;}
    main.innerHTML=keysView(shownLock);
    // A key not yet minted in the studio has no cover, so the studio pyramid stands in.
    main.querySelector('img[data-cover]')?.addEventListener('error',e=>{e.target.src='./assets/pyramid-connect.webp';},{once:true});
    return;
  }
  main.innerHTML = tab === 'book' ? bookView() : tab === 'projects' ? projectsView() : tab === 'outreach' ? campaignsBoardView() : tab === 'settings' ? connectionSettings() : tab === 'review' ? reviewView() : examplesView();
  if (tab === 'book') showContacts();
  if (tab === 'projects') mountProjects();
  if (tab === 'outreach') {
    if(signedIn?.holder&&!keyAccess().studio)main.innerHTML='<section class="panel"><h2>Campaigns</h2><p>Your campaign email is linked. Supporter #83 opens the contacts and projects used to build a campaign.</p></section>';
    else mountCampaignsBoard();
  }
  if (tab === 'examples' && examplePage==='voice') mountSettings();
  if (tab === 'review') mountReview();
  if (tab === 'settings') { mountAccountVoices(); mountAccessAdmin(); }
}
async function loadExamples() {
  if(store)return;
  const response = await fetch('../contacts.json');
  if (!response.ok) throw new Error(`Example contacts unavailable (${response.status}).`);
  seed = await response.json();
  storageKey='decent-supporter-studio:v1:'+space.user.id;
  store = openStudio(seed, JSON.parse(sessionStorage.getItem(storageKey) || '[]'));
  month = currentMonth();
}
async function go(page) {
  if (page==='examples'||['studio','campaigns','activity','mock-contacts'].includes(page)) await loadExamples();
  if (main.querySelector('#creator-reel, #personal-form')) leaveSettings();
  if (modal.open) modal.close();
  if (['studio','campaigns','activity','mock-contacts'].includes(page)) {
    examplePage=page==='mock-contacts'?'contacts':page;tab='examples';
  } else tab = page;
  if(space)draftBook(space.user.id).put('page',['projects','outreach','review','settings'].includes(tab)?tab:null);
  render(); window.scrollTo(0,0);
  // Holdings change on Base; the keyed tabs re-check and re-render only if their lock changed.
  if(['outreach','review'].includes(tab))refreshGate();
}
function showSeries(id) {
  const p = getSeries(id), done = minted(store,id), contacts = selected(id), at = getDate(p);
  dialog(p.name, `SUPPORTER SERIES &nbsp;/&nbsp; ${p.code}`, `<div class="series-summary">${stamp(p)}<div><strong>Base &middot; Mock edition #${p.token}</strong><small>${done ? 'Minted' : 'Planned'} ${shortDate(at)} at ${time(at)} UTC</small></div></div>
    ${btn('campaign','Preview outreach','mail',p.id)}<h3>Project contact list</h3>${contacts.map(c => `<button class="person" data-action="contact" data-id="${c.id}"><span>${esc(c.name)}</span>${tag(c)}</button>`).join('')}
    ${done ? `<p class="hint">This series has already triggered its outreach. Replayed mints do not send again.</p>${btn('activity','View activity','activity')}` :
    `<div class="modal-actions">${btn('mint','Simulate mint now','play',id,'btn primary')}${btn('plan','Reschedule','calendar',id)}</div>`}`);
}
function showContact(id) {
  const c = store.contacts.get(id);
  dialog(c.name, 'MOCK WALLET / CONTACT CARD', `<div class="line"><strong>${getSeries(c.project).name}</strong>${tag(c)}</div>
    <dl><dt>Alias</dt><dd>${esc(profile(c).alias)}</dd><dt>Wallet</dt><dd class="mono">${esc(c.wallet)}</dd><dt>Email</dt><dd>${esc(c.email)}</dd><dt>Phone</dt><dd>${esc(c.phone)}</dd></dl>
    <h3>Wallet permissions</h3><div class="chips">${Object.entries(access).map(([key,l]) => `<button class="chip" data-action="access" data-id="${c.id}:${key}" aria-pressed="${c.access.includes(key)}">${icon('shield')}${l}</button>`).join('')}</div>
    <div class="consent"><strong>Outreach consent</strong><span>${c.opt_out ? 'Opted out' : c.consent ? 'Granted' : 'Not granted'}</span></div>
    <h3>Campaign preferences</h3>${campaigns.filter(p => p.audience.includes(c.id)).map(p =>
    `<button class="person" data-action="campaign" data-id="${p.id}:${c.id}"><span>${esc(p.project)}</span><small>${esc(hold(p,c,channelFor(p,c)) || profile(c).grants[p.id]?.join(' · ') || 'No opt-in')}</small></button>`).join('')}
    <h3>Simulate inbound</h3><div class="chips">${[['reply','Reply'],['handoff','Ask for a person'],['stop','STOP']].map(([v,l]) => btn(v,l,'',id,'mini')).join('')}</div>`);
}
function showDay(day) {
  const matches = series.filter(p => getDate(p).startsWith(day));
  const target = `${day}T09:00:00.000Z`;
  dialog(shortDate(target),'DCAL / UTC', `${matches.length ? matches.map(seriesCard).join('') : '<p class="empty">No series on this day.</p>'}
  ${target > clock(store) ? `<div class="modal-actions">${btn('until','Run to 09:00 UTC','play',target,'btn primary')}</div>` : ''}`);
}
function showPlan(id, day) {
  const prior = plan(store,id), date = day || prior.slice(0,10);
  dialog(`Schedule ${getSeries(id).name}`, 'DCAL / MOCK MINT', `<form id="schedule-form" data-id="${id}"><label class="field">Date &amp; time (UTC)<input type="datetime-local" name="when" required min="${clock(store).slice(0,16)}" value="${esc(date)}T${time(prior)}"></label>
    <button class="btn primary">${icon('calendar')}Save schedule</button></form>`);
}
const ENS_NAME='decentoutreach.decentagency.eth';
const tokenDay=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')?new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}):'';
const pill=(href,text)=>href?`<a class="gate-link about-pill" href="${esc(href)}" target="_blank" rel="noreferrer">${text} ↗</a>`:'';
function supporterTile(t){
  const id=esc(t.tokenId);
  return `<li class="supporter-tile"><img data-api-src="/api/supporter-image/${encodeURIComponent(t.tokenId)}" alt="Supporter #${id} cover art" width="76" height="76" loading="lazy" decoding="async">
    <div class="supporter-copy"><span class="supporter-top"><span class="supporter-medal">☥ #${id}</span><time datetime="${esc(t.date)}">${esc(tokenDay(t.date))}</time></span>
      <p>${esc(t.caption)}</p><span class="supporter-links">${pill(supporterBuyURL(t.tokenId),'DecentMarket')}${pill(supporterScanURL(t.tokenId),'BaseScan')}</span></div></li>`;
}
// About opens before the gate does, so it reads only the public keys and minted Supporters.
async function about() {
  const [keys,minted]=await Promise.all([api('access-keys').catch(()=>gate?.keys||null),api('supporters').catch(()=>null)]);
  const k=keys||{},key=id=>id?`<span class="path-key">☥${esc(id)}</span>`:'',latest=minted?.[0];
  const steps=[
    ['book','Contacts','The people who said yes, kept private to you.',key(k.studio)],
    ['layers','Projects','Describe the work, record it in your own voice, preview the email.',key(k.studio)],
    ['mail','Campaigns','Press play once: every project in one email, each with its voicemail.',key(k.campaigns)],
    ['canopy','Brainstorm','Everyone brings their projects; one recap carries them all.',key(k.brainstorm)],
    ['', 'Supporter','The session can become a token on Base for the people who were there.',''],
  ];
  dialog('About Decent OutReach','A DECENT AGENCY / DREACH',`<div class="about-hero">
      <img class="about-banner" src="./assets/dreach-ens-banner.webp" alt="Decent OutReach banner: a glowing pyramid sends messages, voices and ideas outward through the jungle." width="1230" height="500">
      <span class="about-badge"><img class="about-avatar" src="./assets/dreach-ens-avatar.webp" alt="" width="256" height="256"><span class="about-ens">${esc(ENS_NAME)}</span></span>
    </div>
    <p class="about-tagline">Bring good ideas into reach.</p>
    <p class="about-intent">Decent OutReach carries your newest projects to the people who asked to hear about them, in your own voice: a note, a voicemail and the links, sent only to contacts who agreed. A cleaner reading makes your next campaign sound more like you. Wallet access never grants outreach consent.</p>
    <ol class="about-path" aria-label="How Decent OutReach works">${steps.map(([glyph,name,say,mark])=>`<li><span class="path-stone" aria-hidden="true">${glyph?icon(glyph):'☥'}</span><span class="path-copy"><strong>${name}</strong>${mark}<small>${say}</small></span></li>`).join('')}</ol>
    ${keys?`<p class="about-keys">Supporter tokens are the keys: <b>#${esc(k.studio)}</b> opens the studio, <b>#${esc(k.campaigns)}</b> opens Campaigns${k.join===k.campaigns?' and lets a host invite you into a brainstorm':`, <b>#${esc(k.join)}</b> lets a host invite you into a brainstorm`}, <b>#${esc(k.brainstorm)}</b> opens and starts brainstorms.</p>`:''}
    <section class="about-supporters" aria-labelledby="supporters-title">
      <h3 id="supporters-title"><span aria-hidden="true">☥</span> Brainstorm Supporters</h3>
      <p class="about-note">Every Supporter token minted in the Brainstorm studio, newest first.</p>
      <div class="supporter-window" tabindex="0" role="region" aria-labelledby="supporters-title"><ul class="supporter-grid">${minted?.length?minted.map(supporterTile).join('')
        :`<li class="supporter-empty">${minted?'No brainstorm Supporter has been minted yet.':'The Supporter list is unavailable. Check that the local studio server is running.'}</li>`}</ul></div>
    </section>
    <p class="about-links">${latest?pill(supporterBuyURL(latest.tokenId),`Latest: Supporter #${esc(latest.tokenId)}`):''}${keys?pill(supporterBuyURL(k.studio),`Entry key: Supporter #${esc(k.studio)}`):''}${pill(`https://app.ens.domains/${ENS_NAME}`,ENS_NAME)}</p>
    ${space&&gate?.open?'<button class="btn" data-tab="examples">Open examples</button>':''}`);
  modal.classList.add('about-modal');
}
function act(action,id) {
  const contactsChanged=msg=>{
    showContacts();
    refreshProjectContacts();$('#contacts-step')?.dispatchEvent(new Event('contacts-changed'));
    if(msg)notice(msg);
  };
  if(action==='google-contacts'||action==='link-contacts'||action==='add-sheet')return importDialog(action==='google-contacts'?'google':action==='add-sheet'?'sheet':'device',dialog,contactsChanged);
  if(action==='private-card') return editCard(id,dialog,contactsChanged);
  if(action==='example-page') {examplePage=id;return go('examples');}
  if (action === 'campaign') return showCampaign(id);
  if (action === 'launch') {
    commit(s => launchCampaign(s,id),'Simulated event processed. Nothing sent.');
    return go('activity');
  }
  if (action === 'about') return about();
  if (action === 'close') return modal.close();
  if (action === 'book' || action === 'activity' || action === 'mock-contacts') return go(action);
  if (action === 'presets') return dialog('Choose a mock series','LOCAL EXAMPLES',series.map(seriesCard).join(''));
  if (action === 'contact') return showContact(id);
  if (action === 'series') return showSeries(id);
  if (action === 'day') return showDay(id);
  if (action === 'plan') return showPlan(id);
  if (action === 'series-help' || action === 'cal-help') {
    const help = {
      'series-help':['Series presets','Open a project to see its supporters and simulate a mint. Each preset runs once. SMS goes first; a later clock step can send a mock voicemail if there is still no reply.'],
      'cal-help':['Using DCal','Drag an unminted series onto a day or open its Reschedule button. The clock moves only when you advance it. Select a future day to run up to 09:00 UTC, including planned mints along the way.'],
    }[action];
    return dialog(help[0], 'FIELD GUIDE', `<p>${help[1]}</p>`);
  }
  if (action === 'prev' || action === 'next') { month.setUTCMonth(month.getUTCMonth() + (action === 'prev' ? -1 : 1)); return render(); }
  if (action === 'mint') {
    commit(s => consumeMint(s,mockMint(id)), 'Mint simulated. Project outreach checked.');
    modal.close(); return go('activity');
  }
  if (action === 'step' || action === 'until') {
    const at = action === 'until' ? id : new Date(Date.parse(clock(store)) + Number(id)*60000).toISOString();
    commit(s => advance(s,at), `Clock advanced to ${shortDate(at)}, ${time(at)} UTC.`);
    month = currentMonth(); if (modal.open) modal.close(); return render();
  }
  if (action === 'access') {
    const [cid,key] = id.split(':');
    commit(s => {
      const prev = s.contacts.get(cid).access;
      s.append(`access:${s.rows.length}`,clock(s),cid,'ACCESS_UPDATED',{ access:prev.includes(key) ? prev.filter(k => k !== key) : [...prev,key] });
    }, 'Mock wallet permissions updated.');
    return showContact(cid);
  }
  if (['reply','handoff','stop'].includes(action)) {
    commit(s => inbound(s,clock(s),id,`in:${s.rows.length}`,{ reply:'Thanks!', handoff:'Can a person call me?', stop:'STOP' }[action]), 'Mock inbound recorded.');
    return showContact(id);
  }
  if (action === 'receipt') {
    const row = store.rows.find(r => r.seq === Number(id));
    const payload = row.details.payload;
    const player = payload?.campaign_id ? campaignPlayer(campaign(payload.campaign_id),store.contacts.get(row.contact_id),payload.script) : '';
    return dialog(labels[row.event],`EVENT ${row.seq} / LOCAL`, `<small>${esc(row.timestamp)}</small>${player}<pre>${esc(JSON.stringify(row.details,null,2))}</pre>`);
  }
  if (action === 'reset') return dialog('Start again?', 'LOCAL SANDBOX', `<p>This resets this tab&rsquo;s simulated mints, schedule, wallet flags and receipts. Other tabs and CLI databases are untouched.</p><div class="modal-actions">${btn('do-reset','Reset sandbox','reset','','btn primary')}${btn('close','Cancel','')}</div>`);
  if (action === 'do-reset') {
    const fresh = openStudio(seed);
    sessionStorage.setItem(storageKey,JSON.stringify(fresh.rows));
    store = fresh; month = currentMonth(); exampleQuery = ''; go('studio'); notice('Fresh examples ready.');
  }
}
function report(err) {
  console.error(err);
  if (modal.open) {
    let node = modal.querySelector('[role=alert]');
    if (!node) { node = document.createElement('p'); node.setAttribute('role','alert'); $('#modal-body').append(node); }
    node.textContent = err.message;
  } else notice(err.message);
}
addEventListener('dreach:go', e => go(e.detail.tab).then(() => e.detail.notice && notice(e.detail.notice)).catch(report));
document.addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (!b || !space || document.body.classList.contains('locked')) return;
  try { if (b.dataset.tab) await go(b.dataset.tab); else if (b.dataset.action) await act(b.dataset.action,b.dataset.id); } catch (err) { report(err); }
});
document.addEventListener('input', e => {
  if (e.target.id === 'query') { query = e.target.value; showContacts(); }
  if (e.target.id === 'mock-query') { exampleQuery = e.target.value; $('#mock-records').innerHTML = mockContactRows(); }
});
document.addEventListener('submit', e => {
  if (e.target.id !== 'schedule-form') return;
  e.preventDefault();
  try {
    const at = `${new FormData(e.target).get('when')}Z`;
    commit(s => schedule(s,e.target.dataset.id,at),'Mock mint scheduled.');
    month = new Date(`${at.slice(0,7)}-01T12:00Z`); modal.close(); render();
  } catch (err) { report(err); }
});
document.addEventListener('dragstart', e => {
  const card = e.target.closest('.series-card[draggable=true]');
  if (card) { e.dataTransfer.setData('text/x-decent-series',card.dataset.id); e.dataTransfer.effectAllowed = 'move'; }
});
document.addEventListener('dragover', e => {
  const day = e.target.closest('.day');
  if (day && e.dataTransfer.types.includes('text/x-decent-series')) { e.preventDefault(); day.classList.add('over'); }
});
document.addEventListener('dragleave', e => e.target.closest('.day')?.classList.remove('over'));
document.addEventListener('drop', e => {
  const day = e.target.closest('.day'), id = e.dataTransfer.getData('text/x-decent-series');
  if (day && getSeries(id)) { e.preventDefault(); day.classList.remove('over'); showPlan(id,day.dataset.id); }
});
try {
  if(holderPanel()){
    const address=await activeHolder();watchIdentity();
    const open=await unlock(address);
    if(!open){
      main.hidden=true;pyramidState();
      await showHolderEntry(gateBox,async page=>{
        tab=page;
        if(!await refreshGate())throw Error(gate?.error||'Private workspace access was not verified.');
        render();
      });
    }else if(!keyAccess().studio){await go(keyAccess().campaigns?'outreach':'review');}
  }else{
    await unlock();
    if(!signedIn)showGate();
    if(enteringByLink)connectDialog(dialog);
  }
} catch (err) {
  (main.hidden?gateBox:main).textContent = `Cannot open studio: ${err.message}`; console.error(err);
}
