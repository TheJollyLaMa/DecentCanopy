// Decent wallet display for a wallet with no known name or ENS: first 6, four breathing ENS icons, last 4.
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const BREATHE = '<img class="ens-home-breathe" src="assets/Ens_Eth_Breathe.gif" alt="" width="14" height="14">';

export const walletHtml = address => `<span class="wallet-short" title="${esc(address)}">${esc(String(address).slice(0, 6))}${BREATHE.repeat(4)}${esc(String(address).slice(-4))}</span>`;

// Who a wallet is: avatar (🌱 without one), then the creator's name, else their ENS name, else the wallet display.
// With detail, a creator's name is followed by their ENS name or wallet, for payout views where the address matters.
export function personHtml({ wallet = '', name = '', ens = '', art = '', detail = false }) {
  const id = ens ? esc(ens) : walletHtml(wallet);
  return `${art ? `<img src="${esc(art)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span aria-hidden="true">🌱</span>'}` +
    `${name ? `${esc(name)}${detail ? ` <span class="cc-person-id">${id}</span>` : ''}` : wallet ? id : ''}`;
}
