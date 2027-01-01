import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const home='http://localhost:8745', root=new URL('../../',import.meta.url), owner='0x'+'23'.repeat(20);
const browser=await chromium.launch();
try {
  const page=await browser.newPage({viewport:{width:320,height:740}});
  page.setDefaultTimeout(6000);
  await page.route('**/*',route=>{
    const {origin,pathname}=new URL(route.request().url());
    if(origin===home && pathname==='/') return route.fulfill({contentType:'text/html',body:`<!doctype html>
      <link rel="stylesheet" href="/styles/creators.css"><script src="/ethers.js"></script>
      <button data-distribute="${owner}">Distribute</button>`});
    if(pathname==='/DecentAirdrop/') return route.fulfill({contentType:'text/html',body:'<form id="airdrop-form"><button type="button" onclick="this.textContent=\'Ready\'">Add Token</button></form>'});
    if(origin==='https://decentagency.space') return route.fulfill({json:{version:1,links:[],editions:[]}});
    if(origin!==home) return route.abort();
    const file=pathname==='/ethers.js'?'relay/node_modules/ethers/dist/ethers.umd.min.js':pathname.slice(1);
    return route.fulfill({path:fileURLToPath(new URL(file,root)),contentType:file.endsWith('.css')?'text/css':'text/javascript'});
  });
  await page.goto(home);
  await page.evaluate(async owner=>{
    window.decentCanopyWallet={address:owner,chainId:8453};
    window.requests=[];
    window.ethereum={request:async({method})=>{
      requests.push(method);
      if(method==='eth_accounts') return [owner];
      if(method==='eth_chainId') return '0x2105';
      throw Error(`Unexpected request: ${method}`);
    }};
    const eth=window.ethers;
    window.ethers={...eth,Contract:class {
      async balanceOfBatch(wallets,ids){return ids.map(id=>id==='70'?2n:0n);}
      async balanceOf(){return 2n;}
      async ownerOf(){return owner;}
      async supportsInterface(){return true;}
      async decimals(){return 6n;}
    }};
    await import('/scripts/creator-distribution.mjs');
  },owner);
  await page.locator('[data-distribute]').click();
  const frame=page.frameLocator('iframe');
  await frame.getByRole('button',{name:'Add Token'}).click();
  await frame.getByText('Ready').waitFor();
  await page.locator('[data-tab=basket]').click();
  await page.waitForFunction(()=>document.querySelector('form [name=front]').nextElementSibling.src.startsWith('data:image/'));
  assert.ok(await page.evaluate(()=>document.querySelector('[data-tab=basket] img').naturalWidth>0), 'basket tab icon loads');
  await page.locator('.basket-choices button').click();
  const input=name=>page.locator(`form [name="${name}"]`), add=()=>page.locator('[data-add]').click();
  const status=pattern=>page.locator('[role=status]').filter({hasText:pattern}).waitFor();
  await input('quantity').fill('3');await add();await status(/Not enough/);
  await input('quantity').fill('2');await add();await status(/Added/);
  await add();await status(/Already included/);
  await input('kind').selectOption('0');await input('token').fill('0x'+'45'.repeat(20));
  await input('quantity').fill('0.0000001');await add();await status(/decimal places/);
  await input('quantity').fill('0.000002');await add();await status(/Added/);
  await input('kind').selectOption('1');await input('token').fill('0x'+'67'.repeat(20));
  await input('id').fill('0');await add();await page.locator('li').nth(2).waitFor();
  await input('title').fill('Mixed');await input('price').fill('12.35');
  const gif={name:'face.gif',mimeType:'image/gif',buffer:Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64')};
  for(const name of ['front','back']) await input(name).setInputFiles(gif);
  await page.waitForFunction(()=>[...document.querySelectorAll('form [type=file] + img')].every(i=>i.src.startsWith('data:image/gif')));
  assert.ok(await page.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
  const download=page.waitForEvent('download');
  await page.locator('button[type=submit]').click();
  const file=await download, draft=JSON.parse(await readFile(await file.path(),'utf8'));
  assert.deepEqual(draft.assets.map(a=>[a.kind,a.id,a.amount]),[[2,'70','2'],[0,'0','2'],[1,'0','1']]);
  assert.equal(draft.priceUSDCUnits,'12350000');
  assert.equal(draft.image,`data:image/gif;base64,${gif.buffer.toString('base64')}`);
  assert.equal(draft.back_image,draft.image);
  assert.deepEqual(await page.evaluate(()=>[...new Set(requests)].sort()),['eth_accounts','eth_chainId']);
  await page.evaluate(()=>{window.decentCanopyWallet=null;window.dispatchEvent(new Event('decentcanopy:wallet-change'));});
  await page.locator('dialog').waitFor({state:'detached'});
  console.log('PASS: in-place airdrop, mixed wallet inventory, balance and decimal guards, GIF draft, mobile width and wallet change.');
} finally { await browser.close(); }
