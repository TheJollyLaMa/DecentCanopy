import test from 'node:test';
import assert from 'node:assert/strict';
import { CANOPY_HOME, GO_HOME, MIN_CONTRAST, cachedShortLink, contrast, deepLink, dominantColor, fetchGoManifest, goManifest, qrStyle, qrTarget, shortLink,
  studioUrl, viewerReferral, withReferral } from '../scripts/creator-qr-rules.mjs';
import { parseReferralParams, referralLink } from '../scripts/canopy-campaign-rules.mjs';
import view from '../scripts/share-view.js';

const wallet = `0x${'ab'.repeat(20)}`, other = `0x${'cd'.repeat(20)}`;
const creator = `decent-creator:${wallet}`, project = `decent-project:${wallet}:field`;
const manifest = { version: 1, links: [
  { slug: 'ab-creator', kind: 'creator', name: 'AB', entity: `decent-creator:0x${'AB'.repeat(20)}`, target: 'https://example.test/' },
  { slug: 'ab-creator/field', kind: 'project', name: 'Field', entity: project, target: 'https://example.test/field' },
  { slug: 'Bad Slug', kind: 'creator', entity: `decent-creator:${other}` },
] };

test('🔳 encodes the Agency short link when /go/index.json lists the entity, otherwise the Canopy panel link', () => {
  assert.deepEqual(qrTarget(creator, manifest), { url: `${GO_HOME}ab-creator/`, short: true });
  assert.equal(shortLink(manifest, project), `${GO_HOME}ab-creator/field/`);
  assert.equal(shortLink({ ...manifest, links: [{ ...manifest.links[1], kind: 'creator' }] }, project), '', 'kind must match the entity');
  for (const missing of [null, { version: 2, links: manifest.links }, { version: 1 }, manifest]) {
    const id = missing === manifest ? `decent-creator:${other}` : creator;
    const { url, short } = qrTarget(id, missing);
    assert.equal(short, false);
    assert.ok(url.startsWith(CANOPY_HOME));
    assert.deepEqual(view.read(url), { entity: id, details: true }, 'the fallback opens that creator’s panel');
  }
  assert.throws(() => deepLink('decent-project:0x12'), /Not a Canopy/);
});

test('a project path stays under the issuing creator and contains exactly two safe segments', () => {
  const [parent, child] = manifest.links;
  for (const slug of ['field','other/field','ab-creator/../field','ab-creator/%2f','ab-creator/field?x',
    'ab-creator//field','ab-creator/field#','ab-creator/field/more','ab-creator/\\field', ['ab-creator/field']]) {
    assert.equal(shortLink({version:1,links:[parent,{...child,slug}]},project), '');
  }
  assert.equal(shortLink({version:1,links:[{...parent,slug:child.slug}]},creator), '');
  const target = qrTarget(project, manifest);
  assert.equal(new URL(studioUrl(withReferral(target.url,{campaignId:'ongoing',ref:'maker.eth'}))).searchParams.get('data'),
    `${GO_HOME}ab-creator/field/?canopyReferral=ongoing&ref=maker.eth`);
});

test('the manifest read falls back on 404, bad JSON shapes and a slow or offline network', async () => {
  const reply = (status, body) => async () => ({ ok: status === 200, status, json: async () => body });
  assert.deepEqual(await fetchGoManifest(reply(200, manifest)), manifest);
  assert.equal(await fetchGoManifest(reply(404, null)), null);
  assert.equal(await fetchGoManifest(reply(200, { links: 'x' })), null);
  assert.equal(await fetchGoManifest(async () => { throw new TypeError('offline'); }), null);
  const started = Date.now();
  assert.equal(await fetchGoManifest(() => new Promise(() => {}), { timeout: 30 }), null, 'a hung request gives up');
  assert.ok(Date.now() - started < 1000);
});

test('panel links recover when Share retries an unavailable directory without a page reload', async () => {
  let requests = 0;
  const win = {fetch:async () => ({ok:++requests > 1, json:async () => manifest})};
  assert.equal(await goManifest(win), null);
  assert.equal(cachedShortLink(project), '');
  const [share, qr] = await Promise.all([goManifest(win), goManifest(win)]);
  assert.equal(requests, 2);
  assert.equal(cachedShortLink(project), `${GO_HOME}ab-creator/field/`);
  assert.equal(qrTarget(project, qr).url, shortLink(share, project));
});

test('"add my referral" carries the viewer’s existing canopyReferral + ref pair, which the campaign rules credit', () => {
  for (const [name, ref] of [['', wallet], ['maker.eth', 'maker.eth']]) {
    const referral = viewerReferral(referralLink('ongoing', wallet, 'https://example.test/DecentCanopy/?x=1', name));
    assert.deepEqual(referral, { campaignId: 'ongoing', ref });
    for (const base of [`${GO_HOME}ab-creator/`, deepLink(creator)]) {
      const url = new URL(withReferral(base, referral));
      assert.equal(url.origin + url.pathname, new URL(base).origin + new URL(base).pathname);
      const credited = parseReferralParams(url.search);
      assert.equal(credited.campaignId, 'ongoing');
      assert.equal(credited.referrer || credited.referrerName, ref);
      if (base.startsWith(CANOPY_HOME)) assert.equal(view.read(url.href).entity, creator, 'the referral keeps the panel link');
    }
  }
  assert.equal(viewerReferral('https://example.test/?ref=maker.eth'), null, 'a ref without a campaign is not a referral identity');
  assert.equal(withReferral(`${GO_HOME}ab-creator/`, null), `${GO_HOME}ab-creator/`);
  assert.equal(new URL(studioUrl(withReferral(`${GO_HOME}ab-creator/`, { campaignId: 'ongoing', ref: 'maker.eth' }))).searchParams.get('data'),
    `${GO_HOME}ab-creator/?canopyReferral=ongoing&ref=maker.eth`);
});

test('QR options use error correction H and keep every colour at 7:1 or more on white, even for pale creator art', () => {
  for (const accent of ['#ffe066', '#ffffff', '#0a0a0a', '#3aa0ff', 'not-a-colour', '']) {
    const options = qrStyle({ data: 'https://example.test/', accent, image: accent ? 'data:image/png;base64,AA==' : '' });
    assert.equal(options.qrOptions.errorCorrectionLevel, 'H');
    assert.equal(options.backgroundOptions.color, '#ffffff');
    const colours = [...options.dotsOptions.gradient.colorStops.map(s => s.color), options.cornersSquareOptions.color, options.cornersDotOptions.color];
    for (const colour of colours) assert.ok(contrast(colour, '#ffffff') >= MIN_CONTRAST, `${accent} → ${colour}`);
    assert.equal('image' in options, !!accent);
  }
  const blue = qrStyle({ accent: '#3aa0ff' }).cornersDotOptions.color;
  assert.ok(parseInt(blue.slice(5, 7), 16) > parseInt(blue.slice(1, 3), 16), 'the creator’s hue survives darkening');
});

test('the accent comes from the most saturated hue in the art; grey art keeps the default', () => {
  const pixels = (...colours) => Uint8ClampedArray.from(colours.flatMap(([c, n]) => Array(n).fill([...c, 255]).flat()));
  const red = dominantColor(pixels([[200, 30, 40], 30], [[128, 128, 128], 60], [[255, 255, 255], 60], [[20, 160, 60], 5]));
  assert.match(red, /^#c81e28$/);
  assert.equal(dominantColor(pixels([[128, 128, 128], 10], [[0, 0, 0], 10], [[255, 255, 255], 10])), '');
});
