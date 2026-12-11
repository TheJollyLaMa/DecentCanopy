import {api,esc,space} from './creator.mjs';
import {icon} from './icons.mjs';
import {loadGoogle} from './google-client.mjs';
import {isHolder,playGmail} from './gmail-delivery.mjs';

let forwardOwner=null,gis,clientId='',loading,note='',playing=false;
const bars=new Map();
const user=()=>space?.user;
const mailbox=()=>isHolder(user())&&!user().googleVerified?'':user()?.email;
export const forwarding=()=>!isHolder(user())&&!!mailbox()&&!!space?.projectSend&&forwardOwner===user()?.id;
export const senderEmail=()=>!forwarding()&&gis&&clientId?mailbox():null;
// Legacy payment preflight never needs the browser's Gmail grant.
export const withSender=data=>data;
export const sendingAs=()=>forwarding()?'the studio mailbox (to you only)':mailbox()||'your Google mailbox';
export const senderReminder=()=>'';

const redraw=()=>{
  for(const [slot,draw] of bars)if(slot.isConnected)draw();else bars.delete(slot);
};
async function setup(){
  if(loading||gis)return;
  loading=true;note='';
  try{
    const config=await api('google-config');
    if(!config?.clientId)throw Error('Gmail sending is not configured for this studio.');
    clientId=config.clientId;gis=await loadGoogle();
  }catch(e){note=e.message;}
  finally{loading=false;redraw();}
}
export async function sendWith(path,data){
  if(playing)throw Error('A campaign is already being sent in this tab.');
  if(!mailbox())throw Error('Verify your workspace email before sending a campaign.');
  playing=true;
  try{
    if(forwarding())return await api(path,{...data,forward:true});
    if(!senderEmail())throw Error(note||'Google is not ready. Wait for authorization to load before sending.');
    return await playGmail({accounts:gis,clientId,user:user(),current:user,api},path,data);
  }finally{playing=false;}
}
export function mountSender(slot,{shared,onChange}={}){
  if(!slot)return;
  const draw=()=>{
    const fwd=shared&&forwarding();
    slot.innerHTML=`<div class="sender-bar"><span class="sender-mark" aria-hidden="true">${icon(fwd?'arrow':'mail')}</span>
      <div class="sender-text"><strong>${fwd?'Sending to you to forward':`Send from your Gmail${mailbox()?` · ${esc(mailbox())}`:''}`}</strong>
      <small>${fwd?'Each contact’s finished email and attachments go only to your workspace inbox from the studio mailbox. Forward them yourself.':
        !mailbox()?'Verify your workspace email before sending.':
        'Play opens Google to authorize your matching mailbox, separately from signing in. Your browser sends directly to Gmail and reports its message ID, not your Gmail password or send token. Gmail acceptance does not confirm inbox delivery.'}</small></div>
      ${shared&&!isHolder(user())?`<label class="sender-forward"><input type="checkbox" data-forward ${fwd?'checked':''}> Send each email to me to forward instead</label>`:''}</div>
      <p class="sender-status" role="status">${fwd?'':note?`${esc(note)} <button type="button" class="mini" data-retry>Check again</button>`:gis?'':'Loading Google authorization…'}</p>`;
    onChange?.();
  };
  for(const bar of bars.keys())if(!bar.isConnected)bars.delete(bar);
  bars.set(slot,draw);draw();
  slot.onchange=e=>{if(e.target.matches('[data-forward]')){forwardOwner=e.target.checked?user()?.id:null;redraw();}};
  slot.onclick=e=>{if(e.target.closest('[data-retry]'))void setup();};
  void setup();
}
