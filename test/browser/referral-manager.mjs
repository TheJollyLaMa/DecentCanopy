// Real Canopy panels and signed commands, intercepted worker and offline Base fixture.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { AbiCoder, Interface, Wallet, ZeroAddress, getBytes, id, verifyMessage } from '../../relay/node_modules/ethers/lib.esm/index.js';
import { firstProjectAuthorization } from '../../scripts/first-project-campaigns.mjs';
import { sharedInviterAuthorization } from '../../scripts/canopy-campaigns.mjs';
import { CANOPY_GIFT, isSplitReferral, assertSplitTerms } from '../../scripts/canopy-referral-plan.mjs';
import { supporterReferralSplitTerms } from '../../scripts/vendor/busking/canopy-referral-split.mjs';
import { NFT_ESCROW, NFT_ESCROW_ABI } from '../../scripts/vendor/busking/nft-escrow.mjs';
import { ROUTER_FUND_ABI, SETTLEMENT_ROUTER } from '../../scripts/canopy-funds.mjs';
import { ENS_GIFT_PAYMENT, ENS_MAINNET, ENS_REGISTRAR_ABI } from '../../scripts/vendor/busking/ens-name-gift.mjs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../../', import.meta.url), home = 'http://127.0.0.1:41877', service = 'https://promos.fixture.test';
const owner = Wallet.createRandom(), a = owner.address.toLowerCase(), b = `0x${'22'.repeat(20)}`;
const now = Date.now(), date = offset => new Date(now + offset * 86400000).toISOString();
const old = { id: 'initial', title: 'Original offer', template: 'supporter-referral', application: 'decentcanopy',
  qualificationVersion: 'canopy-supporter-referral-v1', asset: 'eth', fund: 'dcanopy-referral', rewardUnits: '30000000000000',
  budgetUnits: '30000000000000', paidUnits: '0', version: 1, status: 'published', maxAwards: 1, remainingAwards: 1,
  terms: 'Original terms for the referrer.', startsAt: date(-1), endsAt: date(2), claimDeadline: date(9) };
const legacy = structuredClone(old), features = { campaignManagement: 'campaign-management-v1', supporterReferral: old.qualificationVersion };
const offers = [old], members = [], inviters = [], commands = [], calls = [], errors = [];
const escrow = new Interface(NFT_ESCROW_ABI);
let locked = 0n, accepted = false;
const idForPinners = id('dcanopy-pinners'), pinnerLot = id('decentbusking:campaign:pins'), pinSteps = [], hash = id('offline pin deposit');
const receipt = { from: a, to: CANOPY_GIFT.contract, blockHash: id('block'), blockNumber: '0x63', transactionIndex: '0x0', transactionHash: hash };
const fundHash = id('offline cash top-up'), pinBudget = 90000000000000n;
let pinTransfer, topUp, pinBalance = 0n, pinHeld = 0n, pinDeadline = 0n;
function escrowCall(call) {
  const { name, args } = escrow.parseTransaction(call);
  if (args[0] === pinnerLot) {
    if (name === 'held') assert.equal(args[2], 73n);
    return escrow.encodeFunctionResult(name, name === 'held' ? [pinHeld] : [pinHeld ? a : ZeroAddress, pinDeadline]);
  }
  if (name !== 'tokenKind') assert.equal(args[0], id('decentbusking:campaign:successor'));
  if (name === 'held') assert.deepEqual([args[1].toLowerCase(), args[2]], [CANOPY_GIFT.contract, 79n]);
  return escrow.encodeFunctionResult(name, { held: [locked], escrows: [a, Math.floor(Date.parse(date(20)) / 1000)], tokenKind: [accepted ? 1 : 0] }[name]);
}
let revision = 1, balance = 0n, actual = 0n, stock = 1n, holdSignature;
const snapshot = signed => ({ routerAddress: SETTLEMENT_ROUTER, viewerWallet: signed ? a : null, features, revision,
  campaigns: offers.filter(c => signed || c.status !== 'draft'), members, claims: [], inviters });
const registrar = new Interface(ENS_REGISTRAR_ABI), ensReads = [];
const ethUsd = new Interface(['function latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)']);
const router = new Interface(ROUTER_FUND_ABI), nft = new Interface(['function supportsInterface(bytes4) view returns(bool)',
  'function balanceOf(address,uint256) view returns(uint256)', 'function safeTransferFrom(address,address,uint256,uint256,bytes)']);
