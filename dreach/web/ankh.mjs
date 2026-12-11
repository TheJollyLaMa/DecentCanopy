import {api,esc,space,currentProjectId} from './creator.mjs';
import {walletMark} from './links.mjs';
import {icon} from './icons.mjs';
import {infoButton} from './info.mjs';
import {draftBook} from './drafts.mjs';
import {waiting,requestCard,mailAction} from './voice-mail.mjs';

const $=s=>document.querySelector(s);
const kinds={admin:{label:'Admin menu',slot:'#ankh-left'},personal:{label:'Personal menu and Artist inbox',slot:'#ankh-right'}};
let desk=null,stamp='',timer=0,openKind=null,busy=false,built=false,announced=false;
const book=()=>draftBook(space.user.id,'mailbox','voices');
const badge=n=>n?`<span class="mini-badge" aria-label="${n} waiting">${n}</span>`:'';
const count=()=>desk?waiting(desk).count:0;

function build(kind){
  const slot=$(kinds[kind].slot);
  slot.innerHTML=`<div class="ankh" data-ankh="${kind}"><button type="button" class="ankh-coin" aria-haspopup="true" aria-expanded="false" aria-controls="ankh-${kind}" aria-label="${kinds[kind].label}" title="${kind==='admin'?'Admin':'Personal'}">
    <span class="ankh-glyph" aria-hidden="true">☥</span><span class="ankh-badge" hidden></span></button>
    <div class="ankh-panel" id="ankh-${kind}" role="region" aria-label="${kinds[kind].label}" hidden></div></div>`;
  slot.querySelector('.ankh-coin').onclick=()=>toggle(kind);
  slot.querySelector('.ankh-panel').onclick=e=>press(kind,e);
}
function adminPanel(){
  const checks=[['ElevenLabs key',space.voiceEnabled],['Project emails',space.projectSend],['Recap emails',space.reviewSend]];
  return `<h3>${icon('shield')} Admin</h3>
    <p class="ankh-wallet">${walletMark(space.adminWallet)}</p>
    ${space.adminActive?`<p><span class="state ok">${icon('check')} Admin wallet connected</span></p>`:`<p class="hint">${icon('wallet')} Connect the admin wallet at the pyramid, top right. <button type="button" class="mini" data-do="pyramid">Open the pyramid</button></p>`}
    <ul class="ankh-checks">${checks.map(([name,ok])=>`<li class="${ok?'ok':''}">${icon(ok?'check':'close')}<span>${name}</span></li>`).join('')}</ul>
    <p role="status" class="ankh-status"></p>`;
}
function personalPanel(){
  const w=waiting(desk||{inbox:[],outbox:[]});
  const mine=desk?.wallet;
  return `<h3>${icon('mail')} Personal</h3>
    ${mine?`<p class="ankh-wallet">${walletMark(mine)}</p>`:`<p class="hint">${icon('wallet')} Connect your wallet at the pyramid, top right, to receive voice requests. <button type="button" class="mini" data-do="pyramid">Open the pyramid</button></p>`}
    <h4 class="desk-title">Artist inbox ${infoButton('artist-inbox')} ${badge(w.inbox.length)}</h4>
    ${desk?.inbox.length?desk.inbox.map(r=>requestCard(r,true,book())).join(''):`<p class="hint">${mine?'No requests yet. Join the artist list in step 2 to receive them.':'Connect your wallet to see requests for your voice.'}</p>`}
    <h4 class="desk-title">My campaign requests ${badge(w.outbox.length)}</h4>
    ${desk?.outbox.length?desk.outbox.map(r=>requestCard(r,false,book())).join(''):'<p class="hint">Nothing waiting. Choose a voice in step 2 of a campaign.</p>'}
    <p role="status" class="ankh-status"></p>`;
}
function paint(){
  const kind=openKind;if(!kind)return;
  const panel=$(`#ankh-${kind}`);
  panel.innerHTML=kind==='admin'?adminPanel():personalPanel();
}
function paintBadge(){
  const n=count(),b=document.querySelector('[data-ankh=personal] .ankh-badge');
  if(b){b.hidden=!n;b.textContent=n>9?'9+':String(n);}
  const coin=document.querySelector('[data-ankh=personal] .ankh-coin');
  if(coin)coin.setAttribute('aria-label',`${kinds.personal.label}${n?`, ${n} waiting`:''}`);
}
// A background refresh must never overwrite something the person is typing or has ticked.
const idle=()=>{
  const panel=openKind&&$(`#ankh-${openKind}`);
  if(!panel)return true;
  return !panel.contains(document.activeElement)&&![...panel.querySelectorAll('textarea,input:not([type=checkbox])')].some(n=>n.value)&&!panel.querySelector('[data-recap]:checked,.reason-box:not([hidden])');
};
function position(){
  const header=document.querySelector('header');
  document.documentElement.style.setProperty('--ankh-top',Math.max(8,Math.round(header.getBoundingClientRect().bottom+6))+'px');
}
function close(restore){
  if(!openKind)return;
  const coin=document.querySelector(`[data-ankh=${openKind}] .ankh-coin`);
  $(`#ankh-${openKind}`).hidden=true;coin.setAttribute('aria-expanded','false');
  openKind=null;if(restore)coin.focus();
}
function toggle(kind){
  if(openKind===kind){close(true);return;}
  close();openKind=kind;position();paint();
  const coin=document.querySelector(`[data-ankh=${kind}] .ankh-coin`),panel=$(`#ankh-${kind}`);
  panel.hidden=false;coin.setAttribute('aria-expanded','true');
  if(kind==='personal')poll(true);
}
async function poll(force=false){
  if(!space?.user||document.body.classList.contains('locked')||document.hidden&&!force)return;
  try{
    const next=await api('voice-desk'),now=JSON.stringify([next.wallet,next.inbox,next.outbox,next.own.map(v=>[v.id,v.state,v.listed])]);
    const changed=now!==stamp;stamp=now;desk=next;paintBadge();
    if(changed&&openKind&&idle())paint();
    if(changed&&announced)dispatchEvent(new Event('dreach:voice'));
    announced=true;
  }catch{/* the badge keeps its last value; the next poll retries */}
}
async function press(kind,e){
  const button=e.target.closest('[data-do]');if(!button||busy)return;
  const action=button.dataset.do,status=$(`#ankh-${kind} .ankh-status`),say=m=>{if(status)status.textContent=m;};
  if(action==='revise'){
    const open=button.dataset.project===currentProjectId()&&$('#voice-desk');
    close();
    if(open)open.scrollIntoView({behavior:'smooth',block:'center'});
    else dispatchEvent(new CustomEvent('dreach:go',{detail:{tab:'review',notice:'Choose this project in step 2, then pick a voice in step 2 of its campaign.'}}));
    return;
  }
  if(action==='pyramid'){close();document.querySelector('#connect-pyramid')?.click();return;}
  busy=true;say('');
  const panel=button.closest('.ankh-panel');panel.inert=true;
  try{
    const changed=await mailAction(button,desk?.outbox||[],book());
    if(changed){await poll(true);paint();}
  }catch(err){say(err.code===4001?'Wallet request cancelled.':err.message);}
  finally{busy=false;panel.inert=false;}
}
export function mountAnkhs(){
  const locked=!space?.user||document.body.classList.contains('locked');
  for(const [kind,{slot}] of Object.entries(kinds)){
    const root=$(slot),shown=!locked&&(kind==='personal'||space.isAdmin);
    if(!shown){if(root.firstChild){if(openKind===kind)close();root.replaceChildren();}root.hidden=true;continue;}
    root.hidden=false;if(!root.firstChild)build(kind);
    else if(openKind===kind&&idle())paint();
  }
  if(locked){clearInterval(timer);timer=0;desk=null;stamp='';announced=false;return;}
  if(!built){
    built=true;
    document.addEventListener('click',e=>{if(openKind&&!e.target.closest('.ankh')&&!e.target.closest('dialog'))close();});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&openKind&&!document.querySelector('dialog[open]'))close(true);});
    addEventListener('resize',()=>{if(openKind)position();});
    addEventListener('dreach:ankh',()=>poll(true));
    addEventListener('dreach:wallet',()=>{poll(true).then(()=>{if(idle())paint();});});
    // Deferred so the click that asked for the inbox is not read as a click outside it.
    addEventListener('dreach:open-inbox',()=>setTimeout(()=>{if(openKind!=='personal')toggle('personal');},0));
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll();});
  }
  if(!timer){timer=setInterval(poll,10000);poll(true);}
}
