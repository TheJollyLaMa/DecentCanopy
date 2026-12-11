import {api,esc} from './creator.mjs';
import {icon} from './icons.mjs';
import {infoButton} from './info.mjs';

// The sender file is read in this tab and lives only in this variable. It is never put in storage or the page,
// and a reload forgets it, so the next send asks for the file again.
let held=null;
// The mailbox used for the latest send attempt, including a refused send.
let spent=null,removed='';
// "Send them to me to forward": the studio mailbox sends each contact's email to this person's own inbox instead.
let forward=false;
// Each mounted sender bar, so removing the app password redraws every bar on screen.
const bars=new Map();
const FIELDS=['email','appPassword','password','host','port','user','name'];
// Google's own page for making and removing app passwords (support.google.com/accounts/answer/185833).
export const APP_PASSWORDS='https://myaccount.google.com/apppasswords';
const isGmail=file=>!file.host||String(file.host).trim().toLowerCase()==='smtp.gmail.com';
const google=(label,extra='')=>`<a class="sender-link" href="${APP_PASSWORDS}" target="_blank" rel="noreferrer"${extra}>${label} ↗</a>`;

export const senderEmail=()=>forward?null:held?.email;
export const forwarding=()=>forward;
/** Adds the loaded mailbox, if any, to a send request. */
export const withSender=data=>forward?{...data,forward:true}:held?{...data,sender:held.file}:data;
/** Who the mail will come from, for a confirmation. */
export const sendingAs=()=>!forward&&held?held.email:'the studio mailbox';
/** Sends with the loaded mailbox, if any. Any attempt with it, even a refused one, leaves a reminder to remove its app password. */
export async function sendWith(path,data){
  const used=forward?null:held;
  try{return await api(path,withSender(data));}
  finally{
    if(used){
      spent={email:used.email,gmail:isGmail(used.file)};
      // Leave the send controls alone while their handlers finish updating delivery state.
      for(const slot of bars.keys()){
        if(!slot.isConnected){bars.delete(slot);continue;}
        slot.querySelector('[data-sender-reminder]').innerHTML=senderReminder();
      }
    }
  }
}
/** After a send attempt from someone's own mailbox: where to remove its app password. Empty otherwise. */
export function senderReminder(){
  if(!spent)return removed?`<p class="sender-done off">${icon('check')}<span>${removed}</span></p>`:'';
  return `<p class="sender-done">${icon('shield')}<span><strong>Done sending from ${esc(spent.email)}?</strong> ${spent.gmail?
    `${google('Remove its app password at Google',' data-sender-revoke')} <small>Opening this link forgets the file here. Remove DReach at Google to revoke access.</small>`:
    `Remove its app password at your mail provider. <button type="button" class="mini" data-sender-revoke>Done</button>`}</span></p>`;
}

function download(){
  const blob=new Blob([JSON.stringify({email:'you@gmail.com',appPassword:'xxxx xxxx xxxx xxxx',name:'Your Name'},null,2)+'\n'],{type:'application/json'});
  const a=Object.assign(document.createElement('a'),{href:URL.createObjectURL(blob),download:'dreach-sender.json'});
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
document.addEventListener('click',e=>{
  if(e.target.closest('[data-sender-template]')){e.preventDefault();download();return;}
  // The link still opens Google in a new tab; the redraw waits a tick so the click finishes first.
  if(e.target.closest('[data-sender-revoke]')){
    removed=spent?.gmail===false?'Forgotten here.':'Forgotten here. In the Google tab, remove <strong>DReach</strong> so the file stops working.';
    held=null;spent=null;
    setTimeout(()=>{
      for(const n of document.querySelectorAll('.sender-done'))n.outerHTML=senderReminder();
      for(const [slot,redraw] of bars)if(slot.isConnected)redraw();else bars.delete(slot);
    });
  }
});

async function read(file){
  if(file.size>4096)throw Error('That file is too big to be a sender file.');
  let raw;
  try{raw=JSON.parse(await file.text());}catch{throw Error('That file isn’t valid JSON. Download the template and fill it in.');}
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('That file isn’t a sender file. Download the template and fill it in.');
  const sender=Object.fromEntries(FIELDS.filter(k=>k in raw).map(k=>[k,raw[k]]));
  const {from}=await api('sender-check',{sender});
  held={file:sender,email:from};removed='';
}

/** Shows who a campaign will be sent as and walks this person through loading their own sender file. `shared` is whether the studio has a mailbox of its own. */
export function mountSender(slot,{shared,onChange}={}){
  if(!slot)return;
  const steps=()=>`<ol class="sender-steps" aria-label="${shared?'Or send as yourself':'Send as yourself'}">
      <li>${google(`${icon('shield')}Make a Gmail app password named DReach`)}</li>
      <li><button type="button" data-sender-template>${icon('book')}Fill in the template</button></li>
      <li><button type="button" data-sender="pick">${icon('upload')}Load it here</button></li>
      <li><span>${icon('check')}Send, then remove it</span></li></ol>`;
  const draw=(note='')=>{
    const own=held&&!(shared&&forward),fwd=shared&&forward;
    slot.innerHTML=`<div class="sender-bar${own||fwd?' on':''}"><span class="sender-mark" aria-hidden="true">${icon(fwd?'arrow':'mail')}</span>
      <div class="sender-text"><strong>${fwd?'Sending each email to you to forward':own?`Sending as ${esc(held.email)}`:shared?'Sending from the studio mailbox':'Sending needs your own mailbox'}</strong>
        <small>${fwd?'Each contact’s finished email, voicemails attached, comes to your sign-in inbox from the studio mailbox. Forward it from your own account. No password needed.':own?'Read from your file in this tab only. Nothing is saved, and it is forgotten when you reload.':shared?'Replies come to your sign-in email. To send as yourself, follow the steps below.':'Four quick steps. Nothing is saved.'}</small></div>
      <div class="sender-actions">${own?'<button type="button" class="mini" data-sender="pick">'+icon('upload')+'Use another file</button><button type="button" class="mini" data-sender="forget">Forget</button>':''}${infoButton('sender-file')}</div>
      ${shared?`<label class="sender-forward"><input type="checkbox" data-sender="forward" ${forward?'checked':''}> Send each email to me to forward</label>`:''}
      ${own||fwd?'':steps()}
      <input type="file" accept=".json,application/json" hidden data-sender="file" aria-label="Sender file"></div>
      <div data-sender-reminder aria-live="polite">${senderReminder()}</div><p role="status" class="sender-status">${esc(note)}</p>`;
  };
  const redraw=()=>{draw();onChange?.(held);};
  for(const s of bars.keys())if(!s.isConnected)bars.delete(s);
  bars.set(slot,redraw);
  draw();
  slot.onclick=e=>{
    const t=e.target.closest('[data-sender]')?.dataset.sender;
    if(t==='pick')slot.querySelector('[data-sender=file]').click();
    if(t==='forget'){held=null;draw();onChange?.(held);}
  };
  slot.onchange=async e=>{
    const toggle=e.target.closest('[data-sender=forward]');
    if(toggle){
      forward=toggle.checked;
      for(const [s,redraw] of bars)if(s.isConnected)redraw();else bars.delete(s);
      return;
    }
    const input=e.target.closest('[data-sender=file]'),file=input?.files?.[0];
    if(!file)return;
    slot.querySelector('.sender-status').textContent='Checking your mailbox…';
    try{await read(file);draw();}
    catch(err){if(slot.isConnected)draw(err.message);return;}
    onChange?.(held);
  };
}