const site = await readFile(new URL('index.html', root), 'utf8');
function panel(tag, key) {
  const start = site.indexOf(`<${tag} id="${key}"`), end = site.indexOf(`</${tag}>`, start);
  assert.ok(start >= 0 && end > start);
  return site.slice(start, end + tag.length + 3);
}
const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/styles/canopy-campaigns.css">
  <script src="/fixture-ethers.js"></script><script src="/scripts/decent-head.js"></script></head><body>${panel('section','canopy-campaign-admin')}
  <details id="canopy-campaign-payroll" open><summary>Payroll</summary>${panel('section','canopy-pinner-payroll')}</details>
  ${panel('dialog','canopy-campaign-dialog')}${panel('dialog','canopy-fund-us-dialog')}
  <script type="module" src="/scripts/canopy-fund-us.mjs"></script><script type="module" src="/scripts/canopy-campaigns.mjs"></script></body></html>`;
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  ctx.on('page', page => page.on('pageerror', err => errors.push(err.message)));
  await ctx.exposeFunction('walletFixture', async ({method, params = []}) => {
    calls.push(method);
    if (method === 'eth_accounts' || method === 'eth_requestAccounts') return [a];
    if (method === 'eth_chainId') return '0x2105';
    if (method === 'eth_blockNumber') return '0x64';
    if (method === 'eth_getCode' && params[0] === SETTLEMENT_ROUTER.toLowerCase()) return '0x1234';
    if (method === 'eth_estimateGas') return '0x18000';
    if (method === 'eth_sendTransaction') {
      if (params[0].to.toLowerCase() === SETTLEMENT_ROUTER.toLowerCase()) {
        const { name, args } = router.parseTransaction(params[0]);
        assert.deepEqual([name, args[0], BigInt(params[0].value)], ['fundNative', idForPinners, pinBudget]);
        topUp = params[0]; return fundHash;
      }
      const [tx] = params, { name, args } = nft.parseTransaction(tx);
      assert.equal(name, 'safeTransferFrom');
      assert.equal(tx.to.toLowerCase(), CANOPY_GIFT.contract);
      assert.deepEqual([args[0].toLowerCase(), args[1], args[2], args[3]], [a, NFT_ESCROW.address, 73n, 3n]);
      const [lot, deadline] = AbiCoder.defaultAbiCoder().decode(['bytes32','uint64'], args[4]);
      assert.equal(lot, pinnerLot);
      assert.equal(Number(deadline), Math.ceil(Date.parse(offers.at(-1).claimDeadline) / 1000));
      pinTransfer = tx; pinDeadline = deadline; pinSteps.push('deposit'); return hash;
    }
    if (method === 'eth_getTransactionByHash') {
      const tx = params[0] === fundHash ? topUp : pinTransfer;
      return { ...receipt, to: tx.to, hash: params[0], input: tx.data, nonce: '0x1',
        gas: '0x18000', gasPrice: '0x1', value: tx.value || '0x0', chainId: '0x2105', v: '0x1b', r: '0x1', s: '0x2' };
    }
    if (method === 'eth_getTransactionReceipt') {
      const base = { ...receipt, status: '0x1', gasUsed: '0x10000', cumulativeGasUsed: '0x10000', effectiveGasPrice: '0x1', logs: [] };
      if (params[0] === fundHash) {
        pinBalance = pinBudget; pinSteps.push('fund');
        const funded = { ...base, to: SETTLEMENT_ROUTER, transactionHash: fundHash };
        return { ...funded, logs: [{ ...funded, address: SETTLEMENT_ROUTER, logIndex:'0x0',
          ...router.encodeEventLog('FundFunded', [idForPinners, ZeroAddress, a, pinBudget]) }] };
      }
      assert.equal(params[0], hash);
      pinHeld = 3n; pinSteps.push('confirmed');
      return base;
    }
    if (method === 'eth_getBalance') {
      if (params[0] === a) return '0x100000000000000';
      assert.deepEqual(params, [SETTLEMENT_ROUTER.toLowerCase(), '0x64']);
      return `0x${actual.toString(16)}`;
    }
    if (method === 'personal_sign') {
      if (holdSignature) await holdSignature;
      assert.equal(params[1].toLowerCase(), a);
      assert.match(Buffer.from(getBytes(params[0])).toString(), /^Decent(?:Canopy|Busking) Promotions authorization v1\n/);
      return owner.signMessage(getBytes(params[0]));
    }
    if (method === 'eth_call') {
      const [call, block] = params;
      if (call.to.toLowerCase() === NFT_ESCROW.address.toLowerCase()) return escrowCall(call);
      if (block === 'latest' && call.to.toLowerCase() === CANOPY_GIFT.contract) {
        const { name, args } = nft.parseTransaction(call);
        if (name === 'balanceOf' && args[1] === 73n) return nft.encodeFunctionResult(name, [4n - pinHeld]);
        if (name === 'safeTransferFrom') return '0x';
      }
      const isRouter = call.to.toLowerCase() === SETTLEMENT_ROUTER.toLowerCase(), iface = isRouter ? router : nft;
      if (!isRouter) assert.equal(call.to.toLowerCase(), CANOPY_GIFT.contract);
      const { name, args } = iface.parseTransaction(call);
      if (isRouter && block === 'latest') {
        if (name === 'paused') return router.encodeFunctionResult(name, [false]);
        if (name === 'approvedAssets') return router.encodeFunctionResult(name, [args[0] === ZeroAddress]);
        assert.equal(args[0], idForPinners);
        return router.encodeFunctionResult(name, name === 'funds' ? ['',true,true] : []);
      }
      assert.equal(block, '0x64');
      if (name === 'funds' || name === 'fundBalances') assert.equal(args[0], id('dcanopy-referral'));
      if (name === 'balanceOf') assert.deepEqual([args[0].toLowerCase(), args[1]], [a, 79n]);
      const result = { funds: ['',true,true], paused: [false], approvedAssets: [true], supportsInterface: [true],
        fundBalances: [balance], balanceOf: [stock] }[name];
      assert.ok(result, `Unexpected contract read: ${name}`);
      return iface.encodeFunctionResult(name,result);
    }
    throw new Error(`No wallet transactions or uncontrolled RPC: ${method}`);
  });
  await ctx.addInitScript(a => {
    // MetaMask may re-announce the same account while waking for a signature.
    const listeners = {};
    window.ethereum = { request: async arg => { const r = await window.walletFixture(arg);
      if (arg.method === 'personal_sign' && window.reannounce) for (const fn of listeners.accountsChanged || []) fn([a]);
      return r; }, on: (e, fn) => (listeners[e] ||= []).push(fn), removeListener() {} };
    window.walletEvents = [];
    addEventListener('decentcanopy:wallet-change', e => window.walletEvents.push(e.detail?.address || null));
    window.decentCanopyWallet = { address: a, chainId: 8453 };
  }, a);
  await ctx.route('**/*', async route => {
    const u = new URL(route.request().url()), path = u.pathname.slice(1);
    const json = v => route.fulfill({ json: v });
    if (u.origin === 'https://ethereum-rpc.publicnode.com') {
      // Mainnet reads only: ENS lookups, the ENS registrar's availability and one-year USDC price, and Chainlink ETH/USD.
      // 8 USDC at $4,000 per ETH is 0.002 ETH.
      const body = route.request().postDataJSON(), out = [].concat(body).map(({ id, method, params }) => {
        assert.equal(method, 'eth_call');
        const to = params[0].to.toLowerCase();
        if (to === ENS_GIFT_PAYMENT.ethUsdFeed) return { jsonrpc:'2.0', id, result: ethUsd.encodeFunctionResult('latestRoundData', [1n, 4000n * 10n ** 8n, 0n, 0n, 1n]) };
        if (to !== ENS_MAINNET.registrar) return { jsonrpc:'2.0', id, result:'0x' };
        const { name, args } = registrar.parseTransaction(params[0]); ensReads.push([name, args[0]]);
        if (name === 'getRegisterPrice') assert.equal(args[2].toLowerCase(), ENS_GIFT_PAYMENT.usdc);
        return { jsonrpc:'2.0', id, result: registrar.encodeFunctionResult(name, name === 'isAvailable' ? [args[0] !== 'takenname'] : [8000000n, 0n]) };
      });
      return json(Array.isArray(body) ? out : out[0]);
    }
    if (u.origin === 'https://mainnet.base.org' || u.origin === 'https://base-rpc.publicnode.com' || u.origin === 'https://base.gateway.tenderly.co') {
      const { id, method, params } = route.request().postDataJSON();
      // The connected account's sale inbox probes public Base RPCs separately from campaign funds.
      if (method === 'eth_chainId') return route.abort();
      assert.equal(method, 'eth_call');
      if (params[0].to.toLowerCase() === NFT_ESCROW.address.toLowerCase()) return json({ id, jsonrpc:'2.0', result:escrowCall(params[0]) });
      const { name, args } = router.parseTransaction(params[0]);
      return json({ id, jsonrpc: '2.0', result: router.encodeFunctionResult(name, name === 'funds' ? ['',true,true] :
        [args[0] === idForPinners ? pinBalance : 0n]) });
    }
    if (u.origin === service && path === 'api/promotions') {
      if (route.request().method() === 'GET') return json(snapshot(false));
      const body = route.request().postDataJSON(), cmd = body.command;
      if (cmd.action === 'correct-inviter') {
        // Shared inviter records only take the app-neutral form, without a Canopy campaign.
        assert.equal(body.application, undefined); assert.equal(body.origin, home); assert.equal(cmd.revision, revision);
        assert.equal(verifyMessage(sharedInviterAuthorization(body), body.signature).toLowerCase(), a);
        assert.deepEqual(Object.keys(cmd).sort(), ['action','reason','referrer','revision','wallet']);
        const record = inviters.find(i => i.wallet === cmd.wallet);
        record.history.push({ at: date(0), reviewer: a, from: record.referrer, to: cmd.referrer, reason: cmd.reason });
        record.referrer = cmd.referrer; commands.push(cmd.action); revision++;
        return json(snapshot(true));
      }
      assert.equal(body.application, 'decentcanopy'); assert.equal(body.origin, home);
      assert.equal(verifyMessage(firstProjectAuthorization(body), body.signature).toLowerCase(), a);
      commands.push(cmd.action);
      if (cmd.action !== 'view') {
        assert.equal(cmd.revision, revision);
        if (cmd.action === 'save' && cmd.campaign.template === 'pinner') {
          assert.equal(cmd.campaign.supporterRewards[0].tokenId, '73');
          pinSteps.push('save');
          offers.push({ ...cmd.campaign, id:'pins', status:'draft', paidUnits:'0', version:1 });
        } else if (cmd.action === 'status' && cmd.campaignId === 'pins') {
          assert.equal(pinHeld, 3n);
          if (!pinSteps.includes('conflict')) {
            pinSteps.push('conflict');
            return route.fulfill({ status:409, json:{ error:'Refresh the campaign' } });
          }
          pinSteps.push('publish'); offers.at(-1).status = 'published';
        } else if (cmd.action === 'save') {
          assert.equal(cmd.campaignId, undefined); assertSplitTerms(cmd.campaign);
          offers.push({ ...cmd.campaign, id: 'successor', status: 'draft', paidUnits:'0', version: 1 });
        } else if (cmd.action === 'status') {
          assert.equal(locked, 2n);
          assert.equal(cmd.campaignId, 'successor'); assert.equal(cmd.status, 'published');
          offers[1].status = 'published';
        } else if (cmd.action === 'expand-canopy-referral') {
          assert.equal(locked, 3n);
          assert.deepEqual(Object.keys(cmd).sort(), ['action','addSlots','campaignId','claimDeadline','endsAt','revision']);
          assert.equal(cmd.campaignId, 'successor'); assert.equal(cmd.addSlots, 1);
          const next = offers[1], cap = next.maxAwards + cmd.addSlots;
          Object.assign(next, { maxAwards: cap, remainingAwards: cap, endsAt: cmd.endsAt, claimDeadline: cmd.claimDeadline,
            budgetUnits: String(BigInt(next.rewardUnits) * BigInt(cap)), creatorBudgetUnits: String(BigInt(next.creatorRewardUnits) * BigInt(cap)) });
          next.terms = supporterReferralSplitTerms(next);
        } else if (cmd.action === 'rename-campaign') {
          assert.deepEqual([cmd.campaignId, cmd.title], ['successor', 'Seed Referral Campaign']);
          offers[1].title = cmd.title;
        } else if (cmd.action === 'choose-ens-name') {
          assert.deepEqual([cmd.campaignId, cmd.giftId, cmd.label], ['successor', 'ens-name', 'withinthevacuum']);
          offers[1].ensGiftAwards = [{ id:'ens-name', wallet:a, source:'basket', createdAt:date(0),
            ensName:{ ...offers[1].ensNameGift, status:'chosen', label:cmd.label, name:`${cmd.label}.eth`, history:[] } }];
        } else if (cmd.action === 'reject-ens-name') {
          assert.deepEqual([cmd.campaignId, cmd.giftId, cmd.wallet, cmd.reason], ['successor', 'ens-name', a, 'Pick one closer to your artist name']);
          const ens = offers[1].ensGiftAwards[0].ensName; delete ens.label; delete ens.name;
          Object.assign(ens, { status:'owed', history:[{ action:'rejected', reason:cmd.reason }] });
        } else if (cmd.action === 'decline-ens-name') {
          assert.deepEqual(Object.keys(cmd).sort(), ['action','campaignId','giftId','revision']);
          offers[1].ensGiftAwards[0].ensName.status = 'declined';
        } else if (cmd.action === 'grant-ens-name') {
          assert.deepEqual(Object.keys(cmd).sort(), ['action','campaignId','capUnits','revision','wallet']);
          assert.deepEqual([cmd.campaignId, cmd.wallet, cmd.capUnits], ['successor', b, '10000000000000000']);
          offers[1].ensGiftAwards.push({ id:'ens-name', wallet:b, source:'grant', createdAt:date(0), grantedBy:a,
            ensName:{ capAsset:'eth', capUnits:cmd.capUnits, minLength:5, status:'owed', history:[] } });
        } else if (cmd.action === 'join') {
          assert.equal(cmd.campaignId,'initial'); assert.equal(cmd.termsVersion,old.version);
          assert.equal(cmd.acceptTerms,true);
        } else throw Error(`Unexpected signed action: ${cmd.action}`);
        revision++;
      }
      return json(snapshot(true));
    }
    if (u.origin === 'https://raw.githubusercontent.com') return route.fulfill({ status: 404, body: '' }); // Header IPFS manifests.
    if (u.origin !== home) { errors.push(`Unexpected network: ${u.origin}`); return route.abort(); }
    if (!path) return route.fulfill({ contentType:'text/html', body:html });
    if (path === 'community-rewards.json') return json({ firstProject: { serviceUrl: service } });
    if (path === 'data/decent-creators.json') return json({creators:[{record:{wallet:a,name:'Returning creator',projects:[
      {key:'first',name:'Original project'},{key:'second',name:'Later project'}]}}]});
    if (path === 'payroll-assets.json') return json({ routerAddress: SETTLEMENT_ROUTER, chainId:8453, rpcUrl:'https://base-rpc.publicnode.com' });
    if (path === 'contributor-accounts.json') return json({ contributors:[{ role:'owner', walletAddress:a }] });
    if (path === 'fixture-ethers.js') return route.fulfill({ contentType:'text/javascript', body: await readFile(new URL('relay/node_modules/ethers/dist/ethers.umd.min.js',root)) });
    if (/^scripts\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.m?js$/.test(path) || path === 'styles/canopy-campaigns.css')
      return route.fulfill({contentType:path.endsWith('.css') ? 'text/css' : 'text/javascript', body:await readFile(new URL(path,root))});
    return route.fulfill({status:404,body:''});
  });
  const page = await ctx.newPage(); page.on('dialog', d => d.accept());
  await page.goto(home);
  const button = name => page.getByRole('button', { name, exact:true }), manager = page.getByRole('dialog', { name:'Manage Canopy creator referral' });
  const fill = async () => {
    await page.getByLabel('Referrer · ETH per referral').fill('0.00012');
    await page.getByLabel('New creator · ETH per referral').fill('0.00031');
    await page.getByLabel('Referral slots').fill('2');
    await page.getByLabel('Allowed referrer wallets (optional)').fill(`${a}, ${b}`);
    await manager.getByText(/= 0\.00086 ETH and up to 2 × #79/).waitFor();
  };
  await button('⚙ Manage').click();
  await manager.getByText('no direct award', {exact:true}).waitFor();
  await button('New offer · change prizes').click();
  await fill();
  assert.ok(await button('Sign · save draft').isDisabled());
  assert.ok(await button('⚸ Top up fund').isDisabled());
  assert.ok(!calls.includes('personal_sign'));
  await button('Close referral manager').click();
  features.supporterReferralSplit = 'canopy-supporter-referral-v2';
  Object.assign(features, { nftEscrow: NFT_ESCROW.version, nftEscrowAddress: NFT_ESCROW.address, canopyGiftEscrow: 'before-publish-v1' });
  await page.reload();
  await button('⚙ Manage').waitFor();
  // The signed-calendar portal passes the selected campaign ID, not the newest offer.
  await page.evaluate(() => dispatchEvent(new CustomEvent('decentcanopy:canopy-campaign-edit',
    {detail:{campaignId:'initial',template:'supporter-referral'}})));
  await button('New offer · change prizes').click();
  await fill();
  assert.ok(await button('Sign · publish').isDisabled());
  await button('Sign · save draft').click();
  await manager.getByText('Draft saved. Nothing is live or paid.').waitFor();
  await button('Check coverage').click();
  await manager.getByText(/Short 0\.00089 ETH and 1 × #79/).waitFor();
  await button('Sign · publish').click();
  await manager.getByText(/Still short 0\.00089 ETH/).waitFor();
  assert.ok(!commands.includes('status'));
  const funds = page.getByRole('dialog', { name: /Fund Us/ });
  await page.evaluate(() => dispatchEvent(new CustomEvent('decentcanopy:fund-us-open', { detail:{slug:'dcanopy-pinners',assetId:'usdc'} })));
  await funds.getByRole('button', { name: /USDC/, pressed:true }).waitFor();
  await button('Close Fund Us').click();
  await button('⚸ Top up fund').click();
  await funds.getByRole('radio', {name:/Referrals fund/,checked:true}).waitFor();
  await funds.getByRole('button', {name:/ETH/,pressed:true}).waitFor();
  await button('Close Fund Us').click();
  balance = 890000000000000n; stock = 2n; // Fixture allocation and wallet stock only.
  await button('Sign · publish').click();
  await manager.getByText(/Still short 0\.00089 ETH \/ 0 × #79/).waitFor(); // Named accounting alone cannot fund the offer.
  assert.ok(!commands.includes('status'));
  actual = balance;
  await button('Sign · publish').click();
  await manager.getByText(/not accepted by the Base NFT escrow/).waitFor();
  assert.ok(!commands.includes('status'));
  accepted = true; locked = 2n; stock = 0n;
  await button('Sign · publish').click();
  await manager.getByText(/Published\. Share this offer/).waitFor();
  await page.locator('[data-cc-campaign="successor"] [data-cc-gift-lot]').filter({hasText:'2/2 locked'}).waitFor({ state: 'attached' });
  assert.deepEqual(offers[0], legacy);
  assert.ok(isSplitReferral(offers[1])); assert.deepEqual(offers[1].curatedReferrers, [a,b]);
  assert.equal(offers[1].status, 'published');
  assert.equal(await button('Review expansion').count(), 0);
  features.canopyReferralExpansion = 'canopy-referral-expansion-v1';
  await button('Close referral manager').click();
  await page.reload();
  await button('⚙ Manage').first().waitFor();
  await page.evaluate(() => dispatchEvent(new CustomEvent('decentcanopy:canopy-campaign-edit',
    {detail:{campaignId:'successor',template:'supporter-referral'}})));
  await page.getByLabel('Additional slots').fill('1');
  balance = actual = 1320000000000000n; locked = 3n;
  await button('Review expansion').click();
  await manager.getByText(/Expansion saved/).waitFor();
  await manager.getByText('3 of 3 remaining').waitFor();
  assertSplitTerms(offers[1]);
  assert.deepEqual([offers[1].rewardUnits, offers[1].creatorRewardUnits], ['120000000000000','310000000000000']);
  assert.deepEqual(offers[0], legacy);
  assert.ok(await manager.evaluate(d => d.scrollWidth <= d.clientWidth && d.getBoundingClientRect().width <= innerWidth));
  await page.evaluate(() => { window.reannounce = true; window.walletEvents.length = 0; });
  const newcomer = `0x${'33'.repeat(20)}`, stale = `0x${'44'.repeat(20)}`;
  inviters.push({ wallet: newcomer, referrer: stale, at: date(-5), source: 'profile', history: [] });
  await page.getByLabel('Campaign name').fill('Seed Referral Campaign');
  await button('Save name').click();
  await manager.getByText('Name saved; accepted rewards are unchanged.').waitFor();
  assert.equal(offers[1].title, 'Seed Referral Campaign');
  assert.deepEqual(await page.evaluate(() => window.walletEvents), []); // The same account re-announced does not clear the wallet.
  // A newcomer saved under someone off the list: the steward moves the inviter and the join is rechecked.
  offers[1].startsAt = date(-1);
  await page.getByLabel('🧭 Newcomer wallet').fill(newcomer);
  await manager.getByText('Saved inviter: 0x4444…4444').waitFor();
  assert.equal(await page.getByLabel('Joins through').inputValue(), a);
  await page.getByLabel('Joins through').selectOption(b);
  await button('🧭 Sign inviter move').click();
  await manager.getByText('✅ 0x3333…3333 can now pick 0x2222…2222 on the referral link.').waitFor();
  await manager.getByText('Saved inviter: 0x2222…2222').waitFor();
  assert.deepEqual([inviters[0].referrer, inviters[0].history.map(h => [h.from, h.to])], [b, [[stale, b]]]);
  await button('Payouts').click();
  await page.getByText('No claims recorded for this offer.').first().waitFor();
  await page.evaluate(()=>dispatchEvent(new CustomEvent('decentcanopy:canopy-campaign-open',{detail:{campaignId:'initial'}})));
  const dialog=page.locator('#canopy-campaign-dialog'), initial=dialog.locator('[data-cc-campaign="initial"]');
  assert.equal(await initial.locator('[data-cc-terms]').count(),0);
  const termsTip=initial.getByRole('button',{name:'How Original offer works and its terms'});
  await termsTip.click();
  assert.match(await termsTip.locator('[role="tooltip"]').innerText(),/Original terms/);
  await dialog.getByRole('button',{name:'Refresh campaigns'}).click();
  await page.waitForFunction(()=>!document.querySelector('#canopy-campaign-dialog header').inert);
  assert.equal(await initial.locator('[data-cc-terms]').count(),0);
  old.version++;old.terms+=' Revised.';
  const signaturesBeforeJoin=calls.filter(method=>method==='personal_sign').length;
  await initial.locator('[data-cc-join]').click();
  await dialog.getByRole('status').filter({hasText:'The offer changed; review the terms before joining.'}).waitFor();
  assert.equal(calls.filter(method=>method==='personal_sign').length,signaturesBeforeJoin);
  assert.equal(commands.filter(cmd=>cmd==='join').length,0);
  await termsTip.click();
  assert.match(await termsTip.locator('[role="tooltip"]').innerText(),/Revised\./);
  let release;holdSignature=new Promise(resolve=>{release=resolve;});
  await initial.locator('[data-cc-join]').click();
  await dialog.getByRole('status').filter({hasText:'Waiting for your wallet'}).waitFor();
  assert.ok(!commands.includes('join'));release();
  await dialog.getByRole('status').filter({hasText:'Joined'}).waitFor();
  assert.equal(commands.filter(cmd=>cmd==='join').length,1);
  members.push({campaignId:'successor',wallet:a,referrer:b,joinedAt:date(-1)});
  await dialog.getByRole('button',{name:'Refresh campaigns'}).click();
  const resumed=dialog.locator('[data-cc-campaign="successor"]');
  await resumed.getByText('Joined through your referrer').waitFor();
  assert.equal(await resumed.locator('[data-cc-join]').count(),0);
  assert.deepEqual(await resumed.locator('[data-creator-studio]').evaluateAll(nodes=>nodes.map(n=>n.dataset.projectKey)),['first']);
  assert.match(await resumed.innerText(),/Mint before .+ E[DS]T · Claim by .+ E[DS]T/);
  // Optional .eth name gift: the #79 recipient checks, picks or declines; the steward sends a pick back or grants one.
  features.canopyEnsGift = 'canopy-ens-gift-v1';
  offers[1].ensNameGift = { capAsset:'eth', capUnits:'10000000000000000', minLength:5 };
  offers[1].supporterToken = { eligibleWallets:[a], deliveries:[] }; offers[1].terms = supporterReferralSplitTerms(offers[1]);
  assert.match(offers[1].terms, /ENS name gift: /);
  await dialog.getByRole('button',{name:'Refresh campaigns'}).click();
  const gift = resumed.locator('[data-cc-ens]'), nameInput = gift.getByPlaceholder('yourname'), quote = gift.locator('[data-cc-ens-quote]');
  const check = async (text, expected) => { await nameInput.fill(text); await gift.getByRole('button',{name:'Check the name and price'}).click(); await quote.filter({hasText:expected}).waitFor(); };
  await gift.getByText('A .eth name, on us').waitFor();
  await check('abcd', /at least 5/);
  await check('TakenName', /takenname\.eth is taken/);
  await check('WithinTheVacuum.eth', '✓ withinthevacuum.eth is free · 0.002 ETH a year · covered');
  assert.deepEqual(ensReads.filter(([n]) => n === 'isAvailable').map(([, l]) => l), ['takenname', 'withinthevacuum']);
  await gift.getByRole('button',{name:'✍️ Choose'}).click();
  await gift.getByText('Steward review').waitFor();
  await page.keyboard.press('Escape');
  const ensRow = page.locator(`[data-cc-ens-admin="successor|${a}|ens-name"]`);
  await ensRow.getByRole('button',{name:'🪪 Approve · register'}).waitFor();
  await page.evaluate(() => { window.prompt = () => 'Pick one closer to your artist name'; });
  await ensRow.getByRole('button',{name:'↻ Ask for another'}).click();
  await ensRow.getByText('Waiting for their pick').waitFor();
  await page.evaluate(()=>dispatchEvent(new CustomEvent('decentcanopy:canopy-campaign-open',{detail:{campaignId:'successor'}})));
  await gift.getByText('Pick another name · Pick one closer to your artist name').waitFor();
  await gift.getByRole('button',{name:'🙅 No thanks'}).click();
  await gift.getByText('Declined · no name will be registered').waitFor();
  assert.equal(await gift.getByRole('button',{name:'✍️ Choose'}).count(), 0);
  await page.keyboard.press('Escape');
  await page.evaluate(() => dispatchEvent(new CustomEvent('decentcanopy:canopy-campaign-edit',
    {detail:{campaignId:'successor',template:'supporter-referral'}})));
  await manager.getByText('🙅 Declined').waitFor();
  await manager.getByLabel('🪪 Gift a .eth name to').selectOption(b);
  await manager.getByRole('button',{name:'✍️ Sign .eth gift'}).click();
  await manager.getByText('🪪 Gift offered · they pick a name in Campaigns.').waitFor();
  assert.equal(await manager.getByLabel('🪪 Gift a .eth name to').count(), 0, 'every participant now has a gift');
  await ensRow.locator('xpath=..').locator(`[data-cc-ens-admin="successor|${b}|ens-name"]`).waitFor({ state:'attached' });
  await button('New offer · change prizes').click();
  await fill();
  const ensOpt = manager.getByRole('checkbox',{name:/Also offer each #79 recipient a \.eth name/});
  assert.ok(await manager.getByLabel('Max per .eth name (ETH, on Ethereum)').isHidden());
  await ensOpt.check();
  await manager.getByText(/up to 2 × 🪪 \.eth \(≤ 0\.01 ETH each on Ethereum \+ gas/).waitFor();
  assert.ok(await manager.evaluate(d => d.scrollWidth <= d.clientWidth));
  await button('Close referral manager').click();
  assert.ok(!calls.some(m => m === 'eth_sendTransaction' || m === 'eth_signTransaction'));
  features.canopyPinnerCampaign = 'pinner-eth-v2';
  await page.reload();
  await button('⚙ Manage').first().waitFor();
  await page.evaluate(startsAt => dispatchEvent(new CustomEvent('decentcanopy:canopy-campaign-edit',
    { detail: { template: 'pinner', startsAt } })), date(2));
  const editor = page.getByRole('dialog', { name:'Canopy Pinner Campaign' });
  await button('Pinning requirements').click();
  await editor.getByLabel('Award cap').fill('3');
  await button('The gift').click();
  await editor.getByText('＋ Other ERC-1155').click();
  await editor.getByLabel('ERC-1155 contract').fill(CANOPY_GIFT.contract);
  await editor.getByLabel('Token ID').fill('73');
  await button('Use this ERC-1155 token').click();
  await editor.getByRole('button', { name:/Fund .* & Activate/ }).click();
  await editor.getByRole('status').filter({ hasText:'Gifts stay locked' }).waitFor({ timeout: 8000 })
    .catch(async err => { throw Error(`${await editor.getByRole('status').innerText()} / ${pinSteps} / ${calls.slice(-10)} / ${errors} / ${err.message}`); });
  assert.equal(offers.at(-1).status, 'draft');
  await button('▶ Sign & Activate').click();
  await editor.waitFor({ state:'hidden' });
  assert.deepEqual(pinSteps, ['save', 'fund', 'deposit', 'confirmed', 'conflict', 'publish']);
  await page.locator('[data-cc-campaign="pins"] [data-cc-gift-lot]').filter({hasText:'3/3 locked'}).waitFor({state:'attached'});
  assert.deepEqual(errors, []);
  console.log('Passed: referral management, coverage, expansion, inviter, consent, ENS and DCal pinner save → lock 3 → publication retry without redeposit at 360px. Offline fixtures only.');
} finally { await browser.close(); }
