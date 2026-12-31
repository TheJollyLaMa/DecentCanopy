// "🛸 Who brought you here?" for Canopy referral links: pick the inviter, sign the campaign join, then follow the path.
// Adapted from TheJollyLaMa/DecentBusking js/inviter-prompt.mjs (openInviterPrompt, inviterChoices, avatarNode,
// referrerLabel) at commit f77bf81 (Apache-2.0; see scripts/vendor/busking/NOTICE). Joining reuses the signed
// campaign join in canopy-campaigns.mjs for direct links and unfinished invitations on a migrated wallet.
import { infoTip } from './vendor/busking/pinner-tip.mjs';
import { rewardChips } from './first-project-campaigns.mjs';
import { canopyCampaigns, campaignPhase, referralInvite, referralProgress, recordedInviter, sameInviter, referralWalletTarget, ensNameOf } from './canopy-campaigns.mjs';
import { walletProvider } from './canopy-wallet.mjs';
import { walletHtml } from './wallet-display.mjs';
import { assertSplitTerms, canonicalGift, canopyWide, canRefer, exactEth, isSplitReferral, referralPrizes } from './canopy-referral-plan.mjs';
import { campaignRewards } from './first-project-settlement.mjs';
import { walletAppRow } from './wallet-app-links.mjs';
import { twinStop } from './same-person.mjs';

const lower = value => String(value || '').toLowerCase();
const short = wallet => `${wallet.slice(0, 6)}…${wallet.slice(-4)}`;
const day = iso => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const reward = c => rewardChips(c).map(chip => `${chip.icon} ${chip.label}`).join(' + ');
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Short ⓘ lines. A split offer's rewards sit on the card as chips, so they are not repeated here;
 * the published terms stay last (rendered collapsed) because joining accepts them. */
export function inviterInfoLines(c) {
  if (isSplitReferral(c)) return [`🤝 ${c.title}`, '🌱 Join before your first Canopy project · Busking history is fine',
    '✦ Publish it, then mint its first approved Supporter series on Base', `⏳ Until ${day(c.endsAt)} · 👀 steward review`,
    ...(Number.isSafeInteger(c.maxAwards) ? [`🎯 ${count(c.maxAwards, 'approved referral')} max`] : []), `📜 ${c.terms}`];
  return [c ? `🤝 ${c.title}` : '🤝 Canopy referral', c ? `🎁 ${reward(c)} → 👽 your inviter` : '🎁 → 👽 your inviter',
    '① 👽 → ✍️ free signature on Base', '② 🌱 publish → ⚸ approval', '③ ✦ mint your Supporter series',
    ...(c ? [`⏳ ${day(c.endsAt)} · 👀 steward review`,
      ...(c.terms ? [`📜 ${c.terms}`] : [])] : [])];
}

/** A split offer's two legs from the published campaign: 🌱 the newcomer and 👽 the inviter. Null for other offers. */
export function referralLegs(c) {
  if (!isSplitReferral(c)) return null;
  assertSplitTerms(c);
  const gifts = (c.supporterRewards || []).filter(canonicalGift).map(t => `✦ Supporter #${t.tokenId}`);
  const extras = [...gifts, ...(c.ensNameGift ? ['🪪 .eth name'] : [])];
  return { newcomer: [exactEth(c.creatorRewardUnits), ...extras].join(' + '),
    referrer: [exactEth(c.rewardUnits), ...(c.referrerGift ? extras : [])].join(' + ') };
}

/** Referrers registered in the linked open Canopy referral offer; the link's own referrer comes first.
 * The viewer is left out unless `includeSelf` (a referrer previewing the card newcomers see).
 * On an ongoing (canopyReferrers) offer the link's referrer is always offered: the join check explains one not on the Canopy. */
