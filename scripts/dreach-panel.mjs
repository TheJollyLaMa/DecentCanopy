import {holderStatus,canEnter} from '../dreach/web/holder-status.mjs';
import {ensNameOf} from './primary-ens.mjs';

const dialog=document.getElementById('canopy-dreach'),frame=document.getElementById('canopy-dreach-frame');
let address='',ens='',access=null,message='Connect your wallet in Canopy to check DReach access.',version=0,checked=0;
const current=()=>window.decentCanopyWallet?.address?.toLowerCase()||'';
const update=()=>{
  const open=canEnter(access);
  for(const button of document.querySelectorAll('[data-dreach]')){
    button.disabled=!open;
    button.title=open?'Open Decent OutReach':message;
  }
  document.getElementById('canopy-dreach-note').textContent=open?
    `${ens||address} · Connected in Canopy`:message;
};
function discard(){
  if(dialog.open)dialog.close();
  if(frame.hasAttribute('src'))frame.removeAttribute('src');
}
async function check(force=false){
  const next=current(),changed=next!==address;
  if(!changed&&!force&&Date.now()-checked<60000)return;
  const seq=++version;
  if(changed){discard();ens='';access=null;}
  address=next;checked=Date.now();
  message=address?'Checking Base Supporters…':'Connect your wallet in Canopy to check DReach access.';
  update();
  if(!address)return;
  if(changed)void ensNameOf(window,address).then(name=>{
    if(current()!==next)return;
    ens=name;update();window.dispatchEvent(new Event('dreach:identity'));
  });
  try{
    const result=await holderStatus(address);
    if(seq!==version||next!==current())return;
    access=result;message='A DReach access Supporter on Base is required.';
  }catch(error){
    if(seq!==version||next!==current())return;
    access=null;message=`${error.message} Recheck by returning to Canopy.`;
    console.warn('[DReach]',error.message);
  }
  if(!canEnter(access))discard();
  update();
}
window.CanopyDReach={
  get identity(){return {address,ens};},
  open(){
    if(address!==current()||!canEnter(access)){void check(true);return;}
    if(!frame.hasAttribute('src'))frame.src=frame.dataset.src;
    dialog.showModal();
  }
};
// Both creator and project toolbars are replaced when the details panel renders.
new MutationObserver(records=>{
  if(records.some(r=>Array.from(r.addedNodes).some(n=>n.nodeType===1&&(n.matches('[data-dreach]')||n.querySelector('[data-dreach]')))))update();
}).observe(document.getElementById('details-panel'),{childList:true,subtree:true});
window.addEventListener('decentcanopy:wallet-change',()=>void check());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void check();});
setInterval(()=>{if(!document.hidden&&current())void check();},60000);
void check(true);
