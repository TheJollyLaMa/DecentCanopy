// "🛸 Who brought you here?" for Canopy referral links: pick the inviter, sign the campaign join, then follow the path.
// Adapted from TheJollyLaMa/DecentBusking js/inviter-prompt.mjs (openInviterPrompt, inviterChoices, avatarNode,
// referrerLabel) at commit f77bf81 (Apache-2.0; see scripts/vendor/busking/NOTICE). Joining reuses the signed
// campaign join in canopy-campaigns.mjs, which loads this module only when a visitor arrives with an invite link.
import { infoTip } from './vendor/busking/pinner-tip.mjs';
import { rewardChips } from './first-project-campaigns.mjs';
import { canopyCampaigns, campaignPhase, referralInvite, referralProgress, ensNameOf } from './canopy-campaigns.mjs';

const lower = value => String(value || '').toLowerCase();
const short = wallet => `${wallet.slice(0, 6)}…${wallet.slice(-4)}`;
const day = iso => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const reward = c => rewardChips(c).map(chip => `${chip.icon} ${chip.label}`).join(' + ');

export function inviterInfoLines(c) {
  return [c ? `🤝 ${c.title}` : '🤝 Canopy referral', c ? `🎁 ${reward(c)} → 👽 your inviter` : '🎁 → 👽 your inviter',
    '① 👽 → ✍️ free signature on Base', '② 🌱 publish → ⚸ approval', '③ ✦ mint your Supporter series',
    ...(c ? [`⏳ ${day(c.endsAt)} · 👀 steward review`, '✍️ Joining accepts this offer’s terms.',
      ...(c.terms ? [`📜 ${c.terms}`] : [])] : [])];
}

/** Referrers registered in the linked open Canopy referral offer; the link's own referrer comes first.
 * The viewer is left out unless `includeSelf` (a referrer previewing the card newcomers see). */
export function inviteChoices(state, invite, viewer = '', now = Date.now(), { includeSelf = false } = {}) {
  const campaign = invite?.campaignId ? canopyCampaigns(state).find(c => c.id === invite.campaignId && c.template === 'supporter-referral') : null;
  if (!campaign || campaignPhase(campaign, now) !== 'open') return [];
  const me = lower(viewer), ref = lower(invite.referrer);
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
  return { referrer: progress.referrer, claim: progress.ownClaim, steps: [
    { key: 'publish', state: published || minted ? 'done' : 'current' },
    { key: 'approve', state: minted ? 'done' : published ? 'waiting' : 'todo' },
    { key: 'mint', state: minted ? 'done' : published ? 'current' : 'todo' },
    { key: 'earn', state: status === 'paid' ? 'done' : minted ? 'waiting' : 'todo' },
  ] };
}

const people = new Map();
const picture = (win, value) => { try { return win.DecentCreatorImages?.imageUrl(value) || value || ''; } catch { return ''; } };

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
    img.src = found.avatar;
    img.onerror = () => { node.textContent = '👽'; };
    node.replaceChildren(img);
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
 * { state, viewer, refresh, withBusy, join(campaignId, referrer), openDialog(campaignId), creators }.
 */
