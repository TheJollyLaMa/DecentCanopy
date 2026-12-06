// Entirely intercepted, including the loopback site. No listening server or wallet.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { ethers as eth } from '../../relay/node_modules/ethers/lib.esm/index.js';
import model from '../../scripts/supporter-dnft-model.js';
import W from '../../scripts/ledger-weave.js';
import { NFT, MINTER } from '../../scripts/creator-history-index.mjs';
import { profiles, trades, edition } from '../fixtures/creator-trees.mjs';
const require = createRequire(import.meta.url), {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../../',import.meta.url), base = 'http://127.0.0.1:41877';
const f = await profiles({includeBundled:true}), {block,proofs,rows} = await trades(f);
const creator = w=>`decent-creator:${w}`, steward = W.BUSKING.split(':')[1];
const {collect,publicScope} = require('../../relay/ledger-threads');
const {rpc,pay,add} = require('../fixtures/base-threads.cjs').fixture();
pay(f.b,'dbusk-pinners',rpc.head-3,1);
add('ContributorApprovalUpdated',[f.b,eth.id('unknown handle'),true],rpc.head-3,2);
const feed = await collect({provider:rpc,watch:publicScope(f.index,eth.verifyMessage)});
const data = structuredClone(require('../../data/supporter-dnfts.json')), token = data.tokens.find(t=>t.tokenId==='79' && t.chainId===8453);
data.tokens = ['901','902','903'].map(tokenId=>{
  const t = {...token,tokenId,creator:MINTER,properties:{},projects:[],name:'Fixture edition',metadataUri:'ipfs://fixture',image:'',listings:[]};
  return {...t,id:model.tokenKey(t)};
});
Object.assign(data,model.indexTokens(data.tokens));
const iface = new eth.Interface(['function balanceOfBatch(address[],uint256[]) view returns(uint256[])']);
const reads = [], errors = [];
let unavailable = false, missingProfiles = false;
function jsonRpc(call) {
  const {id,method,params} = call;
  let result;
  if (method === 'eth_chainId') result='0x2105';
  if (method === 'eth_getBlockByNumber' && params[0] === 'latest') result={
    number:eth.toQuantity(block+2),hash:eth.id('balance block'),parentHash:eth.id('balance parent'),nonce:'0x0000000000000000',
    timestamp:eth.toQuantity(Math.floor(Date.now()/1000)),difficulty:'0x0',gasLimit:'0x1000000',gasUsed:'0x0',extraData:'0x',transactions:[]};
  if (method === 'eth_call' && params[0]?.to.toLowerCase() === NFT && params[0]?.data.startsWith(iface.getFunction('balanceOfBatch').selector)) {
    const [wallets,ids] = iface.decodeFunctionData('balanceOfBatch',params[0].data);
    assert.ok(ids.every(id=>[901n,902n,903n].includes(id)) && wallets.every(a=>a===wallets[0]));
    assert.equal(params[1],eth.toQuantity(block+2));
    reads.push(wallets[0].toLowerCase());
    result = iface.encodeFunctionResult('balanceOfBatch',[ids.map(()=>wallets[0].toLowerCase()===f.b ? 2n : 0n)]);
  }
  return result && !unavailable ? {jsonrpc:'2.0',id,result} : {jsonrpc:'2.0',id,error:{code:-32000,message:'Fixture: unavailable'}};
}
const mime = {js:'text/javascript',mjs:'text/javascript',css:'text/css',html:'text/html',json:'application/json',
  webp:'image/webp',gif:'image/gif',png:'image/png',svg:'image/svg+xml',mp4:'video/mp4'};
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({viewport:{width:1280,height:840},reducedMotion:'reduce',serviceWorkers:'block'});
  await ctx.addInitScript(()=>{
    localStorage.setItem('decentcanopy-tour-v1','done');
    const {stroke} = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.stroke = function(...args) {
      if (this.canvas.id==='spiral-canvas' && /^rgba?\(217,\s*198,\s*158[,)]/.test(this.strokeStyle)) window.treeStrokes=(window.treeStrokes||0)+1;
      return stroke.apply(this,args);
    };
  });
  await ctx.route('**/*',async route=>{
    const request=route.request(), url=new URL(request.url()), p=url.pathname;
    const js=body=>route.fulfill({body,contentType:'text/javascript'});
    if (url.hostname==='cdn.jsdelivr.net' && p.endsWith('/ethers.umd.min.js'))
      return js(await readFile(new URL('relay/node_modules/ethers/dist/ethers.umd.min.js',root)));
    if (model.CHAINS[8453].rpcs.includes(url.origin) && request.method()==='POST') {
      const call=request.postDataJSON();
      return route.fulfill({json:Array.isArray(call) ? call.map(jsonRpc) : jsonRpc(call)});
    }
    if (url.origin!==base) return route.abort();
    if (p==='/data/decent-creators.json') return route.fulfill(missingProfiles ? {status:503} : {json:f.index});
    if (p==='/data/supporter-dnfts.json') return route.fulfill({json:data});
    if (p==='/ledger/threads') return route.fulfill(unavailable ? {status:503} : {json:feed});
    // Stub discovery at its IO boundary, not the graph/projection or UI.
    if (p.endsWith('/supporter-connections.mjs') && !url.search) return js(`
      export * from './supporter-connections.mjs?real';
      import {supportGraph} from './supporter-connections.mjs?real';
      export async function loadSupportGraph(nodes,eth) {
        if (!(await fetch('/fixture-purchases')).ok) throw Error('Offline');
        return {...supportGraph(nodes,${JSON.stringify(proofs)},eth),through:${block+1}};
      }`);
    if (p==='/fixture-purchases') return route.fulfill({status:unavailable ? 503 : 200,body:''});
    if (p.endsWith('/creator-history-reader.mjs')) return js(`
      export const releaseHints=async w=>({hints:w==='${f.b}'?[{tx:'${proofs[0].tx}',block:${block}}]:[]});
      export const recentWindow=async()=>({from:0,hints:[]}),indexedHints=async()=>[];
      export const verifyPage=async()=>({rows:${JSON.stringify(rows)},unresolved:0,unavailable:[]});`);
    const file=p==='/'?'index.html':p.slice(1);
    if (request.method()!=='GET' || !/^(?:index\.html|community-rewards\.json|payroll-assets\.json|(?:scripts|styles|assets|data)\/[\w./-]+)$/.test(file)) return route.abort();
    try { return await route.fulfill({body:await readFile(new URL(file,root)),contentType:mime[file.split('.').at(-1)] || 'application/octet-stream'}); }
    catch { return route.fulfill({status:404}); }
  });
  const page=await ctx.newPage(); page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(9000);
  const open = id => page.goto(base+'/?'+new URLSearchParams({canopy:'creators',view:'1',focus:'1',details:'1',entity:id}),{waitUntil:'domcontentloaded'});
  const panel=page.locator('#details-panel.open'), tree=panel.locator('[data-creator-paths]');
  const show=async()=>{ await tree.locator('summary').press('Enter'); };
  const peer=w=>tree.locator(`[data-peer="${creator(w)}"]`);
  await open(creator(f.b)); await show();
  await peer(f.a).getByText(/Separate receipt evidence: gift/).waitFor();
  await peer(f.a).getByText(/Separate receipt evidence: purchase/).waitFor();
  assert.deepEqual(new Set(reads),new Set([f.b]),'opening one signer did not query other signer balances');
  assert.match(await peer(f.a).innerText(),/Only that side signed/);
  assert.match(await peer(f.a).innerText(),/Same Base contract/);
  assert.equal(await peer(f.a).getByText('Same repository',{exact:true}).count(),0);
  assert.equal(await peer(f.c).count(),0);
  assert.equal(await tree.locator(`[data-related-node="${edition('903')}"]`).count(),0);
  await peer(steward).getByText('Paid from IPFS pinning fund',{exact:true}).waitFor();
  assert.doesNotMatch(await tree.innerText(),/Router permission granted/);
  assert.match(await peer(steward).getByRole('link',{name:'Base receipt · log 1'}).getAttribute('href'),/basescan.org\/tx\/0x\w{64}#eventlog$/);
  const openAda = peer(f.a).getByRole('button',{name:'Open Ada’s tree'});
  await openAda.focus(); await page.evaluate(()=>CanopyLedgerThreads.refresh());
  assert.ok(await openAda.evaluate(b=>b===document.activeElement));
  await openAda.press('Enter'); await panel.getByRole('heading',{name:'Ada',exact:true}).waitFor();
  assert.ok(await panel.locator('h2').evaluate(h=>h===document.activeElement));
  await show(); await peer(f.b).getByText(/Separate receipt evidence: gift/).waitFor();
  await peer(steward).getByText('Same repository',{exact:true}).waitFor();
  await page.setViewportSize({width:360,height:780});
  assert.ok(await panel.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  const giftRow=peer(f.b).locator('li').filter({hasText:'Separate receipt evidence: gift'});
  await giftRow.locator(`[data-related-node="${edition('901')}"]`).press('Enter');
  await panel.getByRole('heading',{name:'Supporter #901',exact:true}).waitFor();
  await panel.getByRole('button',{name:'Held at last balance check by · Bea'}).press('Enter');
  await show(); await peer(f.a).getByText('Confirmed edition purchase',{exact:true}).waitFor();
  await page.waitForFunction(()=>window.treeStrokes>0);
  unavailable=true;
  await page.evaluate(async()=>{ await CanopyLedgerThreads.refresh(); document.getElementById('support-history-status').previousElementSibling.click(); });
  await tree.getByText(/Purchase history unknown or out of date/).waitFor();
  assert.doesNotMatch(await tree.innerText(),/Paid from IPFS pinning fund|Confirmed edition purchase/);
  await page.evaluate(()=>window.dispatchEvent(new Event('offline')));
  await tree.getByText(/Current signer holdings unknown/).waitFor();
  assert.doesNotMatch(await tree.innerText(),/Observed edition holding/);
  assert.match(await peer(f.a).innerText(),/Explicit project association/);
  await open(creator(f.c)); await show();
  await tree.getByText(/No paths in the available evidence/).waitFor();
  missingProfiles=true; await open(creator(f.b)); await page.waitForFunction(()=>!!window.CanopyWeave?.currentGraph);
  assert.ok(await page.evaluate(()=>!CanopyWeave.currentGraph().associations.some(e=>e.type==='creator-path')));
  assert.deepEqual(errors,[]);
  console.log('PASS: signed profiles, no-GitHub payee, both trees, repo/contract/project/edition hops, gift vs buy, keyboard focus, 360px, receipt outage, offline, missing profiles. All requests intercepted.');
} finally { await browser.close(); }
