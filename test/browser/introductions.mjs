import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const home = 'http://localhost:8746', root = new URL('../../', import.meta.url);
const types = { css: 'text/css', json: 'application/json', webp: 'image/webp', png: 'image/png' };
// The reader v2 fixture week (2026-W01), served where the real week lives.
const fixtureIndex = JSON.parse(readFileSync(new URL('../fixtures/introductions/index.json', import.meta.url), 'utf8'));
const unpublished = { ...fixtureIndex, published: false };
// Reader v2 weeks have no connections file: the one-page report, not the roadmap.
const legacy = { ...unpublished, connections: undefined };
const PAIR = '2026-W01:bertux~thejollylama';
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

  // 🧪 Beta, no wallet, unpublished v2 week: the panel opens on the chosen member and says live visitors don't see it.
  let { page, context } = await open({ beta: true, index: legacy, search: '?open=introductions&member=thejollylama' });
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

  // 🧭 Reader v3 week: a paged roadmap. Buttons, arrow keys, step taps and swipes all page.
  ({ page, context } = await open({ beta: true, index: unpublished, search: '?open=introductions&member=thejollylama' }));
  const nav = page.locator('.intro-roadmap output');
  const at = async pattern => page.waitForFunction(p => new RegExp(p).test(document.querySelector('.intro-roadmap output')?.textContent || ''), pattern.source);
  await at(/^1 \/ 8 · 🧭 Summary/);
  await page.locator('[data-intro-shift="1"]').click();
  await at(/^2 \/ 8 /);
  await page.keyboard.press('ArrowRight');
  await at(/^3 \/ 8 /);
  await page.locator('.intro-roadmap [data-intro-page="0"]').click();
  await at(/^1 \/ 8 /);
  const card = await page.locator('[data-intro-body] .intro-page').boundingBox();
  await page.mouse.move(card.x + card.width - 20, card.y + 40);
  await page.mouse.down();
  await page.mouse.move(card.x + 20, card.y + 50, { steps: 4 });
  await page.mouse.up();
  await at(/^2 \/ 8 /);
  assert.match(await page.locator('#canopy-introductions .intro-next-step').first().textContent(), /Next step/);

  // 🔎 Filters narrow the summary and tell the map which lines stay lit.
  await page.evaluate(() => { window.filters = []; addEventListener('decentcanopy:introduction-filter', e => window.filters.push(e.detail)); });
  await page.locator('.intro-roadmap [data-intro-page="0"]').click();
  await page.locator('[data-intro-filter="creator:coi"]').click();
  await page.waitForFunction(() => window.filters.length === 1);
  const lit = await page.evaluate(() => window.filters[0].pairs);
  assert.ok(lit.includes('2026-W01:coi~thejollylama') && !lit.includes(PAIR), `filter keeps only Coi lines lit (${lit})`);
  await page.locator('[data-intro-filter-clear]').click();
  await page.waitForFunction(() => window.filters.length === 2 && window.filters[1] === null);

  // ⇄ Pair mode (what the map badge opens): the same pages for one pair.
  await page.evaluate(pair => dispatchEvent(new CustomEvent('decentcanopy:introductions-open', { detail: { pair } })), PAIR);
  await at(/^1 \/ 5 · 🧭 The pair/);
  await page.locator('[data-intro-unpair]').click();
  await at(/^\d+ \/ 8 · 🤝/);

  // 🙅 one press hides a connection page; ↺ brings it back. 📋 copies with visible feedback.
  await page.locator('.intro-roadmap [data-intro-page="1"]').click();
  const id = await page.locator('[data-intro-body] .intro-conn').getAttribute('data-intro-id');
  await page.locator(`[data-intro-copy="${id}"]`).click();
  await page.waitForFunction(sel => /Copied ✓|Copy blocked/.test(document.querySelector(sel)?.textContent || ''), `[data-intro-copy="${id}"]`);
  await page.locator(`[data-intro-hide="${id}"]`).click();
  await at(/ \/ 7 /);
  assert.ok(await page.evaluate(() => Object.keys(localStorage).some(k => k.endsWith(':2026-W01:thejollylama'))));
  await page.locator('.intro-roadmap [data-intro-page="0"]').click();
  await page.locator('[data-intro-unhide]').click();
  await at(/ \/ 8 /);
  assert.equal(await nav.count(), 1);
  await context.close();

  // 📱 320px: no page spills sideways and the pressed 👀 chip stays in view.
  ({ page, context } = await open({ beta: true, index: unpublished, width: 320, search: '?open=introductions&member=gustavito' }));
  await page.locator('.intro-roadmap').waitFor();
  const pages = await page.locator('.intro-roadmap [data-intro-page]').count();
  for (let i = 0; i < pages; i++) {
    await page.locator(`.intro-roadmap [data-intro-page="${i}"]`).click();
    const fit = await page.evaluate(() => {
      const d = document.querySelector('#canopy-introductions'), strip = d.querySelector('.intro-view-as').getBoundingClientRect();
      const chip = d.querySelector('.intro-view-as [aria-pressed="true"]').getBoundingClientRect();
      return { overflow: d.scrollWidth - d.clientWidth, chip: chip.left >= strip.left - 1 && chip.right <= strip.right + 1 };
    });
    assert.ok(fit.overflow <= 1, `no sideways scroll at 320px on page ${i + 1} (${fit.overflow}px)`);
    assert.ok(fit.chip, `👀 chip visible at 320px on page ${i + 1}`);
  }
  await context.close();

  // 🌿 Live: an unpublished week stays with the steward; no View as, no member switch from the URL.
  ({ page, context } = await open({ beta: false, index: unpublished, search: '?open=introductions&member=thejollylama' }));
  await page.locator('#canopy-introductions').waitFor();
  await page.waitForFunction(() => /with the steward/.test(document.querySelector('[data-intro-body]')?.textContent || ''));
  assert.equal(await page.locator('.intro-view-as').count(), 0);
  await context.close();

  // 🗺️ The real app: the map badge opens pair mode; reduced motion keeps the lines static.
  const site = 'http://127.0.0.1:8747';
  const map = async reducedMotion => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion, serviceWorkers: 'block' });
    await context.addInitScript(() => { window.DECENT_BETA = { slug: 'introductions' }; localStorage.setItem('decentcanopy-tour-v1', 'done'); });
    await context.route('**/*', route => {
      const request = route.request(), url = new URL(request.url());
      let file = url.pathname.slice(1) || 'index.html';
      if (url.hostname === 'cdn.jsdelivr.net' && file.endsWith('/ethers.umd.min.js')) file = 'relay/node_modules/ethers/dist/ethers.umd.min.js';
      else if (request.method() !== 'GET' || url.origin !== site || !/^(?:index\.html|[\w-]+\.json|(?:scripts|styles|assets|data)\/[\w./-]+)$/.test(file)) return route.abort();
      if (file === 'data/introductions.json') return route.fulfill({ contentType: 'application/json', body: JSON.stringify(unpublished) });
      const week = file.match(/^data\/introductions\/2026-W01\/([\w.-]+\.json)$/);
      if (week) file = `test/fixtures/introductions/${week[1]}`;
      return route.fulfill({ path: fileURLToPath(new URL(file, root)), contentType: { html: 'text/html', ...types }[file.split('.').at(-1)] || 'text/javascript' });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    await page.goto(`${site}/`);
    await page.waitForFunction(pair => window.CanopyIntroductionLightsState?.badges?.some(b => b.pair === pair), PAIR);
    return { page, context };
  };
  ({ page, context } = await map('no-preference'));
  await page.waitForFunction(() => window.CanopyIntroductionLightsState.igniting === false);
  const badge = await page.evaluate(pair => window.CanopyIntroductionLightsState.badges.find(b => b.pair === pair), PAIR);
  const box = await page.locator('#spiral-canvas').boundingBox();
  await page.mouse.click(box.x + badge.x, box.y + badge.y);
  await page.waitForFunction(() => /· 🧭 The pair/.test(document.querySelector('#canopy-introductions[open] .intro-roadmap output')?.textContent || ''));
  await context.close();
  ({ page, context } = await map('reduce'));
  assert.deepEqual(await page.evaluate(() => { const s = window.CanopyIntroductionLightsState; return { animating: s.animating, igniting: s.igniting }; }), { animating: false, igniting: false }, 'reduced motion: static lines');
  await context.close();
  console.log('PASS: beta opens introductions in-app without a wallet (v2 report, v3 roadmap paging/filters/pair/hide, 320px, map badge → pair, reduced motion); live keeps unpublished weeks hidden.');
} finally { await browser.close(); }
