const lookups = new Map();
function lookup(win, key, read) {
  if (!win.ethers) return Promise.resolve('');
  const now = Date.now();
  for (const [key, entry] of lookups) if (entry.until <= now) lookups.delete(key);
  if (!lookups.has(key)) {
    const result = (async () => {
      const request = new win.ethers.FetchRequest('https://ethereum-rpc.publicnode.com');
      request.timeout = 15000;
      const provider = new win.ethers.JsonRpcProvider(request, 1, { staticNetwork: true });
      try { return await read(provider) || ''; } finally { provider.destroy(); }
    })().catch(error => { lookups.delete(key); console.warn('[Canopy ENS]', error); return ''; });
    lookups.set(key, { until: now + 300000, result });
  }
  return lookups.get(key).result;
}
// ethers checks that the reverse name resolves forward to the same wallet.
export const ensNameOf = (win, wallet) => lookup(win, `name:${wallet.toLowerCase()}`, provider => provider.lookupAddress(wallet.toLowerCase()));
export const ensWalletOf = (win, name) => lookup(win, `wallet:${name}`, provider => provider.resolveName(win.ethers.ensNormalize(name)));
