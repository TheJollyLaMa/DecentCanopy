import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const home='http://localhost:8745', root=new URL('../../',import.meta.url), owner='0x'+'23'.repeat(20);
const types={css:'text/css',json:'application/json',webp:'image/webp'};
const browser=await chromium.launch();
try {
  const page=await browser.newPage({viewport:{width:1100,height:900}});
  page.setDefaultTimeout(8000);
  await page.route('**/*',route=>{
    const {origin,pathname}=new URL(route.request().url());
    // A stand-in header: its connect orb publishes a Base wallet the way decent-head.js does.
    if(origin===home && pathname==='/') return route.fulfill({contentType:'text/html',body:`<!doctype html>
      <link rel="stylesheet" href="/styles/creators.css"><script src="/ethers.js"></script>
      <script>
        window.CanopyWalletAccounts={available:()=>[{name:'Test wallet'}]};
        window.ethereum={request:async({method})=>method==='eth_chainId'?'0x2105':method==='eth_accounts'?(window.decentCanopyWallet?['${owner}']:[]):null};
      </script>
      <button id="wallet-connect-button" onclick="window.pressed=(window.pressed||0)+1;window.decentCanopyWallet={address:'${owner}',chainId:8453};
        window.dispatchEvent(new CustomEvent('decentcanopy:wallet-change',{detail:window.decentCanopyWallet}))">Connect</button>
      <script type="module" src="/scripts/creator-distribution.mjs"></script>`});
    if(origin!==home) return route.abort();
    const file=pathname==='/ethers.js'?'relay/node_modules/ethers/dist/ethers.umd.min.js':pathname.slice(1);
    return route.fulfill({path:fileURLToPath(new URL(file,root)),contentType:types[file.split('.').at(-1)]||'text/javascript'});
  });

  await page.goto(`${home}/?open=baskets`);
  const dialog=page.locator('dialog.creator-distribution');
  await dialog.waitFor();
  assert.equal(await dialog.count(),1);
  assert.equal(await page.locator('[data-tab=basket]').getAttribute('aria-pressed'),'true','the link lands on Baskets');
  assert.ok(await page.locator('.basket-studio').isVisible(),'basket studio shown without another press');
  const connect=page.locator('.basket-connect');
  assert.match(await page.locator('[data-inventory]').textContent(),/Connect a wallet on Base/);
  assert.equal(await connect.evaluate(b=>getComputedStyle(b).textDecorationLine),'none');

  // The header orb is behind the modal, so the tab's own connect press uses it, then reopens for the new wallet.
  await connect.click();
  await page.waitForFunction(()=>document.querySelectorAll('dialog.creator-distribution').length===1 && !document.querySelector('.basket-connect'));
  assert.equal(await page.evaluate(()=>window.pressed),1);
  assert.equal(await page.locator('[data-tab=basket]').getAttribute('aria-pressed'),'true','reopened on Baskets for the wallet');
  assert.doesNotMatch(await page.locator('[data-inventory]').textContent(),/Connect a wallet/);

  // Once closed, later wallet changes leave Canopy alone.
  await page.locator('[data-close]').click();
  await dialog.waitFor({state:'detached'});
  await page.evaluate(()=>{window.decentCanopyWallet=null;window.dispatchEvent(new Event('decentcanopy:wallet-change'));});
  await page.waitForTimeout(200);
  assert.equal(await dialog.count(),0);

  // Without the link nothing opens.
  await page.goto(home);
  await page.waitForTimeout(300);
  assert.equal(await dialog.count(),0);
  console.log('PASS: ?open=baskets lands on the Baskets tab in one load, shows a styled connect press, reopens for the connected wallet, and stops after close.');
} finally { await browser.close(); }
