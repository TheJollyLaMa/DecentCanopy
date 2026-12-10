import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {installWallet} from './native-mint-wallet.mjs';
import {ethers} from '../../relay/node_modules/ethers/lib.esm/index.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root=new URL('../../',import.meta.url), home='http://localhost:8745';
const owner='0x807061df657a7697c04045da7d16d941861caabc', key='cd695985-650e-472e-8f3b-64cbb9a7f682';
const campaign='a0000000-0000-4000-b000-000000000001', cid='baf'+'a'.repeat(55), journal=`decentmarket:creator-supporter:${owner}:${key}`;
const firstProject='b0000000-0000-4000-b000-000000000002';
const cfg=JSON.parse(await readFile(new URL('community-rewards.json',root),'utf8'));
cfg.firstProject.runtimeHashes=Object.fromEntries(['collection','minter','listings'].map(k=>[k,ethers.keccak256('0x6000')]));
const signed=JSON.parse(await readFile(new URL('data/decent-creators.json',root),'utf8'));
const browser=await chromium.launch();
try{
  const page=await browser.newPage({viewport:{width:375,height:812},reducedMotion:'reduce'}), errors=[];
  page.setDefaultTimeout(6000);page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
    const u=new URL(route.request().url()), path=u.pathname;
    if(u.hostname==='api.github.com'&&path.endsWith('/commits/main')) return route.fulfill({json:{sha:'1'.repeat(40)}});
    if(u.hostname==='raw.githubusercontent.com'&&path.endsWith('/data/decent-creators.json')) return route.fulfill({json:signed});
    if(u.origin!==home) return route.abort();
    if(path==='/') return route.fulfill({contentType:'text/html',body:`<!doctype html><meta name="viewport" content="width=device-width">
      <link rel="stylesheet" href="/styles/project-panel.css"><script src="/ethers.js"></script><script src="/scripts/creator-records.js"></script>
      <button data-creator-studio data-creator-wallet="${owner}" data-project-key="${key}" data-campaign="${campaign}">Mint</button><button id="creator-grove-open">Grove</button>`});
    if(path==='/ethers.js') return route.fulfill({contentType:'text/javascript',path:fileURLToPath(new URL('relay/node_modules/ethers/dist/ethers.umd.min.js',root))});
    if(path==='/community-rewards.json') return route.fulfill({json:cfg});
    if(/^\/scripts\/[\w/.-]+\.m?js$/.test(path)||path==='/styles/project-panel.css')
      return route.fulfill({contentType:path.endsWith('.css')?'text/css':'text/javascript',path:fileURLToPath(new URL('.'+path,root))});
    return route.abort();
  });
  async function visit(){
    await page.goto(home);
    await page.evaluate(installWallet,{owner,key});
    await page.evaluate(async cid=>{
      const original=window.fetch;
      window.fetch=async(url,opts)=>{
        const path=String(url);
        if(path.startsWith('http://127.0.0.1:5001/api/v0/add?')){
          window.pinned=await opts.body.get('file').text(); window.pins=(window.pins||0)+1;return Response.json({Hash:cid});
        }
        if(path.startsWith('http://127.0.0.1:5001/api/v0/pin/ls?'))return Response.json({Keys:{[cid]:{Type:'recursive'}}});
        if(path===`https://gateway.pinata.cloud/ipfs/${cid}`) return new Response(window.fixture.mismatch?'wrong bytes':window.pinned);
        return original(url,opts);
      };
      await import('/scripts/supporter-mint-cards.mjs'); await import('/scripts/creator-grove.mjs');
    },cid);
  }
  const card=page.locator('#canopy-mint-cards'), action=k=>card.locator(`[data-mint-action="${k}"]`), field=k=>card.locator(`[data-field="${k}"]`);
  const click=async k=>{
    try{await action(k).click();await page.waitForFunction(()=>{const d=document.getElementById('canopy-mint-cards');return !d.open||d.getAttribute('aria-busy')!=='true';});}
    catch(cause){throw Error(`Action "${k}": ${await card.textContent()}`,{cause});}
  }, ready=()=>card.locator('h2').waitFor();
  const status=text=>card.locator('[data-mint-status]').filter({hasText:text}).waitFor();
  const change=props=>page.evaluate(o=>Object.assign(window.fixture,o),props);
  const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),journal);
  const txs=()=>page.evaluate(()=>window.fixture.txs.map(t=>t.name));
  const send=async()=>{await click('quote');await click('send');};
  let arrival;
  async function design(){
    await card.getByRole('heading',{name:'Design your edition'}).waitFor();
    await field('description').fill('Tour crew and venue support');
    if(!await field('image').isVisible()) await card.getByText('Collectible artwork',{exact:true}).click();
    await field('image').fill('https://art.example/front.webp');await field('back').fill('https://art.example/back.webp');
    await click('plan');await field('list').fill('3');await field('drop').fill('2');await field('price').fill('1.234567');
    assert.match(await card.locator('[data-mint-balance]').innerText(),/5 stay in your wallet/);
    await click('review');
  }
  await visit();await page.getByRole('button',{name:'Mint',exact:true}).click();await ready();await design();
  await change({chain:'0x1'});await click('pin');await status(/creator’s account on Base/);
  await change({chain:'0x2105',account:ethers.ZeroAddress});await click('pin');await status(/creator’s account on Base/);
  await change({account:owner});await click('pin');await status(/steward must approve/);assert.equal(await page.evaluate(()=>window.pins||0),0);
  await change({approved:true,mismatch:true});await click('pin');await status(/matching edition metadata/);assert.equal(await read(),null);
  await change({mismatch:false});await click('pin');await action('revise').waitFor();await click('revise');await click('revise-confirm');
  assert.equal(await read(),null);assert.deepEqual(await txs(),[]);
  await card.getByRole('button',{name:'Close Supporter mint'}).click();
  await page.evaluate(async({owner,key,firstProject,campaign})=>{
    window.canopyReferralForStudio=()=>campaign;
    await window.CanopySupporterMint.open(owner,key,{firstProject});
  },{owner,key,firstProject,campaign});
  await design();const pinsBefore=await page.evaluate(()=>window.pins);
  await click('external');
  const download=page.waitForEvent('download');await click('download');
  const file=await download;assert.equal(file.suggestedFilename(),'supporter.json');
  const bytes=await readFile(await file.path(),'utf8');
  assert.equal(JSON.parse(bytes).properties.creator,owner);
  await field('fileCid').fill(cid);
  await change({approved:false});await click('verify-pin');await status(/steward must approve/);
  await change({approved:true,mismatch:true});await click('verify-pin');await status(/matching edition metadata/);
  assert.equal(await read(),null);assert.deepEqual(await txs(),[]);
  await page.evaluate(bytes=>{window.pinned=bytes;},bytes);await change({mismatch:false});
  await click('verify-pin');await action('quote').waitFor();
  assert.equal(await page.evaluate(()=>window.pins),pinsBefore);
  const metadata=await page.evaluate(()=>JSON.parse(window.pinned));
  assert.equal(metadata.properties.decentProjectId,`decent-project:${owner}:${key}`);assert.equal(metadata.image,'https://art.example/front.webp');
  assert.equal(metadata.properties.back_image,'https://art.example/back.webp');assert.equal(metadata.properties.supply,'10');
  await change({reject:true});await send();await status(/rejected/);assert.equal((await read()).pending,null);assert.deepEqual(await txs(),[]);
  await send();await action('reconcile').waitFor();assert.equal(await action('arrival').count(),0);
  await click('reconcile');assert.equal((await read()).completed.mint,undefined);
  await change({confirmations:2});await click('reconcile');await action('arrival').waitFor();assert.equal((await read()).tokenId,'17');
  await click('arrival');arrival=page.locator('.creator-grove[open]');await arrival.getByRole('heading',{name:/branch of its own/}).waitFor();
  assert.ok(await arrival.locator('.grove-tree[data-arriving]').isVisible());assert.ok(await arrival.getByRole('link',{name:'Review referral receipt'}).isVisible());
  assert.equal(await arrival.getByRole('link',{name:'Review First Project receipt'}).count(),0);
  await arrival.getByRole('button',{name:'Return to my series'}).click();await click('restore');
  await click('set-list');assert.match(await card.innerText(),/ALL your NFTs in this Supporter collection/);await send();
  await card.getByRole('heading',{name:'List your editions'}).waitFor();assert.match(await card.innerText(),/3 of #17.*1.234567 USDC/);await send();
  await field('rows').waitFor();assert.equal((await read()).listingId,'0');
  const recipient='0x'+'12'.repeat(20);await field('rows').fill(`${recipient} 1`);await click('set-drop');await status(/total exactly 2/);
  await field('rows').fill(`${recipient} 2`);await click('set-drop');await change({unknown:true});await send();await status(/Unknown wallet response/);
  assert.equal((await read()).pending.step,'drop:0');assert.equal(await action('send').count(),0);assert.equal(await action('revise').count(),0);
  const hash=await page.evaluate(()=>fixture.txs.at(-1).tx.hash);
  await visit();await page.getByRole('button',{name:'Mint',exact:true}).click();await click('restore');await field('hash').fill((await read()).completed.mint.hash);
  await click('reconcile');await status(/does not match/);await field('hash').fill(hash);await change({badReceipt:hash});await click('reconcile');await status(/lacks the exact ERC-1155/);
  await change({badReceipt:null});await click('reconcile');await card.getByRole('heading',{name:'Your series is ready'}).waitFor();
  assert.deepEqual(await txs(),['registerAndMintProduct','setApprovalForAll','list','safeTransferFrom']);
  assert.equal(await page.evaluate(()=>fixture.stock),5);assert.equal((await read()).completed['drop:0'].hash,hash);
  assert.equal(await card.evaluate(d=>d.scrollWidth<=d.clientWidth+1),true);
  await click('arrival');await arrival.getByRole('heading',{name:/branch of its own/}).waitFor();
  const claim=new URL(await arrival.getByRole('link',{name:'Review First Project receipt'}).getAttribute('href'));
  assert.equal(claim.searchParams.get('canopyCampaign'),firstProject);assert.equal(claim.searchParams.get('listingId'),'0');
  assert.equal(claim.searchParams.get('mintTxHash'),(await read()).completed.mint.hash);assert.equal(claim.searchParams.get('projectKey'),key);
  await arrival.getByRole('button',{name:'Return to my series'}).click();await click('restore');
  await click('archive');await click('new');await card.getByRole('heading',{name:'Design your edition'}).waitFor();assert.equal(await read(),null);
  assert.equal(await page.evaluate(k=>Object.keys(localStorage).filter(n=>n.startsWith(k+':archive:')).length,journal),1);
  assert.deepEqual(errors,[]);console.log('PASS: native design, safety gates, local pin, external file pin with byte verification, two-confirmation mint, referral receipt and reload recovery. Offline fixtures only.');
}finally{await browser.close();}
