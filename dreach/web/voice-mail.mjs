import {api,esc,space} from './creator.mjs';
import {linkLabel,walletMark} from './links.mjs';
import {withSender} from './sender.mjs';

export const fee=units=>(units/1000000).toFixed(2)+' USDC';
const stateName={requested:'Waiting for the artist',approved:'Approved · ready to pay',paying:'Payment started · verify it',ready:'Ready to use',declined:'Declined',withdrawn:'Withdrawn',replaced:'Replaced'};
export function provider(){if(!globalThis.ethereum?.request)throw Error('Open a wallet-enabled browser to sign or pay. The email-only path needs no wallet.');return globalThis.ethereum;}
export async function account(){const [address]=await provider().request({method:'eth_requestAccounts'});if(!address)throw Error('No wallet was selected.');return address.toLowerCase();}
export async function signMessage(address,message){
  const hex='0x'+Array.from(new TextEncoder().encode(message),v=>v.toString(16).padStart(2,'0')).join('');
  return provider().request({method:'personal_sign',params:[hex,address]});
}
// The one wallet connection, opened from the header pyramid.
export async function unlock(){
  const address=await account(),{message}=await api('wallet-challenge',{wallet:address});
  const r=await api('wallet-verify',{signature:await signMessage(address,message)});
  if(space){space.connected=r.wallet;if(r.admin)space.adminActive=true;}
  dispatchEvent(new Event('dreach:wallet'));return r;
}
export async function disconnect(){await api('wallet-disconnect',{});if(space){space.connected=null;space.adminActive=false;}dispatchEvent(new Event('dreach:wallet'));}
// Sends one prepared transaction from the expected wallet on Base. Returns the hash, or null if the person declined.
export async function sendOnBase(from,tx){
  const eth=provider();
  if(await account()!==from.toLowerCase())throw Error('Select the admin wallet in your wallet app.');
  if(BigInt(await eth.request({method:'eth_chainId'}))!==8453n)await eth.request({method:'wallet_switchEthereumChain',params:[{chainId:'0x2105'}]});
  if(BigInt(await eth.request({method:'eth_chainId'}))!==8453n)throw Error('Switch your wallet to Base mainnet.');
  try{return await eth.request({method:'eth_sendTransaction',params:[tx]});}
  catch(err){if(err.code===4001)return null;throw Error('Wallet outcome unknown. Check its activity for a hash before sending again.');}
}
// Requests that wait on this person: artist decisions, payments to make, replies to read, transfers to verify.
export function waiting(desk){
  const inbox=desk.inbox.filter(r=>r.state==='requested'&&!r.stale),
    outbox=desk.outbox.filter(r=>!r.stale&&(r.state==='approved'||r.state==='declined'||r.state==='paying'&&!r.hash));
  return {inbox,outbox,count:inbox.length+outbox.length};
}
export function requestCard(r,artist,book){
  const verify=r.state==='paying'&&!artist,localHash=book.get('tx:'+r.id)||'',open=artist&&r.state==='requested';
  return `<article class="voice-order" data-request="${esc(r.id)}"><strong>${esc(r.name)}</strong> · ${esc(r.label)}
    <p>${esc(r.stale?'Campaign changed · do not pay':stateName[r.state])} · ${r.count} email contact${r.count===1?'':'s'} · ${fee(r.units)}</p>
    ${r.state==='declined'&&r.reason?`<blockquote class="artist-note">${artist?'Your note':'Artist’s note'}: ${esc(r.reason)}</blockquote>`:''}
    <details${open?' open':''}><summary>Exact message &amp; terms</summary>
    <blockquote>${esc(r.script)}</blockquote>${r.personal?'<small>{first name} becomes each contact’s first name, so every contact gets their own recording.</small>':''}<p><strong>${esc(r.subject)}</strong></p>${r.link?`<p><a href="${esc(r.link)}" target="_blank" rel="noreferrer">${esc(linkLabel(r.link))} ↗</a></p>`:''}${r.supporter?`<p><a href="${esc(r.supporter)}" target="_blank" rel="noreferrer">Project Supporter token ↗</a></p>`:''}
    <small>Creator: ${walletMark(r.payer)}<br>Artist: ${walletMark(r.artist)} · Direct on Base, no escrow.</small></details>
    ${!r.stale&&open?`<div class="chips">${r.recap&&r.artist!==r.payer?`<label><input type="checkbox" data-recap> Also allow this clip in the ${r.recap.seats}-participant private recap and local token rehearsal (not a combined list).</label>`:''}
    <button type="button" class="btn finalize" data-do="approve">Approve &amp; accept ${fee(r.units)}</button><button type="button" class="mini" data-do="changes">Ask for changes</button><button type="button" class="mini" data-do="decline">Decline</button></div>
    <div class="reason-box" hidden><label class="field">What should change?<textarea maxlength="280" data-reason placeholder="A short note for the campaign owner"></textarea></label><button type="button" class="btn" data-do="send-changes">Send note</button></div>`:''}
    ${!r.stale&&!artist&&r.state==='approved'?`<button type="button" class="btn finalize" data-do="pay" ${!space.projectSend||!space.voiceEnabled?'disabled':''}>Pay ${fee(r.units)} on Base</button><small>${!space.projectSend?'Payment paused: configure project SMTP first. ':!space.voiceEnabled?'Payment paused: voice cloning is off on this computer. ':''}Network gas is extra.${r.artist===r.payer?' This is a real self-transfer; your net USDC stays the same.':''}</small>`:''}
    ${!artist&&r.state==='declined'?`<button type="button" class="btn" data-do="revise" data-project="${esc(r.project)}">${r.reason?'Revise &amp; resend':'Pick another voice or use mine'}</button>`:''}
    ${verify?`<label class="field">Transaction hash<input data-hash autocomplete="off" value="${esc(r.submitted||localHash)}" placeholder="0x…"></label><button type="button" class="mini" data-do="verify">Verify transfer · no new payment</button>`:''}
    ${r.hash?`<p><a href="https://basescan.org/tx/${esc(r.hash)}" target="_blank" rel="noreferrer">Verified transfer on BaseScan ↗</a></p>`:''}</article>`;
}
// Runs one mailbox button. Returns true when the request changed on the server.
export async function mailAction(button,outbox,book){
  const action=button.dataset.do,article=button.closest('[data-request]'),id=article?.dataset.request;
  if(action==='changes'){const box=article.querySelector('.reason-box');box.hidden=!box.hidden;if(!box.hidden)box.querySelector('textarea').focus();return false;}
  if(action==='approve')await api('voice-decide',{id,approve:true,allowRecap:article.querySelector('[data-recap]')?.checked===true});
  else if(action==='decline')await api('voice-decide',{id,approve:false});
  else if(action==='send-changes'){
    const reason=article.querySelector('[data-reason]').value.trim();
    if(!reason)throw Error('Write a short note, or choose Decline.');
    await api('voice-decide',{id,approve:false,reason});
  }else if(action==='pay'){
    const payer=outbox.find(r=>r.id===id).payer,eth=provider();
    if(await account()!==payer)throw Error('Select the verified payer account in your wallet.');
    if(BigInt(await eth.request({method:'eth_chainId'}))!==8453n)await eth.request({method:'wallet_switchEthereumChain',params:[{chainId:'0x2105'}]});
    if(BigInt(await eth.request({method:'eth_chainId'}))!==8453n||await account()!==payer)throw Error('Select the payer wallet on Base mainnet.');
    const intent=await api('voice-payment',withSender({id}));let hash;
    try{hash=await eth.request({method:'eth_sendTransaction',params:[intent]});}
    catch(err){if(err.code===4001)await api('voice-payment-rejected',{id});else throw Error('Wallet outcome unknown. Check its activity for a hash; do not pay again.');throw err;}
    book.put('tx:'+id,hash);await api('voice-submitted',{id,hash});
  }else if(action==='verify')await api('voice-receipt',{id,hash:article.querySelector('[data-hash]').value.trim()});
  else return false;
  return true;
}
