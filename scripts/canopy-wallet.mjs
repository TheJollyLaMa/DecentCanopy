// The header may republish an equal wallet object (e.g. after a purchase refresh), so signed
// flows compare the account and chain rather than object identity.
export const sameWallet = (live, current) => !!live?.address && !!current?.address &&
  live.address.toLowerCase() === current.address.toLowerCase() && live.chainId === current.chainId;

// Standalone panels may run without the header. A missing selected extension is not permission to use another.
export const walletProvider = (win = window) => 'provider' in (win.CanopyWalletAccounts || {}) ? win.CanopyWalletAccounts.provider : win.ethereum;

// Names the wallet a request goes to (e.g. "Ambire", "MetaMask") for prompts; unnamed wallets are "your wallet".
export function walletName(win = window, provider = walletProvider(win)) {
  const entry = provider && win.CanopyWalletAccounts?.available?.().find(option => option.provider === provider);
  return entry?.name && entry.name !== 'Browser wallet' ? entry.name : 'your wallet';
}

// Shown when no wallet is injected: any EIP-1193 wallet works, desktop extension or in-wallet browser.
export const NO_WALLET = 'Enable a browser wallet such as Ambire or MetaMask, or open this page in your wallet’s browser.';

export async function campaignWallet(win) {
  const current = win.decentCanopyWallet, raw = walletProvider(win);
  if (!current?.address || current.chainId !== 8453 || !raw) throw new Error('Connect your wallet on Base using the header');
  const provider = new win.ethers.BrowserProvider(raw);
  const signer = await provider.getSigner();
  const check = async () => {
    const [accounts, chain, address] = await Promise.all([
      raw.request({ method: 'eth_accounts' }), raw.request({ method: 'eth_chainId' }), signer.getAddress(),
    ]);
    if (raw !== walletProvider(win) || !sameWallet(win.decentCanopyWallet, current) || Number(chain) !== 8453 ||
        accounts[0]?.toLowerCase() !== current.address.toLowerCase() || address.toLowerCase() !== current.address.toLowerCase())
      throw new Error('Wallet or Base network changed; refresh before continuing');
  };
  await check();
  return { address: current.address, signer, provider, ethers: win.ethers, check };
}
