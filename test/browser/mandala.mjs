// Serve only bundled data and scripts. No wallet, real RPC or relay access.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../../', import.meta.url);
const site = 'http://127.0.0.1:41771';
const mime = {js:'text/javascript',mjs:'text/javascript',html:'text/html',css:'text/css',json:'application/json',
  png:'image/png',svg:'image/svg+xml',webp:'image/webp',jpg:'image/jpeg',mp4:'video/mp4'};
const browser = await chromium.launch();
let desktopOverview;
try {
  for (const [width,height] of [[1024,768],[390,844]]) {
    const page = await browser.newPage({viewport:{width,height},hasTouch:width<600,isMobile:width<600,
      reducedMotion:'reduce',serviceWorkers:'block',permissions:['clipboard-write']});
    page.setDefaultTimeout(10000);
    await page.addInitScript(() => {
      localStorage.setItem('decentcanopy-tour-v1','done');
      const proto=CanvasRenderingContext2D.prototype, {fillText,clearRect,quadraticCurveTo}=proto;
      proto.clearRect=function(...args) {
        if (this.canvas.id==='spiral-canvas') {window.captions=[]; window.lines=0;}
        return clearRect.apply(this,args);
      };
      proto.fillText=function(name,x,y,w) {
        if (this.canvas.id==='spiral-canvas') {
          const point = new DOMPoint(x,y).matrixTransform(this.getTransform());
          window.captions.push({name,x:point.x,y:point.y,w:Math.min(this.measureText(name).width,w || Infinity)});
        }
        return fillText.apply(this,arguments);
      };
      proto.quadraticCurveTo=function(...args) {
        if (this.canvas.id==='spiral-canvas') window.lines++;
        return quadraticCurveTo.apply(this,args);
      };
    });
    await page.route('**/*',async route=>{
      const request=route.request(), url=new URL(request.url());
      if (request.method()!=='GET') return route.abort();
      let file = url.pathname.slice(1) || 'index.html';
      if (url.hostname==='cdn.jsdelivr.net' && file.endsWith('/ethers.umd.min.js')) file='relay/node_modules/ethers/dist/ethers.umd.min.js';
      else if (url.origin!==site || !/^(?:index\.html|[\w-]+\.json|(?:scripts|styles|assets|data)\/[\w./-]+)$/.test(file)) return route.abort();
      // Replace only the offer read boundary. Use the real DOM, gallery,
      // card and checkout dialog; there is no connected wallet or network.
      if (file==='scripts/creator-sale-inventory.mjs' && !url.searchParams.has('actual')) {
        return route.fulfill({contentType:mime.js,body:`
          export * from './creator-sale-inventory.mjs?actual';
          import {NFT} from './supporter-connections.mjs';
          import {canopySupporters} from './canopy-emblems.mjs';
          const creator=async()=> (await (await fetch('data/decent-creators.json')).json()).creators
            .find(c=>c.record.name==='TheJollyLaMa').record;
          export async function resolveSharedEdition(id) {
            return {id,issuer:(await creator()).wallet,kind:'edition',track:'Editions',name:'Supporter #79',status:'active'};
          }
          export async function readOrbit(wallet) {
            const record=await creator();
            const rows=wallet===record.wallet ? canopySupporters.filter(e=>e.tokenId==='79').map(e=>{
              const p=new URL(e.url).searchParams;
              return {seller:wallet,collection:NFT,tokenId:e.tokenId,metadataURI:'ipfs://'+e.cid,title:e.name,href:e.url,
                quantity:'1',symbol:'USDC',decimals:6,market:p.get('escrow'),listingId:p.get('listingId'),
                priceUnits:p.get('priceUSDC'),source:'Official collection escrow'};
            }) : [];
            return {record,rows,resales:[],expiresAt:Date.now()+90000};
          }`});
      }
      try { return await route.fulfill({body:await readFile(new URL(file,root)),contentType:mime[file.split('.').at(-1)] || 'application/octet-stream'}); }
      catch { return route.fulfill({status:404}); }
    });
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const open=async(url=site+'/?canopy=creators')=>{
      await page.goto(url,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>window.CanopyWeave?.currentGraph);
      await page.waitForFunction(()=>CanopyWeave.currentGraph().projects.some(n=>n.kind==='edition'));
      await page.waitForLoadState('networkidle');
    };
    await open();
    const graph=await page.evaluate(()=>{
      const {projects,associations}=CanopyWeave.currentGraph();
      return {nodes:projects.map(({id,kind,name})=>({id,kind,name})),edges:associations.map(({source,target})=>[source,target])};
    });
    const layer=k=>page.locator(`[data-layer="${k}"]`);
    const press=async loc=>width<600 ? loc.tap() : loc.click();
    const frame=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    const badges=page.locator('.creator-sale-badge:visible');
    const positions=()=>badges.evaluateAll(bs=>bs.map(b=>b.parentElement.style.transform));
    const legend=page.locator('.spiral-legend');
    const count=async(...hidden)=>{
      const ids=new Set(graph.nodes.filter(n=>!hidden.includes(n.kind)).map(n=>n.id));
      const edges=graph.edges.filter(([a,b])=>ids.has(a)&&ids.has(b));
      await frame();
      assert.equal(await legend.getByRole('status').textContent(),`${ids.size} entities · ${edges.length} relationships in view`);
      return `${ids.size}/${edges.length}`;
    };
    const checkControls=async()=>{
      const issues=await page.evaluate(()=>{
        const canvas=document.querySelector('#spiral-canvas').getBoundingClientRect(), boxes=[], issues=[];
        const toolbar=document.querySelector('.spiral-toolbar').getBoundingClientRect();
        if (toolbar.top<parseFloat(getComputedStyle(document.querySelector('.whole-mode')).paddingTop)-1) issues.push('toolbar behind header');
        for (const button of document.querySelectorAll('.creator-sale-badge,.spiral-legend button')) {
          const b=button.getBoundingClientRect();
          if (button.scrollWidth>button.clientWidth+1 || button.scrollHeight>button.clientHeight+1) issues.push('clipped '+button.textContent);
          if (b.left<0 || b.top<0 || b.right>innerWidth || b.bottom>innerHeight ||
            !button.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))) issues.push(button.textContent);
          if (boxes.some(a=>b.left<a.right && b.right>a.left && b.top<a.bottom && b.bottom>a.top)) issues.push('overlap');
          boxes.push(b);
        }
        if (canvas.top<document.querySelector('.spiral-toolbar').getBoundingClientRect().bottom ||
          canvas.bottom>document.querySelector('.spiral-legend').getBoundingClientRect().top) issues.push('overlaid canvas');
        return issues;
      });
      assert.deepEqual(issues,[]);
    };
    const full=await count(), initial=await positions();
    const creators=graph.nodes.filter(n=>n.kind==='creator');
    assert.equal(initial.length,creators.length);
    for (const n of creators) {
      assert.ok(await page.evaluate(name=>{
        const b=document.querySelector('#spiral-canvas').getBoundingClientRect();
        return captions.some(p=>p.name===name && p.x>=p.w/2 && p.x+p.w/2<=b.width && p.y>=8 && p.y<=b.height-8);
      },n.name),`${n.name} fully visible`);
    }
    await checkControls();
    if (width===1024) {
      await press(page.locator('#share-view'));
      await page.waitForFunction(()=>location.search.includes('layers='));
      desktopOverview=page.url();
    } else {
      await open(desktopOverview);
      await checkControls();
      assert.deepEqual(await positions(),initial,'desktop overview refits the phone');
    }
    const shot=async suffix=>{
      if (process.env.MAP_SHOTS) await page.screenshot({path:`${process.env.MAP_SHOTS}${suffix}-${width}x${height}.png`});
    };
    await shot('');
    await page.evaluate(()=>{
      const proto=CanvasRenderingContext2D.prototype, draw=proto.drawImage;
      window.wavePoints=new Set();
      proto.drawImage=function(image,x,y,...args) {
        if(this.canvas.id==='spiral-canvas' && image instanceof HTMLVideoElement && image.src.endsWith('blue-sprite.mp4'))
          window.wavePoints.add(`${x},${y}`);
        return draw.call(this,image,x,y,...args);
      };
      window.purchase=()=>dispatchEvent(new CustomEvent('decentcanopy:purchase-confirmed',
        {detail:{tokenId:'79',hash:'0x'+'4'.repeat(64)}}));
      window.purchase();
    });
    await frame();
    assert.equal(await page.evaluate(()=>wavePoints.size),0);
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.evaluate(()=>window.purchase());
    await page.waitForFunction(()=>wavePoints.size>=5);
    await shot('-wave');
    await page.emulateMedia({reducedMotion:'reduce'});
    await frame();
    await page.evaluate(()=>wavePoints.clear());
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(()=>wavePoints.size),0);
    const target=await page.locator('[data-contract-mark]').first().boundingBox();
    await layer('repository').press('Space');
    assert.equal(await layer('repository').getAttribute('aria-pressed'),'false');
    await press(layer('contract'));
    const reduced=await count('repository','contract');
    assert.equal(await page.locator('[data-contract-mark]').count(),0);
    assert.deepEqual(await positions(),initial);
    await shot('-peeled');
    const tap=(x,y)=>width<600 ? page.touchscreen.tap(x,y) : page.mouse.click(x,y);
    await tap(target.x+target.width/2,target.y+target.height/2);
    assert.equal(await page.locator('#details-panel.open').count(),0,'a hidden contract is not tappable');
    await press(page.locator('#toggle-assoc')); await frame();
    assert.equal(await page.evaluate(()=>window.lines),0);
    assert.deepEqual(await positions(),initial);
    await press(page.locator('#share-view'));
    await page.waitForFunction(()=>location.search.includes('layers='));
    const url=page.url();
    await open(url);
    await count('repository','contract');
    assert.deepEqual(await positions(),initial);
    assert.equal(await page.locator('#toggle-assoc').getAttribute('aria-pressed'),'false');
    await press(page.locator('#zoom-in')); await frame();
    const zoomed=await positions();
    assert.notDeepEqual(zoomed,initial);
    await press(page.locator('#share-view'));
    await open(page.url());
    assert.deepEqual(await positions(),zoomed,'manual zoom survives sharing');
    await open(url);
    for (const order of [['repository','contract'],['contract','repository']]) {
      for (const k of order) {await press(layer(k)); await frame(); assert.deepEqual(await positions(),initial);}
      await count();
      for (const k of order) await press(layer(k));
      await count('contract','repository');
    }
    await page.selectOption('#spiral-track-filter','creator');
    await page.fill('#spiral-search',graph.nodes.find(n=>n.kind==='contract').name);
    await page.waitForTimeout(350);
    assert.equal(await page.locator('[data-contract-mark]').count(),0);
    await page.fill('#spiral-search','no matching blip here');
    await press(page.locator('#spiral-empty button'));
    await count();
    await checkControls();
    await press(layer('creator')); await frame();
    assert.equal(await badges.count(),0);
    await page.selectOption('#spiral-track-filter','edition');
    await count('creator','project','repository','contract');
    assert.equal(await badges.count(),0);
    await press(layer('edition'));
    await page.locator('#spiral-empty button').waitFor();
    await press(page.locator('#spiral-empty button'));
    await count();
    await press(layer('edition')); await frame();
    assert.equal(await badges.count(),0,'no sale orbit when editions are disabled');
    await press(layer('edition'));
    await page.selectOption('#spiral-status-filter','active');
    await press(layer('creator')); await frame();
    assert.equal(await badges.count(),0);
    await page.selectOption('#spiral-status-filter','all');
    await press(layer('creator'));
    await press(page.locator('#toggle-assoc'));
    await press(legend.getByText('Mandala',{exact:false}));
    await frame(); await checkControls(); await shot('-classic');
    await press(legend.getByText('Classic',{exact:false})); await frame();
    const issuer = page.locator('[aria-label="TheJollyLaMa sale orbit"]');
    const point = await issuer.evaluate(el=>{
      const {x,y}=el.getBoundingClientRect(); return {x,y};
    });
    await tap(point.x,point.y);
    await page.locator('#details-panel.open[aria-label="Decent Creator"]').waitFor();
    await frame(); await checkControls();
    await press(page.locator('#reset-view')); await frame();
    await press(page.locator('[aria-label="TheJollyLaMa sale orbit"] .creator-sale-badge'));
    await press(page.locator('.sale-gallery[open] .creator-sale-buy'));
    await page.locator('.creator-start-offer[open]').waitFor();
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    await page.fill('#spiral-search','TheJollyLaMa');
    await page.locator('#details-panel.open').waitFor();
    await frame(); await checkControls(); await shot('-focus');
    const focused=await positions();
    await press(layer('repository'));
    assert.equal(await page.locator('#toggle-focus').getAttribute('aria-pressed'),'true');
    await frame(); assert.deepEqual(await positions(),focused);
    await press(layer('creator'));
    assert.equal(await page.locator('#details-panel.open').count(),0);
    assert.equal(await page.locator('#toggle-focus').getAttribute('aria-pressed'),'false');
    const id=graph.nodes.find(n=>n.kind==='edition').id.split(':').slice(0,-1).join(':')+':79';
    await open(site+'/?'+new URLSearchParams({view:1,entity:id,focus:1,details:1,layers:'edition'}));
    assert.equal(await badges.count(),0);
    await press(page.locator('#details-panel.open .creator-sale-buy'));
    await page.locator('.creator-start-offer[open]').waitFor();
    if (width===1024) {
      await open(site+'/?view=1&track=all&lines=0&x=0&y=0&z=1');
      assert.equal(await legend.locator('[data-layer][aria-pressed=false]').count(),0);
      assert.equal(await legend.getByText('Classic',{exact:false}).count(),1);
      for (const mode of ['agency','green-tea','artizen','radar']) {
        await page.goto(site+'/?canopy='+mode,{waitUntil:'domcontentloaded'});
        if (mode==='radar') await page.locator('#radar-access[open]').waitFor();
        else await page.waitForFunction(()=>document.querySelector('#spiral-loading').style.display==='none');
        assert.equal(await page.locator('.whole-mode,[data-layer]').count(),0,mode);
        assert.equal(await page.locator('.spiral-toolbar #toggle-assoc').count(),1,mode);
      }
    }
    assert.deepEqual(errors,[]);
    console.log(`${width}×${height}: ${full} → ${reduced}; layer, hit, layout, share, focus and checkout checks passed`);
    await page.context().close();
  }
} finally { await browser.close(); }
