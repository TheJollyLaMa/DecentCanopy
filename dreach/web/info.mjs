import {icon} from './icons.mjs';

const link=(href,text)=>`<a class="project-link" href="${href}" target="_blank" rel="noreferrer">${text} ↗</a>`;
const topics={
  'voice-clone':{kicker:'STEP 2',title:'Save your voice',body:`
    <a class="brand-tile" href="https://elevenlabs.io" target="_blank" rel="noreferrer" aria-label="ElevenLabs, opens in a new tab"><img src="./assets/elevenlabs-logo.svg" alt="ElevenLabs"></a>
    <ol class="info-steps">
      <li><b>1</b><span>${icon('wave')} <strong>Get a key.</strong> Make a free account at ${link('https://elevenlabs.io','elevenlabs.io')}, then copy an API key from your profile.</span></li>
      <li><b>2</b><span>${icon('book')} <strong>Keep it private.</strong> The key goes in <code>.env</code> as <code>ELEVENLABS_API_KEY</code> on the computer running Decent OutReach. It never enters the browser.</span></li>
      <li><b>3</b><span>${icon('check')} <strong>Switch on.</strong> Restart Decent OutReach. A green ✓ here means voice tools are on for everyone signed in on this computer, using that key’s credits. No code to paste.</span></li>
      <li><b>4</b><span>${icon('mic')} <strong>Save once.</strong> Your reading from step 1 becomes a voice saved to your wallet, ready for every future campaign.</span></li>
    </ol>`},
  'reading-return':{kicker:'STEP 1',title:'Your reading, back to you',body:`
    <ol class="info-steps">
      <li><b>${icon('mail')}</b><span><strong>Automatic.</strong> Record or upload a take in a brainstorm and a private copy waits for your inbox. It is sent with the recap.</span></li>
      <li><b>${icon('shield')}</b><span><strong>Only you.</strong> It goes to your sign-in email in its own message. Never the group recap, your contacts or the Supporter token.</span></li>
      <li><b>${icon('upload')}</b><span><strong>Reuse it.</strong> Next time, choose <strong>Upload a past reading</strong> in Prepare voice.</span></li>
      <li><b>${icon('reset')}</b><span><strong>Changed your mind?</strong> Discard the take, or press <strong>Remove private copy</strong> in card 5. This computer deletes it once sent, or after seven days.</span></li>
    </ol>`},
  'voice-choose':{kicker:'STEP 4',title:'Choose the reader & record',body:`
    <ol class="info-steps">
      <li><b>${icon('mic')}</b><span><strong>Your own voice.</strong> <strong>Use my voice</strong> is free and instant. No artist to wait for.</span></li>
      <li><b>${icon('wallet')}</b><span><strong>Why a wallet signature?</strong> It proves the wallet is yours so your saved voice and any payments stay with you. It is free: no payment, no gas, no transaction.</span></li>
      <li><b>${icon('market')}</b><span><strong>Someone else’s voice.</strong> They approve your exact message first. If they accept, you pay them 0.25 USDC per contact on Base.</span></li>
      <li><b>${icon('shield')}</b><span><strong>Rehearse the fee.</strong> Tick the fee box with your own voice to pay yourself 0.25 USDC per contact. It is a real Base transfer, so you can see it on BaseScan.</span></li>
      <li><b>${icon('play')}</b><span><strong>Record.</strong> Review <strong>Exact words to record</strong>, including each first name. Unsaved edits pause reader approval and recording until you save. ElevenLabs reads these words; to change them afterward, discard the recordings first.</span></li>
    </ol>`},
  'campaign-message':{kicker:'STEP 3',title:'Your campaign message',body:`
    <ol class="info-steps">
      <li><b>${icon('book')}</b><span><strong>Stitched, not invented.</strong> This computer combines your pinned campaign intent (top of card 4) with the project description and a line saying the voice is AI-generated. It prioritizes your intent and project description, adding a supporting idea when space allows. No AI service writes it.</span></li>
      <li><b>${icon('reset')}</b><span><strong>Try another version</strong> reshuffles the greeting, order, supporting idea and sign-off, so campaigns don’t all sound the same.</span></li>
      <li><b>${icon('edit')}</b><span><strong>Make it yours.</strong> Edit freely: 40 to 700 characters, keeping the AI-voice line. Unsaved edits are kept in this browser if the page reloads.</span></li>
      <li><b>${icon('check')}</b><span><strong>Save</strong>, then review the exact transcript in step 4 before approving recording. Editing pauses recording and email preparation/sending. Saving clears a prepared email and a changed message needs a fresh reader choice. Once recorded, the words lock until you discard the recordings.</span></li>
    </ol>`},
  'first-name':{kicker:'STEP 3',title:'Greet each contact by name',body:`
    <ol class="info-steps">
      <li><b>${icon('book')}</b><span><code>{first name}</code> becomes the first word of each contact’s name in your book. A trailing <code>.eth</code> is dropped, and anything that isn’t a plain name becomes “friend”.</span></li>
      <li><b>${icon('mic')}</b><span><strong>One recording per contact.</strong> Each emailed contact hears their own voicemail, so this uses more ElevenLabs characters.</span></li>
      <li><b>${icon('shield')}</b><span><strong>Stays private.</strong> A voicemail that greets someone by name joins the recap or session token only when that person is in the brainstorm.</span></li>
    </ol>`},
  'voice-improve':{kicker:'YOUR VOICE',title:'Sound more like you, campaign by campaign',body:`
    <ol class="info-steps">
      <li><b>${icon('wave')}</b><span><strong>A cleaner reading, not more of them.</strong> Each version is a fresh clone of one 1–2 minute reading. It never learns from your campaigns, emails or replies, so every gain comes from a better take.</span></li>
      <li><b>${icon('mic')}</b><span><strong>Quiet room, close mic.</strong> No fans, music or echo; soft furnishings help. Stay a handspan from the mic and raise your input gain until the meter is green. The note under your take should read <strong>Good level for cloning ✓</strong>. Leave noise filters off.</span></li>
      <li><b>${icon('book')}</b><span><strong>Read like you talk.</strong> Use the pace and energy of a voicemail to a friend, in one steady mood. Your clone copies your accent, pauses and breathing. Say names and phrases you actually use.</span></li>
      <li><b>${icon('play')}</b><span><strong>Compare, don’t replace.</strong> Save the take as a new version, then use <strong>Compare this version</strong>: every version reads the same line. Play it beside your own voice and listen separately for: sounds like me · natural pauses · digital buzz.</span></li>
      <li><b>${icon('check')}</b><span><strong>Keep the winner.</strong> Choose the closest version as the reader on your next campaign. Earlier campaigns keep their own. Change one thing per campaign, such as mic distance, room or relaxed delivery. By the third or fourth, you’ll know which changes help.</span></li>
      <li><b>${icon('layers')}</b><span><strong>Going further.</strong> ElevenLabs’ ${link('https://elevenlabs.io/docs/eleven-creative/voices/voice-cloning/professional-voice-cloning','Professional Voice Cloning')} trains on 30+ minutes of clean audio. Use <strong>Download my reading</strong> to keep your best takes. This studio doesn’t run that step yet.</span></li>
    </ol>`},
  'artist-inbox':{kicker:'ARTIST INBOX',title:'Voice requests',body:`
    <ol class="info-steps">
      <li><b>${icon('mail')}</b><span>When someone picks your listed voice, their exact message lands here first.</span></li>
      <li><b>${icon('check')}</b><span><strong>Approve</strong> to accept 0.25 USDC per contact. The campaign runs once they pay and the transfer is verified.</span></li>
      <li><b>${icon('edit')}</b><span><strong>Ask for changes</strong> with a short note, or <strong>Decline</strong> with none. They can revise and resend, pick another voice, or use their own.</span></li>
    </ol>`},
  'campaign-link':{kicker:'PROJECT LINK',title:'Project link',body:`
    <ol class="info-steps">
      <li><b>${icon('link')}</b><span>This is where every email and voicemail sends people. It was typed in the project form, or suggested from the project’s ENS <code>url</code> record.</span></li>
      <li><b>${icon('edit')}</b><span>Use the pencil to change it. Saving clears a prepared test email, so prepare it again. If you already chose a voice for this project, choose it again.</span></li>
    </ol>`},
  'supporter-token':{kicker:'SUPPORTER TOKEN',title:'Link a Supporter token',body:`
    <ol class="info-steps">
      <li><b>${icon('market')}</b><span>Already minted a Supporter token for this project, such as a brainstorm session token? Enter its number (for example <code>83</code>) or paste its DecentMarket or BaseScan link.</span></li>
      <li><b>${icon('mail')}</b><span>This project’s email section then carries a <strong>Supporter token</strong> button that opens that exact edition and its listing on DecentMarket, on Base.</span></li>
      <li><b>${icon('edit')}</b><span>Saving clears the prepared test email. Prepare it again in step 5; your recorded voicemail stays.</span></li>
    </ol>`},
  'campaign-intro':{kicker:'CAMPAIGN INTRODUCTION',title:'Introduce your campaign',body:`
    <ol class="info-steps">
      <li><b>${icon('mail')}</b><span>When one email carries several of your projects, it opens with your words for <em>your</em> contacts: why these projects, together, now. Each project section still introduces itself below.</span></li>
      <li><b>${icon('book')}</b><span>In a brainstorm this is yours alone. The session’s opening note speaks to every participant in the recap; your campaign introduction speaks to your own contact list.</span></li>
      <li><b>${icon('mic')}</b><span>When voicemails are attached, your introduction is also read in your own AI voice and attached first. Approve the exact words before recording.</span></li>
    </ol>`},
  'sender-file':{kicker:'SENDING',title:'Send from your own mailbox',body:`
    <ol class="info-steps">
      <li><b>${icon('mail')}</b><span><strong>A file on your computer.</strong> It names the mailbox your campaign is sent from. You choose it when you play, and it is used for that send only. This studio never saves it, and a reload forgets it.</span></li>
      <li><b>${icon('book')}</b><span><strong>Make it once.</strong> <button type="button" class="mini" data-sender-template>Download the template</button>, then fill in your email and an app password. Keep it somewhere private: anyone holding it can send as you.</span></li>
      <li><b>${icon('shield')}</b><span><strong>Gmail.</strong> Turn on ${link('https://support.google.com/accounts/answer/185839','2-Step Verification')}, then make an app password named <strong>DReach</strong> at ${link('https://myaccount.google.com/apppasswords','myaccount.google.com/apppasswords')}. Google shows it as four groups of four letters. It is not your usual password.</span></li>
      <li><b>${icon('link')}</b><span><strong>Another provider?</strong> Add <code>"host"</code> (its SMTP server) and <code>"port"</code> (465 or 587) to the file.</span></li>
      <li><b>${icon('reset')}</b><span><strong>Done sending? Remove it.</strong> After any send attempt, even a failed one, DReach links you back to the same Google page. Opening the link forgets the file in this tab; it does not revoke the password. Remove <strong>DReach</strong> at Google to stop that password working. Make a fresh one next time.</span></li>
      <li><b>${icon('check')}</b><span><strong>No file?</strong> The studio’s own mailbox sends it, and replies come to your sign-in email.</span></li>
      <li><b>${icon('arrow')}</b><span><strong>Or send them to me to forward.</strong> Tick it, and each contact’s finished email, voicemails attached, comes from the studio mailbox to your own sign-in inbox instead. Its subject names who it is for. Forward each one from your own account. No password or file needed. The studio records those contacts as sent, so they are not sent again.</span></li>
    </ol>`},
};
export function infoButton(topic,label){
  return `<button type="button" class="info" data-info="${topic}" aria-label="${label||topics[topic].title}">${icon('info')}</button>`;
}
export function openInfo(topic){
  const t=topics[topic],modal=document.getElementById('modal');
  if(!t||!modal)return;
  modal.querySelector('audio')?.pause();modal.classList.remove('about-modal');
  modal.querySelector('#modal-body').innerHTML=`<span class="eyebrow">${t.kicker}</span><h2 id="modal-title">${t.title}</h2><div class="info-modal">${t.body}</div>`;
  if(!modal.open)modal.showModal();
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-info]');
  if(b){e.preventDefault();openInfo(b.dataset.info);}
});
