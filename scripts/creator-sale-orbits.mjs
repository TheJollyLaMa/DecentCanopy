import { forgetInventory, readOrbit } from './creator-sale-inventory.mjs';
import { openProjectCheckout, pendingCheckouts } from './creator-sale-checkout.mjs';
import { element, listingKey, projectFace, saleCard } from './creator-sale-card.mjs';
import { projectEmblem } from './canopy-emblems.mjs';
import { ownedBadge } from './edition-wallet.mjs';
import { shareEdition } from './edition-share.mjs';
import { basketCoin, forgetBaskets, mapBaskets, openBasket, paintCoin } from './basket-detail.mjs';

export function orbitWallet(node) {
  const wallet = node.creatorRecord?.wallet;
  return node.kind === 'creator' && !node.creatorDraft && node.creatorCid &&
    /^0x[0-9a-f]{40}$/.test(wallet) && !/^0x0{40}$/.test(wallet) && node.id === `decent-creator:${wallet}` ? wallet : null;
}

// Only an issuer's own sale coin can anchor the edition's historical evidence.
export function orbitSlots(rows, editions, resales = []) {
  const pending = new Map(editions.map(n => [n.id, n]));
  const slots = rows.slice(0, 16).map(row => {
    const id = `supporter-edition:8453:${row.collection.toLowerCase()}:${row.tokenId}`;
    const edition = pending.get(id);
    pending.delete(id);
    return { row, edition, key:listingKey(row) };
  });
  return [...slots, ...resales.slice(0,16).map(row => ({row,key:listingKey(row),resale:true}))];
}
const ownOffers = v => (v.data?.rows || []).filter(r => r.seller?.toLowerCase() === v.wallet);
const offers = v => [...ownOffers(v), ...(v.data?.resales || [])];

