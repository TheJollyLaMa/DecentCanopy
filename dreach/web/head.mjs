import {walletMark} from './links.mjs';

const $=s=>document.querySelector(s);
const SVG='http://www.w3.org/2000/svg';
const center=r=>r&&r.width?{x:r.left+r.width/2,y:r.top+r.height/2}:null;
let frame=0;

/** Decent head wiring: IPFS construction popup, About title, straddling tabs and pulsing wires. */
export function mountHead({about}){
  const head=$('.decent-head'),ipfs=$('#ipfs-button'),box=$('#ipfs-dialog');
  ipfs.onclick=()=>{if(!box.open)box.showModal();};
  box.addEventListener('close',()=>ipfs.focus());
  box.addEventListener('click',e=>{
    if(e.target!==box)return;
    const r=box.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)box.close();
  });
  $('#head-title').onclick=()=>about();
  const redraw=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(layout);};
  new ResizeObserver(redraw).observe(head);
  new MutationObserver(redraw).observe($('.head-row'),{subtree:true,childList:true,attributes:true,attributeFilter:['hidden']});
  document.fonts?.ready.then(redraw);
  redraw();
}

/** Connected wallet under the pyramid, using the Decent wallet fallback mark. */
export function headWallet(address,ens=''){
  const slot=$('#head-wallet'),mark=walletMark(address),value=mark?address:'';
  if(!slot||slot.dataset.address===value&&slot.dataset.ens===ens)return;
  slot.dataset.address=value;slot.hidden=!mark;
  slot.innerHTML=mark?`<span class="sr-only">Connected wallet ${address.slice(0,6)}…${address.slice(-4)}</span><span aria-hidden="true">${mark}</span>`:'';
  slot.dataset.ens=ens;
  if(mark&&ens)slot.prepend(document.createTextNode(`${ens} `));
}

function layout(){
  const head=$('.decent-head'),sky=$('.head-sky'),svg=$('.head-wires'),tabs=$('.head-tabs');
  head.style.setProperty('--tab-half',`${Math.round(tabs.offsetHeight/2)}px`);
  const box=sky.getBoundingClientRect();
  const local=p=>p&&{x:p.x-box.left,y:p.y-box.top};
  const visible=el=>el&&el.offsetParent!==null?el:null;
  const at=el=>local(center(visible(el)?.getBoundingClientRect()));
  const title=visible($('#head-title'))?.getBoundingClientRect();
  const edge=side=>title&&local({x:side<0?title.left+4:title.right-4,y:title.top+title.height/2});
  const heart=title&&local(center(title));
  if(heart){sky.style.setProperty('--title-x',`${heart.x.toFixed(0)}px`);sky.style.setProperty('--title-y',`${heart.y.toFixed(0)}px`);}
  const ipfs=at($('#ipfs-button')),wallet=at($('#connect-pyramid'));
  const left=at($('#ankh-left .ankh-coin'))||edge(-1),right=at($('#ankh-right .ankh-coin'))||edge(1);
  svg.setAttribute('viewBox',`0 0 ${box.width.toFixed(0)} ${box.height.toFixed(0)}`);
  svg.replaceChildren();
  const lanes=[[ipfs,left,-16],[right,wallet,-16],[ipfs,left,20],[right,wallet,20],[ipfs,wallet,box.height*.36]];
  lanes.forEach(([from,to,bend],i)=>{
    if(!from||!to)return;
    const mid={x:(from.x+to.x)/2,y:(from.y+to.y)/2+bend};
    const d=`M${from.x.toFixed(1)} ${from.y.toFixed(1)}Q${mid.x.toFixed(1)} ${mid.y.toFixed(1)} ${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
    for(const kind of ['wire','wire pulse']){
      const path=document.createElementNS(SVG,'path');
      path.setAttribute('d',d);path.setAttribute('class',`${kind} lane-${i}`);
      svg.append(path);
    }
    const node=document.createElementNS(SVG,'circle');
    node.setAttribute('cx',((from.x+2*mid.x+to.x)/4).toFixed(1));node.setAttribute('cy',((from.y+2*mid.y+to.y)/4).toFixed(1));
    node.setAttribute('r','2.4');node.setAttribute('class',`node lane-${i}`);
    svg.append(node);
  });
}
