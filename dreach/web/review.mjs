import {api,esc,space,sync,catalogProjects,projectForm,projectDetails,mountProjectForm,mountCampaignDetails,mountCampaignIntro,contactActions,contactFace} from './creator.mjs';
import {mountRolodex} from './rolodex.mjs';
import {icon,pyramidMark} from './icons.mjs';
import {leaveSettings,isRecording} from './settings.mjs';
import {draftBook,loadMedia,saveMedia} from './drafts.mjs';
import {ensOK} from './contact-data.mjs';
import {walletMark,supporterScanURL,supporterBuyURL} from './links.mjs';
import {sendOnBase} from './voice-mail.mjs';
import {forwarding,mountSender,senderEmail,senderReminder,sendingAs,sendWith} from './sender.mjs';
import {RECIPIENT_MAX} from './campaign-message.mjs';
import {mountAudienceLabels} from './label-audience.mjs';

const btn=(id,label,glyph,primary=false)=>`<button id="${id}" class="btn${primary?' finalize':''}">${icon(glyph)}${label}</button>`;
const info=(title,body)=>`<details class="campaign-info"><summary>${icon('info')} ${title}</summary><p>${body}</p></details>`;
const panel=(step,glyph,title,body)=>`<section class="panel campaign-step"><span class="eyebrow">${icon(glyph)} STEP ${step}</span><h2>${title}</h2>${body}<p class="step-error" role="alert"></p></section>`;
let stormArrived=false;
export function reviewView(){
  const enter=!stormArrived;stormArrived=true;
  return `<div class="pagehead brainstorm"><div class="brainstorm-mast${enter?' storm-arrival':''}">
    <div class="pyramid-mark" aria-hidden="true"><span>🜑</span><span>⚸</span>${pyramidMark}<span>☿</span><span>🜡</span><span>🔊</span></div>
    <h1>Decent Outreach Brainstorm</h1>
    <div class="storm-mark" aria-hidden="true"><span class="cloud"><i>🌩️</i></span><span class="cloud"><i>⛈️</i></span><span class="cloud"><i>🌩️</i></span><span class="twister"><i>🌪️</i></span><span class="storm-brain"><i>🧠</i></span><span class="twister"><i>🌪️</i></span></div></div>
    <p>Session → Project → Campaign contacts → Individual campaign → Session recap &amp; token</p></div>
    <div id="review-desk" class="review-desk creator-panel"><p role="status">Opening campaign…</p></div>`;
}
async function screenshot(file){
  if(!file)return null;
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>8*1024*1024)throw Error('Choose a PNG, JPEG or WebP under 8 MB.');
  const b=await createImageBitmap(file),c=document.createElement('canvas');
  try{const scale=Math.min(1,1080/Math.max(b.width,b.height));c.width=Math.max(1,Math.round(b.width*scale));c.height=Math.max(1,Math.round(b.height*scale));
    const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(b,0,0,c.width,c.height);
    const data=c.toDataURL('image/jpeg',.78).split(',')[1];if(data.length>720000)throw Error('Crop the screenshot before sharing.');return data;
  }finally{b.close();}
}
let sequence=0,timer;
const hostPreview=s=>s.session?.state==='draft'&&s.admin?api('review/admin/preview',{id:s.session.id}):null;
export async function mountReview(message='',snapshot){
  const root=document.querySelector('#review-desk');if(!root)return;
  const epoch=++sequence,active=()=>root.isConnected&&sequence===epoch;
  clearTimeout(timer);
  const el=id=>root.querySelector('#'+id);
  let dirty=false,busy=false,editingNote=false;
  const pendingNote=()=>{const n=el('review-note');return n&&n.value!==n.defaultValue?n.value:null;};
  const available=()=>!document.hidden&&!busy&&!document.querySelector('dialog[open]')&&!isRecording();
  try{
    const s=snapshot?.state??await api('review'),session=s.session,id=session?.id,open=session?.state==='draft',host=s.admin;
    const [e]=await Promise.all([snapshot?snapshot.preview:hostPreview(s),open?sync():null]);
    if(!active())return;
    const me=space.user.email,included=s.recipients.includes(me);
    const stamp=s=>JSON.stringify([s.session,s.available,s.admin,s.privateReadings,s.working,s.startOpen,s.startPass]);
    let seen=stamp(s);
    const poll=async()=>{
      if(!active())return;
      if(available()){
        try{const next=await api('review');if(active()&&available()&&stamp(next)!==seen){
          const preview=await hostPreview(next);
          if(active()&&available()){
            if(open&&included&&next.admin===host&&next.session?.id===id&&next.session.state==='draft'&&JSON.stringify(next.recipients)===JSON.stringify(s.recipients)){
              privateCopies(next.privateReadings||[]);
              if(!editingNote&&pendingNote()===null&&next.session.note!==session.note){
                session.note=next.session.note;noteView(session.note??preview?.note??'',!!session.note);
              }
              if(JSON.stringify(working)!==JSON.stringify(next.working)){
                const wanted=pick.value;await sync();if(!active())return;
                adopt(next);choices(working.includes(wanted)?wanted:working[0]);aarChoice(aarDirty);
              }else if(JSON.stringify(owns)!==JSON.stringify(next.owns)){
                const keep=aarDirty&&own?.project===next.own?.project;
                adopt(next);aarChoice(keep);sharedList();
                if(keep)el('aar-status').textContent='Your saved audience changed in another tab. Review this selection before saving.';
              }
              showFinish(preview);seen=stamp(next);
            }else if(!dirty||next.session?.state!==session?.state||next.session?.id!==id){
              await mountReview('',{state:next,preview});return;
            }
          }
        }}
        catch(err){if(active())el('campaign-status').textContent=err.message;}
      }
      if(active())timer=setTimeout(poll,6000);
    };
    timer=setTimeout(poll,6000);
    const book=draftBook(space.user.id,id),sameSession=root.dataset.session===id;
    const noteDraft=(sameSession?pendingNote():null)??book.get('note'),previousProject=sameSession?root.dataset.project:null;
    root.dataset.session=id||'';
    root.oninput=ev=>{if(ev.target.id==='review-note'){book.put('note',ev.target.value);el('draft-status').textContent='Opening note autosaved privately. Save note to pin it.';}
      else if(!ev.target.closest('dialog'))dirty=true;};
    root.innerHTML=`<p role="status" id="campaign-status">${esc(message)}</p><small role="status" id="draft-status"></small><div id="session-step"></div><div id="project-step"></div><div id="contacts-step"></div><div id="individual-step"></div><div id="finish-step"></div><div id="private-copies"></div>
      ${s.history?.length?`<details class="panel"><summary>Past brainstorms</summary>${s.history.map(h=>`<p>${esc(h.started.slice(0,16).replace('T',' '))} UTC · <a download data-api-href="/api/review/eml?id=${h.id}&amp;revision=${h.revision}">Recap email</a> · ${h.no_token?'Recap only':`<a download data-api-href="/api/review/archive?id=${h.id}&amp;revision=${h.revision}">Token record</a>`}</p>`).join('')}</details>`:''}`;
    function actionError(button,error){
      const message=button.closest('.campaign-step')?.querySelector('.step-error')||el('campaign-status');
      message.textContent=error?.message||'';
      if(error)message.scrollIntoView({block:'nearest'});
    }
    function on(id,fn){
      const b=el(id);if(!b)return;
      b.onclick=async()=>{if(busy)return;busy=true;b.disabled=true;actionError(b);
        try{await fn();}catch(err){if(active())actionError(b,err);}
        finally{busy=false;if(b.isConnected)b.disabled=false;}};
    }
    function privateCopies(rows){
      const box=el('private-copies');
      box.innerHTML=rows.length?`<section class="panel"><h3>Your private reading</h3>${rows.map(r=>`<div class="voice-order"><strong>${r.session===id?'This brainstorm':'Earlier brainstorm'} · ${esc(r.state)}</strong>
        ${r.available?`<p>Only for ${esc(space.user.email)}. Never included in the shared recap or token.</p><a class="btn" data-api-href="/api/private-reading?id=${r.session}" download>Download my private email</a>
        ${r.state==='queued'&&space.projectSend?`<button class="mini" id="return-${r.session}">Email only my reading now</button>`:''}
        ${r.state!=='reserved'?`<button class="mini" id="forget-${r.session}">Remove private copy</button>`:''}`:''}</div>`).join('')}</section>`:'';
      for(const r of rows){
        on(`return-${r.session}`,async()=>{await api('private-reading-send',{id:r.session});await mountReview('Your private email was accepted by SMTP.');});
        on(`forget-${r.session}`,async()=>{await api('private-reading-remove',{id:r.session});await mountReview('Private server copy removed.');});
      }
    }
    privateCopies(s.privateReadings||[]);
    if(!open){
      const blocked=['reserved','uncertain'].includes(session?.state);
      el('session-step').innerHTML=panel('01','play','Start a session.',blocked?`<p>The last recap send is unresolved. Check your inbox for “Decent OutReach · Brainstorm recap”.</p>${host?`${btn('resolve-sent','It arrived','check')} ${btn('resolve-retry','It did not arrive','close')}`:''}`:!s.canStart?'<p>A reserved participant starts the session. This page updates when it opens.</p>':!s.startOpen?`<div class="keys-note"><span class="key-medal" aria-hidden="true">☥ #${esc(s.startKey)}</span>
        <p>Supporter #${esc(s.startKey)} starts brainstorm sessions. You can still join one when its host lets you in; this page updates when it opens.</p>
        <p class="gate-links"><a class="gate-link" href="${esc(supporterBuyURL(s.startKey))}" target="_blank" rel="noreferrer">Supporter #${esc(s.startKey)} on DecentMarket ↗</a></p></div>`:`
        <p>Today’s room: <strong>you</strong>. Add someone only if they’re joining this brainstorm.</p>
        <div class="chips">${s.available.filter(v=>v!==me).map(v=>`<label class="chip"><input type="checkbox" name="guest" value="${esc(v)}">${esc(v)}</label>`).join('')}</div>
        ${s.startPass?`<p class="pass-hint"><span aria-hidden="true">☥</span> Starting uses your one-time start pass. After that, Supporter #${esc(s.startKey)} starts sessions.</p>`:''}
        ${btn('start-session','Start session','play',true)}
        ${info('When should I start?','Start before creating DecentCanopy to count today’s work. Already made it? Bring the saved project in step 2.')}`);
      on('resolve-sent',async()=>{await api('review/admin/resolve',{id,delivered:true});await mountReview('Recap marked delivered.');});
      on('resolve-retry',async()=>{await api('review/admin/resolve',{id,delivered:false});await mountReview('Session reopened. You can send the recap again.');});
      on('start-session',async()=>{const recipients=[me,...[...root.querySelectorAll('[name=guest]:checked')].map(n=>n.value)];
        await api('review/start',{recipients});await mountReview('Session started.');});
      return;
    }
    el('session-step').innerHTML=panel('01','activity','Session open.',`<p>${s.recipients.map(esc).join(' · ')}</p><div id="note-area"></div>${host?btn('discard','Discard session','close'):''}`);
    function noteView(value,pinned){
      if(pinned){
        el('note-area').innerHTML=`<div class="note-heading"><h3>Opening note</h3>${host?`<button id="edit-note" class="iconbtn" aria-label="Edit note" title="Edit note">${icon('edit')}</button>`:''}</div><p class="note-pin">${esc(value)}</p>`;
        on('edit-note',()=>{editingNote=true;noteView(value,false);el('review-note').focus();});
      }else if(host){
        el('note-area').innerHTML=`<label class="field">Opening note<textarea id="review-note" maxlength="600">${esc(value)}</textarea></label>${btn('save-note','Save note','book',true)}`;
        on('save-note',async()=>{
          const n=el('review-note'),note=n.value;n.readOnly=true;
          try{await api('review/admin/note',{id,note});}finally{n.readOnly=false;}
          if(!active())return;book.put('note',null);el('draft-status').textContent='';editingNote=false;session.note=note.trim();noteView(session.note,true);
          await refreshFinish();if(active())el('campaign-status').textContent='Opening note pinned.';
        });
      }
    }
    noteView(session.note??e?.note??'',!!session.note&&noteDraft===null);
    if(host&&noteDraft!==null){el('review-note').value=noteDraft;editingNote=true;el('draft-status').textContent='Private opening note restored. Save note to pin it.';}
    let previewRequest=0;
    async function refreshFinish(){
      if(!host)return;
      const request=++previewRequest,next=await hostPreview(s);
      if(active()&&included&&request===previewRequest)showFinish(next);
    }
    addEventListener('dreach:wallet',()=>{if(active())refreshFinish().catch(()=>{});},{once:true});
    on('discard',async()=>{if(confirm('Discard this rehearsal? Your projects stay saved.')){await api('review/admin/discard',{id});await mountReview('Session discarded.');}});
    if(!included){el('project-step').innerHTML='<p>You are not on this session’s roster.</p>';return;}
    let owns=s.owns||[],working=s.working||[],own=owns[0]||null,aarDirty=false;
    const ownOf=pid=>owns.find(o=>o.project===pid)||null,adopt=st=>{owns=st.owns||[];working=st.working||[];own=owns[0]||null;};
    el('project-step').innerHTML=panel('02','layers','Bring your projects.',`<p>Choose all the projects you want to work on. This saves a private selection; one Share in card 4 adds every project you brought to the recap and token.</p>
      ${projectForm(false)}<div id="project-choice"><fieldset><legend>Saved projects</legend><div id="available-projects"></div>${btn('bring-projects','Add selected projects','layers')}</fieldset>
      <label class="field">Currently preparing<select id="pick-project"></select></label><small id="other-shared"></small></div>
      <div id="selected-details"></div>`);
    el('contacts-step').innerHTML=panel('03','book','Choose campaign contacts.',`
      ${contactActions()}<div id="campaign-contacts"></div>`);
    el('individual-step').innerHTML=panel('04','mail','Build your individual campaign.',`<p class="hint" id="contacts-hint" hidden></p><div id="campaign-roadmap"></div>
      <ol class="roadmap roadmap-tail"><li class="road-step" id="play-step" hidden><span class="road-dot" aria-hidden="true"><b>6</b>${icon('check')}</span>
        <div class="road-body"><h3>${icon('play')} Play your campaign</h3><div id="play-fields"></div></div></li>
        <li class="road-step" id="share-step"><span class="road-dot" aria-hidden="true"><b id="share-number">6</b>${icon('check')}</span>
        <div class="road-body"><h3>${icon('layers')} Share with the brainstorm</h3><div id="share-fields"></div></div></li></ol>`);
    el('finish-step').innerHTML=panel('05','market','After-action recap &amp; session token.',`<p>One recap brings together every participant’s projects, each multi-project campaign intent and the recordings, and, if you choose, this brainstorm’s Supporter token on Base.</p>
      <div id="aar-choice"></div><div id="host-recap"></div>`);
    const pick=el('pick-project'),sections=new Map();
    const project=()=>space.projects.find(p=>p.id===pick.value),selectionKey=`brainstorm-project:${space.user.id}:${id}`;
    let chosen=new Set();
    const selectedContacts=()=>[...chosen];
    const sameIds=(a,b)=>a.length===b.length&&a.every(id=>b.includes(id));
    const emailable=ids=>ids.filter(id=>space.contacts.some(c=>c.id===id&&c.email));
    // Two or more projects in this session share one contact list and play as one email per contact.
    const runs=()=>working.map(pid=>space.projects.find(v=>v.id===pid)).filter(Boolean);
    const played=()=>(space.bundles||[]).find(b=>b.session===id);
    const walletChanged=()=>{if(active())playStep();else removeEventListener('dreach:wallet',walletChanged);};
    addEventListener('dreach:wallet',walletChanged);
    function contacts(){
      const p=project(),box=el('campaign-contacts'),group=runs().length>=2?runs():p?[p]:[],multi=group.length>=2;
      if(!group.length){chosen=new Set();box.innerHTML='<p>Choose or create a project in step 2 first.</p>';return;}
      const key=multi?'contacts:campaign':'contacts:'+p.id,saved=multi?[...new Set(group.flatMap(v=>v.audience))]:p.audience;
      const locked=group.some(v=>v.sends.length>0||v.archived),local=book.get(key),selected=!locked&&local?local.ids:saved;
      const differ=multi&&group.some(v=>!sameIds(emailable(v.audience),emailable(group[0].audience)));
      const list=space.contacts.filter(c=>c.email);
      chosen=new Set(list.filter(c=>selected.includes(c.id)).map(c=>c.id));
      const lockNote=multi&&played()?.sends.length?'Played as one campaign. These contacts are its delivery record.':multi?'A project here has a delivery or session record. Remove it from this session or start a new run to change contacts.':'This run is a delivery or session record. Start a new run to change its audience.';
      box.innerHTML=`<h3>${multi?`Campaign contacts · ${group.map(v=>esc(v.name)).join(' + ')}`:`${esc(p.name)} · email recipients`}</h3>
        ${multi?`<p>One list for all your projects. Each contact gets one email with a section for every project.</p>${differ&&!locked?'<p class="hint">Your projects had different contacts; all of them are shown. Save to use one list.</p>':''}`:''}
        ${locked?'':`<p>Tick contacts who agreed to hear from you, up to ${RECIPIENT_MAX} per Play.</p><div data-labels></div>`}<div id="contact-picker"></div>${locked?`<small>${lockNote}</small>`:`<div class="step-footer">${btn('save-contacts','Save campaign contacts','book',true)}</div>`}<p role="status" id="contacts-status"></p>`;
      const renderPicker=items=>{
        const picker=document.createElement('div');el('contact-picker').replaceChildren(picker);
        mountRolodex(picker,{items,label:'Choose campaign contacts',empty:'No matching email contacts. Use Add contact above.',
        card:c=>`<label class="rolo-face pick${chosen.has(c.id)?' on':''}"><input type="checkbox" value="${c.id}" ${chosen.has(c.id)?'checked':''} ${locked?'disabled':''}>${contactFace(c)}</label>`});
      };
      renderPicker(list);
      const saveLocal=()=>{
        book.put(key,{ids:selectedContacts(),expected:local?.expected??saved});el('contacts-status').textContent=`${chosen.size} of ${RECIPIENT_MAX} selected, autosaved privately. Save campaign contacts to apply it.`;contactsHint();
      };
      if(!locked)mountAudienceLabels(box.querySelector('[data-labels]'),list,(items,auto)=>{
        chosen=new Set(auto?items.map(c=>c.id):[]);renderPicker(items);saveLocal();
      });
      if(!locked&&local)el('contacts-status').textContent='Private selection restored. Save campaign contacts to apply it.';
      box.onchange=e=>{
        const n=e.target;if(n.type!=='checkbox')return;
        if(n.checked&&chosen.size>=RECIPIENT_MAX){n.checked=false;el('contacts-status').textContent=`One Play emails up to ${RECIPIENT_MAX} contacts. Untick one to choose another.`;return;}
        if(n.checked)chosen.add(n.value);else chosen.delete(n.value);
        n.closest('.rolo-face').classList.toggle('on',n.checked);
        saveLocal();
      };
      on('save-contacts',async()=>{
        const ids=selectedContacts();
        if(multi)await api('review/campaign-contacts',{id,contacts:ids,expected:Object.fromEntries(group.map(v=>[v.id,v.audience]))});
        else await api('project-audience',{id:p.id,contacts:ids,expected:p.audience});
        await sync();
        if(!active())return;book.put(key,null);adopt(await api('review'));
        contacts();mountRoadmap();playStep();aarChoice(aarDirty);await refreshFinish();el('contacts-status').textContent=`${ids.length} campaign contact${ids.length===1?'':'s'} saved${multi?` for all ${group.length} projects`:''}.`;
      });
      contactsHint();
    }
    const contactsSaved=()=>{const rs=runs(),group=rs.length>=2?rs:project()?[project()]:[];
      return !!group.length&&group.every(v=>sameIds(selectedContacts(),emailable(v.audience)));};
    function contactsHint(){
      const h=el('contacts-hint');if(!h)return;
      h.hidden=!project()||contactsSaved();
      h.innerHTML=h.hidden?'':`${icon('book')} Save your campaign contacts in step 3 first. Your test email goes to them.`;
    }
    function requireContactsSaved(){
      if(!contactsSaved())throw Error('Save your campaign contacts in step 3 first.');
    }
    function mountRoadmap(){
      const p=project(),box=el('campaign-roadmap');leaveSettings();
      if(!p){box.innerHTML=`<p class="hint">${icon('layers')} Choose a project in step 2 to begin.</p>`;return;}
      box.innerHTML='<div id="creator-reel" class="creator-panel" data-fixed></div>';
      const reel=el('creator-reel');reel.dataset.session=id;
      if(runs().length>=2)reel.dataset.bundle='session';
      mountCampaignDetails(p.id,reelChanged);
    }
    function reelChanged(){
      if(!active())return;
      shareForm();contactsHint();playStep();updateFinish();
      api('review').then(n=>{if(active())privateCopies(n.privateReadings||[]);}).catch(err=>{if(active())el('campaign-status').textContent=err.message;});
    }
    const recorded=p=>p.takes.length>0&&p.takes.every(t=>t.ready);
    const runState=p=>p.sends.length?'Already emailed on its own · remove it from this session':!p.pitch.saved?'Save its message (step 3)':!p.mint?'Prepare its test email (step 5)':'';
    let playPreview;
    function playStep(){
      const li=el('play-step'),box=el('play-fields');if(!li||!box)return;
      const rs=runs(),multi=rs.length>=2;
      li.hidden=!multi;el('share-number').textContent=multi?'7':'6';
      if(!multi){box.replaceChildren();return;}
      const b=played(),sent=new Map((b?.sends||[]).map(x=>[x.contact,x.state])),started=!!b?.sends.length;
      const same=rs.every(v=>sameIds(emailable(v.audience),emailable(rs[0].audience)));
      const list=same?space.contacts.filter(c=>c.email&&rs[0].audience.includes(c.id)):[],fresh=list.filter(c=>!sent.has(c.id));
      const blockers=rs.map(v=>[v,runState(v)]).filter(([,r])=>r),voice=rs.every(recorded);
      const nameValue=started?b.name:book.get('play-name')??el('play-name')?.value??'Project news';
      const intro=space.sessionIntro,withVoice=voice&&book.get('play-voice')!==false;
      const introGap=!intro?.note?'Write and save your campaign introduction above.':withVoice&&intro.voice&&!intro.ready?'Record your campaign intro in your voice above, or untick the voicemails.':'';
      // Licensed voicemails play only while the server holds this workspace's wallet signature; a studio restart forgets it.
      const walletGap=withVoice&&rs.some(v=>v.license)&&!space.connected;
      li.classList.toggle('done',started&&!fresh.length);
      box.innerHTML=`<p>One email to each contact, with a section for every project you brought.</p>
        <ol class="bundle-projects">${rs.map(v=>`<li><button type="button" class="mini" data-pick="${esc(v.id)}">${esc(v.name)} · ${started?'View':'Prepare'}</button> <span class="state${runState(v)&&!started?'':' ok'}">${esc(started?'Played in this campaign':runState(v)||(recorded(v)?'Ready · voicemail recorded':'Ready · no voicemail yet'))}</span></li>`).join('')}</ol>
        ${!same?'<p class="hint">Your projects have different contacts. Save one list for all of them in step 3.</p>':
          list.length?list.map(c=>`<div class="recipient">${esc(c.name)} · ${esc(c.email)} <span class="state">${esc(sent.get(c.id)||'ready')}</span></div>`).join(''):'<p class="hint">No campaign contacts with an email yet. Choose them in step 3.</p>'}
        <label class="field">Campaign title<input id="play-name" maxlength="80" value="${esc(nameValue)}" ${started?'readonly':''}></label>
        <div id="play-intro"></div>
        ${voice?`<label class="solo"><input id="play-voice" type="checkbox" ${book.get('play-voice')===false?'':'checked'} ${started?'disabled':''}> Attach each project’s voicemail</label>`:'<small>Record every project’s voicemail in step 4 to attach audio.</small>'}
        ${same&&list.length?`<details class="play-preview" open><summary>Preview the email</summary><iframe class="te-preview" title="Campaign email preview"></iframe></details>`:''}
        ${blockers.length?`<p class="hint">Before playing: ${blockers.map(([v,r])=>`${esc(v.name)}: ${esc(r)}`).join(' · ')}.</p>`:
          !same||!list.length?'':!fresh.length?`<p>Played. Sent or unresolved deliveries are not retried.</p>${senderReminder()}`:introGap?`<p class="hint">Before playing: ${esc(introGap)}</p>`:
          walletGap?`<p class="hint">${icon('wallet')} Before playing: connect your wallet at the pyramid, top right, to attach your recorded voicemails. The studio forgets that connection whenever it restarts. <button type="button" class="mini" data-do="pyramid">Open the pyramid</button></p>`:
          `<p>Use only contacts who agreed to this test.</p><div id="play-sender"></div>${btn('play-campaign',`Play campaign · ${fresh.length} email${fresh.length===1?'':'s'}`,'play',true)}`}
        <p role="status" id="play-status"></p>`;
      // The campaign intent also opens this person's projects in the recap, so card 5 previews the new edition.
      mountCampaignIntro(el('play-intro'),{scope:'session',id,projects:rs,state:intro,refresh:async()=>{await sync();if(active()){playStep();await refreshFinish();}}});
      const frame=box.querySelector('iframe'),nameInput=el('play-name'),voiceBox=el('play-voice');
      const playButton=el('play-campaign');
      if(playButton){
        const ready=()=>space.projectSend||senderEmail();
        playButton.disabled=!ready();
        mountSender(el('play-sender'),{shared:space.projectSend,onChange:()=>{playButton.disabled=!ready();}});
      }
      const preview=()=>{if(frame)frame.dataset.apiSrc=`/api/review/campaign-letter?id=${encodeURIComponent(id)}&voice=${voiceBox?.checked?1:0}&name=${encodeURIComponent(nameInput.value.trim()||'Project news')}`;};
      preview();
      nameInput.oninput=()=>{book.put('play-name',nameInput.value);clearTimeout(playPreview);playPreview=setTimeout(preview,600);};
      if(voiceBox)voiceBox.onchange=()=>{book.put('play-voice',voiceBox.checked);playStep();};
      box.onclick=ev=>{if(ev.target.closest('[data-do=pyramid]')){document.querySelector('#connect-pyramid')?.click();return;}
        const t=ev.target.closest('[data-pick]');if(!t)return;
        if(t.dataset.pick!==pick.value){pick.value=t.dataset.pick;identity.close();select();}
        el('campaign-roadmap').scrollIntoView({block:'start'});};
      on('play-campaign',async()=>{
        requireContactsSaved();
        const name=nameInput.value.trim()||'Project news',recipients=list.map(c=>c.email);
        const many=`${fresh.length} contact${fresh.length===1?'':'s'}`;
        if(!confirm(`Play “${name}”?\n\nOne email with all ${rs.length} projects (${rs.map(v=>v.name).join(' + ')}) ${forwarding()?`for each of ${many} goes to your own inbox (${space.user.email}) for you to forward`:`goes to ${many}`}:\n${fresh.map(c=>c.email).join('\n')}\n\nSent from ${sendingAs()}. This sends real email once.`))return;
        el('play-status').textContent='Sending…';
        let results;
        try{({results}=await sendWith('review/campaign-send',{id,name,approved:true,recipients,voice:!!voiceBox?.checked}));}
        catch(err){
          // A Play that fails before its first email leaves no campaign row; re-read the studio so this step shows what was sent.
          const was=space.connected||null,known=await sync().then(()=>true,()=>false);
          if(!active())return;
          if(known){if((space.connected||null)!==was)dispatchEvent(new Event('dreach:wallet'));else playStep();}
          const status=el('play-status');
          if(status)status.textContent=!known?`Could not confirm the send (${err.message}). Reload to see each contact’s state.`:
            played()?.sends.length?`Stopped: ${err.message}`:`Nothing was sent. ${err.message}`;
          return;
        }
        book.put('play-name',null);book.put('play-voice',null);
        await sync();if(!active())return;adopt(await api('review'));
        select();await refreshFinish();
        if(active())el('play-status').textContent=results.map(r=>`${r.email}: ${r.state}`).join(' · ');
      });
    }
    function select(){
      const p=space.projects.find(v=>v.id===pick.value);
      root.dataset.project=p?.id||'';sessionStorage.setItem(selectionKey,root.dataset.project);
      sharedList();
      contacts();el('selected-details').replaceChildren();mountRoadmap();playStep();
      if(!p){shareForm();return;}
      el('selected-details').innerHTML=`<details class="saved-project" open><summary>${esc(p.name)}</summary>${projectDetails(p)}
        <div class="chips">${p.archived||p.sends.length?'':'<button id="edit-details" class="mini">Edit details</button>'}
        <button id="remove-project" class="mini">Remove from session</button></div></details>`;
      on('edit-details',()=>identity.edit(p));
      on('remove-project',async()=>{
        await api('review/drop-working',{id,project:p.id});
        if(!active())return;
        const rest=working.find(v=>v!==p.id);
        identity.close();root.dataset.project=rest||'';sessionStorage.setItem(selectionKey,root.dataset.project);
        await mountReview(`Removed ${p.name} from this session selection. It is still in Projects.`);
      });
      shareForm();
    }
    // Every project you have shared in this session, as chips that switch the working project.
    function sharedList(){
      const box=el('other-shared');if(!box)return;
      const names=working.map(id=>space.projects.find(v=>v.id===id)).filter(Boolean);
      box.innerHTML=names.length?`In this brainstorm: ${names.map(v=>`<button type="button" class="chip-link${v.id===pick.value?' on':''}" data-pick="${esc(v.id)}">${esc(v.name)} · ${ownOf(v.id)?'Shared':'Draft'}</button>`).join(' ')}`:'';
      box.onclick=ev=>{const b=ev.target.closest('[data-pick]');if(!b||b.dataset.pick===pick.value)return;pick.value=b.dataset.pick;identity.close();select();};
    }
    function walletField(form,signIn){
      const input=form.querySelector('#wallet'),wrap=form.querySelector('.wallet-input'),out=form.querySelector('#wallet-state');
      let seq=0,wait;
      const set=(state,html)=>{wrap.dataset.state=state;out.innerHTML=html;};
      const mark=a=>`${icon('check')} ${a.toLowerCase()===signIn?'Your sign-in wallet · ':''}${walletMark(a)}`;
      form.checkWallet=()=>{
        const v=input.value.trim(),n=++seq;clearTimeout(wait);
        wrap.classList.toggle('is-ens',ensOK.test(v));
        if(!v)return set('','Optional · leave empty to share for email only.');
        if(/^0x[0-9a-f]{40}$/i.test(v))return /^0x0{40}$/i.test(v)?set('bad','The zero address can’t receive tokens.'):set('ok',mark(v));
        if(!ensOK.test(v))return set('bad','Enter a 0x address or an ENS name like name.eth.');
        set('ens',`<img class="spin-mark" src="./assets/ens-eth-breathe.gif" alt=""> Looking up ${esc(v)}…`);
        wait=setTimeout(async()=>{
          try{const r=await api('ens-address',{name:v});if(n!==seq)return;
            r.found?set('ok',`${mark(r.address)} · ${esc(r.name)}`):set('bad',`${esc(v)} has no Base or Ethereum address set. Paste its 0x address instead.`);}
          catch(err){if(n===seq)set('bad',esc(err.message));}
        },450);
      };
      input.addEventListener('input',form.checkWallet);
    }
    // One Share adds every project you brought: your name and wallet once, then each project's recordings, art and screenshot.
    const shotKey=pid=>[space.user.id,id,pid,'screenshot'];
    let shareBox=null;
    function shareSection(p){
      if(sections.has(p.id))return sections.get(p.id);
      const prior=ownOf(p.id),saved=book.get('share:'+p.id),sec=document.createElement('fieldset');
      sec.className='share-project';sec.dataset.project=p.id;
      sec.innerHTML=`<legend></legend>
        <details><summary>${icon('mail')} Session media · <span class="share-count"></span></summary>
        <p>Selected clips go in both the private recap and the local token rehearsal.</p>
        <div class="share-clips"></div>
        ${p.artKinds.length?`<label class="solo"><input type="checkbox" class="share-art" ${(saved?saved.art:!prior||prior.ens_art)?'checked':''}>Include project artwork</label>`:''}
        <label class="field">${prior?.screenshot?'Replace saved screenshot':'Add a cropped screenshot'} (optional)<input class="share-shot" type="file" accept="image/png,image/jpeg,image/webp"></label></details>`;
      sections.set(p.id,sec);return sec;
    }
    function shareForm(){
      const fields=el('share-fields'),rs=runs();
      if(!fields||!active())return;
      if(!rs.length){fields.textContent='Choose a project in step 2 to begin.';return;}
      if(!shareBox){
        const self=space.contacts.find(c=>c.email===me),sibling=owns.find(o=>o.token)?.token,credit=sibling?.credit||self?.name||self?.ens||me.split('@')[0];
        shareBox=document.createElement('div');
        shareBox.innerHTML=`<div class="ens-row share-row"><label class="field">Your name on the session token<input id="credit" maxlength="80" value="${esc(credit)}"></label>
          <div class="field wallet-field"><label for="wallet">Your receiving wallet on Base</label>
            <span class="wallet-input" data-state=""><input id="wallet" maxlength="255" placeholder="0x… or name.eth" autocomplete="off" spellcheck="false" autocapitalize="off" value="${esc(sibling?.ens||sibling?.wallet||space.user.wallet||'')}">
            <img class="wallet-ens" src="./assets/ens-eth-breathe.gif" alt="ENS name"><span class="wallet-ok">${icon('check')}</span></span>
            <small id="wallet-state" class="wallet-state" role="status"></small></div></div>
          <div class="share-projects"></div><p class="hint" id="share-gap" hidden></p><div class="step-footer" id="share-footer"></div>`;
        walletField(shareBox,(space.user.wallet||'').toLowerCase());
        // Earlier drafts were kept per project; the first one still restores your name and wallet.
        const saved=book.get('share')??rs.map(p=>book.get('share:'+p.id)).find(v=>typeof v?.wallet==='string');
        if(saved){shareBox.querySelector('#credit').value=saved.credit;shareBox.querySelector('#wallet').value=saved.wallet;}
        shareBox.checkWallet();
        shareBox.oninput=()=>{
          book.put('share',{credit:el('credit').value,wallet:el('wallet').value});
          for(const [pid,sec] of sections)book.put('share:'+pid,{art:!!sec.querySelector('.share-art')?.checked,clips:[...sec.querySelectorAll('[name=clip]:checked')].map(n=>n.value)});
          el('draft-status').textContent='Sharing details autosaved privately. Share to apply them.';
        };
        shareBox.onchange=async ev=>{
          const input=ev.target.closest('.share-shot');if(!input)return;
          const pid=input.closest('.share-project').dataset.project;
          try{const shot=await screenshot(input.files[0]);await saveMedia(shotKey(pid),shot);book.put('shot:'+pid,!!shot);
            el('draft-status').textContent=shot?'Screenshot saved in this browser for sharing.':'Screenshot cleared.';}catch(err){actionError(input,err);}
        };
      }
      if(shareBox.parentNode!==fields)fields.replaceChildren(shareBox);
      for(const pid of [...sections.keys()])if(!rs.some(p=>p.id===pid)){sections.get(pid).remove();sections.delete(pid);}
      shareBox.querySelector('.share-projects').replaceChildren(...rs.map(shareSection));
      // A voicemail greeting someone by name joins the recap only when that person is in this session.
      const emailOf=new Map(space.contacts.map(c=>[c.id,c.email]));
      for(const p of rs){
        const sec=sections.get(p.id),prior=ownOf(p.id),saved=book.get('share:'+p.id),clips=sec.querySelector('.share-clips');
        const checks=new Map([...clips.querySelectorAll('input')].map(n=>[n.value,n.checked]));
        const ready=p.takes.filter(t=>t.ready),open=ready.filter(t=>t.key==='all'||s.recipients.includes(emailOf.get(t.key)));
        sec.querySelector('legend').innerHTML=`${esc(p.name)} <span class="state${prior?' ok':''}">${prior?`${icon('check')} Shared`:'Not shared yet'}</span>`;
        sec.querySelector('.share-count').textContent=`${open.length} voicemail${open.length===1?'':'s'} you can include`;
        clips.innerHTML=open.map(t=>`<label class="solo"><input name="clip" type="checkbox" value="${esc(t.key)}" ${(checks.get(t.key)??(saved?saved.clips?.includes(t.key):prior?prior.clips.includes(t.key):p.license?.own!==false))?'checked':''}>${esc(t.label)}</label>`).join('')
          +(ready.length>open.length?`<small>${ready.length-open.length} personal voicemail${ready.length-open.length===1?'':'s'} for contacts outside this session stay private.</small>`:'');
      }
      const missing=rs.filter(p=>!ownOf(p.id)),all=!missing.length,n=rs.length,gap=el('share-gap');
      gap.hidden=all||missing.length===n;
      gap.textContent=gap.hidden?'':`${missing.map(p=>p.name).join(' and ')} ${missing.length===1?'is':'are'} not in the recap yet. Share again to add ${missing.length===1?'it':'them'}.`;
      el('share-footer').innerHTML=btn('share',n===1?(all?'Update shared project':'Share project'):all?`Update all ${n} shared projects`:`Share all ${n} projects`,'layers',true)
        +info('What does sharing do?',`Adds ${n===1?'this project':`all ${n} projects you brought`} to the brainstorm recap and session token${n>1?', opened in the recap by your campaign intent and its intro voicemail':''}, with your name, wallet and the recordings you tick. Nothing is published or sent.`);
      el('share-step').classList.toggle('done',all);
      if(rs.some(p=>book.get('shot:'+p.id)))el('draft-status').textContent='Your draft screenshot is retained for sharing.';
      on('share',async()=>{
        requireContactsSaved();
        if(shareBox.querySelector('.wallet-input').dataset.state==='bad')throw Error('Check your receiving wallet, or leave it empty to share for email only.');
        const wallet=el('wallet').value.trim(),projects=[];
        for(const p of runs()){
          const sec=sections.get(p.id);if(!sec)throw Error('Your session projects changed. Reload the brainstorm and share them again.');
          const file=sec.querySelector('.share-shot').files[0],draft=book.get('shot:'+p.id);
          const shot=file?await screenshot(file):draft?await loadMedia(shotKey(p.id)):null;
          if(!shot&&draft)throw Error(`Re-select the screenshot for ${p.name}; its private browser draft expired.`);
          projects.push({project:p.id,clips:[...sec.querySelectorAll('[name=clip]:checked')].map(n=>n.value),ensArt:!!sec.querySelector('.share-art')?.checked,keepShot:!!ownOf(p.id)?.screenshot,shot});
        }
        await api('review/share-all',{id,approved:true,recipients:s.recipients,projects,token:wallet?{approved:true,wallet,credit:el('credit').value.trim()}:null});
        book.put('share',null);
        for(const v of projects){book.put('share:'+v.project,null);book.put('shot:'+v.project,null);if(v.shot)await saveMedia(shotKey(v.project),null);}
        const what=projects.length===1?'Project':`All ${projects.length} projects`;
        await mountReview(wallet?`${what} shared. Your token allocation is queued for rehearsal.`:`${what} shared for email only. Add a receiving wallet to rehearse the session token.`);
      });
    }
    function choices(wanted){
      const preferred=[...working,wanted],list=catalogProjects(preferred);
      el('available-projects').innerHTML=list.map(p=>`<label class="solo"><input type="checkbox" name="bring-project" value="${esc(p.id)}" ${working.includes(p.id)?'checked disabled':e?.locked?'disabled':''}> ${esc(p.name)}</label>`).join('');
      const update=()=>{el('bring-projects').disabled=!el('available-projects').querySelector('input:checked:not(:disabled)');};
      el('available-projects').onchange=update;update();
      const available=list.filter(p=>working.includes(p.id)||p.id===wanted&&!p.archived&&!p.sends.length);
      pick.replaceChildren(new Option('Choose a project',''),...available.map(p=>new Option(p.name,p.id)));
      pick.value=available.some(p=>p.id===wanted)?wanted:available[0]?.id||'';
      el('project-choice').hidden=!space.projects.length;
      select();
    }
    async function bring(ids){
      const runs=await api('review/bring',{id,projects:ids});
      await sync();adopt(await api('review'));
      if(active()){identity.close();choices(runs[0]);el('campaign-status').textContent='Projects selected. Switch between them here to prepare each one.';}
      // Card 5 waits for every brought project to be shared.
      await refreshFinish();
    }
    on('bring-projects',()=>bring([...root.querySelectorAll('[name=bring-project]:checked:not(:disabled)')].map(n=>n.value)));
    const identity=mountProjectForm(async(pid,edited)=>{
      dirty=true;sections.get(pid)?.remove();sections.delete(pid);adopt(await api('review'));if(!active())return;
      if(!edited)await bring([pid]);else choices(pid);aarChoice();await refreshFinish();
      el('campaign-status').textContent=edited?'Project updated. Review and share these details in step 4.':'Project saved. Choose its contacts in step 3.';
    },id);
    choices(previousProject??sessionStorage.getItem(selectionKey)??own?.project);
    pick.onchange=()=>{identity.close();select();};
    const updateFinish=()=>refreshFinish().catch(err=>{if(active())el('campaign-status').textContent=err.message;});
    function aarChoice(preserve=false){
      const box=el('aar-choice'),p=space.projects.find(v=>v.id===own?.project);
      if(!preserve)aarDirty=false;
      if(session.size===1){box.innerHTML='<p>Solo recap: only your sign-in email is included.</p>';return;}
      if(!p){box.innerHTML='<p>Share your project in step 4 to choose your recap contacts.</p>';return;}
      const saved=own.audience,local=book.get('aar:'+p.id),oldMode=(preserve&&box.dataset.project===p.id?el('aar-mode')?.value:null)||local?.mode;
      const oldChecks=new Map([...box.querySelectorAll('[name=aar-contact]')].map(n=>[n.value,{checked:n.checked,email:n.dataset.email}]));
      box.dataset.project=p.id;
      box.innerHTML=`<label class="field">My audience for the all-project recap<select id="aar-mode">
        <option value="participants">Participants only · do not share my project more widely</option>
        <option value="project">Include my individual campaign contacts</option>
        <option value="custom">Choose a separate list from my contact book</option>
        <option value="none">Allow a combined recap, but add no contacts of my own</option></select></label>
        <div id="aar-list"></div>${btn('save-aar','Save my recap choice','book',true)}<small>For a combined recap, every participant must allow their project and media to be shared with the chosen contacts. Addresses stay out of the token.</small><p role="status" id="aar-status"></p>`;
      const mode=el('aar-mode');mode.value=oldMode||saved?.mode||'participants';
      function list(){
        const rows=space.contacts.filter(c=>c.email&&(mode.value==='custom'||mode.value==='project'&&p.audience.includes(c.id)));
        el('aar-list').innerHTML=`<div class="chips">${rows.map(c=>`<label class="chip"><input name="aar-contact" type="checkbox" value="${c.id}" data-email="${esc(c.email)}"
          ${mode.value==='project'?'checked disabled':(oldMode==='custom'&&oldChecks.has(c.id)?oldChecks.get(c.id).email===c.email&&oldChecks.get(c.id).checked:local?local.contacts.some(a=>a.id===c.id&&a.email===c.email):saved?.mode==='custom'&&saved.contacts.some(a=>a.id===c.id&&a.email===c.email))?'checked':''}>${esc(c.name)} · ${esc(c.email)}</label>`).join('')}</div>`;
      }
      mode.onchange=list;list();
      if(local){aarDirty=true;el('aar-status').textContent='Private recap selection restored; not approved.';}
      box.onchange=()=>{aarDirty=true;book.put('aar:'+p.id,{mode:mode.value,contacts:[...box.querySelectorAll('input:checked')].map(n=>({id:n.value,email:n.dataset.email}))});el('aar-status').textContent='Selection autosaved. Save your recap choice to approve it.';};
      on('save-aar',async()=>{
        const contacts=[...box.querySelectorAll('input:checked')].map(n=>({id:n.value,email:n.dataset.email}));
        await api('review/audience',{id,project:p.id,mode:mode.value,contacts});book.put('aar:'+p.id,null);adopt(await api('review'));
        aarChoice();await refreshFinish();el('aar-status').textContent='Your recap choice is saved.';
      });
    }
    el('contacts-step').addEventListener('contacts-changed',()=>{contacts();aarChoice(true);});
    aarChoice();showFinish(e);
    // Editions, sale listing and token image. Editable until the session is pinned.
    function tokenSettings(e,ensureSaved,say){
      const box=el('token-settings');if(!box)return;
      const t=e.token,set=e.settings||{editions:t.gift,sale:0,price:'',image:false},img=set.image?`data-api-src="/api/review/token-image?id=${id}&amp;v=${e.revision.slice(0,8)}"`:'src="./assets/secret-pyramid.webp"';
      if(e.locked){box.innerHTML=`<div class="token-card"><img ${img} alt="Session token image"><p>${t.gift.toLocaleString()} per person${t.sale?` · ${t.sale.toLocaleString()} listed at ${esc(t.price)} USDC`:' · not for sale'}</p></div>`;return;}
      const draft=book.get('token')||{};
      box.innerHTML=`<div class="token-card"><label class="token-image" title="Upload the token image"><img id="token-img" ${img} alt="Session token image">
          <input id="token-file" type="file" accept="image/png,image/jpeg,image/gif,image/webp"><span>${icon('edit')} ${set.image?'Change image':'Upload image'}</span></label>
        <div class="token-fields"><label class="field">Editions per person<input id="tok-editions" type="number" min="1" max="10000" value="${esc(draft.editions??set.editions)}"></label>
          <label class="field">Of mine, list for sale<input id="tok-sale" type="number" min="0" max="${esc(draft.editions??set.editions)}" value="${esc(draft.sale??set.sale)}"></label>
          <label class="field">Price per edition (USDC)<input id="tok-price" inputmode="decimal" placeholder="5.00" value="${esc(draft.price??set.price??'')}"></label>
          ${set.image?'<button class="mini" id="token-image-clear">Use the pyramid instead</button>':''}
          ${btn('save-token','Save token settings','check',true)}</div></div>
        <p id="edition-split" role="status"></p>`;
      const price=el('tok-price'),sale=el('tok-sale'),sync=()=>{
        const each=Number(el('tok-editions').value),listed=Number(sale.value);
        price.disabled=!listed;sale.max=el('tok-editions').value;
        el('edition-split').textContent=Number.isInteger(each)&&each>=1&&each<=10000&&Number.isInteger(listed)&&listed>=0&&listed<=each
          ?`${(each*t.size).toLocaleString()} minted in total. After listing: ${(each-listed).toLocaleString()} in your wallet, ${listed.toLocaleString()} in escrow${t.size>1?`, ${each.toLocaleString()} in each other participant’s wallet`:''}. Listing mints nothing.`
          :'Choose a whole number of editions; the listing cannot exceed your share.';
      };sync();
      box.oninput=ev=>{if(ev.target.id?.startsWith('tok-')){sync();book.put('token',{editions:el('tok-editions').value,sale:sale.value,price:price.value});el('draft-status').textContent='Token settings autosaved. Save token settings to apply them.';}};
      on('save-token',async()=>{ensureSaved();await api('review/admin/token-settings',{id,editions:Number(el('tok-editions').value),sale:Number(sale.value),price:price.value});
        book.put('token',null);el('draft-status').textContent='';await refreshFinish();say('Token settings saved.');});
      on('token-image-clear',async()=>{await api('review/admin/token-image',{id,image:null});await refreshFinish();});
      el('token-file').onchange=async ev=>{const f=ev.target.files[0];if(!f)return;
        try{if(f.size>5*1024*1024)throw Error('Use an image under 5 MB.');
          const image=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]);r.onerror=()=>no(r.error);r.readAsDataURL(f);});
          await api('review/admin/token-image',{id,type:f.type,image});await refreshFinish();say('Token image saved. It is pinned with the session.');}
        catch(err){actionError(ev.target,err);}};
    }
    function showFinish(e){
      if(!e){el('host-recap').innerHTML='<p>The host prepares the recap and token after everyone shares.</p>';return;}
      const t=e.token,c=t.onchain,params={id,revision:e.revision},q=`id=${id}&amp;revision=${e.revision}`,i=e.intro,noToken=!!e.noToken;
      const shared=noToken?e.ready:e.ready&&t.count===t.size&&!t.reason,minted=!!c?.done&&t.verified;
      const step=(n,done,glyph,title,body)=>`<li class="road-step ${done?'done':''}"><span class="road-dot" aria-hidden="true"><b>${n}</b>${icon('check')}</span><div class="road-body"><h3>${glyph} ${title}</h3>${body}</div></li>`;
      const scan=h=>`<a class="chip-link" target="_blank" rel="noopener" href="https://basescan.org/tx/${esc(h)}">${esc(h.slice(0,10))}… ↗</a>`;
      const waiting=e.unshared?`Waiting for ${e.unshared} brought project${e.unshared===1?'':'s'} to be shared in card 4. The recap carries every project from every participant.`:
        noToken?'Waiting for every participant to share their projects.':'Waiting for every shared project and receiving wallet.';
      const introBody=!shared?`<p>${waiting}</p>`:!i.host?'<p>Share your own project with a recorded voice in step 4. The intro is read in your voice.</p>':
        `<blockquote class="script-quote">${esc(i.script)}</blockquote>${i.ready&&!i.stale?`<audio controls preload="none" data-api-src="/api/review/intro?id=${id}"></audio>${e.locked?'':`<button class="mini" id="redo-intro">Redo intro</button>`}`:
        i.reserved?'<p class="hint">Intro request reserved. Check ElevenLabs history; no automatic retry.</p>':
        `${i.stale?'<p class="hint">Your note or projects changed. Redo the intro to read the new words.</p><button class="mini" id="redo-intro">Clear old intro</button>':
        `<label class="solo"><input type="checkbox" id="intro-ok">I approve these exact words in my AI voice.</label>${btn('make-intro','Record intro in my voice','mic',true)}`}`}`;
      const mintRows=c?`<p>${c.tokenId?`Token #${esc(c.tokenId)} registered ${c.registerHash?scan(c.registerHash):''}`:c.registerHash?`Register sent ${scan(c.registerHash)}`:'Register the token'}</p>
        ${c.mints.map(m=>`<p>${m.block?icon('check'):'○'} ${t.gift.toLocaleString()} editions → ${walletMark(m.wallet)} ${m.hash?scan(m.hash):''}</p>`).join('')}
        ${c.sale?`<p>${c.sale.stocked?icon('check'):'○'} ${c.sale.editions.toLocaleString()} of your editions → DecentMarket escrow ${c.sale.stockHash?scan(c.sale.stockHash):''}</p>
        <p>${c.sale.listingId!=null?icon('check'):'○'} Listed at ${esc(c.sale.price)} USDC each ${c.sale.listHash?scan(c.sale.listHash):''}</p>`:''}`:'';
      const mintBody=!e.locked?`<p>Pins the shared files, intro, cover and token record. Checks the cover and metadata through DecentMarket’s public gateway before locking the session for minting.</p>
          ${space.adminActive?'':`<p class="hint">${icon('wallet')} Connect the admin wallet at the pyramid (top right) first.</p>`}
          ${btn('pin','Pin & lock session record','layers',true)}<small>Free. Needs IPFS Desktop running.</small>`:
        `<p>Pinned · <a class="chip-link" target="_blank" rel="noopener" href="https://ipfs.io/ipfs/${esc(c.metadataURI.slice(7))}">session record ↗</a></p>${mintRows}
          ${minted?`<p><a class="chip-link" target="_blank" rel="noopener" href="${esc(c.buyURL)}">🔺 Open token on DecentMarket ↗</a> <a class="chip-link" target="_blank" rel="noopener" href="${esc(supporterScanURL(c.tokenId))}">🔍 BaseScan ↗</a></p>`:
          `          ${btn('mint-next',c.tokenId?'Continue in wallet':c.registerHash?'Check register transaction':'Register token on Base','market',true)}<small>Real Base transactions from the admin wallet. One step at a time; each is checked on-chain.</small>
          ${!c.registerHash?`<button class="mini" id="unpin">Unlock session (nothing sent yet)</button>`:''}`}`;
      const sendable=noToken?shared&&i.ready&&!i.stale:minted;
      const sendBody=`<details><summary>Preview recap email</summary><iframe loading="lazy" title="Brainstorm recap preview" sandbox data-api-src="/api/review/letter?${q}"></iframe></details>
        <p>To: ${e.recipients.map(esc).join(' · ')}</p>
        ${!e.enabled?'<p class="hint">Recap email needs authenticated SMTP in the server settings.</p>':sendable?btn('send-recap',`Send recap to ${e.recipients.length}`,'mail',true):`<small>${noToken?'Unlocks after the intro voicemail.':'Unlocks after the token is minted.'}</small>`}`;
      const choice=e.locked?'':`<fieldset class="token-choice"><legend>How does this session close?</legend>
          <label class="solo"><input type="radio" name="token-choice" value="mint" ${noToken?'':'checked'}> 🔺 Mint a session Supporter token on Base</label>
          <label class="solo"><input type="radio" name="token-choice" value="none" ${noToken?'checked':''}> ✉️ Recap only · no token this session</label>
          <small>Not every session needs a token. The recap still carries every project, campaign and the intro voicemail.</small></fieldset>`;
      el('host-recap').innerHTML=noToken?`
        <p class="state">${e.count} project${e.count===1?'':'s'} · Recap only · no session token</p>
        ${choice}
        ${session.size>1?`<label class="solo"><input type="checkbox" id="mingle" ${e.canMingle?'':'disabled'} ${e.mingle?'checked':''}>Combine the approved recap lists</label>${!e.canMingle?'<small>Participants only until everyone agrees.</small>':''}`:''}
        <ol class="roadmap release-road">
          ${step(1,i.ready&&!i.stale,'🎙','Intro voicemail',introBody)}
          ${step(2,false,'✉️','Send the recap',sendBody)}
        </ol>
        <p class="step-error" role="alert"></p>`:`
        <p class="state">${t.count}/${t.size} participants with wallets · ${e.count} project${e.count===1?'':'s'} · ${minted?`Minted on Base · token #${esc(c.tokenId)}`:e.locked?'Pinned · minting':'Not minted yet'}</p>
        ${choice}
        <h3>${t.supply.toLocaleString()} editions · ${t.gift.toLocaleString()} per person${t.sale?` · ${t.sale.toLocaleString()} of the host’s listed for sale`:''}</h3>
        ${info('About the session token','A new Decent Supporter token on Base for this brainstorm, separate from any project Supporter. Each participant’s wallet receives their editions. If the host lists some for sale, those come out of the host’s own editions: they move into DecentMarket’s escrow and are listed for USDC. No extra editions are minted. Sales go to the community escrow treasury.')}
        <div id="token-settings"></div>
        ${session.size>1&&!e.locked?`<label class="solo"><input type="checkbox" id="mingle" ${e.canMingle?'':'disabled'} ${e.mingle?'checked':''}>Combine the approved recap lists</label>${!e.canMingle?'<small>Participants only until everyone agrees.</small>':''}`:''}
        ${t.reason?`<p class="hint">${esc(t.reason)}</p>`:''}
        <ol class="roadmap release-road">
          ${step(1,i.ready&&!i.stale,'🎙','Intro voicemail',introBody)}
          ${step(2,minted,'🔺','Pin &amp; mint the session token',shared&&i.ready&&!i.stale||e.locked?mintBody:'<p>Unlocks after the intro voicemail.</p>')}
          ${step(3,false,'✉️','Send the recap',sendBody)}
        </ol>
        ${t.verified&&e.rehearsed?`<a class="btn" download data-api-href="/api/review/archive?${q}">${icon('market')}Download token record</a>`:''}
        <p class="step-error" role="alert"></p>`;
      if(el('mingle'))el('mingle').onchange=async ev=>{
        const b=ev.target;if(busy){b.checked=!b.checked;return;}busy=true;b.disabled=true;actionError(b);
        try{ensureSaved();await api('review/admin/mingle',{...params,value:b.checked});await refreshFinish();}
        catch(err){b.checked=!b.checked;b.disabled=false;if(active())actionError(b,err);}
        finally{busy=false;}
      };
      const ensureSaved=()=>{
        if(pendingNote()!==null)throw Error('Save your opening note first.');
        if(aarDirty)throw Error('Save your recap choice first.');
      };
      const say=m=>{if(active())el('campaign-status').textContent=m;};
      root.querySelectorAll('[name=token-choice]').forEach(r=>r.onchange=async ev=>{
        const mint=ev.target.value==='mint';
        if(busy){showFinish(e);return;}busy=true;actionError(ev.target);
        try{ensureSaved();await api('review/admin/token-choice',{id,mint});busy=false;await refreshFinish();
          say(mint?'This session will mint a Supporter token on Base.':'Recap only. No token is minted for this session.');}
        catch(err){busy=false;if(active()){showFinish(e);actionError(el('host-recap').querySelector('.step-error'),err);}}
      });
      tokenSettings(e,ensureSaved,say);
      on('make-intro',async()=>{ensureSaved();if(!el('intro-ok').checked)throw Error('Approve the exact intro words first.');
        say('Recording your intro…');await api('review/admin/intro',{id,script:i.script,approved:true});await refreshFinish();say('Intro voicemail ready.');});
      on('redo-intro',async()=>{await api('review/admin/intro-redo',{id});await refreshFinish();});
      on('pin',async()=>{ensureSaved();if(!space.adminActive)throw Error('Connect the admin wallet at the pyramid (top right) first.');
        if(book.get('token'))throw Error('Save your token settings before pinning.');
        say('Pinning to your IPFS node…');await api('review/admin/pin',params);await refreshFinish();say('Pinned and locked. Next: register the token on Base.');});
      on('unpin',async()=>{if(!confirm('Unlock this session? The pinned files stay on your IPFS node.'))return;await api('review/admin/unpin',{id});await refreshFinish();say('Session unlocked.');});
      on('mint-next',async()=>{
        let n=await api('review/admin/confirm',{id});
        if(n.pending&&!n.waiting){await refreshFinish();return;}
        while(n.waiting){say('Waiting for two Base confirmations…');await new Promise(r=>setTimeout(r,4000));if(!active())return;n=await api('review/admin/confirm',{id});}
        if(n.step==='done'){await refreshFinish();say('Session token minted on Base.');return;}
        say({register:'Confirm the register transaction in your wallet…',stock:t.supply===t.size*t.gift?'Confirm transferring editions from your wallet to DecentMarket escrow. This does not mint more.':'Confirm the legacy sale-stock mint…',list:'Confirm the DecentMarket listing in your wallet…'}[n.step]||'Confirm the mint in your wallet…');
        const hash=await sendOnBase(space.adminWallet,n.tx);
        if(!hash){say('Declined in the wallet. Nothing was sent.');return;}
        await api('review/admin/submitted',{id,hash});
        do{await new Promise(r=>setTimeout(r,4000));if(!active())return;say('Waiting for two Base confirmations…');n=await api('review/admin/confirm',{id});}while(n.waiting);
        await refreshFinish();say(n.step==='done'?'Session token minted on Base. Send the recap next.':'Step confirmed. Sign the next step.');
      });
      on('send-recap',async()=>{ensureSaved();if(!confirm(`Send the recap email to ${e.recipients.length} address${e.recipients.length===1?'':'es'}? This sends real email once.`))return;
        const {privateMail}=await api('review/admin/send',params);
        await mountReview('Recap sent. Session saved in Past brainstorms.'+(privateMail.sent?` Private reading emails accepted: ${privateMail.sent}.`:'')+(privateMail.uncertain?' Private delivery unresolved; check SMTP history.':''));});
    }
  }catch(err){if(active())root.textContent=`Campaign: ${err.message}`;}
}
