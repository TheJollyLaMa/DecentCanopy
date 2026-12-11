import {EMBEDDED,studioFetch} from './studio-url.mjs';

const jobs=new WeakMap(),urls=new WeakMap();
const selector='[data-api-src],[data-api-href]';

function release(node){
  if(!(node instanceof Element))return;
  for(const element of [node,...node.querySelectorAll(selector)]){
    jobs.get(element)?.controller.abort();
    const url=urls.get(element);
    if(url){URL.revokeObjectURL(url);urls.delete(element);}
  }
}

async function load(element,attribute){
  const path=element.getAttribute(attribute);
  if(!path?.startsWith('/api/'))return;
  const prior=jobs.get(element);
  if(prior?.path===path)return;
  prior?.controller.abort();
  const previous=urls.get(element);
  if(previous){URL.revokeObjectURL(previous);urls.delete(element);element.removeAttribute(attribute==='data-api-src'?'src':'href');}
  const controller=new AbortController(),job={path,controller};
  jobs.set(element,job);
  if(element instanceof HTMLAnchorElement)element.setAttribute('aria-disabled','true');
  try{
    if(!EMBEDDED){
      element[attribute==='data-api-src'?'src':'href']=path;
      element.removeAttribute(attribute);
      element.removeAttribute('aria-disabled');
      return;
    }
    const response=await studioFetch(path,{cache:'no-store',signal:controller.signal});
    if(!response.ok)throw Error(`Studio resource unavailable (${response.status}).`);
    const objectUrl=URL.createObjectURL(await response.blob());
    if(!element.isConnected||element.getAttribute(attribute)!==path){URL.revokeObjectURL(objectUrl);return;}
    urls.set(element,objectUrl);
    if(element instanceof HTMLIFrameElement)element.setAttribute('sandbox','');
    element[attribute==='data-api-src'?'src':'href']=objectUrl;
    element.removeAttribute(attribute);
    element.removeAttribute('data-api-error');
    element.removeAttribute('aria-disabled');
  }catch(error){
    if(error.name==='AbortError')return;
    if(element.isConnected&&element.getAttribute(attribute)===path){
      element.dataset.apiError=error.message;
      element.title=element.title||error.message;
      if(element instanceof HTMLAnchorElement)element.removeAttribute('aria-disabled');
      console.error(`DReach resource unavailable: ${path} (${error.message})`);
    }
  }finally{
    if(jobs.get(element)===job)jobs.delete(element);
  }
}

function scan(node){
  if(!(node instanceof Element))return;
  const elements=[...(node.matches(selector)?[node]:[]),...node.querySelectorAll(selector)];
  for(const element of elements){
    if(element.hasAttribute('data-api-src'))void load(element,'data-api-src');
    else void load(element,'data-api-href');
  }
}

export function wireApiResources(root=document){
  const observer=new MutationObserver(records=>{
    for(const record of records){
      if(record.type==='attributes')scan(record.target);
      for(const node of record.removedNodes)release(node);
      for(const node of record.addedNodes)scan(node);
    }
  });
  observer.observe(root.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-api-src','data-api-href']});
  scan(root.body);
  return observer;
}
