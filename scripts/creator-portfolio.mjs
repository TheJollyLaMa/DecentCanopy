import { canopySupporters } from './canopy-emblems.mjs';

// 🔳 loads the QR module (and its vendored library) only when pressed.
export function openQr(button, message) {
  return import('./creator-qr.mjs').then(m => m.qrButtonClick(button)).catch(error => {
    console.warn('[Canopy QR]', error);
    if (message) message.textContent = `⚠️ QR unavailable · ${error.message}`;
  });
}

function mount(root) {
  const header = root.querySelector('.creator-passport'), portfolio = root.querySelector('.creator-portfolio');
  if (!header || !portfolio || header.dataset.ready) return;
  header.dataset.ready = 'true';
  const message = header.querySelector('[role=status]');
  header.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.profileInfo) {
      const opening = button.getAttribute('aria-expanded') !== 'true';
      for (const item of header.querySelectorAll('[data-profile-info]')) {
        const on = opening && button === item;
        item.setAttribute('aria-expanded', String(on));
        header.querySelector(`#${item.getAttribute('aria-controls')}`).hidden = !on;
      }
    } else if (button.hasAttribute('data-profile-share')) document.getElementById('share-details-view').click();
    else if (button.dataset.qrEntity) void openQr(button, message);
    else if (button.hasAttribute('data-profile-account')) {
      button.disabled = true;
      try { await window.CanopyWalletAccounts.selectAccount(); }
      catch (error) { message.textContent = error.code === 4001 ? 'Wallet choice cancelled.' : `Wallet not changed. ${error.message}`; }
      finally { button.disabled = false; }
    } else if (button.dataset.copyRabbitHole) {
      try { await navigator.clipboard.writeText(button.dataset.copyRabbitHole); message.textContent = 'Rabbit Hole invite copied.'; }
      catch { window.prompt('Copy the Rabbit Hole invite:', button.dataset.copyRabbitHole); }
    }
  });
  portfolio.addEventListener('click', event => {
    const button = event.target.closest('[data-qr-entity]');
    if (button) void openQr(button, message);
  });
  const cards = [...portfolio.querySelectorAll('.creator-project-card')];
  for (const card of cards) card.addEventListener('toggle', () => {
    if (!card.open) return;
    for (const other of cards) if (other !== card) other.open = false;
    if (card.hasAttribute('data-office-card')) return;
    if (!card.dataset.mounted) {
      card.dataset.mounted = 'true';
      window.CanopyMintedSeries?.mount(card);
    }
    void window.CanopyProjectSales?.mount(card);
  });
  portfolio.querySelector('[data-filter-projects]')?.addEventListener('input', event => {
    const term = event.target.value.trim().toLowerCase();
    for (const card of cards) {
      card.hidden = !card.dataset.search.includes(term);
      if (card.hidden) card.open = false;
    }
    portfolio.querySelector('[data-no-projects]').hidden = cards.some(c => !c.hidden);
  });
  const preview = portfolio.querySelector('.creator-tree-preview');
  preview?.addEventListener('animationend', () => { preview.dataset.settled = 'true'; }, { once: true });
  if (preview) for (const item of canopySupporters) {
    const img = document.createElement('img');
    img.src = item.icon; img.alt = ''; img.dataset.size = item.size;
    img.style.left = `${item.at[0]}%`; img.style.top = `${item.at[1]}%`; img.style.setProperty('--accent',item.accent);
    preview.append(img);
  }
  const office = portfolio.querySelector('.creator-office-tile'), video = office?.querySelector('video');
  if (video) {
    const play = () => {
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) video.play().catch(error => {
        if (error.name !== 'AbortError') console.warn('[Canopy Office preview]', error.message);
      });
    };
    office.addEventListener('pointerenter', play);
    office.addEventListener('focus', play);
    office.addEventListener('pointerleave', () => video.pause());
    office.addEventListener('blur', () => video.pause());
    play();
  }
}
window.CanopyCreatorPortfolio = { mount };
const current = document.querySelector('#details-content');
if (current) mount(current);