// baskets: every live DecentBaskets basket; each orbits its maker beside the editions.
export function createSaleOrbits(wrap, read = readOrbit, repaint = () => {}, baskets = mapBaskets) {
  const views = new Map();
  let automaticCheckUsed = false, inspecting, selected, trigger, card, awaited;
  const dialog = element('dialog', '', 'creator-sale-dialog sale-gallery');
  const heading = element('h2');
  heading.id = 'creator-sale-heading';
  dialog.setAttribute('aria-labelledby', heading.id);
  const close = element('button', '×', 'sale-close'); close.setAttribute('aria-label', 'Close');
  const header = element('header'), content = element('div');
  header.append(heading, close); dialog.append(header, content); document.body.append(dialog);
  close.onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    const v = inspecting;
    dialog.querySelector('.buy-receipt')?.remove();
    dialog.querySelector('.buy-receipt-toast')?.remove();
    inspecting = null; card = null; content.replaceChildren();
    if (v && !v.root.hidden) (trigger?.isConnected ? trigger : v.badge).focus({ preventScroll: true });
    else wrap.querySelector('canvas')?.focus({ preventScroll: true });
    if (v?.root.hidden) dispose(v);
  });

  function fresh(v) { return v.state === 'ready' && v.data?.expiresAt > Date.now(); }
  function render(v) {
    const previouslyFocused = content.contains(document.activeElement);
    heading.textContent = `${v.name} · Editions`;
    content.replaceChildren(); card = null;
    const rows = offers(v);
    const current = rows.find(row => listingKey(row) === selected);
    if (rows.length) {
      const select = element('select'); select.setAttribute('aria-label', 'Supporter edition');
      if (!current) select.add(new Option('Choose an available edition', ''));
      for (const r of rows) {
        const label = `${projectEmblem(r)?.name || r.title} · ${r.story?.version || `Edition #${r.tokenId}`}`;
        const prefix = v.data?.resales?.includes(r) ? 'Holder resale · ' : '';
        select.add(new Option(prefix+(rows.filter(s => s.tokenId === r.tokenId).length > 1 ? `${label} · offer ${r.listingId}` : label), listingKey(r)));
      }
      select.value = current ? selected : '';
      select.onchange = () => { selected = select.value; render(v); content.querySelector('select')?.focus(); };
      content.append(select);
    }
    if (v.baskets.length) {
      const shelf = element('div', '', 'sale-baskets');
      shelf.setAttribute('role', 'group'); shelf.setAttribute('aria-label', 'Baskets');
      for (const b of v.baskets) {
        const open = element('button', `🧺 ${b.name}`, 'toolbar-btn');
        open.dataset.basket = b.id; open.setAttribute('aria-haspopup', 'dialog');
        open.onclick = () => openBasket(b, open);
        shelf.append(open);
      }
      content.append(shelf);
    }
    if (current) {
      card = saleCard(current.issuer || v.wallet, current, () => fresh(v) && inspecting === v && selected === listingKey(current), () => load(v));
      content.append(card.card);
    }
    const status = element('p', '', 'sale-status');
    status.setAttribute('role', 'status');
    content.append(status);
    const check = element('button', 'Check inventory', 'toolbar-btn');
    check.dataset.check = ''; check.onclick = () => load(v); content.append(check);
    for (const p of pendingCheckouts(v.wallet)) {
      const resume = element('button', `Verify pending receipt #${p.listingId}`, 'toolbar-btn');
      resume.onclick = () => openProjectCheckout(v.wallet, null, resume, p); content.append(resume);
    }
    notice(v);
    if (previouslyFocused) (content.querySelector('select') || close).focus({ preventScroll: true });
  }
  function notice(v) {
    if (inspecting !== v) return;
    if (!fresh(v)) card?.expire();
    if (card) card.check.disabled = v.state === 'loading';
    const check = content.querySelector('[data-check]'), status = content.querySelector('.sale-status');
    if (!check || !status) return;
    check.hidden = !!card || v.state === 'loading' || (fresh(v) && offers(v).length > 0);
    status.textContent = v.state === 'loading' ? 'Checking Base…' : v.state === 'failed' ? 'Availability could not be verified.' :
      v.state === 'expired' && !card ? 'Check again for current listings.' :
      fresh(v) && v.data.rows.some(r=>!r.seller) ? 'Some escrow listings have no verified seller and are not shown here.' :
      fresh(v) && !offers(v).length ? 'No editions for sale right now.' :
      fresh(v) && !card && selected ? 'That listing is no longer available.' : '';
  }
  function inspect(v, key, opener) {
    trigger = opener; inspecting = v;
    selected = key || (offers(v).length ? listingKey(offers(v)[0]) : null);
    render(v);
    if (!dialog.open) dialog.showModal();
    if (!fresh(v)) void load(v);
  }
  function paint(v) {
    const rows = fresh(v) ? offers(v) : [];
    const slots = orbitSlots(fresh(v) ? ownOffers(v) : [], v.editions, fresh(v) ? v.data.resales : []), limit = slots.length;
    const ring = slots.filter(s=>!s.resale).length, around = ring + v.baskets.length;
    const turn = i => around <= 1 ? 0 : -140 + i * 280 / (around - 1);
    v.distance = Math.max(66, around * 9.6);
    v.root.style.setProperty('--spread', `${v.distance}px`);
    v.root.dataset.count = String(limit + v.baskets.length);
    v.badge.textContent = v.state === 'loading' ? 'Checking…' : rows.length && !wrap.closest('.whole-mode') ? `Editions · ${rows.length}` : 'Editions';
    v.badge.setAttribute('aria-label', `${v.name}: Editions · ${rows.length ? `${rows.length} verified listings` : 'check Supporter listings'}${
      v.baskets.length ? ` · ${v.baskets.length} basket${v.baskets.length === 1 ? '' : 's'}` : ''}`);
    const coins = new Map([...v.root.querySelectorAll('.creator-sale-coin')].map(c => [c.dataset.key, c]));
    v.rail.hidden = ring === limit;
    slots.forEach(({ row:r, edition, key, resale }, i) => {
      const emblem = r && projectEmblem(r);
      let coin = coins.get(key);
      if (!coin) {
        coin = element('button', '', 'creator-sale-coin'); coin.dataset.key = key;
        coin.append(r || edition.image ? projectFace(r || { title:edition.name, projectImage:edition.image }) :
          element('span', `#${edition.id.split(':').at(-1)}`, 'sale-project-face'));
        if (r) coin.setAttribute('aria-haspopup', 'dialog');
        coin.onclick = r ? () => inspect(v, key, coin) : () => window.dispatchEvent(new CustomEvent('decentcanopy:focus-entity', {detail:key}));
        const frame = element('div','','orbit-coin-frame');
        frame.append(coin,shareEdition(r)); (resale ? v.rail : v.coins).append(frame);
        const parts = edition?.id.split(':');
        ownedBadge(coin, r?.collection || parts?.[2], r?.tokenId || parts?.[3]);
      }
      coins.delete(key);
      const angle = resale ? 0 : turn(i);
      coin.parentElement.style.setProperty('--angle', `${angle}deg`); coin.parentElement.style.setProperty('--back', `${-angle}deg`);
      coin.style.setProperty('--sale-accent', emblem?.accent || '#9fffd5');
      coin.dataset.size = emblem?.size || 'medium';
      if (edition) coin.dataset.edition = edition.id; else delete coin.dataset.edition;
      coin.title = r ? `${emblem?.name || r.title} · edition #${r.tokenId} · ${window.ethers.formatUnits(r.priceUnits, r.decimals)} ${r.symbol}` : `${edition.name} · view supporter connections`;
      coin.setAttribute('aria-label', r ? `${coin.title}, listing #${r.listingId}` : coin.title);
    });
    v.baskets.forEach((basket, i) => {
      const key = `basket:${basket.id}`;
      let coin = coins.get(key);
      if (!coin) {
        coin = basketCoin(basket);
        coin.onclick = () => openBasket(v.baskets.find(b => b.id === basket.id) || basket, coin);
        const frame = element('div', '', 'orbit-coin-frame is-basket');
        frame.append(coin); v.coins.append(frame);
      } else paintCoin(coin, basket);
      coins.delete(key);
      const angle = turn(ring + i);
      coin.parentElement.style.setProperty('--angle', `${angle}deg`); coin.parentElement.style.setProperty('--back', `${-angle}deg`);
      coin.classList.toggle('is-new', v.fresh === basket.id);
    });
    for (const coin of coins.values()) {
      if (coin.parentElement.contains(document.activeElement)) v.badge.focus({ preventScroll: true });
      coin.parentElement.remove();
    }
    repaint();
  }
  function expire(v) {
    if (v.state !== 'ready') return;
    v.state = 'expired'; paint(v); notice(v);
  }
  async function load(v) {
    if (document.hidden || !v.root.isConnected || v.state === 'loading') return;
    clearTimeout(v.expireTimer);
    const request = v.request = Symbol();
    v.state = 'loading'; paint(v); notice(v);
    try {
      const result = await read(v.wallet);
      if (!v.root.isConnected || request !== v.request) return;
      if (!(result.expiresAt > Date.now())) throw new Error('Base inventory expired');
      v.data = result; v.state = 'ready'; paint(v);
      if (inspecting === v) {
        if (!selected && offers(v).length) selected = listingKey(offers(v)[0]);
        render(v);
      }
      v.expireTimer = setTimeout(() => expire(v), result.expiresAt - Date.now());
    } catch (error) {
      if (!v.root.isConnected || request !== v.request) return;
      console.warn('[Canopy sale orbit]', error);
      v.state = 'failed'; paint(v); notice(v);
    }
  }
  // One shared read for every orbit; a maker's baskets stay with the maker after a resale.
  async function loadBaskets(v) {
    const request = v.basketRequest = Symbol();
    try {
      const list = (await baskets()).filter(b => b.maker === v.wallet);
      if (request !== v.basketRequest || !v.root.isConnected) return null;
      const before = v.baskets.map(b => `${b.id}:${b.listPrice}`).join();
      v.baskets = list;
      if (before !== list.map(b => `${b.id}:${b.listPrice}`).join()) {
        paint(v);
        if (inspecting === v) render(v);
      }
      return list;
    } catch (error) {
      console.warn('[Canopy basket orbit]', error);
      return null;
    }
  }
  // A just-minted basket: reread until Base shows it, then open the ring and pulse the new coin.
  async function spotlight(v, id, tries = 0) {
    clearTimeout(v.spotTimer);
    const list = await loadBaskets(v);
    if (!v.root.isConnected) return;
    if (id && !list?.some(b => b.id === id) && tries < 6) {
      v.spotTimer = setTimeout(() => { forgetBaskets(); void spotlight(v, id, tries + 1); }, 4000);
      return;
    }
    v.fresh = list?.some(b => b.id === id) ? id : null; v.spotlit = true;
    paint(v); highlight(v, v.inside);
    v.spotTimer = setTimeout(() => { v.spotlit = false; v.fresh = null; paint(v); highlight(v, v.inside); }, 9000);
  }
  window.addEventListener('decentcanopy:baskets-changed', event => {
    const maker = String(event.detail?.maker || '').toLowerCase(), id = event.detail?.id == null ? null : String(event.detail.id);
    forgetBaskets();
    const v = views.get(maker);
    awaited = v ? null : { maker, id, until: Date.now() + 60_000 };
    if (v) void spotlight(v, id);
    for (const other of views.values()) if (other !== v) void loadBaskets(other);
  });
  function highlight(v, on) {
    const expanded = on || v.root.matches(':focus-within') || inspecting === v || !!v.spotlit;
    if (v.root.classList.contains('expanded') !== expanded) { v.root.classList.toggle('expanded', expanded); repaint(); }
    if (expanded && ['idle', 'expired'].includes(v.state) && !v.intentTimer) {
      v.intentTimer = setTimeout(() => { v.intentTimer = 0; void load(v); }, 180);
    } else if (!expanded) { clearTimeout(v.intentTimer); v.intentTimer = 0; }
  }
  // Use the same continuous disk across canvas and DOM targets without
  // overlaying a hit shield that would steal map clicks, zoom or drag.
  wrap.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch' || e.buttons) return;
    const rect = wrap.getBoundingClientRect();
    for (const v of views.values()) {
      if (v.root.hidden) continue;
      const d = Math.hypot(e.clientX - rect.left - v.x, e.clientY - rect.top - v.y);
      const expanded = v.root.classList.contains('expanded'), rail = expanded && !v.rail.hidden && v.rail.getBoundingClientRect();
      const inRailPath = rail && e.clientX >= rail.left-5 && e.clientX <= rail.right+5 && e.clientY >= rect.top+v.y && e.clientY <= rail.bottom+5;
      v.inside = d <= (expanded ? Math.max(v.distance, v.radius + 27) + 25 : v.radius + 8) || inRailPath || v.root.contains(e.target);
      highlight(v, v.inside);
    }
  }, { passive: true });
  wrap.addEventListener('pointerleave', () => {
    for (const v of views.values()) { v.inside = false; highlight(v, false); }
  });
  wrap.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || dialog.open || !e.target.closest('.creator-sale-orbit')) return;
    wrap.querySelector('canvas')?.focus({preventScroll:true});
    for (const v of views.values()) { v.inside = false; highlight(v,false); }
  });
  window.addEventListener('decentcanopy:listings-changed', event => {
    for (const wallet of new Set([event.detail?.wallet,event.detail?.seller].filter(Boolean).map(s=>s.toLowerCase()))) {
      const v = views.get(wallet); forgetInventory(wallet);
      if (v) { clearTimeout(v.expireTimer); v.state = 'idle'; v.data = null; void load(v); }
    }
  });
  function make(node, wallet) {
    const root = element('div', '', 'creator-sale-orbit'), badge = element('button', 'Editions', 'creator-sale-badge');
    root.setAttribute('role', 'group'); root.setAttribute('aria-label', `${node.name} sale orbit`);
    badge.setAttribute('aria-haspopup', 'dialog');
    const coins = element('div'), rail = element('div','','sale-resale-rail');
    rail.setAttribute('role','group'); rail.setAttribute('aria-label','For sale from other creators');
    root.append(badge, coins, rail); wrap.append(root);
    const v = { wallet, name: node.name, root, badge, coins, rail, state: 'idle', editions:[], baskets:[] };
    badge.onclick = () => inspect(v, null, badge);
    root.addEventListener('focusin', () => highlight(v, true));
    root.addEventListener('focusout', () => queueMicrotask(() => highlight(v, v.inside || root.matches(':focus-within'))));
    paint(v); views.set(wallet, v);
    if (awaited?.maker === wallet && awaited.until > Date.now()) { void spotlight(v, awaited.id); awaited = null; }
    else void loadBaskets(v);
    return v;
  }
  function dispose(v) {
    clearTimeout(v.expireTimer); clearTimeout(v.intentTimer); clearTimeout(v.spotTimer); v.basketRequest = null;
    v.root.remove(); views.delete(v.wallet);
  }
  return function sync(places) {
    const seen = new Set(), anchors = new Map();
    let bounds;
    for (const { node, x, y, radius, hovered, editions, badge, width, height } of places) {
      const wallet = orbitWallet(node);
      if (!wallet) continue;
      const v = views.get(wallet) || make(node, wallet);
      if (editions !== v.editions && (editions?.length || v.editions.length)) { v.editions = editions || []; paint(v); }
      seen.add(wallet); v.root.hidden = false; v.x = x; v.y = y;
      const position = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      if (v.root.style.transform !== position) v.root.style.transform = position;
      const r = Math.round(radius);
      if (v.radius !== r) { v.radius = r; v.root.style.setProperty('--node-r', `${r}px`); }
      if (badge) {
        v.root.style.setProperty('--badge-x',`${badge.x-Math.round(x)}px`);
        v.root.style.setProperty('--badge-y',`${badge.y-Math.round(y)}px`);
        // Near an edge or another creator the badge opens the same complete
        // gallery instead of expanding inaccessible coins off the canvas.
        const extent=Math.max(v.distance,r+27)+32;
        const railClipped = !v.rail.hidden && (y+extent+55>height || Math.min(x,width-x)<Math.min(160,innerWidth*.4));
        const tight = x<extent || y<extent || x+extent>width || y+extent>height ||
          railClipped || places.some(p=>p.node!==node && Math.hypot(p.badge.x-x,p.badge.y-y)<extent+38);
        v.root.toggleAttribute('data-compact',tight);
      }
      if (v.centerHover !== hovered) { v.centerHover = hovered; highlight(v, hovered || v.inside); }
      if (v.state === 'ready' && !fresh(v)) expire(v);
      if (v.editions.length && !v.root.hasAttribute('data-compact')) {
        bounds ||= wrap.querySelector('canvas').getBoundingClientRect();
        for (const coin of v.coins.querySelectorAll('[data-edition]')) {
          const box = coin.getBoundingClientRect();
          anchors.set(coin.dataset.edition, { x:box.left + box.width/2 - bounds.left, y:box.top + box.height/2 - bounds.top });
          if (coin.parentElement.getAnimations().some(a => a.playState === 'running')) repaint();
        }
      }
    }
    for (const [wallet, v] of views) if (!seen.has(wallet)) {
      if (inspecting === v) v.root.hidden = true; else dispose(v);
    }
    if (!automaticCheckUsed && !document.hidden && views.size === 1) {
      automaticCheckUsed = true; void load(views.values().next().value);
    }
    return anchors;
  };
}
