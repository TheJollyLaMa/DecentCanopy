import test from 'node:test';
import assert from 'node:assert/strict';
import { publicImage, pinPreparedImage } from '../scripts/creator-project-art.mjs';
import { canopyProjectLink } from '../scripts/first-project-campaigns.mjs';
import { landingInvite } from '../scripts/canopy-campaigns.mjs';

test('campaign reviewer links to the exact Canopy project and explicit navigation wins over a remembered referral', () => {
  const wallet = '0x' + 'a1'.repeat(20), invite = { campaignId: 'joined', referrer: wallet };
  const url = new URL(canopyProjectLink(wallet.toUpperCase().replace('0X','0x'), 'later-2'));
  assert.equal(url.origin + url.pathname, 'https://thejollylama.github.io/DecentCanopy/');
  assert.deepEqual(Object.fromEntries(url.searchParams), {canopy:'creators',view:'1',entity:`decent-project:${wallet}:later-2`,focus:'1',details:'1'});
  for (const path of ['pinning', 'creatorMint=hash', 'projectCanopy=1', 'view=1', 'startProject=1']) {
    assert.equal(landingInvite(null, invite, new URLSearchParams(path)), null);
  }
  assert.equal(landingInvite(invite, invite, new URLSearchParams('canopyReferral=joined')), invite);
});

test('pinning a prepared image requires a real CID, recursive pin and byte-identical public gateway response', async () => {
  const art = new Blob([new Uint8Array([0xBA, 0x5E])], { type: 'image/webp' });
  const cid = 'bafy' + 'a'.repeat(55);
  async function pin(mode) {
    const requests = [];
    const url = await pinPreparedImage(art, { fetchImpl: async (url, init) => {
      requests.push(url);
      if (url.includes('/add?')) {
        assert.deepEqual(await init.body.get('file').arrayBuffer(), await art.arrayBuffer());
        assert.equal(init.credentials, 'omit');
        return Response.json({ Hash: mode === 'invalid' ? '../bad' : cid });
      }
      if (url.includes('/pin/ls?')) return Response.json({ Keys: { [cid]: { Type: mode === 'not pinned' ? 'direct' : 'recursive' } } });
      assert.equal(url, `https://gateway.pinata.cloud/ipfs/${cid}`);
      return new Response(mode === 'mismatch' ? new Uint8Array([0, 1]) : await art.arrayBuffer());
    } });
    assert.equal(requests.length, 3); return url;
  }
  assert.equal(await pin('ok'), `https://gateway.pinata.cloud/ipfs/${cid}`);
  await assert.rejects(pin('invalid'), /valid CID/);
  await assert.rejects(pin('not pinned'), /not confirmed/);
  await assert.rejects(pin('mismatch'), /No URL was filled/);
  for (const value of ['blob:local', 'data:image/png;base64,AA==','http://host/image', 'https://user:token@host/image']) {
    assert.throws(() => publicImage(value), /public HTTPS/);
  }
});
