import {ensOK} from './contact-data.mjs';
import {studioFetch} from './studio-url.mjs';

const kinds=['header','avatar'],label=k=>k==='header'?'Banner':'Avatar';
export const savedArtUrl=(id,kind)=>`/api/project-art/${encodeURIComponent(id)}/${kind}`;
export function artFields(){
  return `<label class="solo"><input name="art" type="checkbox"> Use the ENS avatar &amp; banner as project art</label>
    <label class="field" data-art-name hidden>Artwork ENS (only if different)<input name="artEns" maxlength="255" placeholder="Use the project ENS"></label>
    <div class="art-slots">${kinds.map(k=>`<div data-slot="${k}">
      <div class="art-thumb ${k}"><img alt="${label(k)} preview" hidden></div>
      <small role="status"></small><label class="field">${label(k)} file (optional)<input type="file" accept="image/jpeg,image/png,image/webp,image/gif"></label>
      <button type="button" class="mini" hidden>Clear replacement</button></div>`).join('')}</div>`;
}
function dataURL(blob){
  return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('Could not read image.'));r.readAsDataURL(blob);});
}
export function mountArt(f){
  const {ens,art,artEns}=f.elements,slots=kinds.map(kind=>{
    const box=f.querySelector(`[data-slot="${kind}"]`);
    return {kind,img:box.querySelector('img'),status:box.querySelector('small'),input:box.querySelector('input'),clear:box.querySelector('button')};
  });
  let project;
  function render(slot){
    const {kind,img,status,input,clear}=slot,name=(artEns.value.trim()||ens.value.trim()).toLowerCase();
    const prior=project?.artKinds.includes(kind),origin=project?.artSources?.[kind]||'ens';
    const file=input.files[0],useSaved=prior&&(origin==='upload'?!slot.cleared:art.checked&&name===(project.artEns||project.ens));
    const source=file?'upload':useSaved?'keep':art.checked&&ensOK.test(name)?'ens':'';
    const key=file||[project?.id,source,source==='ens'?name:''].join(':');if(slot.key===key)return;
    slot.key=key;slot.controller?.abort();slot.value=null;slot.error='';slot.pending=false;
    img.hidden=true;img.removeAttribute('src');img.removeAttribute('data-api-src');status.textContent='';clear.hidden=!(file||useSaved&&origin==='upload');
    if(!source)return;
    if(source==='keep'){img.dataset.apiSrc=savedArtUrl(project.id,kind);img.hidden=false;slot.value='keep';return;}
    const controller=new AbortController();slot.controller=controller;slot.pending=true;
    status.textContent=`Loading ${label(kind).toLowerCase()}…`;
    (async()=>{
      let blob=file;
      if(!file){
        const r=await studioFetch(`/api/ens-art?${new URLSearchParams({name,kind})}`,{signal:controller.signal,cache:'no-store'});
        if(r.status===404){if(!controller.signal.aborted)status.textContent=`No ENS ${label(kind).toLowerCase()} found.`;return;}
        if(!r.ok)throw Error((await r.text())||'ENS image unavailable.');
        blob=await r.blob();
      }
      if(!['image/png','image/jpeg','image/webp','image/gif'].includes(blob.type)||blob.size>3*1024*1024)throw Error('Choose a PNG, JPEG, WebP or GIF up to 3 MB.');
      const url=await dataURL(blob),probe=new Image();probe.src=url;await probe.decode();
      if(controller.signal.aborted||!f.isConnected)return;
      img.src=url;img.hidden=false;slot.value={source,type:blob.type,data:url.slice(url.indexOf(',')+1)};
      status.textContent=source==='upload'?'Your file':name;
    })().catch(e=>{
      if(!controller.signal.aborted){slot.error=`${label(kind)}: ${e.message}`;status.textContent=slot.error;}
    }).finally(()=>{if(!controller.signal.aborted)slot.pending=false;});
  }
  function update(){f.querySelector('[data-art-name]').hidden=!art.checked;slots.forEach(render);}
  for(const s of slots){
    s.input.onchange=()=>render(s);
    s.clear.onclick=()=>{s.cleared=true;s.input.value='';render(s);};
  }
  art.addEventListener('change',update);ens.addEventListener('input',update);artEns.addEventListener('input',update);
  return {update,reset(p){project=p;slots.forEach(s=>{s.cleared=false;s.key=null;});update();},
    draftState(){return Object.fromEntries(slots.map(s=>[s.kind,{file:!!s.input.files[0],cleared:!!s.cleared}]));},
    async restore(state,load,current){
      for(const s of slots){
        const v=state[s.kind];if(!v)continue;
        s.cleared=v.cleared;
        if(v.file){
          const file=await load(s.kind);if(!current())return;
          if(!file){s.error=`Re-select or clear the ${label(s.kind)} file; the browser did not retain it.`;
            s.key=null;s.clear.hidden=false;s.status.textContent=s.error;throw Error(s.error);}
          const data=new DataTransfer();data.items.add(file);s.input.files=data.files;
        }
      }
      if(current())update();
    },
    selection(){
      if(art.checked&&!ensOK.test(artEns.value.trim()||ens.value.trim()))throw Error('Enter a valid ENS name for the artwork or uncheck ENS art.');
      for(const s of slots){if(s.pending)throw Error('Wait for the artwork preview before saving.');if(s.error)throw Error(s.error);}
      return Object.fromEntries(slots.filter(s=>s.value).map(s=>[s.kind,s.value]));
    }};
}
