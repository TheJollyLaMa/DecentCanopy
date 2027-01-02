import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const home = 'http://127.0.0.1:8745', wallet = '0x' + '23'.repeat(20);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({viewport:{width:320,height:740},hasTouch:true});
  page.setDefaultTimeout(8000);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'cdn.jsdelivr.net' && url.pathname.endsWith('/ethers.umd.min.js')) {
      return route.fulfill({path:fileURLToPath(new URL('../../relay/node_modules/ethers/dist/ethers.umd.min.js',import.meta.url))});
    }
    if (url.origin !== home) return route.abort();
    const path=fileURLToPath(new URL('../..'+(url.pathname==='/'?'/index.html':url.pathname),import.meta.url));
    return existsSync(path) && !path.endsWith('/') ? route.fulfill({path}) : route.fulfill({status:404});
  });
  await page.addInitScript(owner => {
    localStorage.setItem('decentcanopy-tour-v1','done');
    window.prompts = 0;
    window.ethereum = {on(){}, async request({method}) {
      if (method==='eth_accounts' || method==='eth_requestAccounts') return [owner];
      if (method==='eth_chainId') return '0x2105';
      if (method==='personal_sign') { window.prompts++; throw Error('Upload declined'); }
      throw Error(`Unexpected wallet method ${method}`);
    }};
  },wallet);
  await page.goto(home+'/?canopy=creators');
  await page.waitForFunction(w=>window.decentCanopyWallet?.address?.toLowerCase()===w,wallet);
  await page.evaluate(()=>DecentCreators.openEditor());
  await page.locator('#creator-form .creator-roadmap button[aria-label$="🎨 Artwork"]').click();
  const file = {name:'split.png',mimeType:'image/png',buffer:Buffer.from(await page.evaluate(()=>{
    const c=document.createElement('canvas'); c.width=3000; c.height=1800;
    const ctx=c.getContext('2d'); ctx.fillStyle='#00ff00'; ctx.fillRect(0,0,c.width,c.height);
    ctx.fillStyle='#ff0000'; ctx.fillRect(0,0,c.width/2,c.height);
    window.splitImage=c;
    return c.toDataURL().split(',')[1];
  }),'base64')};
  const dialog = page.locator('dialog.creator-frame[open]'), canvas = dialog.locator('canvas');
  const avatar = page.locator('#creator-avatar'), prior = 'https://images.example/prior';
  await avatar.fill(prior);
  const picker = page.locator('[data-shape=avatar] [data-image-file]');
  await picker.setInputFiles(file);
  await dialog.getByRole('button',{name:'Cancel'}).tap();
  assert.equal(await avatar.inputValue(),prior);
  // Dropping an image on a picker takes the same crop path as choosing it; a stray drop never opens the file in the tab.
  const drag = (selector,type) => page.evaluate(([selector,type]) => new Promise(resolve => window.splitImage.toBlob(blob => {
    const data = new DataTransfer(); data.items.add(new File([blob],'drop.png',{type:'image/png'}));
    const target = document.querySelector(selector), event = new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:data});
    target.dispatchEvent(event);
    resolve([event.defaultPrevented,!!target.closest('.is-image-drop'),document.documentElement.classList.contains('is-image-dragging')]);
  })),[selector,type]);
  assert.deepEqual(await drag('[data-shape=avatar] .creator-image-thumb','dragover'),[true,true,true]);
  assert.deepEqual(await drag('#creator-dialog legend','dragover'),[true,false,true]);
  assert.deepEqual(await drag('#creator-dialog legend','drop'),[true,false,false]);
  assert.deepEqual(await drag('#creator-import','dragover'),[false,false,true]);
  assert.equal(await dialog.count(),0);
  assert.deepEqual(await drag('[data-shape=avatar] .creator-image-thumb','drop'),[true,false,false]);
  await dialog.getByRole('button',{name:'Cancel'}).tap();
  assert.equal(await avatar.inputValue(),prior);
  const banner = page.locator('#creator-ens-banner');
  await banner.fill(prior);
  await page.locator('#creator-dialog [data-shape=banner] [data-image-file]').first().setInputFiles(file);
  await dialog.waitFor();
  assert.equal(await canvas.evaluate(c=>c.width/c.height),3);
  await dialog.locator('input').fill('5');
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  assert.equal(await banner.inputValue(),prior);
  assert.equal(await page.evaluate(()=>window.prompts),0);
  await picker.setInputFiles(file);
  await dialog.getByRole('button',{name:'Use crop'}).tap();
  await page.locator('[data-image-status]').filter({hasText:'Upload declined'}).waitFor();
  assert.equal(await avatar.inputValue(),prior);
  assert.equal(await page.evaluate(()=>window.prompts),1);
  for (const [shape,width,height] of [['avatar',900,900],['banner',1200,400]]) {
    await page.evaluate(async shape=>{
      const {prepareImage} = await import('./scripts/creator-project-art.mjs');
      const file = await new Promise(resolve=>window.splitImage.toBlob(resolve));
      window.framed = prepareImage(file,{shape}).then(blob=>createImageBitmap(blob));
    },shape);
    await dialog.waitFor();
    assert.ok(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth));
    await dialog.locator('input').fill('2');
    await canvas.press('ArrowLeft');
    const centre = ()=>canvas.evaluate(c=>[...c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data]);
    assert.deepEqual(await centre(),[0,255,0,255]);
    await dialog.getByRole('button',{name:'Recenter'}).tap();
    const box=await canvas.boundingBox();
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2); await page.mouse.down();
    await page.mouse.move(box.x+box.width,box.y+box.height/2); await page.mouse.up();
    assert.deepEqual(await centre(),[255,0,0,255]);
    await dialog.getByRole('button',{name:'Use crop'}).tap();
    assert.deepEqual(await page.evaluate(async()=>{
      const b=await window.framed, ctx=document.createElement('canvas').getContext('2d');
      ctx.drawImage(b,-b.width/2,-b.height/2);
      const result=[b.width,b.height,ctx.getImageData(0,0,1,1).data[0]>240];
      b.close(); return result;
    }),[width,height,true]);
  }
  // Canvas cropping would flatten an animation, so banner GIFs skip the frame and upload as-is.
  const gif = {name:'banner.gif',mimeType:'image/gif',buffer:Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64')};
  const bannerPicker = page.locator('#creator-dialog [data-shape=banner]').first();
  assert.match(await bannerPicker.locator('[data-image-file]').getAttribute('accept'),/image\/gif/);
  await bannerPicker.locator('[data-image-file]').setInputFiles(gif);
  await bannerPicker.locator('[data-image-status]').filter({hasText:'Upload declined'}).waitFor();
  assert.equal(await dialog.count(),0);
  assert.equal(await page.evaluate(()=>window.prompts),2);
  assert.equal(await banner.inputValue(),prior);
  await picker.setInputFiles(gif);
  await page.locator('[data-shape=avatar] [data-image-status]').filter({hasText:'Choose a PNG, JPG or WebP image.'}).waitFor();
  assert.equal(await page.evaluate(()=>window.prompts),2);
  await picker.setInputFiles(file);
  await dialog.waitFor();
  await page.evaluate(()=>window.dispatchEvent(new Event('decentcanopy:wallet-change')));
  await dialog.getByRole('button',{name:'Use crop'}).tap();
  await page.locator('[data-image-status]').filter({hasText:'wallet or editor changed'}).waitFor({state:'attached'});
  assert.equal(await page.evaluate(()=>window.prompts),2);
  console.log('PASS: portrait and banner crop pixels, zoom, recenter, keyboard, drag, touch, cancel, image drop, rejected upload, animated banner GIF and wallet change.');
} finally { await browser.close(); }
