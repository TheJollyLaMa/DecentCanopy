// Public production index + one ephemeral creator, fully intercepted RPC and relay.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require=createRequire(import.meta.url), { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const eth=require('../../relay/node_modules/ethers'), W=require('../../scripts/ledger-weave'), R=require('../../scripts/creator-records');
const {createRelay}=require('../../relay/server'), {fixture}=require('../fixtures/base-threads.cjs');
const index=structuredClone(require('../../data/decent-creators.json')), base=new URL(process.env.CANOPY_URL || 'http://127.0.0.1:41873/DecentCanopy/');
assert.equal(base.hostname,'127.0.0.1');
const signer=eth.Wallet.createRandom(), wallet=signer.address.toLowerCase();
const r=R.validate({format:'decentcanopy-creator',version:2,consent:true,wallet,name:'Fixture performer',bio:'No linked repositories.',
  projects:[],funding:[],funds:[],journey:[],updatedAt:new Date().toISOString(),previousCid:null,revision:1});
const msg=R.message(r);
index.creators.push({record:r,message:msg,signature:await signer.signMessage(msg),cid:'bafy'+'c'.repeat(50),publishedAt:r.updatedAt});
const {rpc,pay,add,now}=fixture(Date.now()-45000);
let clock=now, offline=false;
pay(wallet,'dbusk-pinners',rpc.head-3,0);
const relay=createRelay({token:'fixture',repository:'fixture/canopy',allowedOrigins:[base.origin],verifyMessage:eth.verifyMessage,ledgerProvider:rpc,
  now:()=>clock,fetchImpl:async url=>{assert.ok(url.endsWith('/contents/data/decent-creators.json?ref=main'));return Response.json(index);}});
