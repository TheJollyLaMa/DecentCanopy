import { NFT } from './creator-history-index.mjs';
import { activeListings, withBase } from './creator-history-reader.mjs';
import { projectInventory } from './creator-sale-inventory.mjs';
import { projectBuyerSupported, openProjectCheckout } from './creator-sale-checkout.mjs';

// A seller's own escrowed reservation is evidence they control editions of
// this series. ERC-1155s have no per-copy serial number or exclusive owner.
export async function recipientOffer(fact, eth, {
  listings = wallet => withBase(eth, async p => activeListings(p, eth, wallet, { blockTag: await p.getBlockNumber() })),
  inventory = projectInventory,
} = {}) {
  if (fact.state !== 'former' || !fact.recipient || fact.exit?.to !== fact.recipient) return { message: 'Recipient not verified.' };
  const seller = fact.recipient, id = fact.exit.tokenId;
  const active = (await listings(seller)).filter(l => l.tokenId === id);
  if (!active.length) return { message: 'No active seller-specific listing from this recipient in the checked Market.' };
  const primary = active.filter(l => l.creator === seller);
  if (!primary.length) return { message: 'The recipient has a resale listing. Direct checkout cannot verify non-creator sellers yet.' };
  const result = await inventory(seller);
  const row = result.rows.find(r => r.tokenId === id && r.collection?.toLowerCase() === NFT &&
    primary.some(l => l.id === r.listingId) && projectBuyerSupported(r));
  if (!row || result.record.wallet.toLowerCase() !== seller || result.expiresAt <= Date.now()) {
    return { message: 'No fresh, funded listing from this recipient supports direct checkout.' };
  }
  return { seller, row, expiresAt: result.expiresAt };
}

export function reofferControl(fact, eth, make) {
  const root = make('div'), check = make('button', 'Check recipient’s listing'), note = make('small');
  note.setAttribute('role', 'status');
  root.append(check, note);
  check.onclick = async () => {
    check.disabled = true; note.textContent = 'Checking this recipient’s seller inventory…';
    try {
      const offer = await recipientOffer(fact, eth);
      if (!root.isConnected) return;
      if (!offer.row) { note.textContent = offer.message; check.disabled = false; return; }
      const r = offer.row, price = `${eth.formatUnits(r.priceUnits, r.decimals).replace(/\.0$/, '')} ${r.symbol}`;
      const buy = make('button', `Repurchase one · ${price}`);
      buy.onclick = () => {
        if (!root.isConnected || Date.now() >= offer.expiresAt) {
          buy.remove(); check.disabled = false; note.textContent = 'Listing check expired.'; return;
        }
        openProjectCheckout(offer.seller, r, buy);
      };
      check.disabled = true; root.append(buy);
      note.textContent = `Recipient’s funded listing #${r.listingId} · same series, not a uniquely identifiable copy · Base gas extra.`;
      setTimeout(() => { buy.remove(); check.disabled = false; if (root.isConnected) note.textContent = 'Listing check expired.'; },
        Math.max(0, offer.expiresAt - Date.now()));
    } catch { note.textContent = 'Recipient’s listing could not be verified. No checkout available.'; check.disabled = false; }
  };
  return root;
}
