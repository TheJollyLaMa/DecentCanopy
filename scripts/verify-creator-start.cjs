// Offline browser regression: real native DOM, signed-record validation and map panel;
// all requests are intercepted. No real wallet, relay, IPFS node or chain connection.
const { chromium } = require('playwright');
const { Wallet, getBytes, verifyMessage } = require('../relay/node_modules/ethers');
const Records = require('./creator-records');
const { join, resolve, extname, sep } = require('node:path');
const fs = require('node:fs/promises');
const assert = require('node:assert/strict');
const root = resolve(__dirname, '..'), home = 'http://localhost:8745';
const types = { '.mjs':'text/javascript', '.js':'text/javascript', '.html':'text/html', '.json':'application/json', '.css':'text/css' };
const user = Wallet.createRandom(), me = user.address.toLowerCase(), entries = [], signed = [];

async function main() {
  const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' });
  try {
    const page = await browser.newPage({ viewport:{ width:375, height:820 }, reducedMotion:'reduce' });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.exposeFunction('testSign', hex => user.signMessage(getBytes(hex)));
    await page.addInitScript(address => {
      localStorage.setItem('decentcanopy-tour-v1','done');
      window.ethereum = { request: async ({ method, params }) => {
        if (method === 'eth_chainId') return '0x2105';
        if (method === 'eth_accounts' || method === 'eth_requestAccounts') return [address];
        if (method === 'personal_sign') return window.testSign(params[0]);
        throw Error(`Unsupported test wallet method ${method}`);
      }, on() {}, removeListener() {} };
    }, me);
    await page.route('**/*', async route => {
      const u = new URL(route.request().url());
      if (u.protocol === 'blob:' || u.protocol === 'data:') return route.continue();
      if (u.pathname.endsWith('/data/decent-creators.json')) return route.fulfill({ json:{ version:1, updatedAt:new Date().toISOString(), creators:entries } });
      if (u.pathname.endsWith('/dist/ethers.umd.min.js')) return route.fulfill({ contentType:'text/javascript', path:join(root,'relay/node_modules/ethers/dist/ethers.umd.min.js') });
      if (u.origin === 'https://test-relay.invalid' && u.pathname === '/requests') {
        const envelope = JSON.parse(route.request().postData()), record = Records.verify(envelope, verifyMessage);
        Records.assertNext(record, entries[0]); assert.equal(record.wallet, me);
        const cid = 'bafy' + (signed.length ? 'b' : 'a').repeat(55);
        entries.splice(0, entries.length, { ...envelope, record, cid }); signed.push(record);
        return route.fulfill({ json:{ status:'published', cid } });
      }
      if (u.origin !== home) return route.abort();
      const path = resolve(root, '.' + (u.pathname === '/' ? '/index.html' : u.pathname));
      if (!path.startsWith(root + sep)) return route.abort();
      if (u.pathname === '/community-rewards.json') {
        const cfg = JSON.parse(await fs.readFile(path)); cfg.relay = { url:'https://test-relay.invalid' }; return route.fulfill({json:cfg});
      }
      return route.fulfill({ path, contentType:types[extname(path)] }).catch(() => route.abort());
    });
    await page.goto(home);
    await page.waitForFunction(() => window.CanopyProjectStart && window.GTPData);
    await page.evaluate(async address => {
      window.decentCanopyWallet = { address, chainId:8453 };
      const { mountInviterCard } = await import('./scripts/canopy-inviter-card.mjs?v=20261205-project-start');
      const a = '0x'+'22'.repeat(20), b = '0x'+'33'.repeat(20), c = { id:'ref', application:'decentcanopy',
        template:'supporter-referral', qualificationVersion:'canopy-supporter-referral-v1', fund:'dcanopy-referral',
        title:'Invite', status:'published', remainingAwards:1, asset:'eth', rewardUnits:'30000000000000',
        startsAt:new Date(Date.now()-3600000).toISOString(), endsAt:new Date(Date.now()+3600000).toISOString() };
      const state = { campaigns:[c], members:[a,b].map(wallet=>({campaignId:'ref',wallet,referrer:''})), claims:[] };
      window.testJoins = [];
      mountInviterCard({ invite:{campaignId:c.id, referrer:a}, campaigns:{state:()=>state, viewer:()=>address,
        withBusy:cb=>cb(), join:async (campaignId,referrer)=>{window.testJoins.push(referrer); state.members.push({campaignId,wallet:address,referrer});},
        openDialog(){}, creators:async()=>({creators:[]})} });
    }, me);
    const invite = page.locator('.cc-inviter');
    await invite.locator('[role=radio]').nth(1).click(); await invite.locator('[data-view=ask] [type=submit]').click();
    const name = invite.locator('[name=project]'); await name.fill('Porch Radio');
    await invite.getByRole('button',{name:'Start my project'}).click();
    assert.deepEqual(await page.evaluate(()=>window.testJoins), ['0x'+'33'.repeat(20)]);
    const card = page.locator('.creator-start[open]');
    assert.equal(await card.locator('.start-emblems button').count(), 13);
    assert.ok(await card.evaluate(e=>e.scrollWidth <= e.clientWidth+1));
    await card.locator('.start-pyramid').click(); await page.locator('.creator-start-film button').click();
    await card.locator('.start-emblems button').first().click(); await page.locator('.creator-start-offer[open] [data-offer=back]').click();
    await card.locator('textarea').fill('Neighborhood field recordings.');
    await card.locator('[data-file]').setInputFiles(join(root,'assets/creator-canopy/logos/rehearsal-mic.webp'));
    await card.locator('[data-thumb]:visible').waitFor();
    await card.getByRole('button',{name:'Preview my project'}).click();
    await card.locator('[data-continue]').click();
    await card.locator('[data-review-status]').filter({hasText:'Your draft is unchanged'}).waitFor();
    assert.equal(await page.locator('#creator-dialog[open]').count(),0);
    await card.locator('[data-omit]').check(); await card.locator('[data-continue]').click();
    await page.locator('#creator-name').fill('Porch Collective');
    assert.equal(await page.locator('#creator-bio').evaluate(el => el.validity.valueMissing),true);
    await page.locator('#creator-bio').fill('We make radio together on our porch.');
    assert.equal(await page.locator('#creator-public-consent').isChecked(),false);
    assert.equal(await page.locator('#creator-projects [data-field=name]').inputValue(),'Porch Radio');
    assert.equal(signed.length,0);
    async function publish() {
      await page.locator('#creator-public-consent').check(); await page.locator('#creator-publish').click();
      await page.locator('#creator-published-panel:visible').waitFor();
      await page.locator('#creator-published-panel').click();
      await page.locator('#details-panel.open .creator-project-card').first().waitFor();
    }
    await publish();
    assert.equal(signed[0].projects[0].image,'');
    await page.evaluate(address => {
      window.decentCanopyWallet = { address, chainId:8453 };
      dispatchEvent(new CustomEvent('decentcanopy:wallet-change'));
    }, me);
    const panel = page.locator('#details-panel.open');
    await panel.locator('[data-creator-add-project]').click();
    await card.locator('[name=project]').fill('Second porch');
    await card.getByRole('button',{name:'Start my project'}).click();
    await card.getByRole('button',{name:'Preview my project'}).click();
    await card.locator('[data-continue]').click();
    await publish();
    assert.equal(signed.length,2); assert.equal(signed[1].projects.length,2);
    assert.deepEqual(signed[1].projects[0],signed[0].projects[0]);
    const buttons = await panel.locator('[data-creator-studio]').evaluateAll(nodes=>nodes.map(n=>[n.tagName,n.dataset.creatorWallet,n.dataset.projectKey]));
    assert.deepEqual(buttons,signed[1].projects.map(p=>['BUTTON',me,p.key]));
    for (const p of signed[1].projects) {
      const row=panel.locator('.creator-project-card').filter({has:page.locator(`button[data-creator-studio][data-project-key="${p.key}"]`)});
      await row.locator('summary').click(); await row.locator('[data-creator-studio]').click();
      const mint=page.getByRole('dialog',{name:'Design your edition'}); await mint.waitFor();
      assert.equal(await mint.getByLabel('Edition name').inputValue(),`${p.name} Supporter`);
      await mint.getByRole('button',{name:'Close Supporter mint'}).click();
    }
    assert.equal(await panel.locator('[data-creator-series]').count(),2);
    assert.deepEqual(errors,[]);
    console.log('PASS: selected inviter → public profile → first and second project open the same native mint cards. Offline fixtures only.');
  } finally { await browser.close(); }
}
main().catch(error=>{ console.error(error); process.exitCode=1; });
