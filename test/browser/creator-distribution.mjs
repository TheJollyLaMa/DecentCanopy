import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const home='http://localhost:8745', root=new URL('../../',import.meta.url), owner='0x'+'23'.repeat(20);
const types={css:'text/css',json:'application/json',webp:'image/webp',gif:'image/gif',png:'image/png',mp4:'video/mp4'};
const gif='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
const browser=await chromium.launch();
try {
  const page=await browser.newPage({viewport:{width:1100,height:900}});
  page.setDefaultTimeout(8000);
  await page.route('**/*',route=>{
    const {origin,pathname}=new URL(route.request().url());
    if(origin===home && pathname==='/') return route.fulfill({contentType:'text/html',body:`<!doctype html>
      <link rel="stylesheet" href="/styles/spiral.css"><link rel="stylesheet" href="/styles/creators.css"><script src="/ethers.js"></script>
      <button data-distribute="${owner}">Distribute</button>`});
    if(pathname==='/DecentAirdrop/') return route.fulfill({contentType:'text/html',body:'<form id="airdrop-form"><button type="button" onclick="this.textContent=\'Ready\'">Add Token</button></form>'});
    if(origin==='https://decentagency.space') return route.fulfill({json:{version:1,links:[],editions:[]}});
    if(origin==='https://ipfs.filebase.io') return route.fulfill({contentType:'image/gif',body:Buffer.from(gif.split(',')[1],'base64')});
    if(origin!==home) return route.abort();
    const file=pathname==='/ethers.js'?'relay/node_modules/ethers/dist/ethers.umd.min.js':pathname.slice(1);
    return route.fulfill({path:fileURLToPath(new URL(file,root)),contentType:types[file.split('.').at(-1)]||'text/javascript'});
  });
  await page.goto(home);
  await page.evaluate(async ({owner,gif})=>{
    localStorage.setItem('decentcanopy:local-node-used','1');
    window.decentCanopyWallet={address:owner,chainId:8453};
    window.requests=[]; window.calls=[]; window.pinned=[]; window.sent=[];
    window.ethereum={request:async({method})=>{
      requests.push(method);
      if(method==='eth_accounts') return [owner];
      if(method==='eth_chainId') return '0x2105';
      throw Error(`Unexpected request: ${method}`);
    }};
    const realFetch=window.fetch.bind(window), cids=['a','b','c'].map(c=>'bafkrei'+c.repeat(52));
    window.fetch=async(url,init)=>{
      const u=String(url);
      if(u.startsWith('http://127.0.0.1:5001/api/v0/add')){
        const file=init.body.get('file'), cid=cids[pinned.length];
        pinned.push({name:file.name,text:file.type==='application/json'?await file.text():'',cid});calls.push(`pin:${file.name}`);
        return Response.json({Hash:cid});
      }
      if(u.startsWith('http://127.0.0.1:5001/api/v0/pin/ls')) return Response.json({Keys:{[new URL(u).searchParams.get('arg')]:{Type:'recursive'}}});
      return realFetch(url,init);
    };
    const eth=window.ethers, held={'70':2n,'71':3n}, baskets=new eth.Interface(['event Packed(uint256 indexed basket,address indexed maker,string uri)','event Price(uint256 indexed basket,address indexed seller,uint256 amount)',
      'function pack((uint8 kind,address token,uint256 id,uint256 amount)[] assets,string uri,uint256 price) returns (uint256 id)']);
    const signer={async sendTransaction(tx){
      sent.push(tx);calls.push(`send:${tx.to.toLowerCase()}`);
      const [, uri, price]=baskets.decodeFunctionData('pack',tx.data), hash='0x'+'ab'.repeat(32);
      return {hash,wait:async()=>({status:1,hash,logs:[{address:tx.to,...baskets.encodeEventLog('Packed',[7n,owner,uri])},{address:tx.to,...baskets.encodeEventLog('Price',[7n,owner,price])}]})};
    }};
    window.ethers={...eth,
      BrowserProvider:class {
        async getSigner(){return signer;}
        async estimateGas(tx){calls.push(`estimateGas:${tx.to.toLowerCase()}`);return 100000n;}
        async send(method){return method==='eth_getBlockByNumber'?{baseFeePerGas:'0x989680'}:'0x0';}
        destroy(){}
      },
      JsonRpcProvider:class { async send(){throw Error('offline');} destroy(){} },
      Contract:class {
        constructor(address){this.address=address.toLowerCase();}
        async balanceOfBatch(wallets,ids){return ids.map(id=>held[id]??0n);}
        async balanceOf(o,id){return held[id]??2n;}
        async ownerOf(){return owner;}
        async supportsInterface(){return true;}
        async decimals(){return 6n;}
        async paused(){calls.push('paused');return false;}
        async isApprovedForAll(o,operator){calls.push(`isApprovedForAll:${this.address}`);return true;}
      }};
    await import('/scripts/creator-distribution.mjs');
  },{owner,gif});
  await page.locator('[data-distribute]').click();
  const frame=page.frameLocator('iframe');
  await frame.getByRole('button',{name:'Add Token'}).click();
  await frame.getByText('Ready').waitFor();
  await page.locator('[data-tab=basket]').click();
  assert.ok(await page.evaluate(()=>document.querySelector('[data-tab=basket] img').naturalWidth>0), 'basket tab icon loads');
  const status=pattern=>page.locator('[role=status]').filter({hasText:pattern}).waitFor();

  // Continue from the file the earlier widget downloaded.
  const v1={format:'decent-basket-draft',version:1,chainId:8453,maker:owner,name:'Old basket',image:gif,
    assets:[{kind:2,token:'0xe63ec9f8228720baac2fd528c0a6d06b3dc5439b',id:'70',amount:'1',decimals:0}],priceUSDCUnits:'12350000'};
  await page.locator('[data-open-draft]').setInputFiles({name:'decent-basket.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(v1))});
  await status(/Draft restored/);
  assert.equal(await page.locator('[name=title]').inputValue(),'Old basket');
  assert.equal(await page.locator('[name=price]').inputValue(),'12.35');
  assert.equal(await page.locator('[data-preview=front]').getAttribute('src'),gif);

  await page.locator('[data-token="71"]').dragTo(page.locator('[data-basket-drop]'));
  await status(/Added/);
  const rows=page.locator('tbody tr');
  assert.equal(await rows.count(),2);
  assert.match(await rows.nth(0).locator('.basket-id').textContent(),/#70/);
  assert.match(await rows.nth(0).locator('.basket-regular').textContent(),/USDC|—/);
  // IPFS Desktop is aborted here, so the art arrives from the first public gateway, never the placeholder.
  await rows.nth(1).locator('.basket-thumb img').evaluate(i=>new Promise((ok,fail)=>{
    const done=()=>i.complete && i.naturalWidth>0 && i.src.startsWith('https://ipfs.filebase.io/ipfs/');
    if(done()) return ok();
    const t=setInterval(()=>{ if(done()){clearInterval(t);ok();} },50);
    setTimeout(()=>{clearInterval(t);fail(Error(`token art shows in the basket (src ${i.src.slice(0,60)})`));},6000);
  }));
  const amount=rows.nth(1).locator('input');
  await amount.fill('9');await amount.press('Tab');await status(/Capped at the 3/);
  assert.equal(await rows.nth(1).locator('input').inputValue(),'3');
  await rows.nth(1).locator('input').fill('2');await rows.nth(1).locator('input').press('Tab');
  await page.waitForFunction(owner=>JSON.parse(localStorage.getItem(`decentcanopy:basket-draft:${owner}`)||'{}').assets?.[1]?.amount==='2',owner);
  assert.match(await page.locator('[data-mint]').textContent(),/Mint & list/);

  await page.evaluate(()=>{
    window.heard=[]; window.approveStates=[];
    for(const type of ['decentcanopy:celebrate-entity','decentcanopy:baskets-changed']) addEventListener(type,e=>heard.push([type.slice(13),e.detail]));
    new MutationObserver(()=>{const s=document.querySelector('[data-progress=approve]')?.dataset.state;if(s&&approveStates.at(-1)!==s)approveStates.push(s);})
      .observe(document.body,{subtree:true,attributes:true,attributeFilter:['data-state']});
  });
  await page.locator('[data-mint]').click();
  // Minted: the window closes itself, the celebration plays, then the map flies to the maker's blip and its new basket.
  await page.locator('.creator-distribution').waitFor({state:'detached'});
  await page.locator('.publish-celebration').filter({hasText:'Basket #7'}).filter({hasText:'Listed at 12.35 USDC'}).waitFor();
  assert.deepEqual(await page.evaluate(()=>heard),[],'the map moves after the moment, not under it');
  const {calls,pinned,sent,draft,approve}=await page.evaluate(owner=>({calls,pinned,sent:sent.map(t=>({to:t.to,data:t.data,tip:String(t.maxPriorityFeePerGas)})),
    draft:localStorage.getItem(`decentcanopy:basket-draft:${owner}`),approve:approveStates.at(-1)}),owner);
  const nft='0xe63ec9f8228720baac2fd528c0a6d06b3dc5439b', baskets='0x435a9c0db7234e31af25ca4adbea86366c202e0b';
  assert.deepEqual(calls,['paused','pin:basket-front','pin:basket.json',`isApprovedForAll:${nft}`,`estimateGas:${baskets}`,`send:${baskets}`]);
  assert.equal(approve,'skipped');
  assert.equal(sent.length,1,'one wallet prompt: the pack');
  assert.equal(sent[0].tip,'1000000','Base tip floored at 0.001 gwei');
  const meta=JSON.parse(pinned[1].text);
  assert.equal(meta.name,'Old basket');assert.equal(meta.image,`ipfs://${pinned[0].cid}`);
  assert.deepEqual(meta.properties.assets.map(a=>[a.token_id,a.amount]),[['70','1'],['71','2']]);
  const packed=await page.evaluate(data=>{const [assets,uri,price]=new window.ethers.Interface(['function pack((uint8 kind,address token,uint256 id,uint256 amount)[] assets,string uri,uint256 price)'])
    .decodeFunctionData('pack',data);return {assets:assets.map(a=>a.map(String)),uri,price:String(price)};},sent[0].data);
  assert.deepEqual({...packed,assets:packed.assets.map(([k,t,i,a])=>[k,t.toLowerCase(),i,a])},{assets:[['2',nft,'70','1'],['2',nft,'71','2']],uri:`ipfs://${pinned[1].cid}`,price:'12350000'});
  assert.equal(draft,null,'autosave cleared after a confirmed mint');
  assert.deepEqual(await page.evaluate(()=>[...new Set(requests)].sort()),['eth_accounts','eth_chainId']);

  assert.equal(await page.locator('.publish-celebration').count(),1,'Canopy celebration plays');
  await page.locator('.publish-celebration').waitFor({state:'detached'});
  assert.deepEqual(await page.evaluate(()=>heard),[['celebrate-entity',`decent-creator:${owner}`],['baskets-changed',{maker:owner,id:'7'}]]);

  // The next basket starts from an empty form.
  await page.locator('[data-distribute]').click();
  await page.locator('[data-tab=basket]').click();
  assert.equal(await page.locator('[name=title]').inputValue(),'');
  assert.equal(await page.locator('[name=price]').inputValue(),'');
  assert.equal(await page.locator('tbody tr').count(),0);
  assert.ok(await page.locator('[data-mint]').isVisible(),'a fresh mint button');
  await page.setViewportSize({width:320,height:740});
  assert.ok(await page.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1),'no sideways scroll on a phone');
  await page.evaluate(()=>{window.decentCanopyWallet=null;window.dispatchEvent(new Event('decentcanopy:wallet-change'));});
  await page.locator('dialog').waitFor({state:'detached'});
  console.log('PASS: v1 draft restore, drag-to-basket, capped amount, autosave, one-press mint (pin → approval skipped → pack → Packed id), closes and clears itself, celebrates, then flies to the blip; phone width and wallet change.');
} finally { await browser.close(); }
