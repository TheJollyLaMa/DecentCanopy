import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.CANOPY_URL || 'http://127.0.0.1:8835/';
const shots = process.env.SCREENSHOT_DIR;
if (shots) await mkdir(shots, { recursive: true });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem('decentcanopy-tour-v1', 'done'));
  await page.goto(base);
  await page.waitForFunction(() => window.GTPData?.getProjects().some(n => n.kind === 'creator'));
  await page.locator('#decent-head-about-button').click();
  const about = page.locator('#canopy-about-dialog');
  const issue = about.getByRole('link', { name: 'File an Issue' });
  const colors = () => issue.evaluate(e => [getComputedStyle(e).color, getComputedStyle(e).backgroundImage]);
  const rest = await colors();
  assert.equal(rest[0], 'rgb(4, 18, 28)');
  assert.match(rest[1], /rgb\(122, 240, 198\)/);
  await issue.hover();
  assert.deepEqual(await colors(), rest);
  await page.mouse.down();
  assert.equal((await colors())[0], rest[0]);
  await page.mouse.move(0, 0);
  await page.mouse.up();
  await page.keyboard.press('Tab');
  await issue.focus();
  assert.deepEqual(await colors(), rest);
  assert.notEqual(await issue.evaluate(e => getComputedStyle(e).outlineStyle), 'none');
  const tokens = page.locator('[data-canopy-supporter]');
  assert.equal(await tokens.count(), 1);
  const sprite = about.locator('.about-sprite');
  await page.waitForFunction(() => document.querySelector('.about-sprite').currentTime > .1);
  assert.equal(await page.locator('.decent-head .canopy-tools').count(), 0);
  const repo = 'https://github.com/TheJollyLaMa/DecentCanopy';
  assert.deepEqual(await about.locator('.canopy-tools a:has(svg)').evaluateAll(links => links.map(a => a.href)),
    [repo,repo+'/issues',repo+'/issues/new?template=contributor-request.yml&title=Contributor%20request%3A%20']);
  const shortcut = about.locator('[data-canopy-supporter]');
  await shortcut.focus();
  await page.keyboard.press('Enter');
  assert.match(await shortcut.evaluate(e => getComputedStyle(e, '::after').content), /Connect a wallet/);
  for (const connected of [false, true, false]) {
    await page.evaluate(active => {
      window.decentCanopyWallet = active ? { address: '0x1111111111111111111111111111111111111111', chainId: 8453 } : null;
      window.dispatchEvent(new CustomEvent('decentcanopy:wallet-change', { detail: window.decentCanopyWallet }));
    }, connected);
    for (const token of await tokens.all()) assert.equal(await token.isDisabled(), !connected);
    assert.equal(await page.locator('#canopy-emblem-title').count(), 0, 'no automatic wallet request');
  }
  for (const [width, scale] of [[1440, 100], [670, 125], [390, 100], [320, 150], [320, 100]]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(size => document.documentElement.style.fontSize = `${size}%`, scale);
    for (const element of [about, page.locator('.decent-head')]) {
      assert.ok(await element.evaluate(e => e.scrollWidth <= e.clientWidth + 1), `overflow at ${width}: ${element}`);
    }
    const banner = await about.locator('.about-forest-scene').boundingBox();
    const fund = await about.locator('[data-fund-us-open]').boundingBox();
    const close = await about.locator('.canopy-about-close').boundingBox();
    assert.ok(Math.abs(fund.y+fund.height/2-banner.y)<1 && fund.x+fund.width < close.x, `fund at ${width}/${scale}`);
    const buttons = await about.locator('.canopy-tools > *').all();
    assert.equal(buttons.length,8);
    let right = 0;
    for (const button of buttons) {
      const b = await button.boundingBox();
      assert.ok(Math.abs(b.y+b.height/2-banner.y-banner.height)<1, `half overhang at ${width}/${scale}`);
      assert.ok(b.width>=30 && b.x>right && b.x+b.width<width, `toolbar targets at ${width}/${scale}`);
      right = b.x+b.width;
    }
    if (shots) await page.screenshot({ path: `${shots}/about-${width}-${scale}.png` });
  }
  await about.locator('[data-fund-us-open]').click();
  await page.waitForFunction(()=>document.querySelector('.about-sprite').paused);
  const funds = page.locator('#canopy-fund-us-dialog');
  await page.evaluate(() => document.documentElement.style.fontSize = '150%');
  assert.ok(await funds.evaluate(e => e.scrollWidth <= e.clientWidth + 1));
  await funds.getByRole('button', { name: /USDC/ }).click();
  await funds.locator('.cp-amount input').fill('47');
  await funds.getByRole('radio', { name: /canopyrepo-dev-fund/ }).click();
  assert.match(await funds.locator('.cp-fund-preview').innerText(), /10 USDC.*decentcanopy-repo-dev/);
  assert.equal(await funds.locator('.cp-segment button').count(), 1);
  assert.ok(await funds.evaluate(e => e.scrollWidth <= e.clientWidth + 1));
  await funds.locator('.cp-fund-card.is-selected').press('ArrowRight');
  assert.match(await funds.locator('.cp-fund-preview').innerText(), /13 USDC.*dcanopy-pinners/);
  await page.evaluate(() => document.documentElement.style.fontSize = '');
  await funds.getByRole('button', { name: 'Close Fund Us' }).click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('decentcanopy:select-entity', {
    detail: 'decent-creator:0x807061df657a7697c04045da7d16d941861caabc',
  })));
  const portfolio = page.locator('.creator-portfolio');
  await portfolio.locator('.creator-project-card').first().waitFor();
  const expected = await page.evaluate(() => window.GTPData.getProjects().find(n => n.id === 'decent-creator:0x807061df657a7697c04045da7d16d941861caabc').creatorRecord.projects.length);
  assert.equal(await portfolio.locator('.creator-project-card:not([data-office-card])').count(), expected);
  await portfolio.getByRole('searchbox', { name: 'Find a project' }).fill('DecentCanopy');
  const matches = portfolio.locator('.creator-project-card:visible');
  assert.equal(await matches.count(), 1);
  await matches.locator('summary').first().click();
  assert.match(await portfolio.innerText(), /Open project blip/);
  assert.ok(await portfolio.getByRole('link', { name: 'Open the full interactive Planning Office ↗' }).count());
  if (shots) await page.screenshot({ path: `${shots}/jolly-projects-320.png` });
  assert.equal(await page.locator('#details-content').getByRole('button', { name: 'Check / refresh holdings' }).count(), 0);

  await page.evaluate(() => {
    const holder = document.createElement('div');
    holder.id = 'supporter-acceptance';
    holder.style.cssText = 'position:fixed;inset:10px;overflow:auto;background:#10202a;z-index:99999;padding:20px';
    document.body.append(holder);
    const originalReader = window.CanopySupporterModel.readHoldings;
    window.supporterTest = { originalReader, holder };
    window.CanopySupporterModel.readHoldings = async (data, wallet) => {
      const token = data.tokens.find(t => t.chainId === 8453 && t.tokenId === '79');
      if (wallet.endsWith('1111')) return new Promise(resolve => { window.supporterTest.resolveOld = () => resolve({
        wallet, holdings: [{ token, quantity: '99', block: 1 }], errors: [], observations: [], checkedAt: '2026-11-05',
      }); });
      return { wallet, holdings: [{ token, quantity: '2', block: 12345 }], errors: ['Optimism read unavailable; not zero.'], observations: [], checkedAt: '2026-11-05' };
    };
    window.decentCanopyWallet = { address: '0x1111111111111111111111111111111111111111' };
    window.CanopySupporterDNFTs.mount(holder, { kind: 'project', name: 'DecentCanopy', repoUrl: 'https://github.com/TheJollyLaMa/DecentCanopy' });
  });
  const owned = page.locator('#supporter-acceptance [data-supporter-owned]');
  await owned.getByRole('button', { name: 'Check / refresh holdings' }).click();
  await page.waitForFunction(() => !!window.supporterTest.resolveOld);
  await page.evaluate(() => {
    window.decentCanopyWallet = { address: '0x2222222222222222222222222222222222222222' };
    window.dispatchEvent(new CustomEvent('decentcanopy:wallet-change'));
  });
  await page.waitForFunction(() => document.querySelector('#supporter-acceptance [data-supporter-owned]').textContent.includes('quantity 2'));
  await page.evaluate(() => window.supporterTest.resolveOld());
  assert.match(await owned.innerText(), /quantity 2/);
  assert.doesNotMatch(await owned.innerText(), /quantity 99/);
  assert.match(await owned.innerText(), /unavailable; not zero/);
  await page.evaluate(() => {
    window.decentCanopyWallet = null;
    window.dispatchEvent(new CustomEvent('decentcanopy:wallet-change'));
  });
  assert.match(await owned.innerText(), /Connect a wallet/);
  assert.doesNotMatch(await owned.innerText(), /quantity 2/);
  await page.evaluate(() => {
    window.CanopySupporterModel.readHoldings = window.supporterTest.originalReader;
    window.supporterTest.holder.remove(); delete window.supporterTest;
  });
  await page.goto(new URL('?supporters=1', base).href);
  await page.locator('#canopy-about-dialog').waitFor({ state: 'visible' });
  assert.ok(await sprite.evaluate(v => v.paused && getComputedStyle(v).display==='none'));
  assert.ok(await about.locator('[data-canopy-supporter]').isDisabled());
  assert.equal(await page.locator('#canopy-tour-dialog').isVisible(), false);
  await page.goto(new URL('?tour=1', base).href);
  await page.locator('#canopy-tour-dialog').waitFor({ state: 'visible' });
  assert.deepEqual(errors, []);
  console.log('PASS: About shortcuts, development fund, narrow layouts, public projects, holdings, partial errors and wallet changes. No signing or transactions.');
} finally { await browser.close(); }
