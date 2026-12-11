import {api,esc,space,sync} from './creator.mjs';
import {csvContacts,vcardContacts,importPreview} from './contact-formats.mjs';
import {phoneCountries} from './phone.mjs';
import {icon} from './icons.mjs';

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
  const sheet=type==='sheet',picker=!sheet&&window.isSecureContext&&window.top===window&&typeof navigator.contacts?.select==='function';
  dialog(sheet?'Add SpreadSheet':'Link contacts','PRIVATE CONTACT BOOK',`<div id="contact-import">
    ${sheet?`<label class="field">Google Sheets link<input id="sheet-url" type="url" placeholder="https://docs.google.com/spreadsheets/…"></label>
      <button class="btn" id="sheet-load">Preview sheet</button><p>For a private sheet, use File → Download → CSV. No need to make it public.</p>`:
      `${picker?'<button class="btn" id="device-pick">Choose device contacts</button>':'<p>This browser does not offer a device contacts picker.</p>'}
      <p>Apple: export a vCard from Contacts on Mac, or share a contact / export a list to Files on iPhone. Google or Android: export contacts as a .vcf file. This imports a copy, not a live sync.</p>`}
    <label class="field">${sheet?'CSV file':'vCard file (.vcf)'}<input id="contact-file" type="file" accept="${sheet?'.csv,text/csv':'.vcf,.vcard,text/vcard,text/x-vcard'}"></label>
    <label class="field">Country for numbers without a + code<select id="import-country">${phoneCountries.map(([code,name,prefix])=>`<option value="${code}">${esc(name)} (+${prefix})</option>`).join('')}</select></label>
    <a class="sample-link" download data-api-href="/api/import-example/${sheet?'csv':'vcf'}">Download mock ${sheet?'CSV':'vCard'}</a>
    <div class="import-feedback"><p role="status" id="import-status"></p>${sheet?csvFormat:''}</div><div id="import-preview"></div></div>`);
  const root=document.querySelector('#contact-import'),el=id=>root.querySelector('#'+id),active=()=>root.isConnected&&root.closest('dialog').open;
  let rows=[],version=0;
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
    const list=importPreview(rows,space.contacts,el('import-country').value),ready=list.filter(c=>c.data).length;
    say(`${ready} new · ${list.length-ready} skipped. Review the primary email and phone before adding. No messages are sent.`);
    el('import-preview').innerHTML=`<div class="import-list">${list.map(({data,name,reason},i)=>data?
      `<label><input type="checkbox" value="${i}" checked> ${esc(data.name)} · ${esc([data.email,data.phone].filter(Boolean).join(' · '))}</label>`:
      `<p>${esc(name)} · ${esc(reason)}</p>`).join('')}</div>${ready?'<button class="btn primary" id="import-save">Add selected to contacts</button>':''}`;
    const save=el('import-save');if(!save)return;
    save.onclick=async()=>{
      const contacts=[...el('import-preview').querySelectorAll('input:checked')].map(n=>list[Number(n.value)].data);
      if(!contacts.length){say('Select at least one contact.');return;}
      save.disabled=true;
      try{const r=await api('contact-import',{contacts});await sync();
        if(active())root.closest('dialog').close();
        refresh(`${r.added} contacts added · ${r.duplicates} already in your book.`);
      }catch(err){say(err.message);save.disabled=false;}
    };
  }
  async function load(read){
    const seq=++version;rows=[];el('import-preview').replaceChildren();say('Reading contacts…');
    try{const result=await read();if(!active()||seq!==version)return;rows=result;preview();}
    catch(err){if(active()&&seq===version)say(err.name==='AbortError'?'Selection cancelled.':err.name==='NotAllowedError'?'Device access was not granted. Try again or choose a vCard file.':err.message,err.code==='csv-headers');}
  }
  el('import-country').onchange=()=>{if(rows.length)preview();};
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