export function inviteChoices(state, invite, viewer = '', now = Date.now(), { includeSelf = false } = {}) {
  const campaign = invite?.campaignId ? canopyCampaigns(state).find(c => c.id === invite.campaignId && c.template === 'supporter-referral') : null;
  if (!campaign || campaignPhase(campaign, now) !== 'open') return [];
  const me = lower(viewer), ref = lower(invite.referrer);
  if (canopyWide(campaign)) return [...new Set([...(/^0x[0-9a-f]{40}$/.test(ref) ? [ref] : []), ...campaign.curatedReferrers || [],
    ...(state.members || []).filter(m => m.campaignId === campaign.id && m.enrollment === 'canopy-referrer').map(m => lower(m.wallet))])]
    .filter(w => includeSelf || w !== me);
  if (isSplitReferral(campaign) && campaign.curatedReferrers?.length) return campaign.curatedReferrers
    .filter(w => includeSelf || w !== me).sort((a, b) => Number(b === ref) - Number(a === ref));
  // A referee can share their own link too, so the link's referrer counts when they are any member of this offer.
  const members = (state.members || []).filter(m => m.campaignId === campaign.id && (includeSelf || lower(m.wallet) !== me) &&
    (!m.referrer || lower(m.wallet) === ref))
    .sort((a, b) => (lower(b.wallet) === ref) - (lower(a.wallet) === ref) || String(a.joinedAt || '').localeCompare(String(b.joinedAt || '')));
  return [...new Set(members.map(m => lower(m.wallet)))];
}

/** 'path' once the viewer joined this offer through someone, 'preview' for its referrers and the link's owner, otherwise 'ask'. */
export function inviterCardMode(state, invite, viewer = '') {
  if (!invite?.campaignId) return 'none';
  const { role } = referralProgress(state, invite.campaignId, viewer);
  if (role === 'referee') return 'path';
  return role === 'referrer' || (!!viewer && lower(viewer) === lower(invite.referrer)) ? 'preview' : 'ask';
}

export function canCloseInviter({ preview, loading, state, closed, choices, problem, walletAvailable }) {
  return preview || (!loading && (!state || closed || !choices || !!problem || !walletAvailable));
}

/** The referee's path after joining: ① publish → ② steward approval → ③ mint → 🎁 the inviter earns. */
export function inviteePath(state, campaignId, viewer, published = false) {
  const progress = referralProgress(state, campaignId, viewer);
  const status = progress.ownClaim?.status || '';
  const minted = !!status && status !== 'rejected';
  const split = isSplitReferral(state?.campaigns?.find(c => c.id === campaignId));
  const rewards = split && progress.ownClaim ? campaignRewards(state, progress.ownClaim.id)
    .filter(x => x.wallet === progress.ownClaim.subjectWallet.toLowerCase()) : [];
  const settled = status === 'paid' && (!split || rewards.length === 2 && rewards.every(x => ['delivered', 'paid'].includes(x.status)));
  return { referrer: progress.referrer, claim: progress.ownClaim, steps: [
    { key: 'publish', state: published || minted ? 'done' : 'current' },
    { key: 'approve', state: minted ? 'done' : published ? 'waiting' : 'todo' },
    { key: 'mint', state: minted ? 'done' : published ? 'current' : 'todo' },
    { key: 'earn', state: settled ? 'done' : minted ? 'waiting' : 'todo' },
  ] };
}

const people = new Map();
const picture = (win, value) => { try { return win.DecentCreatorImages?.imageUrl(value) ?? value ?? ''; } catch { return ''; } };

/** Canopy creator name and avatar first, then ENS (project name or reverse record), then the short wallet. */
function referrerLabel(win, wallet, creators) {
  const target = lower(wallet);
  if (!people.has(target)) {
    people.set(target, (async () => {
      const index = await creators().catch(() => null);
      const record = index?.creators?.find(c => lower(c.record?.wallet) === target)?.record || null;
      let label = record?.name || '', avatar = record?.avatar ? picture(win, record.avatar) : '';
      if (!label || !avatar) {
        let ens = '';
        try { ens = (record?.projects || []).map(project => win.DecentENS?.nameFor(target, project)).find(Boolean) || ''; } catch {}
        if (!ens && !label) ens = await ensNameOf(win, target);
        if (ens && !avatar && win.DecentENS?.artworkProfile) {
          avatar = await win.DecentENS.artworkProfile(ens).then(profile => profile.avatar || '', () => '');
        }
        if (!label && ens) label = ens;
      }
      return { wallet: target, label: label || short(target), avatar };
    })());
  }
  return people.get(target);
}

function avatarNode(doc, lookup, small = false) {
  const node = doc.createElement('span');
  node.className = `inviter-avatar${small ? ' is-small' : ''}`;
  node.setAttribute('aria-hidden', 'true');
  node.textContent = '👽';
  void lookup.then(found => {
    if (!found?.avatar) return;
    const img = doc.createElement('img');
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    // The placeholder stays until the picture has loaded, so a slow gateway never leaves an empty circle.
    img.onload = () => node.replaceChildren(img);
    img.src = found.avatar;
  });
  return node;
}

