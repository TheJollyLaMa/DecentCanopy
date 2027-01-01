import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const home = process.env.CANOPY_URL || 'http://127.0.0.1:8835/';
const shots = process.env.SCREENSHOT_DIR;
const offlineOffice = process.env.OFFICE_OFFLINE === '1';
if (shots) await mkdir(shots, { recursive: true });
const signer = '0x807061df657a7697c04045da7d16d941861caabc', guest = `0x${'23'.repeat(20)}`;
const url = new URL(`?canopy=creators&view=1&track=creator&entity=decent-creator:${signer}&focus=1&details=1`, home);
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport:{ width:1380,height:960 }, permissions:['clipboard-read','clipboard-write'] });
  await context.route('**/api/holder-status?*',route=>route.fulfill({json:{studio:false,campaigns:false,brainstorm:false,brainstormId:null}}));
  if (offlineOffice) await context.route('https://decentagency.space/data/*.json', route => route.abort('failed'));
  await context.addInitScript(({ signer, guest }) => {
    window.DREACH_STUDIO_ORIGIN = location.origin;
    localStorage.setItem('decentcanopy-tour-v1', 'done');
    let accounts = [], reject = false;
    const listeners = new Map(), calls = [];
    window.mockChoices = { calls, set(next) { accounts = next; for (const fn of listeners.get('accountsChanged') || []) fn(next); }, cancelOnce() { reject = true; } };
    window.ethereum = { on(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
      request: async ({ method }) => {
        calls.push(method);
        if (method === 'eth_chainId') return '0x2105';
        if (method === 'eth_accounts') return accounts;
        if (method === 'eth_requestAccounts') { accounts = [guest]; return accounts; }
        if (method === 'wallet_requestPermissions') {
          if (reject) { reject = false; throw Object.assign(new Error('Cancelled'), {code:4001}); }
          accounts = [signer]; return [{ parentCapability:'eth_accounts' }];
        }
        throw Error(`No wallet writes in this test: ${method}`);
      } };
  }, { signer, guest });
  const page = await context.newPage(), errors = [];
  await context.route('https://decentagency.space/go/index.json', route => route.fulfill({json:{version:1,links:[
    {kind:'creator',slug:'thejollylama',entity:`decent-creator:${signer}`},
    {kind:'project',slug:'thejollylama/decentbaskets',entity:`decent-project:${signer}:office-decent-baskets`}
  ]}}));
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url.href, { waitUntil:'domcontentloaded' });
  const panel = page.locator('#details-panel.open'), owner = panel.getByRole('button', { name:'Edit my creator profile' });
  const wallet = panel.getByRole('button', { name:'Wallet and signing record' });
  await panel.getByRole('heading', { name:'Decent Creator', exact:true }).waitFor();
  assert.ok(Math.abs((await panel.boundingBox()).width - 1380 / 3) < 1);
  if (offlineOffice) {
    const result = await page.evaluate(() => {
      const p = GTPData.getProjects().find(n => n.name === 'DecentBusking' && n.creatorProjectKey)?.officeProject;
      return [p?.feedMode, p?.boardExportedAt, p?.tasks.find(t => t.url === 'https://github.com/TheJollyLaMa/DecentBusking/pull/604')?.updatedAt];
    });
    assert.deepEqual(result,['cached','2026-11-06T00:23:07.751Z','2026-12-05T19:13:30Z']);
  }
  await page.waitForFunction(() => [...document.querySelectorAll('.creator-identity-art img')].filter(img => img.naturalWidth > 0).length === 3, null, { timeout:45000 });
  assert.ok(await panel.locator('.creator-identity-art').evaluate(banner => {
    const b = banner.getBoundingClientRect(), p = banner.querySelector('.creator-signed-portrait').getBoundingClientRect(),
      ens = banner.querySelector('.creator-ens-portrait').getBoundingClientRect();
    return p.width <= 48 && ens.width <= 48 && p.left - b.left < 18 && b.bottom - p.bottom < 16 &&
      Math.abs(ens.bottom - p.bottom) < 1 && ens.left < p.right && ens.left > p.left + p.width/2;
  }));
  assert.ok(await panel.locator('.creator-passport .creator-tool').evaluateAll(icons =>
    icons.every(i => getComputedStyle(i).borderTopWidth === '0px' && getComputedStyle(i).backgroundColor === 'rgba(0, 0, 0, 0)')));
  const reach = panel.getByRole('button',{name:'Open Decent OutReach'});
  assert.ok(await reach.isDisabled());
  assert.equal(await page.locator('#canopy-dreach-frame').getAttribute('src'),null);
  assert.equal(await panel.locator('.creator-add-tile').count(),0);
  assert.equal(await owner.count(),0);
  if (shots) await panel.screenshot({ path:`${shots}/visitor.png` });
  await panel.getByRole('button',{name:'About the signed record'}).click();
  assert.ok(await panel.locator('#creator-info-cabinet').isVisible());
  assert.match(await panel.getByRole('link',{name:'Open portable signed IPFS record'}).getAttribute('href'), /\/ipfs\/baf/);
  await panel.getByRole('button',{name:'Copy Rabbit Hole invite'}).click();
  assert.equal(new URL(await page.evaluate(() => navigator.clipboard.readText())).searchParams.get('host'),signer);
  await panel.getByRole('button',{name:'Share creator panel and map location'}).click();
  await page.waitForFunction(() => document.querySelector('#share-details-status').textContent.includes('copied'));
  const shared = new URL(await page.evaluate(() => navigator.clipboard.readText()));
  assert.equal(shared.href,'https://decentagency.space/go/thejollylama/');
  await wallet.click();
  await panel.getByRole('button',{name:'Connect wallet',exact:true}).click();
  await wallet.click();
  assert.match(await panel.locator('#creator-info-wallet').innerText(), new RegExp(guest));
  assert.equal(await owner.count(),0);
  await page.evaluate(() => window.mockChoices.cancelOnce());
  const choose = panel.getByRole('button',{name:'Choose another wallet account'});
  await choose.click(); await panel.getByText('Wallet choice cancelled.').waitFor();
  assert.equal(await owner.count(),0);
  await choose.click(); await owner.waitFor();
  const wheel = panel.getByRole('button',{name:'Decent Airdrop and DecentBaskets'}).locator('img');
  await wheel.waitFor();
  assert.ok(await wheel.evaluate(async img=>{await img.decode(); return img.naturalWidth>0;}));
  const tiles = panel.locator('.creator-tree-preview img');
  assert.equal(await tiles.count(),13);
  const gallery = panel.locator('.creator-portfolio');
  assert.deepEqual(await gallery.getByRole('heading',{level:3}).allTextContents(), ['Planning Office','Projects']);
  assert.doesNotMatch(await gallery.innerText(), /Public Office board · board|repository check \d|Planning entries are not signed ownership claims/i);
  assert.ok(await gallery.evaluate(g => {
    const r = s => g.querySelector(s).getBoundingClientRect();
    return r('.creator-office-tile video').bottom <= r('.creator-office-tile strong').top &&
      r('.creator-office-tile strong').bottom <= r('.creator-add-tile').top &&
      r('.creator-tree-preview').bottom <= r('.creator-add-tile strong').top &&
      r('.creator-add-tile').bottom <= r('[data-filter-projects]').top;
  }));
  if (shots) { await panel.screenshot({ path:`${shots}/owner.png` }); }
  const list = panel.locator('.creator-project-list'), search = panel.getByRole('searchbox',{name:'Find a project'});
  assert.ok(await list.evaluate(el => el.scrollHeight > el.clientHeight));
  const cards = list.locator('.creator-project-card:visible');
  assert.equal(await cards.count(),await page.evaluate(() => GTPData.getProjects().filter(n => n.officeProject).length));
  const projectKeys = await page.evaluate(signer =>
    DecentCreators.publicRecords().find(r=>r.wallet===signer).projects.map(p=>p.key).sort(), signer);
  assert.deepEqual(await cards.locator('[data-creator-studio]').evaluateAll(items=>items.map(b=>b.dataset.projectKey).sort()),projectKeys);
  await search.fill('DMTv'); assert.equal(await cards.count(),1);
  await cards.first().locator('summary').click();
  assert.equal(await cards.locator('[data-creator-studio],[data-project-sales]').count(),0);
  await cards.locator('[data-office-adopt]').click();
  await page.locator('#creator-dialog[data-project-start="append"] #creator-form:visible').waitFor();
  assert.equal(await page.locator('#creator-projects fieldset:not([hidden]) [data-field=name]').inputValue(),'DMTv');
  await page.locator('#creator-close').click();
  await search.fill('DecentBaskets');await cards.first().locator('summary').click();
  await cards.getByRole('button',{name:'Edit project',exact:true}).click();
  const editor=page.locator('#creator-dialog[open]'), row=editor.locator('#creator-projects fieldset:not([hidden])');
  const steps=row.getByRole('navigation',{name:'Project pages'});
  await steps.waitFor();
  assert.equal(await row.locator('[data-field=name]').inputValue(),'DecentBaskets');
  assert.equal(await row.getAttribute('data-key'),'office-decent-baskets');
  assert.equal(await editor.locator('#creator-public-consent').isChecked(),false);
  const next=editor.locator('#creator-next'), publish=editor.locator('#creator-publish');
  assert.equal(await publish.isVisible(),false);
  assert.equal(await publish.isDisabled(),true);
  assert.equal(await editor.locator('#creator-public-consent').isVisible(),false);
  await row.locator('[data-field=description]').fill('Keep me while switching pages.');
  await row.locator('[data-field=name]').press('Enter');
  assert.equal(await page.locator('#creator-publishing-dialog[open]').count(),0);
  assert.match(await next.innerText(),/Identity/);
  await next.click();
  const agency = row.locator('[data-agency-url] a'), website = row.locator('[data-field=website]');
  const issued = 'https://decentagency.space/go/thejollylama/decentbaskets/';
  await agency.waitFor();
  assert.equal(await agency.getAttribute('href'),issued);
  assert.equal(await website.inputValue(),issued);
  assert.equal(await row.locator('[data-field=ens]').inputValue(),'');
  assert.match(await row.locator('[data-ens-suggestion]').innerText(),/Suggested only.*decentbaskets\.decentcanopy\.decentagency\.eth/);
  await website.fill('');
  await steps.getByRole('button',{name:/Story/}).click();
  await row.locator('[data-field=name]').fill('New draft name');
  await next.click();
  await agency.waitFor();
  assert.equal(await website.inputValue(),'','an intentional clear survives revisiting Identity');
  assert.equal(await agency.getAttribute('href'),issued,'a draft rename keeps its issued route');
  await website.fill('https://example.org/custom');
  await steps.getByRole('button',{name:/Story/}).click();
  await next.click();
  await agency.waitFor();
  assert.equal(await website.inputValue(),'https://example.org/custom');
  await row.locator('[data-field=website]').fill('invalid URL');
  await page.setViewportSize({width:360,height:780});
  for(const name of ['Artwork','Code','Ledgers','Links','Story']){
    await steps.getByRole('button',{name:new RegExp(name)}).click();
    assert.equal(await row.locator('[data-editor-page]:visible').count(),1);
    assert.equal(await publish.isVisible(),name==='Links');
    assert.equal(await next.isVisible(),name!=='Links');
    assert.ok(await editor.evaluate(d=>[d,...d.querySelectorAll('[data-editor-page]:not([hidden]),.creator-roadmap')].every(el=>el.scrollWidth<=el.clientWidth+1)),name);
  }
  assert.equal(await row.locator('[data-field=description]').inputValue(),'Keep me while switching pages.');
  await steps.getByRole('button',{name:/Links/}).click();
  await editor.locator('#creator-public-consent').check();
  await publish.click();
  await row.locator('[data-field=website]:focus').waitFor();
  assert.equal(await publish.isVisible(),false);
  assert.equal(await editor.locator('#creator-public-consent').isChecked(),false);
  await steps.getByLabel('Previous page').click();
  assert.match(await steps.locator('output').innerText(),/1 \/ 6.*Story/);
  await editor.locator('#creator-close').click();
  await page.setViewportSize({width:1380,height:960});
  await page.evaluate(key=>DecentCreators.openEditor(key),projectKeys[0]);
  await steps.waitFor();
  assert.equal(await row.getAttribute('data-key'),projectKeys[0]);
  await steps.getByRole('button',{name:/Artwork/}).click();
  assert.equal(await row.locator('[data-image-upload]:visible').count(),2);
  await editor.locator('#creator-close').click();
  await search.fill('cadCAD'); await cards.first().locator('summary').click();
  assert.equal(await cards.locator('[data-office-adopt],[data-creator-studio]').count(),0);
  await search.fill('busking'); assert.equal(await cards.count(),1);
  await cards.first().locator('summary').click();
  const mint = cards.first().getByRole('button',{name:/Mint/});
  assert.equal(await mint.getAttribute('data-creator-wallet'),signer);
  await mint.click(); await page.getByRole('dialog',{name:'Design your edition'}).waitFor();
  await page.getByRole('button',{name:'Close Supporter mint'}).click();
  await search.fill('');
  await cards.first().locator('summary').click();
  assert.equal(await list.locator('details[open]').count(),1);
  await search.fill('definitely-not-a-project'); await panel.getByText('No matching projects.').waitFor();
  await search.fill('');
  await page.setViewportSize({width:390,height:844});
  assert.ok(Math.abs((await panel.boundingBox()).width-390) < 1);
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await tiles.first().evaluate(el => getComputedStyle(el).animationName),'none');
  assert.ok(await panel.locator('.details-content').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  await panel.locator('.details-body').evaluate(el => el.scrollTop = 0);
  if (shots) await panel.screenshot({path:`${shots}/owner-phone.png`});
  await page.evaluate(() => window.mockChoices.set([])); await owner.waitFor({ state:'detached' });
  assert.equal(await panel.locator('[data-creator-project-edit],[data-creator-add-project]').count(),0);
  assert.deepEqual(await page.evaluate(() => window.mockChoices.calls.filter(method => /sign|sendTransaction/i.test(method))),[]);
  assert.deepEqual(errors,[]);
  console.log(`PASS: signed + planning gallery${offlineOffice ? ' from dated offline cache' : ''}, unsigned adoption, external references, visitor/owner, wallet cancellation, clipboard, search, phone, ENS art. No signatures or transactions.`);
} finally { await browser.close(); }
