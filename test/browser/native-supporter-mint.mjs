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
const artCid='bafkrei'+'b'.repeat(52), artUrl=`https://gateway.pinata.cloud/ipfs/${artCid}`;
const gif=Buffer.from('R0lGODlhAwACAPAAAAAA/wAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAAwACAAACAoRfACH5BAAKAAAALAAAAAADAAIAgACAAAAAAAIChF8AOw==','base64');
const backGif=Buffer.from(gif);backGif[13]=255;
const gifUrl=letter=>`https://gateway.pinata.cloud/ipfs/bafkrei${letter.repeat(52)}`;
const frontUrl=gifUrl('c'), backUrl=gifUrl('d');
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
    if(u.href===frontUrl || u.href===backUrl) return route.fulfill({contentType:'image/gif',body:u.href===frontUrl?gif:backGif});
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
    await page.evaluate(async ({cid,artCid,frontUrl,backUrl})=>{
      const request=window.ethereum.request;
      window.ethereum.request=async arg=>{
        if(arg.method!=='personal_sign') return request(arg);
        const message=window.ethers.toUtf8String(arg.params[0]);
        if(message.startsWith('DecentCanopy public Supporter edition save v1\n')){
          if(window.fixture.declineSave) throw Error('Public save signature declined');
          window.signedSave=message; return 'fixture-edition-signature';
        }
        if(window.fixture.rejectUpload) throw Error('Upload signature declined');
        return 'fixture-signature';
      };
      const original=window.fetch;
      window.fetch=async(url,opts)=>{
        const path=String(url);
        if(path==='https://decentbusking.onrender.com/api/ipfs/submission-upload-url'){
          const auth=JSON.parse(opts.body);
          if(auth.purpose!=='submission'||auth.signature!=='fixture-signature') throw Error('Unexpected artwork upload');
          if(auth.type==='image/gif' && /^supporter-(front|back)\.gif$/.test(auth.name))
            return Response.json({url:`https://fixture.invalid/${auth.name}`});
          if(auth.type!=='image/webp'||auth.name!=='supporter-front.webp') throw Error('Unexpected artwork format');
          return Response.json({url:'https://fixture.invalid/art'});
        }
        if(path==='https://fixture.invalid/art')return Response.json({data:{cid:artCid}});
        if(path.startsWith('https://fixture.invalid/supporter-')){
          const file=opts.body.get('file');
          if(file.type!=='image/gif'||!path.endsWith('/'+file.name)) throw Error('Wrong GIF upload');
          (window.gifBytes||={})[file.name]=Array.from(new Uint8Array(await file.arrayBuffer()));
          return Response.json({data:{cid:(file.name.includes('front')?frontUrl:backUrl).split('/').pop()}});
        }
        if(path===frontUrl && window.fixture.badArt) return new Response('not the uploaded animation');
        if(path.startsWith('http://127.0.0.1:5001/api/v0/add?')){
          window.desktopAttempts=(window.desktopAttempts||0)+1;
          if(window.fixture.desktopOffline) throw Error('IPFS Desktop offline');
          window.pinned=await opts.body.get('file').text(); window.pins=(window.pins||0)+1;return Response.json({Hash:cid});
        }
        if(path.startsWith('http://127.0.0.1:5001/api/v0/pin/ls?'))return Response.json({Keys:{[cid]:{Type:'recursive'}}});
        if(path==='https://api.decentagency.space/supporter-editions'){
          const b=JSON.parse(opts.body);
          if(!window.signedSave.includes(`Edition hash: ${window.ethers.id(b.metadata)}\n`)||b.signature!=='fixture-edition-signature') throw Error('Wrong edition save authorization');
          if(window.fixture.communityOffline) return Response.json({error:'Community save unavailable'},{status:503});
          window.pinned=b.metadata; sessionStorage.setItem('public-edition',b.metadata); window.communityPins=(window.communityPins||0)+1;
          return Response.json({cid});
        }
        if(path===`https://gateway.pinata.cloud/ipfs/${cid}`) return new Response(window.fixture.mismatch?'wrong bytes':window.pinned||sessionStorage.getItem('public-edition'));
        return original(url,opts);
      };
      await import('/scripts/supporter-mint-cards.mjs'); await import('/scripts/creator-grove.mjs');
      window.CanopyEnsHome = { tree: async options => { window.ensHandoff = options; } };
    },{cid,artCid,frontUrl,backUrl});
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
  const send=async()=>{assert.equal(await action('quote').count(),0);await click('send');};
  let arrival;
  async function design(upload=false){
    await card.getByRole('heading',{name:'Design your edition'}).waitFor();
    const cover=signed.creators.find(e=>e.record.wallet===owner).record.projects.find(p=>p.key===key).image;
    assert.ok(cover);assert.equal(await card.locator('img[alt="Token front"]').getAttribute('src'),cover);
    await field('description').fill('Tour crew and venue support');
    const links=card.getByText('Artwork links & optional back',{exact:true});
    if(!await field('image').isVisible()) await links.click();
    await field('image').fill('https://art.example/front.webp');
    await card.getByText('Preview unavailable. Check this image before minting.',{exact:true}).waitFor();
    await field('back').fill('https://art.example/back.webp');
    if(upload){
      const picker=card.locator('[data-mint-file=image]');
      await picker.dispatchEvent('cancel',{bubbles:true});assert.ok(await card.isVisible());
      const file={name:'front.png',mimeType:'image/png',buffer:Buffer.from(await page.evaluate(()=>document.createElement('canvas').toDataURL().split(',')[1]),'base64')};
      const choose=async()=>{const dialog=page.waitForEvent('filechooser');await card.getByRole('button',{name:'Upload front artwork'}).click();await (await dialog).setFiles(file);};
      await change({rejectUpload:true});await choose();await status(/signature declined/);assert.equal(await field('image').inputValue(),'https://art.example/front.webp');
      await change({rejectUpload:false});await choose();await status(/selected for this edition/);
      assert.equal(await field('image').inputValue(),artUrl);assert.deepEqual(await txs(),[]);
      const uploadGif=(side,buffer)=>card.locator(`[data-mint-file=${side}]`).setInputFiles({name:'face.gif',mimeType:'image/gif',buffer});
      await uploadGif('image',Buffer.from('not a GIF'));await status(/Choose a GIF/);
      await change({badArt:true});await uploadGif('image',gif);await status(/matching artwork/);
      assert.equal(await field('image').inputValue(),artUrl);
      await change({badArt:false});
      for(const [side,buffer,url] of [['image',gif,frontUrl],['back',backGif,backUrl]]){
        await uploadGif(side,buffer);
        await page.waitForFunction(({side,url})=>document.querySelector(`[data-field=${side}]`).value===url,{side,url});
        await status(/selected for this edition/);
      }
      assert.deepEqual(await page.evaluate(()=>window.gifBytes),{'supporter-front.gif':[...gif],'supporter-back.gif':[...backGif]});
    }
    await click('plan');
    assert.equal(await field('amount').inputValue(),'2');assert.equal(await field('list').inputValue(),'1');
    assert.match(await card.locator('[data-mint-balance]').innerText(),/1 for sale · 👛 1 stay/);
    await field('amount').fill('10');assert.equal(await field('list').inputValue(),'9');
    await field('list').fill('3');await field('price').fill('1.234567');
    assert.equal(await field('drop').count(),0);assert.equal(await card.getByText(/give away|airdrop/i).filter({visible:true}).count(),0);
    assert.match(await card.locator('[data-mint-balance]').innerText(),/7 stay in your wallet/);
    await card.getByText('Royalty & optional Agency gift',{exact:true}).click();
    if(!upload){
      const info=card.getByRole('button',{name:'How royalties work'}),about=card.locator('#mint-royalty-info');
      assert.equal(await about.isVisible(),false);await info.click();
      assert.equal(await info.getAttribute('aria-expanded'),'true');assert.match(await about.innerText(),/resells on Decent Market.*Your own sales don’t pay it/s);
      await info.click();assert.equal(await about.isVisible(),false);
      const gift=card.getByRole('checkbox',{name:'Donate 1 in every 10 minted editions to the Agency',exact:true});
      const hint=card.getByTitle("(we think you'll be a hit and want in on the action!)",{exact:true});
      await hint.hover();assert.equal(await gift.isChecked(),false);
      assert.equal(await gift.getAttribute('aria-description'),await hint.getAttribute('title'));
      await gift.check();await field('list').fill('10');
      assert.match(await card.locator('[data-mint-balance]').innerText(),/at most 9 · 1 go to the Agency/);
      await field('list').press('Tab');assert.equal(await field('list').inputValue(),'9');
      assert.match(await card.locator('[data-mint-balance]').innerText(),/🎁 1 to the Agency · 🏷 9 for sale · 👛 0 stay/);
      await gift.uncheck();await field('list').fill('3');await field('list').press('Tab');
    }else{
      await field('royalty').fill('5.01');await click('review');await status(/0\.00 to 5\.00%/);
      if(!await field('royalty').isVisible()) await card.getByText('Royalty & optional Agency gift',{exact:true}).click();
      await field('royalty').fill('3.27');
    }
    await click('review');
    assert.equal(await card.locator('.mint-balance').first().innerText(),'Mint 10 · Keep 7 · List 3');
    assert.match(await card.innerText(),upload?/3\.27% creator royalty/:/5\.00% creator royalty/);
    assert.equal(await card.locator('img[alt="Token front"]').getAttribute('src'),upload?frontUrl:'https://art.example/front.webp');
    assert.equal(await card.locator('img[alt="Token back"]').getAttribute('src'),upload?backUrl:'https://art.example/back.webp');
    if(upload) await page.waitForFunction(()=>[...document.querySelectorAll('.mint-art img')].filter(i=>i.naturalWidth===3).length===2);
  }
  await visit();await page.getByRole('button',{name:'Mint',exact:true}).click();await ready();await design();
  const nodeHistory=`decentcanopy:canopy-pinned:${owner}`;
  await page.evaluate(k=>localStorage.setItem(k,JSON.stringify({ok:1})),nodeHistory);
  await action('save').filter({hasText:'⚸ Save for approval'}).waitFor();
  assert.match(await card.innerText(),/not a mint/);
  await change({chain:'0x1'});await click('save');await status(/creator’s account on Base/);
  await change({chain:'0x2105',account:ethers.ZeroAddress});await click('save');await status(/creator’s account on Base/);
  const draftKey=`decentcanopy:mint-draft:${owner}:${key}`;
  // Not approved yet: the design is saved publicly and kept, the sprite celebrates, and the creator is guided to ✨ For You.
  const awaitSteward=async reopen=>{
    await page.evaluate(()=>{window.guided=null;addEventListener('decentcanopy:for-you-guide',e=>{window.guided=e.detail.key;},{once:true});});
    await click('save');
    await page.locator('.publish-celebration').filter({hasText:'not minted yet'}).waitFor();
    assert.equal(await card.isVisible(),false);
    await page.waitForFunction(()=>window.guided,null,{timeout:8000});
    assert.equal(await page.evaluate(()=>window.guided),`mint-waiting:${owner}:${key}`);
    assert.equal(await page.locator('.publish-celebration').count(),0);
    assert.ok(await page.evaluate(k=>localStorage.getItem(k),draftKey));
    await reopen();await status(/saved design is back/);
    await action('save').filter({hasText:'⚸ Save for approval'}).waitFor();
    assert.deepEqual(await card.locator('[data-mint-action]').allTextContents(),['Edit edition','⚸ Save for approval']);
  };
  await change({account:owner});
  await awaitSteward(()=>page.getByRole('button',{name:'Mint',exact:true}).click());
  assert.deepEqual(await page.evaluate(()=>[window.desktopAttempts,window.pins,window.communityPins||0]),[1,1,0],'saved before approval');
  assert.match(await card.innerText(),/Tour crew and venue support/);
  await change({approved:true,mismatch:true});await click('save');await status(/matching edition metadata/);assert.equal(await read(),null);
  await change({mismatch:false,noQuote:true});await click('save');await status(/fee estimate unavailable/);
  assert.ok(await read());assert.equal(await action('save').count(),0);
  await change({noQuote:false});await click('retry');await action('send').waitFor();
  await page.evaluate(()=>{
    const now=Date.now;
    Date.now=()=>now()+61000;
    window.fixture.noQuote=true;
    document.dispatchEvent(new Event('visibilitychange'));
    Date.now=now;
  });
  await status(/fee estimate unavailable/);assert.deepEqual(await txs(),[]);
  await change({noQuote:false});await click('retry');await action('send').waitFor();
  assert.deepEqual(await page.evaluate(()=>[window.desktopAttempts,window.pins,window.communityPins||0]),[1,1,0]);
  await click('revise');await click('revise-confirm');
  assert.equal(await read(),null);assert.deepEqual(await txs(),[]);
  await card.getByRole('button',{name:'Close Supporter mint'}).click();await change({approved:false});
  await page.evaluate(async({owner,key,firstProject,campaign})=>{
    window.canopyReferralForStudio=()=>campaign;
    await window.CanopySupporterMint.open(owner,key,{firstProject});
  },{owner,key,firstProject,campaign});
  await design(true);
  await page.evaluate(async k=>{
    localStorage.removeItem(k);
    (await import('/scripts/canopy-local-node.mjs')).rememberCanopyNode(localStorage);
  },nodeHistory);
  // A failed early save (Desktop offline, signature declined) never blocks the wait; it is retried after approval.
  await change({approved:false,desktopOffline:true,declineSave:true});
  await awaitSteward(()=>page.evaluate(({owner,key,firstProject})=>window.CanopySupporterMint.open(owner,key,{firstProject}),{owner,key,firstProject}));
  assert.deepEqual(await page.evaluate(()=>[window.desktopAttempts,window.pins,window.communityPins||0]),[2,1,0]);
  assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).pin,draftKey),undefined);
  assert.equal(await card.locator('img[alt="Token front"]').getAttribute('src'),frontUrl);
  assert.equal(await card.locator('img[alt="Token back"]').getAttribute('src'),backUrl);
  assert.match(await card.innerText(),/3\.27% creator royalty/);assert.deepEqual(await txs(),[]);
  await change({approved:true});await click('save');await status(/signature declined/);
  assert.deepEqual(await page.evaluate(()=>[window.desktopAttempts,window.pins,window.communityPins||0]),[3,1,0]);
  await page.evaluate(()=>localStorage.removeItem('decentcanopy:local-node-used'));
  await change({declineSave:false,communityOffline:true});await click('save');await status(/Community save unavailable/);
  assert.equal(await read(),null);
  await change({communityOffline:false,mismatch:true});await click('save');await status(/matching edition metadata/);
  assert.equal(await read(),null);assert.deepEqual(await txs(),[]);
  await change({mismatch:false,declineSave:true});await click('save');await action('send').waitFor();
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),draftKey),null);
  assert.equal(await card.locator('h2').innerText(),'Review & mint');
  assert.deepEqual(await page.evaluate(()=>[window.desktopAttempts,window.pins,window.communityPins]),[3,1,1]);
  assert.deepEqual(await txs(),[]);
  const metadata=await page.evaluate(()=>JSON.parse(window.pinned));
  assert.equal(metadata.properties.royalty_bps,327);
  assert.equal(metadata.properties.decentProjectId,`decent-project:${owner}:${key}`);assert.equal(metadata.image,frontUrl);
  assert.equal(metadata.properties.back_image,backUrl);assert.equal(metadata.properties.supply,'10');
  await visit();await change({approved:true,mismatch:true});
  await page.evaluate(({owner,key})=>window.CanopySupporterMint.open(owner,key,{resume:true}),{owner,key});
  await action('retry').waitFor();assert.match(await card.innerText(),/Edition saved · not minted/);
  assert.match(await card.locator('[data-mint-crumb]').innerText(), /Saved · not minted/i);
  assert.deepEqual(await txs(),[]);
  assert.equal(await card.locator('img[alt="Token front"]').count(),0);
  await status(/saved progress was kept/);assert.equal(await action('send').count(),0);
  await change({mismatch:false});await click('retry');await action('send').waitFor();
  assert.equal(await card.locator('img[alt="Token front"]').getAttribute('src'),frontUrl);
  assert.equal(await card.locator('img[alt="Token back"]').getAttribute('src'),backUrl);
  assert.match(await card.innerText(),/3.27% creator royalty/);assert.deepEqual(await txs(),[]);
  assert.equal(await page.evaluate(()=>window.communityPins||0),0);
  await change({reject:true});await send();await status(/rejected/);assert.equal((await read()).pending,null);assert.deepEqual(await txs(),[]);
  await click('retry');assert.deepEqual(await txs(),[]);
  await send();await action('reconcile').waitFor();assert.equal(await action('arrival').count(),0);assert.equal(await action('ens-tree').count(),0);
  await click('reconcile');assert.equal((await read()).completed.mint,undefined);
  assert.equal(await page.evaluate(()=>window.fixture.royalty),327);
  await change({confirmations:2});await click('reconcile');await action('send').waitFor();assert.equal((await read()).tokenId,'17');
  assert.deepEqual(await txs(),['registerAndMintProduct'],'reconciling never requests another signature');
  assert.equal(await action('arrival').count()+await action('ens-tree').count(),0);
  assert.equal(await page.evaluate(()=>window.DecentForYouItems.get('series-ens').length),1);
  assert.equal(await action('set-list').count(),0);assert.match(await card.innerText(),/ALL your NFTs in this Supporter collection/);
  assert.match(await card.innerText(),/List 3 at 1.234567 USDC/);await send();
  assert.deepEqual(await txs(),['registerAndMintProduct','setApprovalForAll','list']);
  await card.getByRole('heading',{name:'Your series is ready'}).waitFor();assert.equal(await field('rows').count(),0);assert.equal((await read()).listingId,'0');
  // Older live cards could reserve gifts; those saved series must still finish them.
  await page.evaluate(k=>{const j=JSON.parse(localStorage.getItem(k));j.manifest.plan={keep:'5',list:'3',airdrop:'2'};delete j.manifest.editionFile;localStorage.setItem(k,JSON.stringify(j));},journal);
  await visit();await page.getByRole('button',{name:'Mint',exact:true}).click();await click('restore');await field('rows').waitFor();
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
  await card.getByRole('button',{name:'Close Supporter mint'}).click();
  arrival=page.locator('.creator-grove[open]');await arrival.getByRole('heading',{name:/branch of its own/}).waitFor();
  assert.ok(await arrival.locator('.grove-tree[data-arriving]').isVisible());assert.ok(await arrival.getByRole('link',{name:'Review referral receipt'}).isVisible());
  const claim=new URL(await arrival.getByRole('link',{name:'Review First Project receipt'}).getAttribute('href'));
  assert.equal(claim.searchParams.get('canopyCampaign'),firstProject);assert.equal(claim.searchParams.get('listingId'),'0');
  assert.equal(claim.searchParams.get('mintTxHash'),(await read()).completed.mint.hash);assert.equal(claim.searchParams.get('projectKey'),key);
  await arrival.getByRole('button',{name:'Return to my series'}).click();await click('restore');
  await card.getByRole('button',{name:'Close Supporter mint'}).click();
  const beforeEns = await txs();
  assert.deepEqual(await page.evaluate(owner=>{
    const lengths=[];
    for(const address of ['0x'+'1'.repeat(40),owner]) {
      window.decentCanopyWallet={address,chainId:8453};
      window.dispatchEvent(new Event('decentcanopy:wallet-change'));
      lengths.push(window.DecentForYouItems.get('series-ens').length);
    }
    return lengths;
  },owner),[0,1]);
  await page.evaluate(()=>document.body.insertAdjacentHTML('beforeend',window.DecentForYouItems.get('series-ens')[0].html));
  await page.locator('[data-series-ens]').click();
  await page.waitForFunction(()=>window.ensHandoff);
  const handoff = await page.evaluate(() => window.ensHandoff);
  assert.equal(handoff.wallet,owner);assert.equal(handoff.focusKey,key);assert.equal(handoff.edition.tokenId,'17');
  assert.equal(handoff.edition.mintHash,(await read()).completed.mint.hash);
  assert.deepEqual(await txs(),beforeEns,'opening ENS review never signs another Base transaction');
  await page.getByRole('button',{name:'Mint',exact:true}).click();await click('restore');
  await click('archive');await click('new');await card.getByRole('heading',{name:'Design your edition'}).waitFor();assert.equal(await read(),null);
  assert.equal(await page.evaluate(k=>Object.keys(localStorage).filter(n=>n.startsWith(k+':archive:')).length,journal),1);
  await page.evaluate(()=>{
    for(const k of Object.keys(localStorage)) if(k.startsWith('canopy:ens-reviewed:')) localStorage.removeItem(k);
    window.dispatchEvent(new CustomEvent('decentcanopy:ready',{detail:{artizen:false,greenTea:false}}));
  });
  assert.match(await page.evaluate(()=>window.DecentForYouItems.get('series-ens')[0].html),/data-archive="[a-f0-9-]{36}"/);
  const reset=async props=>{
    await page.evaluate(k=>{localStorage.removeItem(k);sessionStorage.removeItem('mock-chain');},journal);
    await visit();await change({approved:true,confirmations:2,...props});
    // Approved: the review's one press saves, mints and lists; success lands on the arrival.
    await page.getByRole('button',{name:'Mint',exact:true}).click();await design();
    assert.equal(await action('finalize').innerText(),'🚀 Mint & list');await click('finalize');
  };
  await reset({operator:true});
  assert.deepEqual(await txs(),['registerAndMintProduct','list']);
  assert.equal((await read()).listingId,'0');assert.equal((await read()).completed.approve,undefined);
  await page.evaluate(k=>{const j=JSON.parse(localStorage.getItem(k));delete j.completed.list;delete j.listingId;localStorage.setItem(k,JSON.stringify(j));},journal);
  await visit();await page.getByRole('button',{name:'Mint',exact:true}).click();await click('restore');
  assert.equal((await read()).listingId,'0',`recover exact offer made outside the journal: ${await card.innerText()}`);
  assert.deepEqual(await txs(),['registerAndMintProduct','list']);
  await reset({declineStep:'list'});await status(/rejected list/);
  assert.deepEqual(await txs(),['registerAndMintProduct','setApprovalForAll']);
  assert.match(await card.innerText(),/Minted · listing not yet confirmed/);
  await change({declineStep:null});await click('retry');await send();
  assert.deepEqual(await txs(),['registerAndMintProduct','setApprovalForAll','list']);
  // Saved while waiting, then approved: one press in ✨ For You mints and lists, with no second save signature.
  await page.evaluate(k=>{localStorage.removeItem(k);sessionStorage.removeItem('mock-chain');},journal);
  await visit();await change({approved:false,confirmations:2});
  await page.getByRole('button',{name:'Mint',exact:true}).click();await design();
  await awaitSteward(()=>page.getByRole('button',{name:'Mint',exact:true}).click());
  assert.ok(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).pin?.cid,draftKey));
  await card.getByRole('button',{name:'Close Supporter mint'}).click();
  const savedPins=await page.evaluate(()=>window.communityPins||0);assert.equal(savedPins,1);
  await change({approved:true,declineSave:true});
  await page.evaluate(({owner,key})=>window.CanopySupporterMint.open(owner,key,{resume:true,finalize:true}),{owner,key});
  await page.locator('.creator-grove[open]').waitFor({timeout:15000});
  assert.equal(await card.isVisible(),false);
  assert.deepEqual(await txs(),['registerAndMintProduct','setApprovalForAll','list']);
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),draftKey),null);
  assert.equal(await page.evaluate(()=>window.communityPins),savedPins,'the one press reuses the save made while waiting');
  assert.equal((await read()).listingId,'0');
  assert.deepEqual(errors,[]);console.log('PASS: artwork upload, keep/list split without new gifts, finishing previously reserved gifts, single review, Desktop and community saves, exact-byte verification, retry, separate mint consent, two-confirmation receipts and reload recovery. Offline fixtures only.');
}finally{await browser.close();}
