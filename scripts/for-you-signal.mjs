const GIFT_PING = '🎁 A gift is waiting for you ✨';

// New cards light the right ankh once. Cards marked `waiting` (e.g. sale money still to withdraw)
// keep the badge, glow and ping lit after being seen, until the waiting item disappears.
export function forYouSignal({ gifts = [], extras = [], seen = new Set(), giftKey, giftNeedsAnswer = () => false }) {
  const unseenGifts = gifts.filter(g => !seen.has(giftKey(g))), unseenExtras = extras.filter(item => !seen.has(item.key));
  const waiting = extras.filter(item => item.waiting);
  const count = new Set([...unseenGifts, ...gifts.filter(giftNeedsAnswer)]).size + new Set([...unseenExtras, ...waiting]).size;
  const unseen = [...unseenGifts.map(giftKey), ...unseenExtras.map(item => item.key)];
  const lit = unseen.length > 0 || waiting.length > 0;
  // Receipts can arrive after the balance was seen. Count them without replacing the withdrawal amount.
  const next = unseenExtras.find(item => !waiting.length || !item.key.startsWith('sale:')) || waiting[0];
  const ping = unseenGifts.length ? GIFT_PING : next?.ping || GIFT_PING;
  return { count, unseen, lit, ping };
}