export function mountInviterCard({ doc = document, invite, campaigns }) {
  const win = doc.defaultView;
  if (current || !invite?.campaignId || inviterCardMode(campaigns.state(), invite, campaigns.viewer()) === 'none') return current;
  const dialog = doc.createElement('dialog');
  dialog.className = 'inviter-prompt cc-inviter';
  dialog.setAttribute('aria-labelledby', 'cc-inviter-title');
  dialog.innerHTML = `
    <form method="dialog" class="inviter-card">
      <span class="inviter-ufo" aria-hidden="true">🛸</span>
      <h2 id="cc-inviter-title">Who brought you here?</h2>
      <button type="button" class="inviter-info" aria-label="How Canopy referrals work" aria-expanded="false" aria-controls="cc-inviter-about">ⓘ</button>
      <ol id="cc-inviter-about" class="inviter-info-text" hidden></ol>
      <div class="inviter-chips" role="radiogroup" aria-label="Who brought you here?"></div>
      <p class="inviter-consent">Joining accepts the offer terms · ⓘ</p>
      <p class="inviter-intro" hidden>🌱 You’re in! Your next steps:</p>
      <ol class="inviter-path" aria-label="Your path" hidden></ol>
      <p class="inviter-status" role="status" aria-live="polite"></p>
      <div class="inviter-actions" data-view="ask">
        <button type="button" class="inviter-skip" hidden>Close</button>
        <button type="submit" class="inviter-confirm" disabled>👽 That’s them</button>
      </div>
      <div class="inviter-actions" data-view="path" hidden>
        <button type="button" class="inviter-skip" data-inviter-done>✓ Got it</button>
        <button type="button" class="inviter-skip" data-inviter-tour>🐇 Explore Canopy</button>
        <button type="button" class="inviter-confirm" data-inviter-campaign>🎁 Campaign</button>
      </div>
    </form>`;
  const $ = selector => dialog.querySelector(selector);
  const title = $('#cc-inviter-title'), about = $('#cc-inviter-about'), chipBox = $('.inviter-chips');
  const path = $('.inviter-path'), status = $('.inviter-status'), skip = $('[data-view="ask"] .inviter-skip');
  const confirm = $('[data-view="ask"] .inviter-confirm'), askActions = $('[data-view="ask"]'), pathActions = $('[data-view="path"]');
  const listeners = new AbortController();
  let view = '', preview = false, chosen = '', touched = false, busy = false, lastError = '', chipKey = null, pathKey = '', aboutKey = '';
  let canCloseAsk = false;
  let creatorIndex = null, creatorLoaded = false, loading = false;
  const creators = () => campaigns.creators();
  const label = wallet => referrerLabel(win, wallet, creators);
  const campaign = () => canopyCampaigns(campaigns.state()).find(c => c.id === invite.campaignId && c.template === 'supporter-referral') || null;

  function renderAbout() {
    const lines = inviterInfoLines(campaign());
    if (aboutKey === lines.join('\n')) return;
    aboutKey = lines.join('\n');
    about.replaceChildren(...lines.map(line => Object.assign(doc.createElement('li'), { textContent: line })));
  }

  function select(wallet, focus = false) {
    chosen = wallet;
    touched = true;
    lastError = '';
    render();
    if (focus) chipBox.querySelector('[aria-checked="true"]')?.focus();
  }
  function renderChips(choices, me = '') {
    if (!touched || !choices.includes(chosen)) chosen = choices.includes(lower(invite.referrer)) ? lower(invite.referrer) : '';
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
    renderChips(inviteChoices(state, invite, me, now, { includeSelf: preview }), preview ? me : '');
    skip.textContent = preview ? '✓ Close' : 'Close referral';
    // The link's owner sees exactly what newcomers see, without a join button that would only refuse them.
    if (preview) {
      canCloseAsk = true;
      skip.hidden = false;
      const listed = [...chipBox.children].some(chip => chip.dataset.wallet === me);
      confirm.textContent = '👀 Preview';
      confirm.disabled = true;
      status.textContent = !state ? '⏳' : chosen === me ? '🙂 That’s you · newcomers tap this to choose you'
        : listed ? '👀 Your link · newcomers see this' : '🤝 Join 🎁 Campaign first · then newcomers can pick you';
      return;
    }
    const target = chosen || lower(invite.referrer);
    const inv = referralInvite(state, { campaignId: invite.campaignId, referrer: target }, me, now);
    const closed = !inv.campaign || campaignPhase(inv.campaign, now) !== 'open';
    const problem = !state ? (loading ? '⏳' : '⚠️ Campaign service unavailable · try again soon')
      : !target && chipBox.children.length && !closed ? '' : inv.problem;
    canCloseAsk = canCloseInviter({ loading, state, closed, choices: chipBox.children.length, problem, walletAvailable: !!win.ethereum });
    skip.hidden = !canCloseAsk;
    confirm.textContent = me ? '👽 That’s them' : wallet?.address ? '⛓️ Switch to Base' : '👛 Connect on Base';
    confirm.disabled = busy || !state || closed || (!!me && (!chosen || !!problem));
    status.textContent = busy ? '✍️ …' : lastError || problem;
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
    if (key === pathKey) return;
    pathKey = key;
    const inviter = journey.referrer ? label(journey.referrer) : Promise.resolve(null);
    title.replaceChildren('✓ 🤝 Joined via ', journey.referrer ? personNode(doc, inviter, journey.referrer) : '👽');
    const [publish, approve, mint, earn] = journey.steps;
    const publishButton = Object.assign(doc.createElement('button'), { type: 'button', className: 'inviter-step-btn',
      textContent: publish.state === 'done' ? 'Your creator' : 'Publish your creator' });
    publishButton.addEventListener('click', () => { finish(true); doc.querySelector('[data-creator-open]')?.click(); });
    const until = c ? `⏳ Before ${day(c.endsAt)}` : '⏳ Inside the offer window';
    const focused = [...path.querySelectorAll('button')].indexOf(doc.activeElement);
    path.replaceChildren(
      step(publish, '①', '🌱', publishButton, ['✍️ Sign your Canopy creator + a project', '🆓 Free · 📌 public on IPFS']),
      step(approve, '②', '⚸', 'Steward approval', ['👀 A steward checks your signed project', '⚸ They approve it on the creator minter', '✦ Studio unlocks minting']),
      step(mint, '③', '✦', 'Mint your Supporter series', ['✦ Studio → mint your own Supporter series on Base', '🧾 Submit the mint in 🎁 Campaign', until]),
      step(earn, '🎁', journey.referrer ? avatarNode(doc, inviter, true) : '👽', 'Your inviter earns',
        [c ? `🎁 ${reward(c)} → 👽 your inviter` : '🎁 → 👽 your inviter', `👀 Steward review → 💸 from 🤝 ${c?.fund || 'dcanopy-referral'}`]),
    );
    if (focused >= 0) path.querySelectorAll('button')[focused]?.focus();
    status.textContent = journey.claim?.status === 'rejected' ? '↩ Mint not accepted · ⓘ 🎁 Campaign'
      : creatorLoaded && !creatorIndex ? '⚠️ Creator status unavailable · check 🌱 My creator' : '';
  }

  function render() {
    const mode = inviterCardMode(campaigns.state(), invite, campaigns.viewer());
    // A wallet that already refers in this offer has nothing to answer here; step aside instead of nagging.
    if (mode === 'none' && !busy && view !== 'path') { finish(true); return; }
    preview = mode === 'preview';
    const next = mode === 'path' ? 'path' : 'ask';
    const switched = next !== view;
    view = next;
    askActions.hidden = view !== 'ask';
    $('.inviter-consent').hidden = view !== 'ask';
    $('.inviter-intro').hidden = view !== 'path';
    path.hidden = pathActions.hidden = view !== 'path';
    if (view !== 'ask') chipBox.hidden = true;
    renderAbout();
    if (view === 'ask') {
      if (switched) { title.textContent = 'Who brought you here?'; pathKey = ''; }
      renderAsk();
    } else renderPath();
    if (switched && dialog.open) (view === 'path' ? path.querySelector('button') : chipBox.querySelector('[tabindex="0"]') || confirm)?.focus();
  }

  // Hand-offs to another dialog close at once; otherwise the card fades out like Busking's.
  function finish(now = false) {
    if (current !== handle) return;
    current = null;
    listeners.abort();
    const close = () => { dialog.close(); dialog.remove(); };
    if (now) close();
    else { dialog.classList.add('is-leaving'); win.setTimeout(close, 180); }
  }

  async function connect() {
    const wallet = win.decentCanopyWallet;
    if (!win.ethereum) { lastError = '🦊 No browser wallet found'; render(); return; }
    if (!wallet?.address) { doc.getElementById('wallet-connect-button')?.click(); return; }
    try { await win.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x2105' }] }); }
    catch (error) { lastError = `⛓️ ${error.shortMessage || error.message || 'Switch to Base in your wallet'}`; render(); }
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
    if (busy || preview) return;
    if (!campaigns.viewer()) { await connect(); return; }
    if (!chosen) return;
    busy = true;
    lastError = '';
    render();
    try {
      await campaigns.withBusy(() => campaigns.join(invite.campaignId, chosen));
      dialog.classList.add('is-welcomed');
    } catch (error) {
      lastError = error.shortMessage || error.message || 'Could not join';
      console.warn('[Canopy inviter]', error);
    } finally {
      busy = false;
      render();
    }
  });
  win.addEventListener('decentcanopy:wallet-change', () => { lastError = ''; render(); }, { signal: listeners.signal });
  win.addEventListener('decentcanopy:canopy-campaigns', () => { if (!busy) render(); }, { signal: listeners.signal });

  const handle = { dialog, close: finish, render };
  current = handle;
  loading = !campaigns.state();
  doc.body.append(dialog);
  render();
  dialog.showModal();
  (view === 'path' ? path.querySelector('button') : chipBox.querySelector('[tabindex="0"]') || confirm)?.focus();
  void creators().then(index => { creatorIndex = index; creatorLoaded = true; pathKey = ''; if (current === handle) render(); });
  if (loading) {
    void campaigns.refresh().catch(error => console.warn('[Canopy inviter]', error))
      .finally(() => { loading = false; if (current === handle) render(); });
  }
  return handle;
}
