// Canopy pinner and Supporter referral campaign editor: one compact popout opened from DCal or the steward panel.
// Rows, gift picker and the progressive "Fund & Activate" button are adapted from TheJollyLaMa/DecentBusking
// js/pinner-campaign-editor.mjs at commit 0963fb7 (Apache-2.0; see scripts/vendor/busking/NOTICE).
import { CANOPY_CAMPAIGN_KINDS, CAMPAIGN_ASSETS, DEFAULT_REWARD_UNITS, GIFT_ORDER, campaignEditorValues, canopyCampaignPayload,
  campaignGifts, campaignBudget, fundAvailability, workerReady, campaignNextStep, campaignMoney } from './canopy-campaign-rules.mjs';
import { PINNER_DEFAULT_DAY_SHARE, parseAssetAmount, pinnerCampaignFullDays, pinnerCampaignWindow,
  pinnerDefaultQualifyingDays } from './vendor/busking/campaign-rules.mjs';
import { BASE_RPC, ROUTER_FUND_ABI, SETTLEMENT_ROUTER, contributeToFund, readCanopyFunds } from './canopy-funds.mjs';
import { depositEscrowLot, nftEscrowReady, readEscrowLot } from './vendor/busking/nft-escrow.mjs';

const SUPPORTER_ABI = ['function balanceOfBatch(address[] accounts,uint256[] ids) view returns(uint256[])'];
const when = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric',
  hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
const toInput = iso => (iso || '').slice(0, 16);
const fromInput = value => value ? `${value}:00.000Z` : '';
let openDialog = null;

// Supporter DNFTs from Canopy's snapshot that the admin wallet holds on Base, newest first.
export function heldSupporters(snapshot, balances) {
  return (snapshot?.tokens || []).filter(t => t.chainId === 8453 && /^0x[0-9a-f]{40}$/i.test(t.contract || '') && /^\d{1,78}$/.test(t.tokenId || ''))
    .map(t => ({ contract: t.contract.toLowerCase(), tokenId: String(t.tokenId),
      name: String(t.name || `Supporter #${t.tokenId}`).replace(/\s+Supporter DNFT$/i, ''), image: t.image || '',
      balance: String(balances.get(`${t.contract.toLowerCase()}:${t.tokenId}`) ?? '0') }))
    .filter(t => BigInt(t.balance) > 0n)
    .sort((a, b) => Number(BigInt(b.tokenId) - BigInt(a.tokenId)));
}
export async function loadAdminSupporters({ owner, ethers, provider, fetchJson }) {
  const snapshot = await fetchJson('data/supporter-dnfts.json');
  const groups = new Map();
  for (const t of snapshot?.tokens || []) {
    if (t.chainId !== 8453 || !/^0x[0-9a-f]{40}$/i.test(t.contract || '') || !/^\d{1,78}$/.test(t.tokenId || '')) continue;
    const contract = t.contract.toLowerCase();
    groups.set(contract, [...(groups.get(contract) || []), String(t.tokenId)]);
  }
  const balances = new Map();
  for (const [contract, ids] of groups) {
    const values = await new ethers.Contract(contract, SUPPORTER_ABI, provider).balanceOfBatch(ids.map(() => owner), ids);
    ids.forEach((id, i) => balances.set(`${contract}:${id}`, BigInt(values[i]).toString()));
  }
  return heldSupporters(snapshot, balances);
}

