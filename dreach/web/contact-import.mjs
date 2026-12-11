import {api,esc,space,sync,keyAccess} from './creator.mjs';
import {csvContacts,vcardContacts,importPreview} from './contact-formats.mjs';
import {phoneCountries} from './phone.mjs';
import {icon} from './icons.mjs';
import {loadGoogle} from './google-client.mjs';
import {readGoogleContacts,googleImportRows} from './google-contacts.mjs';
import {mountLabelFilter} from './label-audience.mjs';

const csvFormat=`<div class="csv-format" id="csv-format" hidden>
  <strong>Row 1 names the columns</strong>
  <table><thead><tr><th scope="col"></th><th scope="col">A</th><th scope="col">B</th><th scope="col">C</th></tr></thead><tbody>
    <tr class="head-row"><th scope="row">1</th><td>Name</td><td>Email</td><td>Phone</td></tr>
    <tr><th scope="row">2</th><td>Luna Fieldnote</td><td>luna@example.invalid</td><td>(202) 555-0121</td></tr>
    <tr><th scope="row">3</th><td>Theo Lantern</td><td></td><td>(202) 555-0124</td></tr></tbody></table>
  <ul><li><span aria-hidden="true">✉︎ ☎︎</span>Email or phone. One per row is enough.</li>
    <li><span aria-hidden="true">＋</span>No leading + in Sheets. Choose the country above.</li>
    <li><span aria-hidden="true">⇄</span>Also read: E-mail Address · Phone Number · Mobile · First / Last Name</li></ul></div>`;

