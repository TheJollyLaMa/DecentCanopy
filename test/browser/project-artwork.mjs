// Isolated Chromium, loopback site, ephemeral signer, fake public RPC, in-memory
// index/IPFS pin. No wallet, network publication, or persistent browser profile.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const R = require('../../scripts/creator-records');
const { ROUTER } = require('../../scripts/ledger-weave');
const { createRelay } = require('../../relay/server');
const { publishCreator } = require('../../scripts/publishCreator');
const { Wallet, getBytes, verifyMessage } = require('../../relay/node_modules/ethers');
const { buildUploadAuthorizationMessage } = await import('../../scripts/vendor/busking/ipfs-upload.mjs');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const home = new URL(process.env.CANOPY_URL || 'http://127.0.0.1:41873/DecentCanopy/');
assert.equal(home.hostname,'127.0.0.1');
const base = new URL('../../',import.meta.url), path = file => fileURLToPath(new URL(file,base));
const user = Wallet.createRandom(), wallet = user.address.toLowerCase(), key = 'field', id = R.projectId(wallet,key);
const origin = 'https://art.fixture.test', signerArt = `${origin}/person`, overrides = [`${origin}/owner-avatar`,`${origin}/owner-banner`];
const project = { key, name:'Field recordings', status:'active', ens:'field.fixture.eth', repositories:['https://github.com/fixture/shared'] };
const sibling = { key:'sibling', name:'Shared source, different project', status:'active', repositories:project.repositories };
const siblingLinks=R.parseLedgerLines(`0x${'21'.repeat(20)} | Sibling ledger`);
const record = R.validate(R.setProjectLedgers({format:'decentcanopy-creator',version:2,consent:true,wallet,name:'Fixture creator',bio:'Test profile.',
  avatar:signerArt,previousCid:null,revision:1,updatedAt:new Date().toISOString(),projects:[project,sibling],funds:[],funding:[],journey:[]},sibling.key,siblingLinks));