// The worker's save response is the whole admin snapshot; the new draft is the newest one matching the signed payload.
export function savedDraftId(campaigns, payload) {
  const same = (a, b) => Date.parse(a) === Date.parse(b);
  return (campaigns || []).filter(c => c.status === 'draft' && c.template === payload.template && c.fund === payload.fund &&
    c.title === payload.title && same(c.startsAt, payload.startsAt) && same(c.endsAt, payload.endsAt))
    .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0))[0]?.id || '';
}

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// api: { refresh() → state, command(input) → state, wallet() → w, isAdmin(), withBusy(fn), owner() }
export function openCanopyCampaignEditor({ template, campaign = null, startsAt, api, doc = document }) {
  const win = doc.defaultView;
  if (openDialog?.open) openDialog.close();
  const values = campaignEditorValues({ template, campaign, startsAt });
  const kind = CANOPY_CAMPAIGN_KINDS[values.template];
  const pinner = kind.template === 'pinner';
  const safePayload = () => { try { return canopyCampaignPayload(values); } catch { return null; } };
  let savedSnapshot = values.id ? JSON.stringify(safePayload()) : '';
  let fund = null, fundRead = 0, features = null, campaigns = [], supporters = null, busy = false;
  const ethers = win.ethers;
  const provider = ethers ? new ethers.JsonRpcProvider(BASE_RPC, 8453, { staticNetwork: true, batchMaxCount: 1 }) : null;
  const router = provider ? new ethers.Contract(SETTLEMENT_ROUTER, ROUTER_FUND_ABI, provider) : null;
  const money = (units, id = values.asset) => campaignMoney(String(units), id);
  const gifts = () => campaignGifts(values);
  const giftKey = () => gifts().map(g => g.id).join();
  const fundReady = () => !!fund && fund.key === giftKey();
  const availability = id => fundReady() && !fund.error && fund.exists && fund.balances[id] !== undefined && fund.balances[id] !== null
    ? fundAvailability({ fund: kind.fund, balanceUnits: fund.balances[id], campaigns, campaignId: values.id, asset: id,
      needUnits: campaignBudget(values, id) }) : null;
  const shortfalls = () => gifts().map(g => ({ id: g.id, units: availability(g.id)?.shortfall ?? 0n })).filter(x => x.units > 0n);
  const full = () => { try { return pinnerCampaignFullDays(values.startsAt, values.endsAt); } catch { return 0; } };
  const pill = (text, label, onClick) => {
    const button = el(doc, 'button', 'rc-pill', text);
    button.type = 'button';
    if (label) { button.setAttribute('aria-label', label); button.title = label; }
    if (onClick) button.addEventListener('click', onClick);
    return button;
  };

  const dialog = el(doc, 'dialog', `referral-blob canopy-campaign-blob is-${kind.template}`);
  dialog.setAttribute('aria-label', kind.title);
  openDialog = dialog;
  const header = el(doc, 'header', 'rc-head');
  const heading = el(doc, 'h3', 'rc-title', values.title);
  const info = el(doc, 'p', 'rc-info');
  info.hidden = true;
  info.id = `cc-info-${Date.now().toString(36)}`;
  const steps = pinner ? [
    '1 · 📅 Pick the timebox. Approved Canopy pinners keep Canopy creator, project and Supporter data pinned on their own checked IPFS node.',
    `2 · ✅ A full New York day counts with 20+ independent checks, 90% passing. Required days default to ${Math.round(PINNER_DEFAULT_DAY_SHARE * 100)}% of full days; they need not be consecutive.`,
    '3 · 🎁 The first finishers, up to the cap, earn each fixed gift you pick (ETH and/or USDC, plus Ommm) and any Supporter NFT, after steward review.',
    `4 · 🏦 Cash gifts come from ${kind.fund}: earmarked and admin-recoverable. ✦ Supporter NFTs lock in the shared NFT escrow until claims close.`,
    '5 · ▶ One button: save → deposit any shortfall → sign to activate → 🔒 lock the ✦ NFTs.',
  ] : [
    '1 · 📅 Pick the timebox.',
    '2 · 🔗 Creators join, then share their own referral link.',
    '3 · 🌱 A new creator joins through that link and mints their own Supporter series inside the window.',
    '4 · 🎁 The referrer earns each fixed gift after steward review, up to the award cap.',
    `5 · 🏦 Gifts come from ${kind.fund}: earmarked and admin-recoverable, not escrow.`,
    '6 · ▶ One button: save → deposit any shortfall → sign to activate.',
  ];
  info.append(...steps.map(line => el(doc, 'span', 'rc-info-line', line)));
  const infoButton = pill('ⓘ', 'How it works', () => { info.hidden = !info.hidden; infoButton.setAttribute('aria-expanded', String(!info.hidden)); });
  infoButton.setAttribute('aria-controls', info.id);
  infoButton.setAttribute('aria-expanded', 'false');
  header.append(el(doc, 'span', 'rc-badge', kind.icon), heading, infoButton, pill('✕', 'Close', () => dialog.close()));
  const rows = el(doc, 'div', 'rc-rows');
  const status = el(doc, 'p', 'rc-status');
  status.setAttribute('role', 'status');
  const say = (text = '', tone = '') => { status.textContent = text; status.dataset.tone = tone; };

  function row(icon, label, summary, editor) {
    const wrap = el(doc, 'div', 'rc-row');
    const head = el(doc, 'button', 'rc-summary');
    head.type = 'button';
    head.setAttribute('aria-label', label);
    head.title = label;
    const value = el(doc, 'span', 'rc-value');
    head.append(el(doc, 'span', 'rc-icon', icon), value);
    wrap.append(head);
    const refresh = () => { value.textContent = summary(); };
    refresh();
    if (!editor) { head.disabled = true; return { wrap, refresh }; }
    const body = el(doc, 'div', 'rc-edit');
    body.hidden = true;
    const done = () => { body.hidden = true; head.setAttribute('aria-expanded', 'false'); refresh(); };
    editor(body, done);
    head.setAttribute('aria-expanded', 'false');
    head.addEventListener('click', () => {
      rows.querySelectorAll('.rc-edit').forEach(other => { if (other !== body && !other.hidden) other.previousElementSibling.click(); });
      body.hidden = !body.hidden;
      head.setAttribute('aria-expanded', String(!body.hidden));
      if (body.hidden) refresh(); else body.querySelector('input,select')?.focus();
    });
    wrap.append(body);
    return { wrap, refresh };
  }
  const titleRow = row('✏️', 'Title', () => values.title, (body, done) => {
    const input = el(doc, 'input');
    input.maxLength = 100; input.size = 26; input.value = values.title;
    input.setAttribute('aria-label', 'Campaign title');
    input.addEventListener('input', () => { values.title = input.value; heading.textContent = input.value || kind.title; changed(); });
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); done(); } });
    body.append(input, pill('✓', 'Done', done));
  });
  let renderRequirements = () => {};
  function syncDays() {
    if (!pinner) return;
    const suggested = pinnerDefaultQualifyingDays(values.startsAt, values.endsAt);
    if (!values.daysTouched) values.qualifyingDays = suggested;
    else if (values.qualifyingDays > full()) values.qualifyingDays = Math.max(1, full());
    renderRequirements();
  }
  const dateRow = (icon, label, key) => row(icon, label, () => when.format(new Date(values[key])), (body, done) => {
    const input = el(doc, 'input');
    input.type = 'datetime-local'; input.step = 60;
    input.value = toInput(values[key]);
    input.setAttribute('aria-label', `${label} (UTC)`);
    input.addEventListener('change', () => {
      if (!input.value) return;
      values[key] = new Date(fromInput(input.value)).toISOString();
      if (key === 'endsAt') values.claimDeadline = new Date(Date.parse(values.endsAt) + values.claimGraceMs).toISOString();
      if (key === 'claimDeadline') values.claimGraceMs = Math.max(0, Date.parse(values.claimDeadline) - Date.parse(values.endsAt));
      if (key !== 'claimDeadline') syncDays();
      changed();
    });
    const picker = pill('📅', `Pick ${label.toLowerCase()}`, () => { try { input.showPicker(); } catch { input.focus(); } });
    picker.classList.add('rc-picker');
    body.append(picker, input, el(doc, 'small', 'rc-suffix', 'UTC'), pill('✓', 'Done', done));
  });
  const startRow = dateRow('🟢', 'Start', 'startsAt');
  const endRow = dateRow('🏁', 'End', 'endsAt');
  const claimsRow = dateRow('⏳', 'Claims close', 'claimDeadline');
  claimsRow.wrap.querySelector('.rc-edit')?.append(el(doc, 'p', 'rc-help', 'Claims stay open until this time; it defaults to 7 days after the end.'));

  function joinByText() {
    try {
      const fit = pinnerCampaignWindow(values.startsAt, values.endsAt, values.qualifyingDays);
      if (!fit.joinBy) return '';
      const hours = Math.round((Date.parse(fit.joinBy) - Date.parse(values.startsAt)) / 3600000);
      return ` Pinners must be approved and pinning by ${when.format(new Date(fit.joinBy))}${hours < 24 ? ` (only ${Math.max(0, hours)}h after the start)` : ''}.`;
    } catch { return ''; }
  }
  const awardsLimit = kind.awardLimit;
  const requirementsRow = pinner
    ? row('📌', 'Pinning requirements', () => `${values.qualifyingDays} of ${full()} full days · 20+ checks, 90% passing · first ${values.maxAwards}`, (body, done) => {
      const days = el(doc, 'input'), awards = el(doc, 'input'), hint = el(doc, 'p', 'rc-help');
      days.type = 'number'; days.min = 1; days.setAttribute('aria-label', 'Required qualifying days');
      awards.type = 'number'; awards.min = 1; awards.max = awardsLimit; awards.setAttribute('aria-label', 'Award cap');
      renderRequirements = () => {
        days.max = Math.max(1, full());
        days.value = values.qualifyingDays;
        awards.value = values.maxAwards;
        hint.textContent = `${values.qualifyingDays} of ${full()} full New York days · suggested ${pinnerDefaultQualifyingDays(values.startsAt, values.endsAt)}. The join day never counts.${joinByText()}`;
      };
      days.addEventListener('input', () => { values.qualifyingDays = Number(days.value); values.daysTouched = true; renderRequirements(); changed(); });
      awards.addEventListener('input', () => { values.maxAwards = Number(awards.value); changed(); });
      const reset = pill(`↺ ${Math.round(PINNER_DEFAULT_DAY_SHARE * 100)}%`, 'Use the suggested 90% of full days', () => {
        values.daysTouched = false; syncDays(); changed();
      });
      const daysLine = el(doc, 'label', 'rc-money rc-votes');
      daysLine.append(el(doc, 'span', 'rc-icon', '📅'), days, el(doc, 'small', 'rc-usd', 'days required'), reset);
      const awardsLine = el(doc, 'label', 'rc-money rc-votes');
      awardsLine.append(el(doc, 'span', 'rc-icon', '🎯'), awards, el(doc, 'small', 'rc-usd', 'first finishers win'));
      body.append(daysLine, hint, awardsLine, pill('✓', 'Done', done));
      renderRequirements();
    })
    : row('🎯', 'Award cap', () => `Up to ${values.maxAwards} reviewed referral${values.maxAwards === 1 ? '' : 's'} · one per new creator`, (body, done) => {
      const awards = el(doc, 'input');
      awards.type = 'number'; awards.min = 1; awards.max = awardsLimit; awards.value = values.maxAwards;
      awards.setAttribute('aria-label', 'Award cap');
      awards.addEventListener('input', () => { values.maxAwards = Number(awards.value); changed(); });
      const line = el(doc, 'label', 'rc-money rc-votes');
      line.append(el(doc, 'span', 'rc-icon', '🎯'), awards, el(doc, 'small', 'rc-usd', 'referrals rewarded'));
      body.append(line, el(doc, 'p', 'rc-help', 'Each referred creator counts once, for the referrer whose link they joined through.'), pill('✓', 'Done', done));
    });

  let renderGift = () => {};
  const supporterKey = token => token ? `${String(token.contract).toLowerCase()}:${token.tokenId}` : '';
  const giftText = () => {
    const token = values.supporter;
    const name = token ? supporters?.tokens?.find(t => `${t.contract}:${t.tokenId}` === supporterKey(token))?.name || `Supporter #${token.tokenId}` : '';
    const each = gifts().map(g => money(g.rewardUnits, g.id)).join(' + ');
    const total = gifts().map(g => money(campaignBudget(values, g.id), g.id)).join(' + ');
    return `${each} each · ${total} total${token ? ` · ✦ ${name}` : ''}`;
  };
  const imageUrl = value => { try { return win.DecentCreatorImages?.imageUrl(value) || value; } catch { return value; } };
  const giftRow = row('🎁', 'The gift', giftText, (body, done) => {
    const picks = GIFT_ORDER.map(id => {
      const a = CAMPAIGN_ASSETS[id];
      const button = pill(`${a.icon} ${a.symbol}`, `Include a ${a.symbol} gift`, () => toggleGift(id));
      button.dataset.asset = id;
      return button;
    });
    const amounts = el(doc, 'div', 'rc-gift-amounts');
    const choices = el(doc, 'div', 'rc-choices');
    choices.setAttribute('role', 'group');
    choices.setAttribute('aria-label', 'Supporter NFT gift');
    const stock = el(doc, 'p', 'rc-help');
    const manual = el(doc, 'details', 'cc-manual-nft');
    const contract = el(doc, 'input'), tokenId = el(doc, 'input');
    contract.placeholder = 'Base ERC-1155 0x…'; tokenId.placeholder = 'Token ID'; tokenId.inputMode = 'numeric';
    contract.setAttribute('aria-label', 'ERC-1155 contract'); tokenId.setAttribute('aria-label', 'Token ID');
    manual.append(el(doc, 'summary', '', '＋ Other ERC-1155'), contract, tokenId, pill('Use', 'Use this ERC-1155 token', () => {
      if (!/^0x[0-9a-f]{40}$/i.test(contract.value.trim()) || !/^\d+$/.test(tokenId.value.trim())) return say('Enter a Base contract and numeric token ID.', 'error');
      values.supporter = { chainId: 8453, contract: contract.value.trim().toLowerCase(), tokenId: tokenId.value.trim(), quantity: 1 };
      renderGift(); changed();
    }));
    const choice = (content, key, label, image = '') => {
      const button = pill('', label, () => {
        const [address, id] = key.split(':');
        values.supporter = address ? { chainId: 8453, contract: address, tokenId: id, quantity: 1 } : null;
        renderGift(); changed();
      });
      if (image) {
        const img = el(doc, 'img');
        img.src = imageUrl(image); img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
        button.append(img);
      }
      button.append(el(doc, 'span', '', content));
      button.classList.add('rc-choice');
      const on = key === supporterKey(values.supporter);
      button.setAttribute('aria-pressed', String(on));
      button.classList.toggle('is-on', on);
      return button;
    };
    let amountKey = '';
    renderGift = () => {
      picks.forEach(button => {
        const on = gifts().some(g => g.id === button.dataset.asset);
        button.classList.toggle('is-on', on);
        button.setAttribute('aria-pressed', String(on));
      });
      const key = giftKey();
      if (key !== amountKey || !amounts.contains(doc.activeElement)) {
        amountKey = key;
        amounts.replaceChildren(...gifts().map(g => {
          const a = CAMPAIGN_ASSETS[g.id];
          const line = el(doc, 'label', `rc-money is-${g.id}`);
          const input = el(doc, 'input');
          input.inputMode = 'decimal'; input.size = 9;
          input.value = campaignMoney(g.rewardUnits, g.id).replace(/^[$Ξ]|^Ommm /, '').replace(/,/g, '');
          input.setAttribute('aria-label', `${g.id === values.asset ? 'Gift' : 'Plus'} per award (${a.symbol})`);
          input.addEventListener('input', () => {
            const units = parseAssetAmount(input.value, a);
            const ok = units && BigInt(units) > 0n;
            input.classList.toggle('is-bad', !ok);
            if (ok) { if (g.id === values.asset) values.rewardUnits = units; else values.extras[g.id] = units; }
            changed();
          });
          line.append(el(doc, 'span', 'rc-dollar', g.id === 'eth' ? 'Ξ' : g.id === 'usdc' ? '$' : a.icon), input,
            el(doc, 'small', 'rc-usd', `${a.symbol} ${g.id === values.asset ? 'per award' : 'plus'}`));
          return line;
        }));
      }
      const chosen = supporterKey(values.supporter);
      const list = [choice('No NFT', '', 'No Supporter NFT gift')];
      for (const token of supporters?.tokens || []) {
        list.push(choice(`${token.name} · #${token.tokenId} · ${token.balance} held`, `${token.contract}:${token.tokenId}`,
          `Gift ${token.name} #${token.tokenId}`, token.image));
      }
      if (chosen && !list.some(b => b.getAttribute('aria-pressed') === 'true')) {
        list.push(choice(`#${values.supporter.tokenId} · ${values.supporter.contract.slice(0, 8)}…`, chosen, `Gift Supporter #${values.supporter.tokenId}`));
      }
      choices.replaceChildren(...list);
      const held = supporters?.tokens?.find(t => `${t.contract}:${t.tokenId}` === chosen);
      const short = held && BigInt(held.balance) < BigInt(values.maxAwards || 0);
      stock.dataset.tone = short ? 'error' : '';
      stock.textContent = !supporters ? '✦ Reading Supporter DNFTs in the admin wallet…'
        : supporters.error ? `✦ Inventory unavailable (${supporters.error}); use another ERC-1155 below.`
        : short ? `⚠️ ${held.balance} held for ${values.maxAwards} awards. Lower the cap or mint more.`
        : held ? `✦ ${held.balance} held · one per award${pinner ? ', locked in escrow on activation, released after review' : ', sent from the admin wallet after review'}.`
        : values.supporter ? '✦ Not in the admin wallet snapshot; activation checks it on Base.'
        : supporters.tokens.length ? '✦ Optional Supporter DNFT, one per award.' : '✦ No Supporter DNFTs in the admin wallet.';
    };
    const assets = el(doc, 'div', 'rc-inline');
    assets.append(...picks);
    body.append(assets, amounts, el(doc, 'small', 'rc-field-name', '✦ Supporter DNFT'), choices, stock, manual, pill('✓', 'Done', done));
    renderGift();
  });
  function toggleGift(id) {
    const on = gifts().some(g => g.id === id);
    if (on && id === values.asset) {
      const next = ['eth', 'usdc'].find(other => other !== id && values.extras[other] !== undefined);
      if (!next) return say('Keep an ETH or USDC gift; Ommm rides alongside one.', 'error');
      values.asset = next;
      values.rewardUnits = values.extras[next];
      delete values.extras[next];
    } else if (on) delete values.extras[id];
    else values.extras[id] = DEFAULT_REWARD_UNITS[id];
    say();
    fund = null;
    renderGift(); changed();
    void refreshFund();
  }
  const fundRow = row('🏦', 'Fund', () => !fundReady() ? `${kind.fund} · checking…`
    : fund.error ? `${kind.fund} · unavailable`
    : !fund.exists ? `${kind.fund} · not created`
    : `${kind.fund} · ${gifts().map(g => money(availability(g.id)?.free ?? 0n, g.id)).join(' + ')} free`, (body, done) => {
    body.append(el(doc, 'p', 'rc-help', 'Activation deposits any shortfall from your wallet. Anyone can also top up this fund in Fund Us.'),
      pill('⚸ Fund Us', `Open Fund Us for ${kind.fund}`, () => {
        win.dispatchEvent(new CustomEvent('decentcanopy:fund-us-open', { detail: { slug: kind.fund } }));
      }), pill('↻', 'Re-read the fund on Base', () => { fund = null; check(); void refreshFund(); }), pill('✓', 'Done', done));
  });
  const allocation = el(doc, 'p', 'rc-allocation');
  allocation.setAttribute('aria-live', 'polite');
  rows.append(titleRow.wrap, startRow.wrap, endRow.wrap, claimsRow.wrap, requirementsRow.wrap, giftRow.wrap, fundRow.wrap, allocation);

  const footer = el(doc, 'footer', 'rc-foot');
  const discard = pill('🗑', 'Archive this draft so it leaves the calendar');
  const saveButton = pill('💾 Save draft', 'Save this draft without activating');
  const runButton = el(doc, 'button', 'rc-run', '▶ Activate');
  runButton.type = 'button';
  footer.append(discard, saveButton, runButton);

  const dirty = () => !values.id || JSON.stringify(safePayload()) !== savedSnapshot;
  let step = { step: 'blocked' };
  function check() {
    const payload = (() => { try { return canopyCampaignPayload(values); } catch (error) { return error; } })();
    const valid = !(payload instanceof Error);
    const ready = !!features && workerReady(features, values);
    const ommmBlocked = values.extras.ommm !== undefined && fundReady() && fund.ommmApproved === false;
    const short = shortfalls();
    step = campaignNextStep({ valid: valid && !ommmBlocked, ready, fund: fundReady() ? fund : null,
      shortfallText: short.map(x => money(x.units, x.id)).join(' + ') });
    let message, tone = 'info';
    if (!valid) { message = `⚠️ ${payload.message}`; tone = 'error'; }
    else if (!features) message = '⏳ Loading campaign service…';
    else if (!ready) { message = `⚠️ The campaign service does not accept these ${kind.icon} gifts yet.`; tone = 'error'; }
    else if (fundReady() && fund.error) { message = `⚠️ ${fund.error}`; tone = 'error'; }
    else if (ommmBlocked) { message = '⚠️ Ommm is not an approved router asset yet.'; tone = 'error'; }
    else if (step.step === 'blocked') message = '⏳ Checking fund on Base…';
    else if (step.step === 'missing') { message = `⚠️ ${kind.fund} is missing or archived on the router.`; tone = 'error'; }
    else {
      message = gifts().map(g => {
        const avail = availability(g.id);
        return `${money(campaignBudget(values, g.id), g.id)} of ${money(avail?.free ?? 0n, g.id)} free${avail?.others ? ` (${money(avail.others, g.id)} held by other offers)` : ''}`;
      }).join(' · ') + (step.step === 'fund' ? ` · ${short.map(x => money(x.units, x.id)).join(' + ')} more from your wallet.` : ' · covered ✓');
      if (dirty()) message += values.id ? ' Edits save first.' : ' Saves as a draft first.';
    }
    allocation.textContent = message;
    allocation.dataset.tone = tone;
    runButton.textContent = step.label || '▶ Activate';
    runButton.disabled = busy || !['fund', 'activate'].includes(step.step);
    runButton.title = message;
    saveButton.disabled = busy || !valid || !dirty() || !ready;
    saveButton.textContent = values.id ? (dirty() ? '💾 Save' : '✓ Saved') : '💾 Save draft';
    discard.hidden = !values.id;
    discard.disabled = busy;
    fundRow.refresh();
  }
  function changed() {
    for (const item of [titleRow, startRow, endRow, claimsRow, requirementsRow, giftRow]) item.refresh();
    renderGift();
    check();
  }
  async function refreshFund() {
    const read = ++fundRead;
    const want = gifts().map(g => g.id), key = want.join();
    const [state, approval, funds] = await Promise.allSettled([api.refresh(),
      want.includes('ommm') && router ? router.approvedAssets(CAMPAIGN_ASSETS.ommm.address) : Promise.resolve(null),
      ethers ? readCanopyFunds({ ethers, router }) : Promise.reject(new Error('Base reader unavailable'))]);
    if (read !== fundRead || !dialog.isConnected) return fund;
    if (state.status === 'fulfilled') { features = state.value?.features || {}; campaigns = state.value?.campaigns || []; }
    const ours = funds.status === 'fulfilled' ? funds.value.find(f => f.slug === kind.fund) : null;
    const failure = funds.status === 'rejected' ? funds.reason : state.status === 'rejected' ? state.reason : ours?.error ? new Error(ours.error) : null;
    fund = failure || !ours ? { key, error: failure?.shortMessage || failure?.message || 'Fund check unavailable' }
      : { key, exists: ours.exists, active: ours.active, ommmApproved: approval.status === 'fulfilled' ? approval.value : null,
        balances: Object.fromEntries(want.map(id => [id, ours.balances?.[id] ?? null])) };
    check();
    return fund;
  }
  async function save() {
    const campaign = canopyCampaignPayload(values);
    await api.refresh();
    say('✍️ Sign to save the draft');
    const result = await api.command({ action: 'save', campaignId: values.id || undefined, campaign });
    if (!values.id) {
      values.id = savedDraftId(result.campaigns, campaign);
      if (!values.id) throw new Error('Draft saved, but its identity could not be confirmed. Reopen it from the steward panel.');
    }
    savedSnapshot = JSON.stringify(safePayload());
    campaigns = result.campaigns || campaigns;
    return result;
  }
  async function deposit(id, amount) {
    const w = await api.wallet();
    await contributeToFund({ ethers: w.ethers, signer: w.signer, slug: kind.fund, assetId: id, amountUnits: amount,
      storage: win.localStorage, onStep: text => say(`🦊 ${text}`), onBroadcast: () => say('⏳ Depositing on Base…') });
    await w.check();
    win.dispatchEvent(new CustomEvent('decentcanopy:funds-changed', { detail: { slug: kind.fund, assetId: id } }));
  }
  const work = fn => async () => {
    if (busy) return;
    busy = true; check();
    try { await api.withBusy(fn); }
    catch (error) { say(error.shortMessage || error.message, 'error'); }
    finally { busy = false; if (dialog.isConnected) check(); }
  };
  const requireAdmin = () => { if (!api.isAdmin()) throw new Error('Connect the Canopy admin wallet on Base'); };
  saveButton.addEventListener('click', work(async () => {
    requireAdmin();
    await save();
    say('💾 Draft saved · it stays a draft until you activate it.');
    await refreshFund();
  }));
  discard.addEventListener('click', work(async () => {
    requireAdmin();
    if (!values.id || !win.confirm(`Archive the draft “${values.title}”?\nIt stays in the public record and leaves the calendar.`)) return;
    await api.refresh();
    await api.command({ action: 'status', campaignId: values.id, status: 'archived' });
    dialog.close();
  }));
  async function lockGifts() {
    const w = await api.wallet(), token = { contract: values.supporter.contract, tokenId: String(values.supporter.tokenId) };
    const lot = await readEscrowLot({ ethers: w.ethers, provider: w.provider, id: values.id, token });
    if (!lot.accepted) return ' ✦ This collection is not escrow-allowlisted; gifts send from the admin wallet.';
    const missing = BigInt(values.maxAwards) - lot.held;
    if (missing <= 0n) return ` 🔒 ${lot.held} × ✦ #${token.tokenId} already locked.`;
    await depositEscrowLot({ w, id: values.id, token, quantity: missing, claimDeadline: values.claimDeadline, onStep: text => say(text) });
    return ` 🔒 ${missing} × ✦ #${token.tokenId} locked until claims close.`;
  }
  runButton.addEventListener('click', work(async () => {
    requireAdmin();
    if (dirty()) await save();
    const current = await refreshFund();
    if (!current || current.error || !current.exists || !current.active) throw new Error(current?.error || `${kind.fund} is not ready`);
    for (const { id, units } of shortfalls()) await deposit(id, units);
    if (shortfalls().length || gifts().some(g => !availability(g.id))) {
      await refreshFund();
      if (gifts().some(g => (availability(g.id)?.shortfall ?? 1n) > 0n)) throw new Error('Deposit confirmed but the fund still reads short; refresh and retry');
    }
    if (values.supporter) {
      const held = supporters?.tokens?.find(t => `${t.contract}:${t.tokenId}` === supporterKey(values.supporter));
      if (held && BigInt(held.balance) < BigInt(values.maxAwards)) throw new Error(`Hold ${values.maxAwards} of this Supporter DNFT (you have ${held.balance}), or lower the award cap`);
    }
    say('✍️ Sign to activate');
    await api.refresh();
    await api.command({ action: 'status', campaignId: values.id, status: 'published' });
    // Lock after publishing: escrowed copies only return after claims close, so a declined activation never strands them.
    let done = '🎉 Activated · live on the Canopy calendar.';
    if (pinner && values.supporter && nftEscrowReady(features)) {
      try { done += await lockGifts(); }
      catch (error) { done += ` ✦ NFTs stay in the admin wallet (${error.shortMessage || error.message}); press 🔒 Lock on the offer card.`; }
      void api.reloadGiftLots?.().catch(() => {});
    }
    say(done);
    api.notice?.(done);
    dialog.close();
  }));
  const onFundsChanged = event => { if (!event.detail?.slug || event.detail.slug === kind.fund) void refreshFund(); };
  win.addEventListener('decentcanopy:funds-changed', onFundsChanged);

  dialog.append(header, info, rows, status, footer);
  doc.body.append(dialog);
  dialog.addEventListener('close', () => {
    win.removeEventListener('decentcanopy:funds-changed', onFundsChanged);
    provider?.destroy();
    dialog.remove();
    if (openDialog === dialog) openDialog = null;
  }, { once: true });
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  dialog.showModal();
  check();
  void refreshFund();
  const owner = api.owner();
  if (owner && ethers && provider) {
    void loadAdminSupporters({ owner, ethers, provider, fetchJson: async url => {
      const response = await win.fetch(url, { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    } }).then(tokens => ({ tokens }), error => ({ tokens: [], error: error.shortMessage || error.message || 'Base read failed' }))
      .then(result => { supporters = result; if (dialog.isConnected) changed(); });
  } else supporters = { tokens: [], error: 'admin wallet unknown' };
  return dialog;
}
