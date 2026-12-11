// Entirely intercepted, including the loopback site. No listening server or wallet.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { ethers as eth } from '../../relay/node_modules/ethers/lib.esm/index.js';
import model from '../../scripts/supporter-dnft-model.js';
import W from '../../scripts/ledger-weave.js';
import { NFT, MINTER } from '../../scripts/creator-history-index.mjs';
import { profiles, trades, edition } from '../fixtures/creator-trees.mjs';
const require = createRequire(import.meta.url), {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../../',import.meta.url), base = 'http://127.0.0.1:41877';
const f = await profiles({includeBundled:true}), {block,proofs,rows} = await trades(f);
const creator = w=>`decent-creator:${w}`, steward = W.BUSKING.split(':')[1];
const {collect,publicScope} = require('../../relay/ledger-threads');
const {rpc,pay,add} = require('../fixtures/base-threads.cjs').fixture();
pay(f.b,'dbusk-pinners',rpc.head-3,1);
add('ContributorApprovalUpdated',[f.b,eth.id('unknown handle'),true],rpc.head-3,2);
const feed = await collect({provider:rpc,watch:publicScope(f.index,eth.verifyMessage)});
const data = structuredClone(require('../../data/supporter-dnfts.json')), token = data.tokens.find(t=>t.tokenId==='79' && t.chainId===8453);
data.tokens = ['901','902','903'].map(tokenId=>{
  const t = {...token,tokenId,creator:MINTER,properties:{},projects:[],name:'Fixture edition',metadataUri:'ipfs://fixture',image:'',listings:[]};
  return {...t,id:model.tokenKey(t)};
});
Object.assign(data,model.indexTokens(data.tokens));
const iface = new eth.Interface(['function balanceOfBatch(address[],uint256[]) view returns(uint256[])']);
const reads = [], errors = [];
let unavailable = false, missingProfiles = false;
function jsonRpc(call) {
  const {id,method,params} = call;
  let result;
  if (method === 'eth_chainId') result='0x2105';
  if (method === 'eth_getBlockByNumber' && params[0] === 'latest') result={
    number:eth.toQuantity(block+2),hash:eth.id('balance block'),parentHash:eth.id('balance parent'),nonce:'0x0000000000000000',
    timestamp:eth.toQuantity(Math.floor(Date.now()/1000)),difficulty:'0x0',gasLimit:'0x1000000',gasUsed:'0x0',extraData:'0x',transactions:[]};
  if (method === 'eth_call' && params[0]?.to.toLowerCase() === NFT && params[0]?.data.startsWith(iface.getFunction('balanceOfBatch').selector)) {
    const [wallets,ids] = iface.decodeFunctionData('balanceOfBatch',params[0].data);
    assert.ok(ids.every(id=>[901n,902n,903n].includes(id)) && wallets.every(a=>a===wallets[0]));
    assert.equal(params[1],eth.toQuantity(block+2));
    reads.push(wallets[0].toLowerCase());
    result = iface.encodeFunctionResult('balanceOfBatch',[ids.map(()=>wallets[0].toLowerCase()===f.b ? 2n : 0n)]);
  }
  return result && !unavailable ? {jsonrpc:'2.0',id,result} : {jsonrpc:'2.0',id,error:{code:-32000,message:'Fixture: unavailable'}};
}
const mime = {js:'text/javascript',mjs:'text/javascript',css:'text/css',html:'text/html',json:'application/json',
  webp:'image/webp',gif:'image/gif',png:'image/png',svg:'image/svg+xml',mp4:'video/mp4'};
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({viewport:{width:1280,height:840},reducedMotion:'reduce',serviceWorkers:'block'});
  await ctx.addInitScript(()=>{
    localStorage.setItem('decentcanopy-tour-v1','done');
    const proto = CanvasRenderingContext2D.prototype, {stroke,clearRect,moveTo,quadraticCurveTo} = proto;
    const screen = (ctx,x,y) => new DOMPoint(x,y).matrixTransform(ctx.getTransform());
    proto.clearRect = function(...args) {
      if (this.canvas.id==='spiral-canvas') { window.sandEdges=[]; window.payoutEdges=[]; window.agencyEdges=[]; }
      return clearRect.apply(this,args);
    };
    proto.moveTo = function(x,y) { this.edgeStart=screen(this,x,y); this.edgeEnd=null; return moveTo.call(this,x,y); };
    proto.quadraticCurveTo = function(cx,cy,x,y) { this.edgeEnd=screen(this,x,y); return quadraticCurveTo.call(this,cx,cy,x,y); };
    CanvasRenderingContext2D.prototype.stroke = function(...args) {
      if (this.canvas.id==='spiral-canvas' && /^rgba?\(217,\s*198,\s*158[,)]/.test(this.strokeStyle)) {
        window.treeStrokes=(window.treeStrokes||0)+1;
        if (this.edgeStart && this.edgeEnd) window.sandEdges.push([this.edgeStart,this.edgeEnd]);
      }
      if (this.canvas.id==='spiral-canvas' && this.edgeEnd && /^rgba?\(105,\s*255,\s*205[,)]/.test(this.strokeStyle))
        window.payoutEdges.push([this.edgeStart,this.edgeEnd]);
      if (this.canvas.id==='spiral-canvas' && this.edgeEnd && /^rgba?\(241,\s*189,\s*101[,)]/.test(this.strokeStyle))
        window.agencyEdges.push([this.edgeStart,this.edgeEnd]);
      return stroke.apply(this,args);
    };
  });
  await ctx.route('**/*',async route=>{
    const request=route.request(), url=new URL(request.url()), p=url.pathname;
    const js=body=>route.fulfill({body,contentType:'text/javascript'});
    if (url.hostname==='cdn.jsdelivr.net' && p.endsWith('/ethers.umd.min.js'))
      return js(await readFile(new URL('relay/node_modules/ethers/dist/ethers.umd.min.js',root)));
    if (model.CHAINS[8453].rpcs.includes(url.origin) && request.method()==='POST') {
      const call=request.postDataJSON();
      return route.fulfill({json:Array.isArray(call) ? call.map(jsonRpc) : jsonRpc(call)});
    }
    if (url.origin!==base) return route.abort();
    if (p==='/data/decent-creators.json') return route.fulfill(missingProfiles ? {status:503} : {json:f.index});
    if (p==='/data/supporter-dnfts.json') return route.fulfill({json:data});
    if (p==='/ledger/threads') return route.fulfill(unavailable ? {status:503} : {json:feed});
    // Stub discovery at its IO boundary, not the graph/projection or UI.
    if (p.endsWith('/supporter-connections.mjs') && !url.search) return js(`
      export * from './supporter-connections.mjs?real';
      import {supportGraph} from './supporter-connections.mjs?real';
      export async function loadSupportGraph(nodes,eth) {
        if (!(await fetch('/fixture-purchases')).ok) throw Error('Offline');
        return {...supportGraph(nodes,${JSON.stringify(proofs)},eth),through:${block+1}};
      }`);
    if (p==='/fixture-purchases') return route.fulfill({status:unavailable ? 503 : 200,body:''});
    if (p.endsWith('/creator-sale-inventory.mjs') && !url.searchParams.has('fixture-real')) return js(`
      export * from './creator-sale-inventory.mjs?fixture-real';
      import {canopySupporters} from './canopy-emblems.mjs';
      export async function readOrbit(wallet){
        const record=${JSON.stringify(f.index.creators.map(c=>c.record))}.find(r=>r.wallet===wallet);
        const rows=wallet==='${steward}' ? canopySupporters.filter(e=>['75','79'].includes(e.tokenId)).map(e=>({
          collection:'${NFT}',tokenId:e.tokenId,metadataURI:'ipfs://'+e.cid,title:e.name,href:e.url,quantity:'1',symbol:'USDC',decimals:6,
          market:new URL(e.url).searchParams.get('escrow'),listingId:new URL(e.url).searchParams.get('listingId'),
          priceUnits:new URL(e.url).searchParams.get('priceUSDC'),source:'Official collection escrow'})) : [];
        return {record,rows,expiresAt:Date.now()+90000};
      }`);
    if (p.endsWith('/creator-history-reader.mjs')) return js(`
      export const releaseHints=async w=>({hints:w==='${f.b}'?[{tx:'${proofs[0].tx}',block:${block}}]:[]});
      export const recentWindow=async()=>({from:0,hints:[]}),indexedHints=async()=>[];
      export const verifyPage=async()=>({rows:${JSON.stringify(rows)},unresolved:0,unavailable:[]});`);
    const file=p==='/'?'index.html':p.slice(1);
    if (request.method()!=='GET' || !/^(?:index\.html|community-rewards\.json|payroll-assets\.json|(?:scripts|styles|assets|data)\/[\w./-]+)$/.test(file)) return route.abort();
    try { return await route.fulfill({body:await readFile(new URL(file,root)),contentType:mime[file.split('.').at(-1)] || 'application/octet-stream'}); }
    catch { return route.fulfill({status:404}); }
  });
  const page=await ctx.newPage(); page.on('pageerror',e=>errors.push(e.message));
  const inventoryErrors=[];
  page.on('console',msg=>{ if(msg.text().includes('[Canopy sale orbit]')) inventoryErrors.push(msg.text()); });
  page.setDefaultTimeout(9000);
  const open = id => page.goto(base+'/?'+new URLSearchParams({canopy:'creators',view:'1',focus:'1',details:'1',entity:id}),{waitUntil:'domcontentloaded'});
  const panel=page.locator('#details-panel.open'), tree=panel.locator('[data-creator-paths]');
  const show=async()=>{ await tree.locator('summary').press('Enter'); };
  const peer=w=>tree.locator(`[data-peer="${creator(w)}"]`);
  await open(creator(f.b)); await show();
  await peer(f.a).getByText(/Separate receipt evidence: gift/).waitFor();
  await peer(f.a).getByText(/Separate receipt evidence: purchase/).waitFor();
  assert.deepEqual(new Set(reads),new Set([f.b]),'opening one signer did not query other signer balances');
  assert.match(await peer(f.a).innerText(),/Only that side signed/);
  assert.match(await peer(f.a).innerText(),/Same Base contract/);
  assert.equal(await peer(f.a).getByText('Same repository',{exact:true}).count(),0);
  assert.equal(await peer(f.c).count(),0);
  assert.equal(await tree.locator(`[data-related-node="${edition('903')}"]`).count(),0);
  await peer(steward).getByText('Paid from IPFS pinning fund',{exact:true}).waitFor();
  assert.doesNotMatch(await tree.innerText(),/Router permission granted/);
  assert.match(await peer(steward).getByRole('link',{name:'Base receipt · log 1'}).getAttribute('href'),/basescan.org\/tx\/0x\w{64}#eventlog$/);
  const openAda = peer(f.a).getByRole('button',{name:'Open Ada’s tree'});
  await openAda.focus(); await page.evaluate(()=>CanopyLedgerThreads.refresh());
  assert.ok(await openAda.evaluate(b=>b===document.activeElement));
  await openAda.press('Enter'); await panel.getByRole('heading',{name:'Ada',exact:true}).waitFor();
  assert.ok(await panel.locator('h2').evaluate(h=>h===document.activeElement));
  await show(); await peer(f.b).getByText(/Separate receipt evidence: gift/).waitFor();
  await peer(steward).getByText('Same repository',{exact:true}).waitFor();
  await page.setViewportSize({width:360,height:780});
  assert.ok(await panel.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  const giftRow=peer(f.b).locator('li').filter({hasText:'Separate receipt evidence: gift'});
  await giftRow.locator(`[data-related-node="${edition('901')}"]`).press('Enter');
  await panel.getByRole('heading',{name:'Supporter #901',exact:true}).waitFor();
  await panel.getByRole('button',{name:'Held at last balance check by · Bea'}).press('Enter');
  await show(); await peer(f.a).getByText('Confirmed edition purchase',{exact:true}).waitFor();
  await page.waitForFunction(()=>window.treeStrokes>0);
  unavailable=true;
  await page.evaluate(async()=>{ await CanopyLedgerThreads.refresh(); document.getElementById('support-history-status').previousElementSibling.click(); });
  await tree.getByText(/Purchase history unknown or out of date/).waitFor();
  assert.doesNotMatch(await tree.innerText(),/Paid from IPFS pinning fund|Confirmed edition purchase/);
  await page.evaluate(()=>window.dispatchEvent(new Event('offline')));
  await tree.getByText(/Current signer holdings unknown/).waitFor();
  assert.doesNotMatch(await tree.innerText(),/Observed edition holding/);
  assert.match(await peer(f.a).innerText(),/Explicit project association/);
  await open(creator(f.c)); await show();
  await tree.getByText(/No paths in the available evidence/).waitFor();
  await page.setViewportSize({width:1440,height:1000});
  await page.goto(base+'/?canopy=creators&view=1',{waitUntil:'domcontentloaded'});
  const ring=page.getByRole('group',{name:'TheJollyLaMa sale orbit'});
  const exactEndpoints=async () => page.waitForFunction(ids=>{
    const center = el => {
      const box=el?.getBoundingClientRect(), canvas=document.querySelector('#spiral-canvas').getBoundingClientRect();
      return box && {x:box.x+box.width/2-canvas.x,y:box.y+box.height/2-canvas.y};
    };
    const near=(a,b)=>a && b && Math.hypot(a.x-b.x,a.y-b.y)<1.6;
    const holder=center(document.querySelector('[aria-label="Withinthevacuum sale orbit"]'));
    const issuer=center(document.querySelector('[aria-label="TheJollyLaMa sale orbit"]'));
    return ids.every(id=>{
      const coins=document.querySelectorAll(`[data-edition="${id}"]`), coin=center(coins[0]);
      return coins.length===1 && window.sandEdges?.some(([a,b])=>near(a,holder)&&near(b,coin)) &&
        window.sandEdges.some(([a,b])=>near(a,coin)&&near(b,issuer));
    });
  },['75','79','83'].map(edition));
  await exactEndpoints();
  const holder = creator('0x405bb3cdf23833bb27bad6629b7cd4f01688235f'), projects=[W.BUSKING,W.CANOPY,'office-project:decent-outreach'];
  const pyramid='office-project:decent-agency';
  const pilot=await page.waitForFunction(({holder,pyramid,edition})=>{
    const graph=CanopyWeave.currentGraph(), share=graph.associations.find(e=>e.source===pyramid && e.target===edition && e.type==='agency-mint-share');
    const payouts=graph.associations.filter(e=>e.target===holder && e.type==='ledger-payout');
    const coin=document.querySelector('[aria-label="Withinthevacuum sale orbit"]')?.querySelector(`[data-edition="${edition}"]`);
    return share && coin && payouts.length && {share,payouts:payouts.map(e=>({ledger:e.source,labels:e.evidence.map(r=>r.label)}))};
  },{holder,pyramid,edition:edition('85')});
  const {share,payouts}=await pilot.jsonValue();
  assert.match(share.note,/88 of 888/);
  assert.ok(payouts.find(p=>p.ledger===W.cid(W.ROUTER))?.labels.includes('Paid from Playback fund'));
  assert.ok(payouts.find(p=>p.ledger===W.cid(W.ESCROW))?.labels.includes('Performer fee claimed'));
  const contracts=payouts.map(p=>p.ledger);
  await page.evaluate(({holder,projects,pyramid,contracts})=>{
    const graph=window.CanopyRepositoryActivity, curve=graph.curve, ctx=document.querySelector('#spiral-canvas').getContext('2d');
    window.projectCenters={};
    graph.curve=(a,b,p)=>{
      if (a.id===holder && projects.includes(b.id)) window.projectCenters[b.id]=new DOMPoint(b.x,b.y).matrixTransform(ctx.getTransform());
      if (a.id===pyramid || contracts.includes(a.id) && b.id===holder) window.projectCenters[a.id]=new DOMPoint(a.x,a.y).matrixTransform(ctx.getTransform());
      return curve(a,b,p);
    };
  },{holder,projects,pyramid,contracts});
  const canvas=page.locator('#spiral-canvas');
  await canvas.scrollIntoViewIfNeeded();
  const point=await canvas.evaluate(el=>{
    for(let y=100;y<innerHeight-60;y+=40) for(let x=80;x<innerWidth-80;x+=80)
      if ([0,20,40].every(d=>document.elementFromPoint(x+d,y)===el)) return {x,y};
    throw new Error('No visible canvas drag area');
  });
  const position=()=>ring.evaluate(el=>el.style.transform);
  const compactPosition=await position();
  await page.mouse.move(point.x,point.y);
  await page.mouse.down(); await page.mouse.move(point.x+40,point.y,{steps:4}); await page.mouse.up();
  await page.waitForFunction(before=>document.querySelector('[aria-label="TheJollyLaMa sale orbit"]').style.transform!==before,compactPosition);
  await exactEndpoints();
  await page.waitForFunction(({pyramid,contracts,edition})=>{
    const canvas=document.querySelector('#spiral-canvas').getBoundingClientRect();
    const center=el=>{const r=el?.getBoundingClientRect();return r&&{x:r.x+r.width/2-canvas.x,y:r.y+r.height/2-canvas.y};};
    const holder=center(document.querySelector('[aria-label="Withinthevacuum sale orbit"]'));
    const coin=center(document.querySelector(`[data-edition="${edition}"]`));
    const near=(a,b)=>a&&b&&Math.hypot(a.x-b.x,a.y-b.y)<1.6;
    return window.sandEdges.some(([a,b])=>near(a,window.projectCenters[pyramid]) && near(b,coin)) &&
      window.agencyEdges.some(([a,b])=>near(a,window.projectCenters[pyramid]) && near(b,holder)) &&
      contracts.every(id=>window.payoutEdges.some(([a,b])=>near(a,window.projectCenters[id]) && near(b,holder)));
  },{pyramid,contracts,edition:edition('85')});
  const panned=await position();
  await page.mouse.wheel(0,-60);
  await page.waitForFunction(before=>document.querySelector('[aria-label="TheJollyLaMa sale orbit"]').style.transform!==before,panned);
  await exactEndpoints();
  await ring.locator('.creator-sale-badge').focus();
  await ring.locator('[aria-haspopup="dialog"][data-edition]').first().waitFor().catch(async error=>{
    throw new Error(`Listed orbit: ${await ring.locator('button').evaluateAll(bs=>bs.map(b=>b.getAttribute('aria-label')))}; ${[...inventoryErrors,...errors].join('; ')}`,{cause:error});
  });
  await exactEndpoints();
  await page.waitForFunction(ids=>{
    const box=document.querySelector('[aria-label="Withinthevacuum sale orbit"]').getBoundingClientRect();
    const canvas=document.querySelector('#spiral-canvas').getBoundingClientRect();
    return ids.every(id=>window.projectCenters[id] && window.sandEdges.some(([a,b])=>
      Math.hypot(a.x-box.x+canvas.x,a.y-box.y+canvas.y)<1.6 && Math.hypot(b.x-window.projectCenters[id].x,b.y-window.projectCenters[id].y)<1));
  },projects);
  assert.deepEqual(await page.evaluate(holder=>CanopyWeave.currentGraph().associations
    .filter(e=>e.source===holder && e.type==='supports-project').map(e=>e.target).sort(),holder),
    projects.sort());
  await ring.locator(`[data-edition="${edition('79')}"]`).press('Enter');
  await page.locator('.creator-sale-dialog[open] .creator-sale-buy').waitFor();
  await page.keyboard.press('Escape');
  await ring.locator(`[data-edition="${edition('83')}"]`).press('Enter');
  await panel.getByRole('heading',{name:'Supporter #83',exact:true}).waitFor();
  assert.equal(await page.locator('.creator-sale-dialog[open]').count(),0);
  await page.locator('#spiral-track-filter').selectOption('edition');
  await ring.locator(`[data-edition="${edition('83')}"]`).waitFor();
  await open(pyramid);
  await panel.getByRole('heading',{name:'A Decent Agency',exact:true}).waitFor();
  assert.match(await panel.locator('.project-passport').innerText(),/Current steward: TheJollyLaMa/);
  assert.equal(await panel.locator('[data-project-edition-offers],[data-office-adopt],[data-creator-studio]').count(),0);
  await panel.locator('[data-project-leaf="editions"] summary').click();
  await panel.getByRole('link',{name:'Edition #79 on Base ↗'}).waitFor();
  await panel.locator('[data-project-mint-shares]').getByText(/Received 88 of 888/).waitFor();
  await panel.locator('[data-agency-network-tree] > summary').click();
  const agencyPeer=panel.locator(`[data-peer="${holder}"]`);
  await agencyPeer.locator('summary').click();
  await agencyPeer.getByText('Performer fee claimed',{exact:true}).waitFor();
  assert.equal(await panel.locator(`[data-peer="${creator(f.c)}"]`).count(),0);
  await agencyPeer.getByRole('button',{name:'Open Withinthevacuum’s tree'}).click();
  await panel.getByRole('heading',{name:'Withinthevacuum',exact:true}).waitFor();
  missingProfiles=true; await open(creator(f.b)); await page.waitForFunction(()=>!!window.CanopyWeave?.currentGraph);
  assert.ok(await page.evaluate(()=>!CanopyWeave.currentGraph().associations.some(e=>e.type==='creator-path')));
  assert.deepEqual(errors,[]);
  console.log('PASS: creator evidence, offline receipts and orbit geometry; distinct pyramid → #85 and pyramid → recipient strokes, Agency passport, portfolio and peer navigation. All requests intercepted.');
} finally { await browser.close(); }
