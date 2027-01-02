import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve,sep,extname} from 'node:path';
import {existsSync} from 'node:fs';
import market from '../../scripts/vendor/market/market-buy.mjs';
const require = createRequire(import.meta.url), {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const eth = require('../../relay/node_modules/ethers'), R = require('../../scripts/creator-records');
const root = process.cwd(), home = 'http://127.0.0.1:41873', client = eth.Wallet.createRandom();
const me = client.address.toLowerCase(), when = new Date().toISOString();
const record = R.validate({format:'decentcanopy-creator',version:2,consent:true,revision:1,updatedAt:when,previousCid:null,
  name:'Test creator',bio:'A musician',wallet:me,projects:[],funding:[],funds:[],journey:[]});
const message = R.message(record), entries = [{message,record,signature:await client.signMessage(message),cid:'bafy'+'a'.repeat(51),publishedAt:when}];
const project = {id:'2961',title:'Public musician',slug:'public-musician',descriptionSummary:'A weekly live show',updatedAt:when,
  status:'ACTIVE',reviewStatus:'LISTED',addresses:[{networkId:8453,isRecipient:true,address:'0x'+'6'.repeat(40)}]};
const {DNFT,ESCROW,USDC} = market.BASE, price = 10_000_000n, listing = 25n;
const sale = new eth.Interface([...market.MARKET_ESCROW_ABI,'function uri(uint256) view returns(string)',
  'function balanceOf(address,uint256) view returns(uint256)','function balanceOf(address) view returns(uint256)',
  'function allowance(address,address) view returns(uint256)']);
const hash = eth.id('test purchase'), blockHash = eth.id('test block'), blockNumber = '0x100';
const receipt = {transactionHash:hash,blockHash,blockNumber,transactionIndex:'0x0',from:me,to:ESCROW};
let held = null, holder = me, paused = true, reads = 0, discoveries = 0;
const purchases = [];
function call(tx) {
  const {name,args,fragment} = sale.parseTransaction(tx);
  const results = {
    nextListingId:[listing+1n], paused:[paused], uri:['ipfs://QmQqQtuSeab78F3pdBcMbvSopYZLa51zJ4JxcodQ2ugy9d'],
    listings:name==='listings' && args[0] === listing ? [DNFT,79n,0n,USDC,price,5n,true,'Canopy'] : [eth.ZeroAddress,0n,0n,eth.ZeroAddress,0n,0n,false,''],
    allowance:[price], balanceOf:[eth.getAddress(tx.to)===USDC ? price : 5n]
  };
  if (name==='balanceOf' && args[0]!==ESCROW && args.length===2) {
    assert.equal(eth.getAddress(tx.to),DNFT);
    assert.equal(args[1],79n);
    reads++;
    if (held===null) throw Error('Test RPC unavailable');
    results.balanceOf=[held && args[0].toLowerCase()===holder ? 1n : 0n];
  }
  return sale.encodeFunctionResult(fragment,results[name]);
}
function walletRpc(method,params) {
  if (method==='eth_call') return call(params[0]);
  if (method==='eth_blockNumber') return blockNumber;
  if (method==='eth_estimateGas') return '0x18000';
  if (method==='eth_sendTransaction') {
    purchases.push(params[0]);
    return hash;
  }
  if (method==='eth_getTransactionByHash') return {...receipt,hash,input:purchases[0].data,nonce:'0x1',
    gas:'0x18000',gasPrice:'0x1',value:'0x0',chainId:'0x2105',v:'0x1b',r:'0x1',s:'0x2'};
  if (method==='eth_getTransactionReceipt') {
    held=true;
    return {...receipt,status:'0x1',gasUsed:'0x10000',cumulativeGasUsed:'0x10000',effectiveGasPrice:'0x1',
      logs:[{...receipt,address:ESCROW,logIndex:'0x0',...sale.encodeEventLog('Purchased',[listing,me,1n,USDC,price])}]};
  }
  throw new Error(`Unexpected wallet request ${method}`);
}
const browser = await chromium.launch();
try {
  const page = await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
  const errors = [];
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.exposeFunction('testSign',hex=>client.signMessage(eth.getBytes(hex)));
  await page.exposeFunction('testRpc',walletRpc);
  await page.exposeFunction('balanceReads',()=>reads);
  await page.addInitScript(address=>{
    localStorage.setItem('decentcanopy-tour-v1','done');
    let account = sessionStorage.testConnected ? address : null, chain = account ? '0x2105' : '0x1';
    window.changeRadarWallet = next => { account=next; return window.CanopyWalletAccounts.refresh(); };
    window.ethereum={on(){},removeListener(){},request:async ({method,params})=>{
      if (method==='eth_chainId') return chain;
      if (method==='eth_accounts') return account ? [account] : [];
      if (method==='eth_requestAccounts') { sessionStorage.testConnected='1'; account=address; return [address]; }
      if (method==='wallet_switchEthereumChain') { chain=params[0].chainId; return null; }
      if (method==='personal_sign') return window.testSign(params[0]);
      return window.testRpc(method,params);
    }};
  },me);
  await page.route('**/*',async route=>{
    const u = new URL(route.request().url());
    if (u.pathname.endsWith('/data/radar.json') || u.hostname==='core.v6.giveth.io') discoveries++;
    if (u.hostname==='mainnet.base.org' && !held) {
      const req=route.request().postDataJSON();
      if (![req].flat().every(({method,params})=>['eth_chainId','eth_blockNumber'].includes(method) ||
          (method==='eth_call' && [ESCROW,DNFT].includes(eth.getAddress(params[0].to)) && sale.hasFunction(params[0].data.slice(0,10))))) {
        return route.abort();
      }
      const reply=({id,method,params})=>({jsonrpc:'2.0',id,result:method==='eth_chainId'?'0x2105':walletRpc(method,params)});
      return route.fulfill({json:Array.isArray(req)?req.map(reply):reply(req)});
    }
    if (u.pathname.endsWith('/data/decent-creators.json')) return route.fulfill({json:{version:1,updatedAt:when,creators:entries}});
    if (u.pathname.endsWith('/dist/ethers.umd.min.js')) return route.fulfill({path:resolve(root,'relay/node_modules/ethers/dist/ethers.umd.min.js')});
    if (u.pathname==='/api/promotions') return route.fulfill({json:{campaigns:[],members:[],claims:[],features:{},inviters:[]}});
    if (u.hostname==='core.v6.giveth.io') {
      const {query} = route.request().postDataJSON();
      const row = query.includes('3572') ? {...project,id:'3572',title:'University',slug:'university',addresses:[]} : project;
      return route.fulfill({json:{data:{[query.includes('BySlug')?'projectBySlug':'project']:row}}});
    }
    if (u.pathname==='/requests') {
      const body = route.request().postDataJSON(), next = R.verify(body,eth.verifyMessage);
      R.assertNext(next,entries[0]);
      assert.equal(next.wallet,me);
      const cid = 'bafy' + String.fromCharCode(96+next.revision).repeat(51);
      entries[0]={...body,record:next,cid,publishedAt:when};
      return route.fulfill({json:{status:'published',cid}});
    }
    if (u.origin!==home) return route.abort();
    const path = resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
    if (!path.startsWith(root+sep) || !existsSync(path)) return route.abort();
    return route.fulfill({path,contentType:extname(path)==='.mjs'?'text/javascript':undefined});
  });
  const go = async () => {
    await page.goto(`${home}/?canopy=radar`,{waitUntil:'domcontentloaded'});
    await page.locator('#radar-index').waitFor();
    await page.waitForFunction(wallet=>window.decentCanopyWallet?.address?.toLowerCase()===wallet,me);
  };
  const gate = page.locator('#radar-access'), buy = gate.getByRole('button',{name:/Buy #79 · 10 USDC/});
  await page.goto(`${home}/?canopy=radar&view=1&entity=radar%3Aprecious-plastic&details=1`,{waitUntil:'domcontentloaded'});
  await gate.getByRole('button',{name:'Connect wallet'}).click();
  await gate.getByRole('button',{name:'Switch to Base'}).click();
  await gate.getByText(/Couldn’t verify access/).waitFor();
  assert.equal(await buy.isVisible(),false);
  held=false;
  await gate.getByRole('button',{name:'Check again'}).click();
  await gate.getByText(/sales are paused/).waitFor();
  assert.equal(await buy.isVisible(),false);
  paused=false;
  await gate.getByRole('button',{name:'Check listing again'}).click();
  await buy.waitFor();
  if (process.env.RADAR_GATE_PREVIEW) await page.screenshot({path:process.env.RADAR_GATE_PREVIEW});
  const before=reads;
  await page.evaluate(buyer=>window.dispatchEvent(new CustomEvent('decentcanopy:purchase-confirmed',{detail:{buyer,tokenId:'79'}})),me);
  await page.waitForFunction(async n=>await window.balanceReads()>n,before);
  assert.equal(await page.evaluate(()=>CanopyRadar.viewer()),null);
  assert.equal(discoveries,0,'no Radar fetches before a positive balance');
  assert.equal(purchases.length,0);
  assert.equal(await page.locator('#radar-index').isVisible(),false);
  await buy.click();
  await page.getByRole('heading',{name:'Precious Plastic'}).waitFor();
  assert.equal(purchases.length,1);
  assert.equal(eth.getAddress(purchases[0].to),ESCROW);
  assert.equal(purchases[0].data,sale.encodeFunctionData('purchaseWithToken',[listing,1n]));
  assert.equal(await gate.isVisible(),false);
  await page.evaluate(()=>changeRadarWallet('0x'+'8'.repeat(40)));
  await gate.getByText(/doesn’t hold/).waitFor();
  assert.equal(await page.locator('#details-panel').isVisible(),false);
  assert.equal(await page.evaluate(()=>CanopyWeave.currentGraph()),null);
  holder='0x'+'8'.repeat(40);
  await page.evaluate(wallet=>changeRadarWallet(wallet),holder);
  await page.getByRole('heading',{name:'Precious Plastic'}).waitFor();
  await page.getByRole('textbox',{name:'Your observation'}).fill('Needs a published creator.');
  await page.getByRole('button',{name:'Sign & share report'}).click();
  await page.getByText('Connect a published creator wallet on Base to share.').waitFor();
  assert.equal(entries[0].record.revision,1);
  await page.locator('#close-details').click();
  await page.locator('#radar-drop').click();
  await page.locator('#radar-funding [name=website]').fill('https://music.example/');
  await page.locator('#radar-funding').getByText(/published creator wallet/).waitFor();
  assert.ok(await page.locator('#radar-funding [type=submit]').isDisabled());
  holder=me;
  await page.evaluate(()=>CanopyWalletAccounts.refresh());
  await gate.getByText(/doesn’t hold/).waitFor();
  assert.equal(await page.locator('#radar-funding').isVisible(),false);
  await page.evaluate(()=>changeRadarWallet(null));
  await gate.getByRole('button',{name:'Connect wallet'}).waitFor();
  await page.keyboard.press('Escape');
  await page.waitForURL(`${home}/`);
  await page.waitForFunction(()=>window.CanopyWeave?.currentGraph);
  for (const width of [1360,390]) {
    await page.setViewportSize({width,height:844});
    await page.locator('#canopy-map').click({trial:true});
  }
  await page.locator('#canopy-map').selectOption('radar');
  await page.locator('#radar-index').waitFor();
  const select = page.locator('#radar-index'), panel = page.locator('#details-panel.open');
  assert.equal(await page.locator('#canopy-map').inputValue(),'radar');
  assert.deepEqual(await select.locator('optgroup[label="Intellectual wealth"] option').allTextContents(),['Precious Plastic','One Army','IPFS','Retribalize']);
  assert.deepEqual(await select.locator('optgroup[label="Monetary funding"] option').allTextContents(),
    ['Giveth · verified','GoodDollar · unverified','IPFS Grants · verified','Octant · verified','Karma · unverified','Filecoin · verified']);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  if (process.env.RADAR_PREVIEW) await page.screenshot({path:process.env.RADAR_PREVIEW});
  const filter = page.getByRole('combobox',{name:'Filter Radar by resource or type'});
  await filter.selectOption('Intellectual wealth');
  await select.selectOption('radar:precious-plastic');
  await panel.getByRole('link',{name:/Find nearby recyclers/}).waitFor();
  assert.equal(await panel.locator('[name=tag]').inputValue(),'learning');
  await panel.locator('[data-related-node="radar:one-army"]').click();
  await panel.getByRole('heading',{name:'One Army'}).waitFor();
  assert.equal(await filter.inputValue(),'Intellectual wealth');
  await select.selectOption('radar:ipfs');
  await panel.getByText(/Intellectual wealth · Funds builders through IPFS Grants/).waitFor();
  await panel.getByRole('button',{name:/Pinner Canopy/}).click();
  await page.locator('#canopy-pinners-dialog[open]').waitFor();
  await page.locator('#canopy-pinners-dialog').evaluate(d=>d.close());
  await select.selectOption('radar:retribalize');
  const match = panel.locator('details.radar-match');
  assert.equal(await match.getAttribute('open'),null);
  await match.getByText(/Why we'd match/).click();
  await match.getByText(/Next step:/).waitFor();
  assert.equal(await panel.getByRole('link',{name:/Canopy introductions · #223/}).getAttribute('href'),'https://github.com/TheJollyLaMa/DecentCanopy/issues/223');
  assert.equal(await panel.locator('[name=tag]').inputValue(),'learning');
  await filter.selectOption('Monetary funding');
  await panel.waitFor({state:'hidden'});
  await select.selectOption('radar:karma');
  await panel.getByRole('link',{name:/Search funding opportunities/}).waitFor();
  await panel.getByText(/not a verified grantmaker/).waitFor();
  await select.selectOption('radar:filecoin');
  await panel.getByText(/closed on 16 June 2026/).waitFor();
  assert.equal(await panel.getByRole('link',{name:/Past call/}).getAttribute('href'),'https://filecoin.io/blog/ProPGF-Batch-3-Call-for-Builders');
  assert.equal(await panel.getByRole('link',{name:/network strategy/}).getAttribute('href'),'https://filecoin.io/blog/the-2026-filecoin-network-strategy');
  await select.selectOption('radar:gooddollar');
  await panel.getByText(/Monetary funding · unverified/).waitFor();
  assert.equal(await panel.getByText(/Find funding for your project/).count(),0);
  await select.selectOption('radar:giveth');
  await panel.getByText(/Monetary funding · verified/).waitFor();
  await panel.getByText('Find funding for your project',{exact:false}).waitFor();
  await panel.locator('[name=tag]').selectOption('changing');
  await panel.locator('[name=observation]').fill('Round opens next week.');
  await panel.getByText('Sign & share report').click();
  await panel.getByText('Published.',{exact:false}).waitFor();
  assert.equal(entries[0].record.journey.length,1);
  await go();
  await select.selectOption('radar:giveth');
  await panel.getByText('Round opens next week.').waitFor();
  await page.locator('#close-details').click();
  await page.locator('#radar-controls [data-radar-add]').click();
  const form = page.locator('#radar-entry');
  await form.locator('[name=website]').fill('https://www.giveth.io/project/public-musician?roundId=239');
  await form.locator('[data-radar-import]').waitFor();
  assert.equal(await form.locator('[name=label]').inputValue(),project.title);
  await form.locator('[data-radar-close]').click();
  await select.selectOption('radar:giveth:2961');
  assert.equal(await panel.locator('[data-creator-studio]').count(),0);
  await panel.locator('[data-use-project]').click();
  const start = page.locator('.creator-start[open]');
  assert.equal(await start.locator('[name=description]').inputValue(),project.descriptionSummary);
  assert.equal(await start.locator('[name=project]').inputValue(),project.title);
  await start.locator('[data-step=story] [type=submit]').click();
  await start.locator('[data-step=preview] .inviter-confirm').click();
  await page.locator('#creator-form').waitFor();
  assert.equal(await page.locator('#creator-projects [data-field=website]').inputValue(),'https://giveth.io/project/public-musician');
  assert.equal(entries[0].record.revision,2,'import must not publish');
  await go();
  await page.evaluate(async address=>{
    const usdc=CanopyWeave.USDC, handler='0x7a5d2a00a25b95fd8739bc52cd79f8f971c37ca1';
    const abi=new ethers.Interface(['event Transfer(address indexed from,address indexed to,uint256 amount)',
      'event DonationMade(address indexed recipient,uint256 amount,address indexed token,bytes data)']);
    const tx=ethers.id('payment'), blockHash=ethers.id('block');
    const log=(address,index,name,args)=>({transactionHash:tx,blockHash,address,index,...abi.encodeEventLog(name,args)});
    const logs=['6','7'].flatMap((n,i)=>{
      const target='0x'+n.repeat(40);
      return [log(usdc,2*i,'Transfer',[address,target,99]),log(handler,2*i+1,'DonationMade',[target,99,usdc,'0x'])];
    });
    window.ethers={...ethers,JsonRpcProvider:class {
      destroy() {}
      async send(){return '0x2105';}
      async getNetwork(){return {chainId:8453n};}
      async getBlockNumber(){return 300;}
      async getBlock(){return {number:298,hash:blockHash};}
      async getLogs(filter){return logs.filter(l=>l.address===filter.address);}
      async getTransactionReceipt(){return {hash:tx,blockNumber:297,blockHash,status:1,logs};}
    }};
    await changeRadarWallet('0x'+'8'.repeat(40));
    await changeRadarWallet(address);
  },me);
  await page.waitForFunction(()=>DecentForYouItems.get('giveth')?.length===2);
  assert.equal(await page.evaluate(()=>JSON.stringify(CanopyWeave.currentGraph()).includes('Supported')),false);
  await page.evaluate(()=>changeRadarWallet('0x'+'8'.repeat(40)));
  assert.equal(await page.evaluate(()=>DecentForYouItems.get('giveth').length),0);
  await page.evaluate(address=>changeRadarWallet(address),me);
  await page.waitForFunction(()=>DecentForYouItems.get('giveth')?.length===2);
  await page.evaluate(()=>document.querySelector('[data-for-you-open]').click());
  await page.locator('[data-radar-key]').filter({hasText:'Unidentified'}).locator('[data-hide-radar]').click();
  assert.equal(entries[0].record.revision,2,'dismissal must not publish');
  await page.locator('[data-share-support]').click();
  await page.getByText('Published your signed connection.').waitFor();
  assert.equal(entries[0].record.journey.at(-1).note,'Supported Public musician');
  assert.ok(!entries[0].message.includes(eth.id('payment')));
  await go();
  const funding = page.locator('#radar-funding'), website = funding.locator('[name=website]');
  const dropLink = async (target,format,value)=>{
    const dataTransfer = await page.evaluateHandle(([type,text])=>{
      const data = new DataTransfer();
      data.setData(type,text);
      return data;
    },[format,value]);
    await page.dispatchEvent(target,'dragover',{dataTransfer});
    await page.dispatchEvent(target,'drop',{dataTransfer});
    await dataTransfer.dispose();
  };
  await page.locator('#radar-drop').click();
  await website.fill('https://www.filecoin.io');
  assert.equal(await funding.locator('[name=organization]').inputValue(),'Filecoin');
  await funding.getByText(/Already on Radar/).waitFor();
  assert.equal(await funding.evaluate(d=>d.scrollWidth<=d.clientWidth),true);
  await page.keyboard.press('Escape');
  const article = 'https://filecoin.io/blog/ProPGF-Batch-3-Call-for-Builders';
  await dropLink('#radar-drop','text/plain',article);
  assert.equal(await website.inputValue(),'https://filecoin.io/');
  assert.equal(await funding.locator('[name=evidence]').inputValue(),article);
  if (process.env.RADAR_FUNDING_PREVIEW) await page.screenshot({path:process.env.RADAR_FUNDING_PREVIEW});
  await page.keyboard.press('Escape');
  await dropLink('#radar-drop','text/plain','javascript:alert(1)');
  await funding.getByText(/public HTTPS/).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(entries[0].record.revision,3,'opening, dropping and cancelling must not publish');
  await page.setViewportSize({width:1360,height:844});
  await dropLink('#spiral-canvas','text/uri-list','# browser link\r\nhttps://music.example/\r\n');
  assert.equal(await website.inputValue(),'https://music.example/');
  await funding.locator('[name=organization]').fill('Music Fund');
  await funding.locator('[name=details]').fill('Instruments for schools.');
  await funding.locator('[name=evidence]').fill('https://music.example/round');
  await funding.getByRole('button',{name:'Sign & share funding lead'}).click();
  await panel.getByRole('heading',{name:'Music Fund',exact:true}).waitFor();
  await panel.getByText(/Monetary funding · unverified · community lead/).waitFor();
  await panel.getByText('Instruments for schools.').waitFor();
  assert.equal(await panel.getByRole('link',{name:/Evidence/}).getAttribute('href'),'https://music.example/round');
  assert.equal(entries[0].record.revision,4,'one signed publication for the source and its evidence');
  assert.equal(await select.locator('optgroup[label="Monetary funding"] option').filter({hasText:'Music Fund · unverified'}).count(),1);
  assert.deepEqual(errors,[]);
  console.log('Radar: access, simulated #79 purchase, relock, filters, mobile, reports, Giveth, private reminders and funding drop → signed blip passed.');
} catch (error) {
  const current=browser.contexts()[0]?.pages()[0];
  if (current) console.error('Radar state:',await current.locator('#radar-access').innerText({timeout:1000}));
  throw error;
} finally { await browser.close(); }
