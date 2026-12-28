// One-press "reopen this exact page in a wallet app" links for phones without a browser wallet,
// plus the EIP-6963 wallet icon filter. Shared by the header (decent-head.js) and the referral card.
// MetaMask: adapted from TheJollyLaMa/DecentHead js/components/Header/WalletConnect.js (WalletConnect.renderState,
// 50fe37f6, Apache-2.0), moved to the documented host: https://link.metamask.io/dapp/{dappUrl}, the URL without its
// protocol (docs.metamask.io/metamask-connect/evm/guides/metamask-exclusive/use-deeplinks).
// Coinbase Wallet: https://go.cb-w.com/dapp?cb_url={percent-encoded URL}
// (docs.cloud.coinbase.com/wallet-sdk/docs/deep-link-into-dapp-browser).

/** Wallet-app browser links that keep the full URL, including ?canopyReferral=…&ref=… and the hash. */
export function walletAppLinks(href) {
  let url;
  try { url = new URL(href); } catch { return []; }
  if (url.protocol !== 'https:') return [];
  return [
    { id: 'metamask', icon: '🦊', name: 'MetaMask', href: `https://link.metamask.io/dapp/${url.host}${url.pathname}${url.search}${url.hash}` },
    { id: 'coinbase', icon: '🔵', name: 'Coinbase Wallet', href: `https://go.cb-w.com/dapp?cb_url=${encodeURIComponent(url.href)}` },
  ];
}

/** Phones and tablets open wallet apps; desktops get an install hint instead. */
export const isPhone = (win = globalThis) => !!win.matchMedia?.('(pointer: coarse)').matches ||
  /Android|iPhone|iPad|iPod/i.test(win.navigator?.userAgent || '');

/** EIP-6963 icon, kept only as a data:image/ or https: URL for an <img src>; anything else is dropped. */
export function walletIcon(value) {
  if (typeof value !== 'string') return '';
  if (/^data:image\//i.test(value)) return value;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : '';
  } catch { return ''; }
}

/** The no-wallet row: wallet-app buttons on phones, a short install hint on desktops. */
export function walletAppRow(doc, href = doc.defaultView.location.href) {
  const row = doc.createElement('span');
  row.className = 'wallet-apps';
  const links = isPhone(doc.defaultView) ? walletAppLinks(href) : [];
  if (!links.length) {
    row.textContent = '🧩 No browser wallet found · install one (e.g. MetaMask), then reload';
    return row;
  }
  row.append(Object.assign(doc.createElement('span'), { className: 'wallet-apps-label', textContent: '📱 Open in your wallet app' }));
  for (const link of links) {
    const a = Object.assign(doc.createElement('a'), { className: 'wallet-app-link', href: link.href, textContent: `${link.icon} ${link.name}` });
    a.dataset.walletApp = link.id;
    row.append(a);
  }
  return row;
}
