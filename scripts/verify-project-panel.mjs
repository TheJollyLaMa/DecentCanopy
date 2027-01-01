import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const home = new URL(process.env.CANOPY_URL || 'http://127.0.0.1:41873/DecentCanopy/');
const wallet = '0x807061df657a7697c04045da7d16d941861caabc';
const key = '0e78af11-6bb7-4907-aeb4-23f6ce3ed0e6';
const node = `decent-project:${wallet}:${key}`;
const url = new URL(home); url.search = new URLSearchParams({ canopy:'creators', view:'1', entity:node, focus:'1', details:'1' });
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({viewport:{width:1360,height:900},permissions:['clipboard-read','clipboard-write']});
  await ctx.addInitScript(({wallet,origin}) => {
    if (location.origin !== origin) return;
    window.DREACH_STUDIO_ORIGIN = location.origin;
    localStorage.setItem('decentcanopy-tour-v1','done');
    let accounts = [];
    const subs = new Map();
    window.changeTestWallet = own => {
      accounts = own ? [wallet] : [];
      for (const f of subs.get('accountsChanged') || []) f(accounts);
    };
    window.ethereum = { on(k,f) { if (!subs.has(k)) subs.set(k,[]); subs.get(k).push(f); },
      request: async ({method}) => {
        if (method === 'eth_accounts') return accounts;
        if (method === 'eth_chainId') return '0x2105';
        throw Error(`Wallet request blocked by test: ${method}`);
      } };
  },{wallet,origin:home.origin});
  const page = await ctx.newPage(), archive = [], errors = [];
  const alias = 'thejollylama/decentcanopy';
  await ctx.route('https://decentagency.space/go/index.json', route => route.fulfill({json:{version:1,links:[
    {kind:'creator',slug:'thejollylama',entity:`decent-creator:${wallet}`}, {kind:'project',slug:alias,entity:node}
  ]}}));
  await ctx.route('**/api/holder-status?*',route=>route.fulfill({json:{studio:true,campaigns:false,brainstorm:false,brainstormId:null}}));
  await ctx.route('**/api/session',route=>route.fulfill({body:'null',contentType:'application/json'}));
  page.on('request', req => { if (/\/data\/artizen-/.test(req.url())) archive.push(req.url()); });
  page.on('pageerror', err => errors.push(err.message));
  await page.goto(url.href,{ waitUntil:'domcontentloaded' });
  const panel = page.locator('#details-panel.open'), mint = panel.locator('[data-creator-studio]');
  await panel.getByRole('heading',{ name:'Decent Project',exact:true }).waitFor();
  assert.ok(Math.abs((await panel.boundingBox()).width - 1360/3) < 1);
  assert.doesNotMatch(await panel.innerText(),/Artizen|saved project|public financial/i);
  assert.equal(await mint.count(),0);
  assert.equal(await page.locator('#data-notes,#data-notes-tab').count(),0);
  const tools=panel.getByRole('group',{name:'Project actions'}).locator(':scope > *');
  assert.match(await tools.first().getAttribute('aria-label'),/creator panel/);
  assert.match(await tools.nth(1).getAttribute('aria-label'),/website/i);
  assert.match(await tools.nth(2).getAttribute('aria-label'),/repository/i);
  assert.ok(await tools.evaluateAll(es=>es.every(e=>getComputedStyle(e).borderTopWidth==='0px')));
  assert.ok(await panel.locator('[data-dreach]').isDisabled());
  assert.equal(await page.locator('#canopy-dreach-frame').getAttribute('src'),null);
  await panel.locator('[data-project-share]').click();
  await page.waitForFunction(() => document.getElementById('share-details-status').textContent.includes('copied'));
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()),`https://decentagency.space/go/${alias}/`);
  await panel.locator('[data-qr-entity]').click();
  const qr = page.locator('dialog.creator-qr-dialog');
  await qr.locator('[data-qr-stage] canvas').waitFor();
  assert.equal(await qr.locator('[data-qr-link]').getAttribute('href'),`https://decentagency.space/go/${alias}/`);
  await qr.locator('[data-qr-customize]').click();
  const frame = qr.locator('iframe');
  assert.equal(new URL(await frame.getAttribute('src')).searchParams.get('data'),`https://decentagency.space/go/${alias}/`);
  assert.equal(await frame.evaluate(el=>el.clientWidth===el.closest('dialog').clientWidth),true);
  await qr.locator('[data-qr-close]').click();
  await page.evaluate(() => window.changeTestWallet(true));
  await mint.waitFor();
  assert.equal(await mint.getAttribute('data-project-key'),key);
  const mapUrl=page.url();
  await mint.click(); const first=page.getByRole('dialog',{name:'Design your edition'}); await first.waitFor();
  assert.equal(await first.getByLabel('Edition name').inputValue(),'DecentCanopy Supporter');
  assert.equal(ctx.pages().length,1); assert.equal(page.url(),mapUrl);
  await first.getByRole('button',{name:'Close Supporter mint'}).click();
  assert.ok(await panel.getByRole('button',{name:'Edit this project'}).isVisible());
  if (process.env.SCREENSHOT_DIR) {
    await mkdir(process.env.SCREENSHOT_DIR,{recursive:true});
    await panel.screenshot({path:`${process.env.SCREENSHOT_DIR}/project-owner.png`});
  }
  await page.setViewportSize({width:375,height:820});
  assert.ok(Math.abs((await panel.boundingBox()).width - 375) < 1);
  assert.ok(await panel.evaluate(p => p.scrollWidth <= p.clientWidth+1));
  if (process.env.SCREENSHOT_DIR) await panel.screenshot({path:`${process.env.SCREENSHOT_DIR}/project-phone.png`});
  await panel.locator('[data-project-leaf="board"] summary').first().click();
  await panel.locator('[data-project-leaf="connections"] summary').first().click();
  assert.equal(await panel.locator('[data-project-leaf][open]').count(),1);
  await panel.getByRole('button',{name:'Close Decent Project'}).click();
  await page.locator('#creator-grove-open').click();
  const grove = page.getByRole('dialog',{name:'The project canopy'});
  assert.equal(await grove.locator('.grove-tree[data-arriving]').count(),0);
  const destinations = await page.evaluate(async () => {
    const {canopySupporters,editionProjectId} = await import('./scripts/canopy-emblems.mjs');
    const nodes = GTPData.getProjects();
    return canopySupporters.map(c => editionProjectId(nodes,'0x807061df657a7697c04045da7d16d941861caabc',
      {tokenId:c.tokenId, metadataURI:`ipfs://${c.cid}`, collection:'0xe63ec9f8228720baac2fd528c0a6d06b3dc5439b'}));
  });
  assert.equal(new Set(destinations.filter(Boolean)).size,13);
  await grove.getByRole('searchbox').fill('Bean');
  await grove.getByRole('button',{name:/Bean.*Planning Office/i}).click();
  await panel.getByRole('heading',{name:'Bean',exact:true}).waitFor();
  assert.equal(await mint.count(),0);
  await panel.locator('[data-office-adopt]').waitFor();
  await panel.getByRole('button',{name:'Website not linked yet'}).click();
  await page.getByRole('dialog',{name:'Website not linked yet'}).getByRole('button',{name:'Back to panel'}).click();
  await panel.locator('[data-dreach]').click();
  const widget=page.frameLocator('#canopy-dreach-frame');
  await widget.getByRole('button',{name:'Add contact'}).click();
  await widget.getByLabel('Contact name').fill('Unsigned draft');
  assert.equal(await widget.getByRole('button',{name:'Link campaign email'}).count(),0);
  await page.getByRole('dialog',{name:/Decent OutReach/}).getByRole('button',{name:'Close Decent OutReach'}).click();
  await page.evaluate(() => window.changeTestWallet(false));
  await panel.locator('[data-office-adopt]').waitFor({state:'detached'});
  assert.equal(await page.locator('#canopy-dreach-frame').getAttribute('src'),null);
  assert.deepEqual(archive,[]);
  await page.goto(new URL('?canopy=green-tea',home).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => document.querySelector('.mode-badge-label')?.textContent.includes('Green Tea') &&
    document.getElementById('spiral-loading').style.display === 'none');
  assert.deepEqual(archive,[]);
  await page.goto(new URL('?canopy=artizen',home).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => window.GTPData?.getProjects().some(n => n.financialCaptures?.length));
  assert.ok(archive.some(u=>u.endsWith('/artizen-comprehensive-capture.json')));
  assert.deepEqual(errors,[]);
  console.log('Visitor/owner, DReach, share, native mint, mobile, exclusive sections, 13 project destinations, unminted grove/adoption, archive separation: passed.');
} finally { await browser.close(); }