export function importDialog(type,dialog,refresh){
  const google=type==='google',sheet=type==='sheet',picker=type==='device'&&window.isSecureContext&&window.top===window&&typeof navigator.contacts?.select==='function';
  const user=space.user;
  const originalBook=space.contacts;
  dialog(google?'Import Gmail contacts':sheet?'Add SpreadSheet':'Link contacts','PRIVATE CONTACT BOOK',`<div id="contact-import">
    ${google?`<p>Preview your saved Google Contacts and their labels. Only the contacts you approve are saved in this workspace. Nothing is sent or changed in Google.</p>
        <button type="button" class="btn" id="google-load" disabled>Choose Google account</button><div id="google-labels"></div>`:
      sheet?`<label class="field">Google Sheets link<input id="sheet-url" type="url" placeholder="https://docs.google.com/spreadsheets/…"></label>
      <button class="btn" id="sheet-load">Preview sheet</button><p>For a private sheet, use File → Download → CSV. No need to make it public.</p>`:
      `${picker?'<button class="btn" id="device-pick">Choose device contacts</button>':'<p>This browser does not offer a device contacts picker.</p>'}
      <p>Apple: export a vCard from Contacts on Mac, or share a contact / export a list to Files on iPhone. Google or Android: export contacts as a .vcf file. This imports a copy, not a live sync.</p>`}
    ${google?'':`<label class="field">${sheet?'CSV file':'vCard file (.vcf)'}<input id="contact-file" type="file" accept="${sheet?'.csv,text/csv':'.vcf,.vcard,text/vcard,text/x-vcard'}"></label>`}
    <label class="field">Country for numbers without a + code<select id="import-country">${phoneCountries.map(([code,name,prefix])=>`<option value="${code}">${esc(name)} (+${prefix})</option>`).join('')}</select></label>
    ${google?'':`<a class="sample-link" download data-api-href="/api/import-example/${sheet?'csv':'vcf'}">Download mock ${sheet?'CSV':'vCard'}</a>`}
    <div class="import-feedback"><p role="status" id="import-status"></p>${sheet?csvFormat:''}</div><div id="import-preview"></div></div>`);
  const root=document.querySelector('#contact-import'),el=id=>root.querySelector('#'+id),active=()=>root.isConnected&&root.closest('dialog').open;
  let rows=[],version=0,page=0,chosen=new Set();
  const sameUser=()=>space?.user?.id===user.id&&space.user.email===user.email;
  const say=(text,format=false)=>{
    const status=el('import-status'),example=el('csv-format');
    status.classList.toggle('format-error',format);
    if(format){
      status.innerHTML=`${icon('info')}<span>${esc(text)}</span>`;status.tabIndex=0;status.setAttribute('aria-describedby','csv-format');
    }else{status.textContent=text;status.removeAttribute('tabindex');status.removeAttribute('aria-describedby');}
    if(example)example.hidden=!format;
  };
  const reveal=()=>requestAnimationFrame(()=>{
    const example=el('csv-format');
    if(example?.offsetParent)example.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  });
  for(const type of ['mouseenter','focusin'])root.querySelector('.import-feedback').addEventListener(type,reveal);
  function preview(){
    const country=el('import-country').value,filtered=google?googleImportRows(rows,originalBook,chosen,country):rows;
    if(google&&!filtered.length){el('import-preview').replaceChildren();say(chosen.size?'No contacts match these labels.':'No saved Google contacts found.');return;}
    const pages=Math.ceil(filtered.length/500);page=Math.min(page,Math.max(0,pages-1));
    const list=importPreview(google?filtered.slice(page*500,(page+1)*500):filtered,space.contacts,country,google);
    const ready=list.filter(c=>c.data).length,updates=list.filter(c=>c.update).length;
    say(`${ready-updates} new · ${google?`${updates} label updates · `:''}${list.length-ready} skipped. Review the primary email and phone before adding. No messages are sent.`);
    const paged=google&&pages>1;
    el('import-preview').innerHTML=`${paged?`<p>${filtered.length} to review · Batch ${page+1} of ${pages}. Save each batch separately before moving on.</p>
      <button type="button" class="mini" id="batch-prev" ${page?'':'disabled'}>Previous batch</button>
      <button type="button" class="mini" id="batch-next" ${page+1<pages?'':'disabled'}>Next batch</button>`:''}
      <div class="import-list">${list.map(({data,name,reason,update},i)=>data?
      `<label><input type="checkbox" value="${i}" checked> ${esc(data.name)} · ${esc([data.email,data.phone].filter(Boolean).join(' · '))}${google?` · ${update?'Replace saved labels: ':''}${esc(data.googleLabels.join(' · ')||'No labels')}`:''}</label>`:
      `<p>${esc(name)} · ${esc(reason)}</p>`).join('')}</div>${ready?`<button class="btn primary" id="import-save">${google?'Save reviewed selection':'Add selected to contacts'}</button>`:''}`;
    if(paged){el('batch-prev').onclick=()=>{page--;preview();};el('batch-next').onclick=()=>{page++;preview();};}
    const save=el('import-save');if(!save)return;
    save.onclick=async()=>{
      const contacts=[...el('import-preview').querySelectorAll('input:checked')].map(n=>list[Number(n.value)].data);
      if(!contacts.length){say('Select at least one contact.');return;}
      save.disabled=true;root.inert=true;
      try{
        if(!sameUser())throw Error('The active workspace changed. Reopen Contacts.');
        const r=await api('contact-import',{contacts,...(google?{source:'google',mailbox:user.email}:{})},{'x-workspace':user.id});await sync();
        if(!sameUser()||!active())return;
        if(google&&!Number.isInteger(r.updated))throw Error('The studio did not confirm saving Google labels. Update the studio and review the import again.');
        const result=`${r.added} contacts added · ${google?`${r.updated} label updates · `:''}${r.duplicates} already in your book.`;
        if(paged){preview();say(`${result} Review any remaining batches.`);}else root.closest('dialog').close();
        refresh(result);
      }catch(err){if(active())say(err.message);save.disabled=false;}finally{root.inert=false;}
    };
  }
  async function load(read){
    const seq=++version;rows=[];el('import-preview').replaceChildren();say('Reading contacts…');
    try{const result=await read();if(!active()||seq!==version)return;rows=result;preview();}
    catch(err){if(active()&&seq===version)say(err.name==='AbortError'?'Selection cancelled.':err.name==='NotAllowedError'?'Device access was not granted. Try again or choose a vCard file.':err.message,err.code==='csv-headers');}
  }
  el('import-country').onchange=()=>{if(rows.length){page=0;preview();}};
  if(google){
    const modal=root.closest('dialog'),controller=new AbortController(),button=el('google-load');
    modal.addEventListener('close',()=>{controller.abort();rows=[];root.replaceChildren();},{once:true});
    if(!user.email||user.holder&&!user.googleVerified){
      button.hidden=true;say('Link your Google email in Campaigns first. Spreadsheet and device imports do not need Google.');
      if(keyAccess().campaigns)root.insertAdjacentHTML('beforeend','<button type="button" class="btn" data-tab="outreach">Link campaign email</button>');
      return;
    }
    async function setup(){
      button.disabled=true;say('Loading Google authorization…');
      try{
        const {clientId}=await api('google-config');
        if(!clientId)throw Error('Google Contacts is not configured for this studio. Use a spreadsheet or vCard instead.');
        const accounts=await loadGoogle();
        if(!active()||!sameUser())return;
        button.textContent=`Preview contacts for ${user.email}`;button.disabled=false;
        say('Google will ask for read-only access to your contacts, not permission to send.');
        button.onclick=async()=>{
          button.disabled=true;say('Reading Google contacts and labels…');
          try{
            const result=await readGoogleContacts({accounts,clientId,email:user.email,signal:controller.signal});
            if(!active()||!sameUser())return;
            rows=result.rows;button.hidden=true;
            mountLabelFilter(el('google-labels'),result.labels,'All contacts, or choose one or more labels',labels=>{chosen=labels;page=0;preview();});
            preview();
          }catch(err){if(active()){say(err.message);button.disabled=false;}}
        };
      }catch(err){if(active()){say(err.message);button.disabled=false;button.textContent='Try Google setup again';button.onclick=setup;}}
    }
    void setup();return;
  }
  el('contact-file').onchange=e=>load(async()=>{
    const file=e.target.files[0];if(!file||file.size>(sheet?2:8)*1024*1024)throw Error(`Choose a file under ${sheet?2:8} MB.`);
    return (sheet?csvContacts:vcardContacts)(await file.text());
  });
  if(sheet){
    el('sheet-load').onclick=()=>load(async()=>csvContacts((await api('sheet-preview',{link:el('sheet-url').value.trim()})).csv));
    el('sheet-url').oninput=()=>{version++;rows=[];el('import-preview').replaceChildren();say('');};
  }
  if(picker){
    const choose=()=>load(async()=>{
      // Call select on the original tap, before yielding the browser's user activation.
      const selected=await navigator.contacts.select(['name','email','tel'],{multiple:true});
      if(!selected.length)throw Error('No contacts selected.');
      return selected.map(c=>({name:c.name?.[0],email:c.email?.[0],phone:c.tel?.[0]}));
    });
    el('device-pick').onclick=choose;choose();
  }
}