function personNode(doc, lookup, wallet) {
  const node = doc.createElement('span');
  node.className = 'inviter-via';
  const name = doc.createElement('span');
  name.className = 'inviter-via-name';
  name.textContent = short(wallet);
  void lookup.then(found => { name.textContent = found.label; });
  node.append(avatarNode(doc, lookup, true), name);
  return node;
}

let current = null;

/**
 * Shows the card for an arrival invite. `campaigns` is the mounted campaigns module:
 * { state, viewer, refresh, withBusy, join(campaignId, referrer, { invitedAs, sharedBrowser }), openDialog(campaignId), creators,
 *   person(wallet) → HTML, nameOf(wallet), sameBrowser(wallet) → another wallet this browser used on the Canopy, or null }.
 */
export function mountInviterCard({ doc = document, invite, campaigns, resumeFor = '' }) {
  const win = doc.defaultView;
  if (current || !invite?.campaignId || inviterCardMode(campaigns.state(), invite, campaigns.viewer()) === 'none') return current;
  const dialog = doc.createElement('dialog');
  dialog.className = 'inviter-prompt cc-inviter';
  dialog.setAttribute('aria-labelledby', 'cc-inviter-title');
  dialog.innerHTML = `
    <form method="dialog" class="inviter-card">
      <span class="inviter-ufo" aria-hidden="true">🛸</span>
      <h2 id="cc-inviter-title">Who brought you here?</h2>
      <p class="inviter-for" data-inviter-for hidden></p>
      <button type="button" class="inviter-info" aria-label="How Canopy referrals work" aria-expanded="false" aria-controls="cc-inviter-about">ⓘ</button>
      <ol id="cc-inviter-about" class="inviter-info-text" hidden></ol>
      <div class="inviter-actions" data-inviter-wallets hidden></div>
      <small data-inviter-account hidden></small>
      <div class="inviter-chips" role="radiogroup" aria-label="Who brought you here?"></div>
      <div data-inviter-start class="creator-start-fields" hidden>
        <h3>What are you working on?</h3>
        <label>Project name<input name="project" maxlength="100" placeholder="Name your project" autocomplete="off"></label>
        <button type="submit" class="inviter-confirm">🌱 Start my project</button>
        <small>Your project isn’t public yet.</small>
      </div>
      <details data-inviter-steps hidden><summary>Your next steps</summary>
      <ol class="inviter-path" aria-label="Your path" hidden></ol>
      </details>
      <p class="inviter-status" role="status" aria-live="polite"></p>
      <div class="inviter-same" data-inviter-same hidden>
        <p data-inviter-same-text></p>
        <div class="inviter-actions"><button type="button" class="inviter-confirm" data-inviter-same-answer="me">🙋 That’s me</button>
          <button type="button" class="inviter-skip" data-inviter-same-answer="not">🙅 Not me</button></div>
      </div>
      <div class="inviter-actions" data-view="ask">
        <p data-split-prizes hidden></p>
        <span data-wallet-apps hidden></span>
        <button type="button" class="inviter-skip" hidden>Close</button>
        <button type="submit" class="inviter-confirm" disabled>👽 That’s them</button>
      </div>
      <div class="inviter-actions" data-view="path" hidden>
        <button type="button" class="inviter-quiet" data-inviter-done>✓ Got it</button>
        <button type="button" class="inviter-quiet" data-inviter-tour>🐇 Explore Canopy</button>
        <button type="button" class="inviter-quiet" data-inviter-campaign>🎁 Campaign</button>
      </div>
    </form>`;
  const $ = selector => dialog.querySelector(selector);
  const title = $('#cc-inviter-title'), about = $('#cc-inviter-about'), chipBox = $('.inviter-chips');
  const path = $('.inviter-path'), status = $('.inviter-status'), skip = $('[data-view="ask"] .inviter-skip');
  const confirm = $('[data-view="ask"] .inviter-confirm'), askActions = $('[data-view="ask"]'), pathActions = $('[data-view="path"]');
  const sameBox = $('[data-inviter-same]'), forChip = $('[data-inviter-for]');
  const listeners = new AbortController();
  const walletChoices = $('[data-inviter-wallets]'), walletApps = $('[data-wallet-apps]'), accounts = win.CanopyWalletAccounts;
  let recoveryFrom = '', searching, connecting = '', baseAfterConnect = false, switching = false;
  let view = '', preview = false, chosen = '', touched = false, busy = false, lastError = '', chipKey = null, pathKey = '', aboutKey = '', legsKey = '';
  let canCloseAsk = false, sameKey = '';
  let creatorIndex = null, creatorLoaded = false, loading = false;
  const creators = () => campaigns.creators();
  const label = wallet => referrerLabel(win, wallet, creators);
  const campaign = () => canopyCampaigns(campaigns.state()).find(c => c.id === invite.campaignId && c.template === 'supporter-referral') || null;

  function renderAbout() {
    const lines = inviterInfoLines(campaign());
    if (aboutKey === lines.join('\n')) return;
    aboutKey = lines.join('\n');
    about.replaceChildren(...lines.map(line => {
      const item = doc.createElement('li');
      if (!line.startsWith('📜 ')) { item.textContent = line; return item; }
      // The published terms are long: one tap away under ⓘ instead of a wall of text.
      const terms = doc.createElement('details');
      terms.append(Object.assign(doc.createElement('summary'), { textContent: '📜 Full terms' }),
        Object.assign(doc.createElement('p'), { textContent: line.replace(/^📜 /u, '') }));
      item.append(terms);
      return item;
    }));
  }

  // 🌱 You · … and 👽 <inviter> · … chips; the full wording stays in each chip's tooltip.
  function renderLegs(box, c, inviterWallet) {
    const legs = referralLegs(c), key = JSON.stringify([legs, inviterWallet]);
    if (key === legsKey) return;
    legsKey = key;
    const [referrerText, newcomerText] = referralPrizes(c);
    const you = Object.assign(doc.createElement('span'), { className: 'inviter-reward', title: newcomerText, textContent: `🌱 You · ${legs.newcomer}` });
    const name = Object.assign(doc.createElement('span'), { className: 'inviter-reward-name', textContent: inviterWallet ? short(inviterWallet) : 'Your inviter' });
    if (inviterWallet) void label(inviterWallet).then(found => { name.textContent = found.label; });
    const them = Object.assign(doc.createElement('span'), { className: 'inviter-reward', title: referrerText });
    them.append('👽 ', name, ` · ${legs.referrer}`);
    box.replaceChildren(you, them);
  }

  function select(wallet, focus = false) {
    chosen = wallet;
    touched = true;
    lastError = '';
    render();
    if (focus) chipBox.querySelector('[aria-checked="true"]')?.focus();
  }
  function renderChips(choices, me = '', known = '') {
    // An inviter already on record is the only one the join accepts, so it is picked ahead of the link's.
    const first = choices.includes(known) ? known : lower(invite.referrer);
    if (!touched || !choices.includes(chosen)) chosen = choices.includes(first) ? first : '';
    const key = `${me}:${choices.join()}`;
    if (key !== chipKey) {
      chipKey = key;
      chipBox.replaceChildren(...choices.map(wallet => {
        const chip = doc.createElement('button');
        const self = wallet === me;
        chip.type = 'button';
        chip.className = `inviter-chip${self ? ' is-self' : ''}`;
        chip.dataset.wallet = wallet;
        chip.setAttribute('role', 'radio');
        const lookup = label(wallet);
        const name = doc.createElement('span');
        name.className = 'inviter-chip-name';
        name.textContent = short(wallet);
        void lookup.then(found => {
          name.textContent = self ? `${found.label} · you` : found.label;
          chip.title = self ? `${found.label} (you · newcomers tap this)` : found.label;
        });
        chip.append(avatarNode(doc, lookup), name);
        chip.addEventListener('click', () => select(wallet));
        return chip;
      }));
    }
    chipBox.hidden = !choices.length;
    [...chipBox.children].forEach((chip, index) => {
      const on = chip.dataset.wallet === chosen;
      chip.setAttribute('aria-checked', String(on));
      chip.tabIndex = on || (!chosen && index === 0) ? 0 : -1;
    });
  }

  function renderAsk() {
    const state = campaigns.state(), me = campaigns.viewer(), wallet = win.decentCanopyWallet, now = Date.now();
    const offer = campaign(), split = isSplitReferral(offer);
    const prizes = $('[data-split-prizes]');
    prizes.hidden = !split;
    const choices = inviteChoices(state, invite, me, now, { includeSelf: preview });
    const saved = preview ? '' : recordedInviter(state, me)?.referrer || '';
    renderChips(choices, preview ? me : '', choices.find(w => sameInviter(state, saved, w, split)) || saved);
    if (split) renderLegs(prizes, offer, chosen || lower(invite.referrer));
    skip.textContent = preview ? '✓ Close' : 'Not now';
    // The link's owner sees exactly what newcomers see, without a join button that would only refuse them.
    if (preview) {
      canCloseAsk = true;
      skip.hidden = false;
      const listed = [...chipBox.children].some(chip => chip.dataset.wallet === me);
      const unpublished = canopyWide(offer) && creatorIndex && !canRefer(offer, me, { index: creatorIndex, members: state?.members || [] });
      confirm.textContent = '👀 Preview';
      confirm.disabled = true;
      status.textContent = !state ? '⏳' : unpublished ? '🌳 Publish your creator profile · then this link works'
        : chosen === me ? '🙂 That’s you · newcomers tap this to choose you'
        : listed ? '👀 Your link · newcomers see this' : '🤝 Join 🎁 Campaign first · then newcomers can pick you';
      return;
    }
    const target = chosen || lower(invite.referrer);
    const inv = referralInvite(state, { campaignId: invite.campaignId, referrer: target }, me, now, creatorIndex);
    const closed = !inv.campaign || campaignPhase(inv.campaign, now) !== 'open';
    const problem = !state ? (loading ? '⏳' : '⚠️ Campaign service unavailable · try again soon')
      : !target && chipBox.children.length && !closed ? '' : inv.problem;
    canCloseAsk = split || canCloseInviter({ loading, state, closed, choices: chipBox.children.length, problem, walletAvailable: !!walletProvider(win) });
    skip.hidden = !canCloseAsk;
    // No wallet here: one press reopens this exact link in a wallet app (phones) or shows an install hint.
    const noWallet = !me && !wallet?.address && !walletProvider(win) && !accounts?.available?.().length;
    walletApps.hidden = !noWallet;
    if (noWallet && !walletApps.childElementCount) walletApps.replaceChildren(walletAppRow(doc));
    confirm.hidden = noWallet;
    confirm.textContent = me ? '👽 That’s them' : wallet?.address ? '⛓️ Switch to Base' : '👛 Connect on Base';
    confirm.disabled = busy || switching || !state || closed || (!!me && (!chosen || !!problem));
    // One alert in place of the join when this browser already used another wallet on the Canopy.
    const twin = me && chosen && !problem && !closed && split && campaigns.sameBrowser ? campaigns.sameBrowser(me) : null;
    sameBox.hidden = !twin;
    if (twin) {
      confirm.hidden = true;
      if (sameKey !== twin.wallet) {
        sameKey = twin.wallet;
        $('[data-inviter-same-text]').innerHTML = `🔗 This browser also used ${campaigns.person(twin.wallet)}. Is that you too? One person, one referral.`;
      }
      sameBox.querySelectorAll('button').forEach(button => { button.disabled = busy; });
    }
    status.textContent = busy ? '✍️ Joining… Open your wallet if the signature prompt does not appear.'
      : switching ? '⛓️ Switching to Base · approve in your wallet if it asks' : lastError || problem;
  }

  function step(item, mark, icon, content, tip) {
    const li = doc.createElement('li');
    li.className = 'inviter-step';
    li.dataset.state = item.state;
    if (item.state === 'current') li.setAttribute('aria-current', 'step');
    const markNode = Object.assign(doc.createElement('span'), { className: 'inviter-mark', textContent: item.state === 'done' ? '✓' : mark });
    markNode.setAttribute('aria-hidden', 'true');
    const iconNode = typeof icon === 'string' ? Object.assign(doc.createElement('span'), { className: 'inviter-step-icon', textContent: icon }) : icon;
    iconNode.setAttribute('aria-hidden', 'true');
    const stateText = Object.assign(doc.createElement('span'), { className: 'sr-only',
      textContent: { done: ' · done', current: ' · next', waiting: ' · waiting', todo: '' }[item.state] });
    const body = doc.createElement('span');
    body.className = 'inviter-step-label';
    body.append(content, stateText);
    li.append(markNode, iconNode, body, infoTip(doc, tip, `About: ${typeof content === 'string' ? content : content.textContent}`));
    if (item.state === 'waiting') li.append(Object.assign(doc.createElement('span'), { className: 'inviter-wait', textContent: '⏳' }));
    return li;
  }

  function renderPath() {
    const state = campaigns.state(), me = campaigns.viewer(), c = campaign();
    const published = !!creatorIndex?.creators?.some(entry => lower(entry.record?.wallet) === me && entry.record.projects?.length);
    const journey = inviteePath(state, invite.campaignId, me, published);
    const key = JSON.stringify([me, journey.referrer, journey.steps, journey.claim?.status, c?.id, creatorLoaded, !!creatorIndex]);
    const first = !published && !journey.claim;
    $('[data-inviter-start]').hidden = !first;
    // One glowing button: 🌱 Start my project while it shows, otherwise 🎁 Campaign.
    $('[data-inviter-campaign]').className = first ? 'inviter-quiet' : 'inviter-confirm';
    if (key === pathKey) return;
    pathKey = key;
    $('[data-inviter-steps]').open = !first;
    const inviter = journey.referrer ? label(journey.referrer) : Promise.resolve(null);
    title.replaceChildren('✓ 🤝 Joined via ', journey.referrer ? personNode(doc, inviter, journey.referrer) : '👽');
    const [publish, approve, mint, earn] = journey.steps;
    const publishButton = Object.assign(doc.createElement('button'), { type: 'button', className: 'inviter-step-btn',
      textContent: publish.state === 'done' ? 'Your creator' : 'Publish your creator' });
    publishButton.addEventListener('click', () => {
      finish(true);
      if (published) {
        const url = new URL('index.html', win.location.href);
        url.search = new URLSearchParams({ canopy: 'creators', view: '1', entity: `decent-creator:${me}`, details: '1' });
        win.location.assign(url);
      } else doc.querySelector('[data-creator-open]')?.click();
    });
    const until = c ? `⏳ Before ${day(c.endsAt)}` : '⏳ Inside the offer window';
    const legs = referralLegs(c);
    const focused = [...path.querySelectorAll('button')].indexOf(doc.activeElement);
    path.replaceChildren(
      step(publish, '①', '🌱', publishButton, ['✍️ Sign your Canopy creator + a project', '🆓 Free · 📌 public on IPFS']),
      step(approve, '②', '⚸', 'Steward approval', ['👀 A steward checks your signed project', '⚸ They approve it on the creator minter', '✦ Mint from your project panel']),
      step(mint, '③', '✦', 'Mint your Supporter series', ['✦ Your project → mint your own Supporter series on Base', '🧾 Submit the mint in 🎁 Campaign', until]),
      step(earn, '🎁', journey.referrer ? avatarNode(doc, inviter, true) : '👽', legs ? 'You and your inviter earn' : 'Your inviter earns',
        [...(legs ? [`🌱 You · ${legs.newcomer}`, `👽 Your inviter · ${legs.referrer}`] : [c ? `🎁 ${reward(c)} → 👽 your inviter` : '🎁 → 👽 your inviter']), `👀 Steward review → 💸 from 🤝 ${c?.fund || 'dcanopy-referral'}`]),
    );
    if (focused >= 0) path.querySelectorAll('button')[focused]?.focus();
    status.textContent = journey.claim?.status === 'rejected' ? '↩ Mint not accepted · ⓘ 🎁 Campaign'
      : creatorLoaded && !creatorIndex ? '⚠️ Creator status unavailable · check 🌱 My creator' : '';
  }

  function renderRecovery(target) {
    title.innerHTML = `Continue with ${walletHtml(target)}`;
    canCloseAsk = true;
    skip.hidden = false;
    skip.textContent = 'Not now';
    const choices = accounts?.available?.() || [];
    status.textContent = !creatorLoaded ? 'Checking your invitation…' : !creatorIndex ? 'Creator status unavailable. Reload to try again.'
      : connecting ? `Connecting to ${connecting}…` : lastError || (choices.length === 1 ?
        'Select this account, or open this link in the wallet that holds it.' : 'Select your current account in your wallet, then connect it here.');
    walletChoices.replaceChildren();
    if (!creatorIndex) return;
    if (!choices.length) { status.textContent = 'Enable your current browser wallet, then reload.'; return; }
    const check = !searching && !connecting;
    if (check) searching = new AbortController();
    for (const entry of choices) {
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'inviter-confirm';
      button.disabled = !!connecting;
      if (accounts.walletChoice) accounts.walletChoice(button, entry);
      else button.textContent = entry.name;
      button.onclick = async () => {
        searching?.abort();
        connecting = entry.name;
        lastError = '';
        baseAfterConnect = true;
        render();
        try { await accounts.useWallet(entry, target, { signal: listeners.signal }); }
        catch (error) {
          baseAfterConnect = false;
          lastError = error.code === 4001 ? 'Connection cancelled. Choose your current wallet to continue.' : error.message;
        }
        finally { connecting = ''; if (!listeners.signal.aborted) render(); }
      };
      walletChoices.append(button);
      if (check && entry.provider !== accounts.provider) {
        void accounts.useWallet(entry, target, { passive: true, signal: searching.signal })
          .catch(error => console.warn('[Canopy inviter] Could not check wallet', error));
      }
    }
  }

  function render() {
    const state = campaigns.state(), address = lower(win.decentCanopyWallet?.address);
    const target = referralWalletTarget(state, invite.campaignId, recoveryFrom || address, creatorIndex);
    const recovering = target && address !== target;
    recoveryFrom = recovering ? recoveryFrom || address : '';
    const mode = inviterCardMode(state, invite, campaigns.viewer());
    // A wallet that already refers in this offer has nothing to answer here; step aside instead of nagging.
    if (mode === 'none' && !busy && view !== 'path') { finish(true); return; }
    preview = mode === 'preview';
    const next = recovering ? 'wallet' : mode === 'path' ? 'path' : 'ask';
    const switched = next !== view;
    view = next;
    walletChoices.hidden = view !== 'wallet';
    const account = $('[data-inviter-account]'), link = state?.profileLinks?.[address];
    account.hidden = recovering || !address || link?.currentWallet !== address || link.recordWallet === address || !isSplitReferral(campaign());
    if (!account.hidden) {
      const selected = accounts?.available?.().find(entry => entry.provider === accounts.provider);
      account.innerHTML = walletHtml(address);
      if (selected) account.prepend(`${selected.name} · `);
      if (campaigns.viewer()) account.append(' · Base');
    }
    askActions.hidden = view === 'path';
    confirm.hidden = view === 'wallet';
    walletApps.hidden = true;
    $('[data-inviter-start]').hidden = true;
    $('[data-inviter-steps]').hidden = view !== 'path';
    path.hidden = pathActions.hidden = view !== 'path';
    if (view !== 'ask') chipBox.hidden = true;
    sameBox.hidden = true;
    forChip.hidden = view !== 'ask' || !invite.invitedAs;
    if (!forChip.hidden) forChip.textContent = `🎟 Invite for ${invite.invitedAs}`;
    renderAbout();
    if (view === 'wallet') {
      $('[data-split-prizes]').hidden = true;
      pathKey = '';
      renderRecovery(target);
    } else if (view === 'ask') {
      if (switched) { title.textContent = 'Who brought you here?'; pathKey = ''; }
      renderAsk();
    } else renderPath();
    if (!recovering) { searching?.abort(); searching = null; }
    if (switched && dialog.open) firstControl()?.focus();
  }
  function firstControl() {
    if (view === 'wallet') return walletChoices.querySelector('button') || skip;
    return view === 'ask' ? chipBox.querySelector('[tabindex="0"]') || (!sameBox.hidden ? sameBox.querySelector('button')
      : confirm.hidden ? walletApps.querySelector('a') || skip : confirm) :
      $('[data-inviter-start]').hidden ? $('[data-inviter-steps] summary') : $('[name="project"]');
  }

  // Hand-offs to another dialog close at once; otherwise the card fades out like Busking's.
  function finish(now = false) {
    if (current !== handle) return;
    current = null;
    searching?.abort();
    listeners.abort();
    const close = () => { dialog.close(); dialog.remove(); };
    if (now) close();
    else { dialog.classList.add('is-leaving'); win.setTimeout(close, 180); }
  }

  async function connect() {
    const wallet = win.decentCanopyWallet, raw = walletProvider(win);
    // Without any wallet the card shows the wallet-app row instead of this button.
    if (!raw && !accounts?.available?.().length) { lastError = wallet?.address ? 'No browser wallet found' : ''; render(); return; }
    if (!wallet?.address) { baseAfterConnect = true; doc.getElementById('wallet-connect-button')?.click(); return; }
    await toBase(raw);
  }

  // "Connect on Base" stays one press: a wallet that connects on another chain (Ambire opens new sites on Ethereum) moves to Base right away.
  async function toBase(raw) {
    switching = true;
    render();
    try {
      await raw.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x2105' }] });
      if (raw === walletProvider(win) && !campaigns.viewer()) await accounts?.refresh?.();
    }
    catch (error) { lastError = `⛓️ ${error.shortMessage || error.message || 'Switch to Base in your wallet'}`; }
    finally { switching = false; if (!listeners.signal.aborted) render(); }
  }

  $('.inviter-info').addEventListener('click', event => {
    about.hidden = !about.hidden;
    event.currentTarget.setAttribute('aria-expanded', String(!about.hidden));
  });
  chipBox.addEventListener('keydown', event => {
    const chips = [...chipBox.children], index = chips.indexOf(doc.activeElement);
    const delta = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (index < 0 || !delta) return;
    event.preventDefault();
    select(chips[(index + delta + chips.length) % chips.length].dataset.wallet, true);
  });
  skip.addEventListener('click', () => { if (!busy && canCloseAsk) finish(); });
  $('[data-inviter-done]').addEventListener('click', () => finish());
  $('[data-inviter-tour]').addEventListener('click', () => {
    if (!win.CanopyOnboarding?.openTour) { status.textContent = '🐇 Tour unavailable · try again later'; return; }
    finish(true);
    win.CanopyOnboarding.openTour();
  });
  $('[data-inviter-campaign]').addEventListener('click', () => { finish(true); campaigns.openDialog(invite.campaignId); });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    if (!busy && (view === 'path' || canCloseAsk)) finish();
  });
  $('form').addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || preview || view === 'wallet') return;
    if (view === 'path') {
      if ($('[data-inviter-start]').hidden) return;
      const input = $('[name="project"]'), name = input.value.trim();
      if (!name) { status.textContent = 'Give your project a name to start.'; input.focus(); return; }
      if (!win.CanopyProjectStart) { status.textContent = 'Project cards unavailable. Use Publish your creator under Your next steps.'; return; }
      const me = campaigns.viewer();
      finish(true);
      win.CanopyProjectStart.open({ name, wallet: me });
      return;
    }
    if (!campaigns.viewer()) { await connect(); return; }
    if (!chosen || !sameBox.hidden) return;
    await joinNow();
  });
  async function joinNow(hints = {}) {
    busy = true;
    lastError = '';
    render();
    try {
      await campaigns.withBusy(() => campaigns.join(invite.campaignId, chosen, { invitedAs: invite.invitedAs || '', ...hints }));
      dialog.classList.add('is-welcomed');
    } catch (error) {
      lastError = error.shortMessage || error.message || 'Could not join';
      console.warn('[Canopy inviter]', error);
    } finally {
      busy = false;
      render();
    }
  }
  // 🙋 stops here without a signature (the first join keeps the credit); 🙅 joins in the same press, marked as a shared browser.
  sameBox.addEventListener('click', event => {
    const button = event.target.closest('[data-inviter-same-answer]');
    if (!button || busy) return;
    const twin = campaigns.sameBrowser(campaigns.viewer());
    if (!twin || !chosen) { render(); return; }
    if (button.dataset.inviterSameAnswer === 'not') { void joinNow({ sharedBrowser: true }); return; }
    lastError = twinStop(twin, campaigns.nameOf(twin.wallet));
    render();
  });
  win.addEventListener('decentcanopy:wallet-change', () => {
    if (resumeFor && campaigns.viewer() !== resumeFor) { finish(true); return; }
    lastError = '';
    touched = false;
    const wallet = win.decentCanopyWallet;
    if (baseAfterConnect && wallet?.address) {
      baseAfterConnect = false;
      if (wallet.chainId !== 0x2105 && walletProvider(win)) { void toBase(walletProvider(win)); return; }
    }
    render();
  }, { signal: listeners.signal });
  win.addEventListener('decentcanopy:wallet-options', () => {
    if (connecting) return;
    if (view === 'wallet') { searching?.abort(); searching = null; render(); }
    // A wallet that announces late replaces the no-wallet row.
    else if (view === 'ask' && !busy) render();
  }, { signal: listeners.signal });
  win.addEventListener('decentcanopy:canopy-campaigns', () => { if (!busy) render(); }, { signal: listeners.signal });

  const handle = { dialog, close: finish, render };
  current = handle;
  loading = !campaigns.state();
  doc.body.append(dialog);
  render();
  dialog.showModal();
  firstControl()?.focus();
  void creators().then(index => { creatorIndex = index; creatorLoaded = true; pathKey = ''; if (current === handle) render(); });
  if (loading) {
    void campaigns.refresh().catch(error => console.warn('[Canopy inviter]', error))
      .finally(() => { loading = false; if (current === handle) render(); });
  }
  return handle;
}
