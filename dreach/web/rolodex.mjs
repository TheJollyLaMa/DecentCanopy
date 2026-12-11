import {icon} from './icons.mjs';

const calm=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
// A left/right scroll-snap strip that draws a few cards at a time and adds more as the end nears.
export function mountRolodex(root,{items,card,label='Contacts',unit='contact',batch=5,empty='Nothing here yet.'}){
  root.classList.add('rolodex');
  if(!items.length){root.innerHTML=`<p class="empty">${empty}</p>`;return {shown:()=>0};}
  root.innerHTML=`<div class="rolo-frame"><button type="button" class="rolo-nav" data-dir="-1" aria-label="Previous ${unit}s">${icon('next')}</button>
    <div class="rolo-track" role="list" tabindex="0" aria-label="${label}"><span class="rolo-end" aria-hidden="true"></span></div>
    <button type="button" class="rolo-nav" data-dir="1" aria-label="Next ${unit}s">${icon('next')}</button></div><p class="rolo-count" role="status"></p>`;
  const track=root.querySelector('.rolo-track'),end=root.querySelector('.rolo-end'),count=root.querySelector('.rolo-count'),
    [prev,next]=root.querySelectorAll('.rolo-nav');
  let shown=0;
  const plural=n=>`${n} ${unit}${n===1?'':'s'}`;
  function edges(){
    prev.disabled=track.scrollLeft<=2;
    next.disabled=shown>=items.length&&track.scrollLeft+track.clientWidth>=track.scrollWidth-2;
  }
  function more(){
    if(shown>=items.length)return;
    const html=items.slice(shown,shown+batch).map(i=>`<article class="rolo-card" role="listitem">${card(i)}</article>`).join('');
    end.insertAdjacentHTML('beforebegin',html);shown=Math.min(items.length,shown+batch);
    count.textContent=shown<items.length?`Showing ${shown} of ${plural(items.length)}`:plural(items.length);
    edges();
  }
  const nearEnd=()=>track.scrollLeft+track.clientWidth>=track.scrollWidth-180;
  more();
  if('IntersectionObserver' in globalThis){
    const watch=new IntersectionObserver(entries=>{
      if(!root.isConnected){watch.disconnect();return;}
      if(entries.some(e=>e.isIntersecting)&&shown<items.length){more();watch.unobserve(end);watch.observe(end);}
    },{root:track,rootMargin:'0px 180px 0px 0px'});
    watch.observe(end);
  }else track.addEventListener('scroll',()=>{if(nearEnd())more();},{passive:true});
  let frame=0;
  track.addEventListener('scroll',()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(edges);},{passive:true});
  root.addEventListener('click',e=>{
    const b=e.target.closest('.rolo-nav');if(!b||!root.contains(b))return;
    if(Number(b.dataset.dir)>0&&nearEnd())more();
    track.scrollBy({left:Number(b.dataset.dir)*track.clientWidth*.85,behavior:calm()?'auto':'smooth'});
  });
  return {shown:()=>shown};
}