const browser=await chromium.launch();
try {
  const ctx=await browser.newContext({viewport:{width:1390,height:860},reducedMotion:'no-preference'});
  await ctx.addInitScript(()=>{
    localStorage.setItem('decentcanopy-tour-v1','done');
    window.lights={payout:0,permission:0,replay:0};
    const proto=CanvasRenderingContext2D.prototype, {clearRect,fill,fillText,stroke}=proto;
    proto.clearRect=function(...args){
      if (this.canvas.id==='spiral-canvas') window.mapPaint={labels:[],repos:0,repoContracts:0};
      return clearRect.apply(this,args);
    };
    proto.stroke=function(...args){
      if (this.canvas.id==='spiral-canvas' && /^rgba?\(125,\s*211,\s*220[,)]/.test(this.strokeStyle)) window.mapPaint.repoContracts++;
      if (this.canvas.id==='spiral-canvas' && /^rgba?\(112,\s*185,\s*255[,)]/.test(this.strokeStyle)) {
        window.mapPaint.repos++;
        const {a,e,f}=this.getTransform(); window.mapPaint.camera=[a,e,f];
      }
      return stroke.apply(this,args);
    };
    proto.fillText=function(text,...args){
      if (this.canvas.id==='spiral-canvas') window.mapPaint.labels.push(text);
      return fillText.call(this,text,...args);
    };
    proto.fill=function(...args){
      const key={'#69ffcd':'payout','#ff9edb':'permission','#c4b5fd':'replay'}[this.fillStyle];
      if (this.canvas.id==='spiral-canvas' && key) window.lights[key]++;
      return fill.apply(this,args);
    };
  });
  await ctx.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if (u.hostname==='cdn.jsdelivr.net' && u.pathname.endsWith('/ethers.umd.min.js'))
      return route.fulfill({path:fileURLToPath(new URL('../../relay/node_modules/ethers/dist/ethers.umd.min.js',import.meta.url)),contentType:'text/javascript'});
    if (u.origin!==base.origin) return route.abort();
    if (u.pathname.endsWith('/data/decent-creators.json')) return route.fulfill({json:index});
    if (u.pathname.endsWith('/ledger/threads')) {
      if (offline) return route.fulfill({status:503,json:{status:'unavailable'}});
      let status,body;
      await relay.handle({method:'GET',url:'/ledger/threads',headers:{origin:base.origin}},
        {writeHead(code){status=code;},end(value){body=value;}});
      return route.fulfill({status,body,contentType:'application/json'});
    }
    return route.continue();
  });
  const page=await ctx.newPage(), errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  const url=new URL(base); url.search=new URLSearchParams({canopy:'creators',view:'1',entity:W.cid(W.ROUTER),details:'1',x:'0',y:'0',z:'.35'});
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>!!window.CanopyLedgerThreads?.snapshot());
  const panel=page.locator('#details-panel.open');
  await panel.getByRole('heading',{name:'Settlements Router'}).waitFor();
  assert.match(await panel.innerText(),/Paid from IPFS pinning fund · 1.25 USDC/);
  assert.equal(await page.evaluate(()=>CanopyLedgerThreads.pulses().length),0);
  const mark=page.locator(`[data-contract-mark="${W.cid(W.ROUTER)}"] img`);
  await mark.waitFor(); assert.match(await mark.evaluate(img=>img.currentSrc),/Ens_Eth_Breathe\.gif$/);
  const graph=await page.evaluate(()=>CanopyWeave.currentGraph());
  assert.equal(graph.projects.filter(n=>n.kind==='repository').length,32);
  assert.equal(graph.associations.filter(a=>a.type==='repository-link').length,34);
  const {inventory}=require('../../data/base-ledger-inventory.json');
  assert.equal(graph.projects.filter(n=>n.kind==='contract').length,new Set(inventory.links.map(l=>l.address)).size);
  const repo='github-repo:thejollylama/babelbet';
  assert.equal(graph.associations.filter(a=>a.type==='repository-link' && a.target===repo).length,2);
  assert.ok(graph.projects.some(n=>n.id===`decent-creator:${wallet}`));
  await page.waitForFunction(()=>window.mapPaint?.repos===34);
  const far=await page.evaluate(()=>window.mapPaint);
  assert.ok(far.repoContracts>0,'repository-to-contract lines are actually painted');
  const names=new Set(graph.projects.map(n=>n.name));
  assert.ok(far.labels.filter(label=>names.has(label)).length<=4,'overview names do not drown out the project and repository marks');
  const scroll=panel.locator('.weave-receipts');
  const receipt=await scroll.locator('a').first().getAttribute('href');
  assert.equal(receipt,`https://basescan.org/tx/${rpc.logs[0].transactionHash}#eventlog`);
  assert.equal(await scroll.getByText('How identified',{exact:false}).first().getAttribute('href'),W.sources.bus);
  assert.equal(await panel.locator(`[data-related-node="${W.BUSKING}"]`).count()>0,true);
  // The DOM contract mark has to follow the canvas camera, not the sidepanel.
  const canvas=page.locator('#spiral-canvas');
  await canvas.scrollIntoViewIfNeeded();
  const box=await canvas.boundingBox(), before=await mark.boundingBox();
  const x=Math.round(box.x+box.width*.22), y=Math.round(box.y+box.height*.45);
  await page.mouse.move(x,y); await page.mouse.down(); await page.mouse.move(x+32,y+12,{steps:4}); await page.mouse.up();
  await page.waitForFunction(old=>window.mapPaint.camera?.[1]!==old,far.camera[1]);
  const after=await mark.boundingBox(), panned=await page.evaluate(()=>window.mapPaint.camera);
  assert.ok(Math.abs(after.x-before.x-32)<2 && Math.abs(after.y-before.y-12)<2,'contract mark follows the pan');
  rpc.head+=15; clock+=31000;
  pay(wallet,'dbusk-live-performers',rpc.head-2,0);
  add('ContributorApprovalUpdated',[wallet,eth.id('fixture handle'),true],rpc.head-2,1);
  await page.evaluate(()=>CanopyLedgerThreads.refresh());
  assert.match(await panel.innerText(),/Live performers fund/); assert.match(await panel.innerText(),/Router permission granted/);
  await page.waitForFunction(()=>window.mapPaint.repos===34);
  assert.deepEqual(await page.evaluate(()=>window.mapPaint.camera),panned,'new edges must not move the camera');
  assert.equal(await page.evaluate(()=>window.lights.payout+window.lights.permission),0,'overview stays quiet');
  await page.evaluate(()=>{window.dispatchEvent(new CustomEvent('decentcanopy:focus-entity',{detail:CanopyWeave.cid(CanopyWeave.ROUTER)}));});
  await page.waitForFunction(()=>window.lights.payout>0 && window.lights.permission>0,null,{timeout:4500});
  await page.locator('#decent-head-about-button').click(); await page.locator('#map-key-open').click();
  await page.locator('#ledger-thread-replay').press('Enter');
  assert.match(await page.locator('#ledger-thread-status').innerText(),/Replaying checked history in violet, not a new payment/);
  await page.waitForFunction(()=>window.lights.replay>0 && CanopyLedgerThreads.pulses().every(p=>p.replay));
  await page.keyboard.press('Escape');
  if (await page.locator('#canopy-about-dialog').evaluate(d=>d.open)) await page.keyboard.press('Escape');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>document.querySelector('[data-contract-mark] img')?.currentSrc.endsWith('Ens_Eth_Breathe-still.png'));
  assert.equal(await page.evaluate(()=>CanopyLedgerThreads.pulses().length),0);
  await panel.locator(`[data-related-node="decent-creator:${wallet}"]`).first().click();
  await panel.getByRole('heading',{name:'Fixture performer'}).waitFor();
  await panel.getByText('Project ledger connections',{exact:true}).press('Enter');
  assert.match(await panel.locator('[data-ledger-receipts]').innerText(),/IPFS pinning fund/);
  await panel.locator(`[data-ledger-receipts] [data-related-node="${W.BUSKING}"]`).first().click();
  await panel.locator('[data-project-leaf=ledgers] > summary').click();
  const leaf=panel.locator('[data-project-leaf=ledgers]');
  assert.match(await leaf.innerText(),/Paid from Live performers fund/);
  assert.doesNotMatch(await leaf.innerText(),/Router permission granted/,'a shared router approval is not a project event');
  offline=true; await page.evaluate(()=>CanopyLedgerThreads.refresh());
  assert.match(await leaf.innerText(),/activity are unknown/);
  assert.equal(await leaf.locator('.weave-receipts li').count(),0); assert.match(await leaf.innerText(),/Settlements Router/);
  assert.equal(await leaf.evaluate(l=>l.open),true,'polling preserves the selected project and open section');
  await page.emulateMedia({reducedMotion:'no-preference'});
  offline=false; rpc.head+=2; clock+=31000;
  pay(wallet,'dbusk-playback',rpc.head-2,0);
  await page.evaluate(()=>CanopyLedgerThreads.refresh());
  assert.match(await leaf.innerText(),/Paid from Playback fund/); assert.equal(await page.evaluate(()=>CanopyLedgerThreads.pulses().length),0,'reconnection is a baseline');
  const through=rpc.head-2; rpc.fork.set(through,1); rpc.head+=1; clock+=31000;
  rpc.logs.splice(rpc.logs.findIndex(l=>l.blockNumber===through),1);
  await page.evaluate(()=>CanopyLedgerThreads.refresh());
  assert.doesNotMatch(await leaf.innerText(),/Playback fund/); assert.equal(await page.evaluate(()=>CanopyLedgerThreads.pulses().length),0);
  await page.setViewportSize({width:360,height:780});
  url.search=new URLSearchParams({canopy:'creators',view:'1',entity:repo,details:'1',focus:'1'});
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await panel.getByRole('heading',{name:'Linked projects (2)'}).waitFor();
  for (const name of ['BabelBet','BabelBet_OG_Prototype']) {
    assert.ok(await panel.getByRole('button',{name,exact:true}).isVisible());
  }
  await panel.getByRole('button',{name:'BabelBet',exact:true}).press('Enter');
  await panel.getByRole('heading',{name:'BabelBet',exact:true}).first().waitFor();
  const con=panel.locator('[data-project-leaf=connections]');
  const backToRepo=con.getByRole('button',{name:'thejollylama/babelbet',exact:true});
  await con.locator('summary').press('Enter');
  await backToRepo.waitFor();
  assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'phone panel has no horizontal overflow');
  await backToRepo.press('Enter');
  await panel.getByRole('heading',{name:'Linked projects (2)'}).waitFor();
  url.search=new URLSearchParams({canopy:'creators',view:'1',entity:'github-repo:thejollylama/decentmarket',details:'1',focus:'1'});
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await panel.getByRole('heading',{name:'Documented Base contracts'}).waitFor();
  const tip=W.cid('0xaa0207731e9f836273634f7b08ce87ffaa125183');
  const row=panel.locator('.weave-link').filter({has:page.locator(`[data-related-node="${tip}"]`)});
  await row.locator('summary').press('Enter');
  await row.getByRole('button',{name:'DecentBusking',exact:true}).waitFor();
  assert.equal(await row.getByRole('link',{name:/Base block 57465793/}).getAttribute('href'),'https://basescan.org/block/57465793');
  assert.match(await row.innerText(),/Deployment: 2026-11-14/);
  await row.locator(`[data-related-node="${tip}"]`).press('Enter');
  await panel.getByRole('heading',{name:'Busking Tip Router'}).waitFor();
  assert.match(await panel.innerText(),/No receipt reader for this contract/);
  assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'contract evidence fits a phone');
  assert.deepEqual(errors,[]);
  console.log('Browser verified the signed catalog and painted repo-contract lines, Market → Busking deployment evidence at 360px, stable camera, receipt lights, replay, reduced motion and outage handling. Receipts are fixtures.');
} finally { await browser.close(); }