const message = R.message(record), cid = 'bafy' + 'a'.repeat(50);
const index = JSON.parse(await readFile(path('data/decent-creators.json')));
index.creators.push({record,message,signature: await user.signMessage(message),cid,publishedAt:record.updatedAt});
let published, signatures = 0, uploadSignatures = 0, publications = 0;
const uploadedImages = new Map();
let uploadAuthorization;
const readers = (process.env.CANOPY_DOWNLEVEL_VALIDATORS || '').split(',').filter(Boolean).map(p => require(p));
const relay = createRelay({token:'in-memory-fixture', repository:'fixture/canopy', verifyMessage, fetchImpl:async (url,opts) => {
  if (url.includes('/contents/data/decent-creators.json')) return Response.json(index);
  assert.ok(url.endsWith('/dispatches'));
  const envelope = JSON.parse(opts.body).client_payload;
  published = await publishCreator({envelope,index,verifyMessage,pin:async () => 'bafy'+String.fromCharCode(98+publications++).repeat(50)});
  for (const reader of readers) assert.deepEqual(reader.verify(published,verifyMessage),published.record);
  return new Response(null,{status:204});
}});
const entityURL = value => { const u = new URL(home); u.search = new URLSearchParams({canopy:'creators',view:'1',entity:value,focus:'1',details:'1'}); return u.href; };
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({viewport:{width:1320,height:850}});
  await ctx.exposeFunction('signFixture',hex=>{
    if (Buffer.from(getBytes(hex)).toString('utf8').startsWith('DecentBusking artist media upload authorization')) uploadSignatures++;
    else signatures++;
    return user.signMessage(getBytes(hex));
  });
  await ctx.addInitScript(({wallet,record})=>{
    localStorage.setItem('decentcanopy-tour-v1','done');
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('decentcanopy-creator-drafts-v1',JSON.stringify({previewWallet:wallet,[wallet]:{...record,bio:'Unpublished draft bio.'}}));
      sessionStorage.setItem('seeded','1');
    }
    let accounts = [wallet]; const events = {};
    window.switchFixture = next => { accounts = next; for(const fn of events.accountsChanged || []) fn(next); };
    window.ethereum = {on(k,fn){(events[k] ||= []).push(fn);},removeListener(){},request:async ({method,params})=>{
      if(method==='eth_accounts'||method==='eth_requestAccounts') return accounts;
      if(method==='eth_chainId') return '0x2105';
      if(method==='personal_sign' && accounts[0]===wallet && params[1]===wallet) return window.signFixture(params[0]);
      throw new Error(`No real wallet action allowed: ${method}`);
    }};
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    window.drawnProjectImages = new Set();
    CanvasRenderingContext2D.prototype.drawImage = function(img,...rest) {
      if(this.canvas.id==='spiral-canvas' && img instanceof HTMLImageElement) window.drawnProjectImages.add(img.src);
      return draw.call(this,img,...rest);
    };
  },{wallet,record});
  await ctx.route('**/*',async route=>{
    const u = new URL(route.request().url());
    if(u.hostname==='cdn.jsdelivr.net' && u.pathname.endsWith('/ethers.umd.min.js'))
      return route.fulfill({path:path('relay/node_modules/ethers/dist/ethers.umd.min.js'),contentType:'text/javascript'});
    if(u.href==='https://decentbusking.onrender.com/api/ipfs/submission-upload-url') {
      uploadAuthorization = route.request().postDataJSON();
      assert.equal(uploadAuthorization.address,wallet);
      assert.equal(uploadAuthorization.origin,home.origin);
      assert.equal(uploadAuthorization.purpose,'submission');
      assert.equal(verifyMessage(buildUploadAuthorizationMessage(uploadAuthorization),uploadAuthorization.signature).toLowerCase(),wallet);
      return route.fulfill({json:{url:'https://upload.fixture.test/image'}});
    }
    if(u.href==='https://upload.fixture.test/image') {
      const request=route.request(), form=await new Request(u.href,{
        method:'POST',headers:request.headers(),body:request.postDataBuffer()
      }).formData(), file=form.get('file');
      assert.equal(form.get('network'),'public');
      assert.equal(file.size,uploadAuthorization.size);
      assert.equal(file.type,uploadAuthorization.type);
      const cid='bafkrei'+String.fromCharCode(103+uploadedImages.size).repeat(52);
      uploadedImages.set(cid,{body:Buffer.from(await file.arrayBuffer()),contentType:file.type});
      return route.fulfill({json:{data:{cid}}});
    }
    if(u.hostname==='gateway.pinata.cloud' && uploadedImages.has(u.pathname.split('/').pop()))
      return route.fulfill(uploadedImages.get(u.pathname.split('/').pop()));
    if(u.origin===origin) return route.fulfill({path:path('assets/decentcanopy-ens-favicon.png'),contentType:'image/png'});
    if(u.origin!==home.origin) return route.abort();
    if(u.pathname.endsWith('/fixture-relay/requests')) {
      const result = await relay.submit(route.request().postDataJSON(),'fixture');
      return route.fulfill({status:result.status===202?200:result.status,json:result.status===202?{status:'published',cid:published.cid}:result.body});
    }
    if(u.pathname.endsWith('/community-rewards.json')) {
      const config = JSON.parse(await readFile(path('community-rewards.json'))); config.relay = {url:new URL('fixture-relay',home).href};
      return route.fulfill({json:config});
    }
    if(u.pathname.endsWith('/data/decent-creators.json')) return route.fulfill({json:index});
    if(u.pathname.endsWith('/scripts/project-ens.js')) {
      const original = await route.fetch();
      return route.fulfill({response:original,body:await original.text()+`
      const lookups = window.projectFixtureLookups = [];
      DecentENS.artworkProfile = name => {
        lookups.push(name); return DecentENS.readArtwork(name,{getResolver:async () => ({getText:async k => {
          if(name!=='field.fixture.eth') return '';
          return k==='avatar'?'${origin}/ens-avatar':k==='com.twitter.header'?'${origin}/ens-banner':'';
        }})});
      };`});
    }
    return route.continue();
  });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror',err=>errors.push(err.message));
  const panel = page.locator('#details-panel.open');
  async function state(nodeId) {
    return page.evaluate(async nodeId=>{
      const s = CanopyProjectArt.get(GTPData.getProjectById(nodeId)); await s.ready;
      return {avatar:s.avatar,banner:s.banner,badge:s.badge,source:s.source};
    },nodeId);
  }
  async function faces(avatar,banner) {
    await page.waitForFunction(([a,b]) => {
      const p = document.querySelector('#details-panel.open'), img = s => p?.querySelector(s);
      return img('[data-project-avatar]')?.src===a && img('[data-project-avatar]').naturalWidth>0 &&
        img('[data-project-banner]')?.src===b && img('[data-project-banner]').naturalWidth>0 && window.drawnProjectImages.has(a);
    },[avatar,banner]);
    const s = await state(id); assert.deepEqual([s.avatar,s.banner],[avatar,banner]);
  }
  await page.goto(entityURL(id),{waitUntil:'domcontentloaded'});
  await faces(`${origin}/ens-avatar`,`${origin}/ens-banner`);
  const editor = page.locator('#creator-dialog[open]'), pencil = panel.locator('[data-edit-project-art]');
  await pencil.click();
  const selected = editor.locator(`#creator-projects fieldset[data-key="${key}"]`);
  await selected.locator('[data-field=image]').fill(overrides[0]);
  await selected.locator('[data-field=banner]').fill('https://user:secret@art.fixture.test/invalid');
  await editor.locator('#creator-public-consent').check(); await editor.locator('#creator-publish').click();
  await page.locator('#creator-publishing-dialog[data-state=error]').waitFor();
  assert.equal(signatures,0);
  await page.locator('#creator-publishing-done').click();
  await selected.locator('[data-field=banner]').fill(overrides[1]);
  await selected.locator('[data-field=ledgers]').fill(`${ROUTER} | Fixture payroll`);
  await editor.locator('#creator-publish').click();
  await page.locator('#creator-publishing-dialog[data-state=success]').waitFor();
  assert.equal(signatures,1); assert.equal(published.record.revision,2); assert.equal(published.record.previousCid,cid);
  assert.equal(published.record.bio,record.bio); assert.deepEqual(published.record.projects[1],record.projects[1]);
  assert.equal(published.record.projects[0].image,overrides[0]); assert.equal(R.projectBanner(published.record,key),overrides[1]);
  assert.deepEqual(R.projectLedgers(published.record,key),[{address:ROUTER,chainId:8453,label:'Fixture payroll'}]);
  assert.deepEqual(R.projectLedgers(published.record,sibling.key),siblingLinks);
  await page.reload({waitUntil:'domcontentloaded'}); await faces(...overrides);
  const ledgers=panel.locator('[data-project-leaf=ledgers]');
  await ledgers.locator('summary').click(); assert.match(await ledgers.innerText(),/Fixture payroll/);
  await ledgers.locator('[data-edit-project-ledgers]').click();
  await selected.locator('[data-field=ledgers]:focus').waitFor();
  assert.equal(await selected.locator('[data-field=ledgers]').inputValue(),`${ROUTER} | Fixture payroll`);
  const prior=published.cid;
  await selected.locator('[data-field=ledgers]').fill('');
  await editor.locator('#creator-public-consent').check(); await editor.locator('#creator-publish').click();
  await page.locator('#creator-publishing-dialog[data-state=success]').waitFor();
  assert.equal(signatures,2); assert.equal(published.record.revision,3); assert.equal(published.record.previousCid,prior);
  assert.deepEqual(R.projectLedgers(published.record,key),[]); assert.deepEqual(R.projectLedgers(published.record,sibling.key),siblingLinks);
  assert.deepEqual(published.record.projects[1],record.projects[1]); assert.equal(published.record.bio,record.bio);
  await page.reload({waitUntil:'domcontentloaded'}); await faces(...overrides);
  await ledgers.locator('summary').click(); assert.match(await ledgers.innerText(),/No Base contracts linked/);
  assert.equal(await page.evaluate(key=>CanopyWeave.currentGraph().associations.some(a=>a.source===key && a.type==='contract-link'),id),false);
  assert.equal(await page.evaluate(()=>window.projectFixtureLookups.includes('field.fixture.eth')),false,'complete explicit artwork needs no ENS request');
  assert.equal(await page.evaluate(w=>JSON.parse(localStorage.getItem('decentcanopy-creator-drafts-v1'))[w].bio,wallet),'Unpublished draft bio.');
  assert.equal((await state(R.projectId(wallet,'sibling'))).avatar,'','repository siblings do not inherit art');
  await page.evaluate(()=>window.switchFixture([])); await pencil.waitFor({state:'detached'});
  assert.equal(await panel.locator('[data-edit-project-ledgers]').count(),0);
  // Same-origin display check of the actual catalog (the Office is forced offline).
  const seen = await page.evaluate(async ()=>{
    const nodes = GTPData.getProjects(), emblems = nodes.filter(n=>n.officeProject?.edition);
    const urls = await Promise.all(emblems.map(async n=>{const s=CanopyProjectArt.get(n);await s.ready;return s.avatar;}));
    const byId = async id=>{const s=CanopyProjectArt.get(GTPData.getProjectById(id));await s.ready;return [s.avatar,s.badge.label];};
    const {projectEmblem} = await import('./scripts/canopy-emblems.mjs');
    await Promise.all(['75','74'].map(async tokenId=>{
      const n = emblems.find(n=>n.officeProject.edition.tokenId===tokenId), url = CanopyProjectArt.get(n).avatar;
      const emblem = projectEmblem(n.officeProject.edition), tree = document.querySelector(`.grove-mark[title="Review ${emblem.name} Supporter on Base"] img`);
      if (url!==emblem.icon || !tree?.src.endsWith(url)) throw Error('Tree, edition emblem and map must share the approved ENS portrait.');
      const img = new Image(); img.src=url; await img.decode();
    }));
    return {urls, agency:await byId('office-project:decent-agency'), bean:await byId('office-project:bean'),
      router:await byId('office-project:decent-settlements-router'), subscription:await byId('office-project:subscriptions')};
  });
  assert.equal(seen.urls.length,13); assert.equal(new Set(seen.urls.filter(Boolean)).size,13);
  assert.ok(seen.urls.every(u=>!u.includes('secret-pyramid')));
  assert.match(seen.agency[0],/secret-pyramid/); assert.equal(seen.bean[0],''); assert.match(seen.bean[1],/generated initials/);
  assert.equal(seen.router[0],''); assert.match(seen.subscription[0],/ens-projects\/decentsubscriptions-avatar.webp/);
  await page.goto(entityURL(`decent-creator:${wallet}`),{waitUntil:'domcontentloaded'});
  await page.waitForFunction(([id,url])=>[...document.querySelectorAll('img[data-art-for]')].some(i=>i.dataset.artFor===id && !i.hidden && i.src===url && i.naturalWidth>0),[id,overrides[0]]);
  await page.goto(entityURL('decent-creator:0x807061df657a7697c04045da7d16d941861caabc'),{waitUntil:'domcontentloaded'});
  await page.locator('.creator-ens-tree summary').click();
  assert.equal(await page.locator('.creator-ens-grid > div').count(),38);
  assert.equal(await page.locator('.creator-ens-tree > p a').getAttribute('href'),'https://explorer.ens.domains/decentagency.eth/subnames');
  const coverage = await page.evaluate(async () => {
    const nodes=GTPData.getProjects(), result=[];
    for (const project of DecentENS.publication.projects) {
      const node=nodes.find(n=>n.officeProject?.id===project.id), state=CanopyProjectArt.get(node);
      await state.ready;
      result.push({id:project.id,avatar:state.avatar,banner:state.banner,
        mintable:!!node.creatorCid,records:CanopyProjectPanel.render(node,{projects:nodes,associations:[]}).includes('Published ENS identity')});
    }
    return result;
  });
  assert.equal(coverage.length,31);
  assert.ok(coverage.every(row=>row.avatar.startsWith('assets/ens-projects/') && row.banner.startsWith('assets/ens-projects/') && row.records));
  assert.ok(coverage.filter(row=>['dreach','decent-wills','the-rabbit-hole'].includes(row.id)).every(row=>!row.mintable));
  const editedWebsite = await page.evaluate(() => {
    const node = structuredClone(GTPData.getProjects().find(n => n.creatorRecord && n.officeProject?.id === 'decent-canopy'));
    node.creatorRecord.projects.find(p => p.key === node.creatorProjectKey).website = 'https://creator.example/new-site';
    const panel = document.createElement('div');
    panel.innerHTML = CanopyProjectPanel.render(node, {projects:[], associations:[]});
    return panel.querySelector('[aria-label="Open project website"]').href;
  });
  assert.equal(editedWebsite, 'https://creator.example/new-site', 'dated ENS records must not override a new signed website');
  await page.setViewportSize({width:320,height:740});
  assert.ok(await panel.evaluate(p=>p.scrollWidth<=p.clientWidth+1),'creator ENS tree fits a 320px panel');
  await page.locator('.creator-ens-grid [data-creator-view="office-project:dreach"]').click();
  await panel.getByRole('heading',{name:'DReach',exact:true}).waitFor();
  await panel.locator('[data-project-leaf=ens] summary').click();
  assert.match(await panel.locator('.ens-publication').innerText(),/dreach\.decentagency\.eth/);
  assert.doesNotMatch(await panel.locator('.ens-publication').innerText(),/ENS \/ IPFS website|Published contenthash/);
  assert.ok(await panel.evaluate(p=>p.scrollWidth<=p.clientWidth+1),'project ENS records fit a 320px panel');
  // Exercise actual file pickers, then the real relay/publisher against in-memory IPFS.
  await page.evaluate(()=>localStorage.removeItem('decentcanopy-creator-drafts-v1'));
  await page.goto(entityURL(id),{waitUntil:'domcontentloaded'});
  await page.evaluate(()=>DecentCreators.openEditor());
  await editor.locator('#creator-form:not([hidden])').waitFor();
  await selected.locator('.creator-project-editor > summary').click();
  async function upload(picker) {
    const chooser=page.waitForEvent('filechooser');
    await picker.locator('[data-image-upload]').click();
    await (await chooser).setFiles(path('assets/decentcanopy-ens-favicon.png'));
    await page.waitForFunction(()=>!document.querySelector('[data-image-picker][data-state="busy"]'));
    assert.equal(await picker.getAttribute('data-state'),'done',await picker.locator('[data-image-status]').textContent());
    await picker.locator('[data-image-preview]').waitFor({state:'visible'});
    return picker.locator('input[type="url"]').inputValue();
  }
  const uploadedAvatar=await upload(editor.locator('[data-image-picker][data-shape="avatar"]'));
  const uploadedProject=await upload(selected.locator('[data-image-picker][data-shape="square"]'));
  const previous=published.cid, publicationSignatures=signatures;
  await editor.locator('#creator-public-consent').check(); await editor.locator('#creator-publish').click();
  await page.locator('#creator-publishing-dialog[data-state=success]').waitFor();
  assert.equal(uploadSignatures,2); assert.equal(signatures,publicationSignatures+1);
  assert.equal(published.record.previousCid,previous); assert.equal(published.record.revision,4);
  assert.equal(published.record.avatar,uploadedAvatar); assert.equal(published.record.projects[0].image,uploadedProject);
  assert.equal(published.record.projects[0].key,key); assert.deepEqual(published.record.projects[1],record.projects[1]);
  await page.reload({waitUntil:'domcontentloaded'});
  await faces(uploadedProject,overrides[1]);
  await page.evaluate(()=>DecentCreators.openEditor());
  await editor.locator('#creator-form:not([hidden])').waitFor();
  assert.equal(await editor.locator('#creator-avatar').inputValue(),uploadedAvatar);
  assert.equal(await selected.locator('[data-field=image]').inputValue(),uploadedProject);
  assert.equal(await selected.locator('[data-field=banner]').inputValue(),overrides[1]);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('decentcanopy-creator-drafts-v1')).previewWallet),undefined);
  assert.deepEqual(errors,[]);
  console.log(`Project panel/canvas/gallery, 31 published identities, 38 subnames, 13 distinct emblems, 320px panels, ENS header aliases, focused sign/publish/reload, hosted avatar/project uploads persisted after reload, drafts, visitor and unsafe media: passed (${readers.length} external canonical readers checked).`);
} finally { await browser.close(); }
