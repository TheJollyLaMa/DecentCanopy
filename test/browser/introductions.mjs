import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const home = 'http://localhost:8746', root = new URL('../../', import.meta.url);
const types = { css: 'text/css', json: 'application/json', webp: 'image/webp', png: 'image/png' };
// The reader v2 fixture week (2026-W01), served where the real week lives.
const fixtureIndex = JSON.parse(readFileSync(new URL('../fixtures/introductions/index.json', import.meta.url), 'utf8'));
const unpublished = { ...fixtureIndex, published: false };
const browser = await chromium.launch();
try {
  const open = async ({ beta, index, width = 1100, search = '?open=introductions' }) => {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    if (beta) await page.addInitScript(() => { window.DECENT_BETA = { slug: 'introductions', branch: 'beta/introductions', mergedWithMain: true }; });
    await page.route('**/*', route => {
      const { origin, pathname } = new URL(route.request().url());
      if (origin !== home) return route.abort();
      if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
        <link rel="stylesheet" href="/styles/canopy-pinners.css"><link rel="stylesheet" href="/styles/first-project.css"><link rel="stylesheet" href="/styles/canopy-campaigns.css"><link rel="stylesheet" href="/styles/introductions.css">
        <script type="module">import('/scripts/introductions-for-you.mjs').then(m => { window.intro = m.mountIntroductions({ win: window }); });</script>` });
      if (pathname === '/data/introductions.json') return route.fulfill({ contentType: 'application/json', body: JSON.stringify(index) });
      const week = pathname.match(/^\/data\/introductions\/2026-W01\/([\w.-]+\.json)$/);
      const file = week ? `test/fixtures/introductions/${week[1]}` : pathname.slice(1);
      return route.fulfill({ path: fileURLToPath(new URL(file, root)), contentType: types[file.split('.').at(-1)] || 'text/javascript' });
    });
    await page.goto(`${home}/${search}`);
    return { page, context };
  };

  // 🧪 Beta, no wallet, unpublished week: the panel opens on the chosen member and says live visitors don't see it.
  let { page, context } = await open({ beta: true, index: unpublished, search: '?open=introductions&member=thejollylama' });
  const dialog = page.locator('#canopy-introductions');
  await page.locator('[data-intro-id="bertux-namenft-ens-directory"]').waitFor();
  assert.match(await dialog.locator('[data-intro-beta]').textContent(), /Not published yet/);
  assert.equal(await page.locator('.intro-person[aria-pressed="true"]').textContent().then(t => /TheJollyLaMa/.test(t)), true, '👀 View as marks the member');
  assert.match(await dialog.textContent(), /covers 3 of 5 parts/);
  assert.match(await dialog.textContent(), /No license yet — ask first/);
  assert.match(await dialog.textContent(), /from your own DecentCanopy/);
  const link = page.locator('.intro-link').first();
  assert.equal(await link.evaluate(a => getComputedStyle(a).textDecorationLine), 'none', 'links are styled, not default underlines');
  assert.notEqual(await link.evaluate(a => getComputedStyle(a).color), 'rgb(0, 0, 238)');

  await page.locator('[data-intro-copy="bertux-namenft-ens-directory"]').click();
  await page.waitForFunction(() => /Copied ✓|Copy blocked/.test(document.querySelector('[data-intro-copy="bertux-namenft-ens-directory"]').textContent));
  await page.locator('[data-intro-hide="bertux-namenft-ens-directory"]').click();
  assert.equal(await page.locator('[data-intro-id="bertux-namenft-ens-directory"]').count(), 0, '🙅 hides in one press');
  assert.ok(await page.evaluate(() => Object.keys(localStorage).some(k => k.endsWith(':2026-W01:thejollylama'))));
  await page.locator('[data-intro-unhide]').click();
  await page.locator('[data-intro-id="bertux-namenft-ens-directory"]').waitFor();

  await page.locator('[data-intro-view="gustavito"]').click();
  await page.waitForFunction(() => /No introductions this week/.test(document.querySelector('[data-intro-body]').textContent));
  assert.deepEqual(await page.evaluate(() => window.CanopyIntroductionLines.length), 2, 'beta map lines are published');
  await context.close();

  // 📱 320px: nothing spills sideways.
  ({ page, context } = await open({ beta: true, index: unpublished, width: 320, search: '?open=introductions&member=thejollylama' }));
  await page.locator('[data-intro-id="bertux-namenft-ens-directory"]').waitFor();
  const overflow = await page.evaluate(() => { const d = document.querySelector('#canopy-introductions'); return d.scrollWidth - d.clientWidth; });
  assert.ok(overflow <= 1, `no sideways scroll at 320px (${overflow}px)`);
  await context.close();

  // 🌿 Live: an unpublished week stays with the steward; no View as, no member switch from the URL.
  ({ page, context } = await open({ beta: false, index: unpublished, search: '?open=introductions&member=thejollylama' }));
  await page.locator('#canopy-introductions').waitFor();
  await page.waitForFunction(() => /with the steward/.test(document.querySelector('[data-intro-body]')?.textContent || ''));
  assert.equal(await page.locator('.intro-view-as').count(), 0);
  await context.close();
  console.log('PASS: beta opens introductions in-app without a wallet (unpublished week, View as, copy, hide/unhide, 320px); live keeps unpublished weeks hidden.');
} finally { await browser.close(); }
