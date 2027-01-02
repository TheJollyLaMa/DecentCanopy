// 🤝 For You: "Your introductions this week (N)" with one link to the member's report.
// Reads data/introductions.json (written by tools/introductions, published when the steward merges the weekly PR).
export const REPO_URL = 'https://github.com/TheJollyLaMa/DecentCanopy';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const tip = (lines, label) => `<span data-cc-tip="${esc(JSON.stringify(lines))}" data-cc-tip-label="${esc(label)}"></span>`;
const lower = value => String(value || '').toLowerCase();

/** The For You item for one wallet, or null: only for a published week and a member with at least one introduction. */
export function introductionsItem(index, wallet, { repoUrl = REPO_URL } = {}) {
  const me = lower(wallet);
  if (!me || index?.published !== true || !index.week) return null;
  const member = (index.members || []).find(m => lower(m.wallet) === me);
  const count = Number(member?.count) || 0;
  if (!member?.report || count < 1) return null;
  const href = `${repoUrl}/blob/main/${member.report.split('/').map(encodeURIComponent).join('/')}`;
  const html = `<article class="cc-card introductions-card"><header class="cc-card-head"><span class="cc-kind" aria-hidden="true">🤝</span>
    <strong>Your introductions this week (${count})</strong>${tip(['🔎 Each week the Agency reads the public repos on the Canopy map',
    '🤝 It suggests people whose working code fits where you are heading, and where yours fits theirs',
    '🌿 Suggestions only: act on what helps, ignore the rest', '📄 Your report is public on GitHub'], 'What are introductions?')}</header>
    <p class="cc-meta">📅 ${esc(index.week)} · from ${esc(index.reader?.repos ?? 'the')} public repos</p>
    <a class="introductions-link" href="${esc(href)}" target="_blank" rel="noopener">📖 Open my introductions</a></article>`;
  return { wallet: me, key: `introductions:${index.week}:${count}`, html, ping: '🤝 Your introductions this week ✨' };
}

export function mountIntroductions({ win = window, fetchImpl = (...args) => win.fetch(...args), url = 'data/introductions.json' } = {}) {
  const store = win.DecentForYouItems ||= new Map();
  let index = null;
  const viewer = () => { const w = win.decentCanopyWallet; return w?.address && w.chainId === 8453 ? lower(w.address) : ''; };
  const render = () => {
    const item = introductionsItem(index, viewer());
    store.set('introductions', item ? [item] : []);
    win.dispatchEvent(new win.CustomEvent('decentcanopy:for-you-items'));
  };
  win.addEventListener('decentcanopy:wallet-change', render);
  const ready = (async () => {
    try {
      const response = await fetchImpl(url, { cache: 'no-store' });
      if (response.ok) index = await response.json();
    } catch (error) { console.warn('[Canopy introductions]', error); }
    render();
  })();
  return { render, ready };
}
