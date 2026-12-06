import { readOrbit } from './creator-sale-inventory.mjs';
import { element, saleCard } from './creator-sale-card.mjs';
import { createSaleOrbits } from './creator-sale-orbits.mjs';

window.CanopyProjectSales = {
  createSaleOrbits,
  async mount(root) {
    const targets = [...root.querySelectorAll('[data-project-sales]')];
    if (!targets.length) return;
    const notice = text => targets.forEach(target => { if (target.isConnected) target.textContent = text; });
    const retry = () => window.CanopyProjectSales.mount(root);
    notice('Checking editions…');
    try {
      const wallet = targets[0].dataset.creatorWallet;
      const { record, rows, expiresAt } = await readOrbit(wallet);
      if (targets.some(t => t.dataset.creatorWallet !== wallet || !record.projects.some(p => p.key === t.dataset.projectKey))) {
        throw new Error('Displayed projects are no longer in this creator’s current signed public profile');
      }
      for (const target of targets) {
        if (!target.isConnected) continue;
        const offers = rows.filter(row => row.projectKey === target.dataset.projectKey);
        target.replaceChildren();
        if (!offers.length) { target.textContent = 'No editions for sale.'; continue; }
        for (const offer of offers) {
          const c = saleCard(wallet, offer, () => Date.now() < expiresAt, retry);
          target.append(c.card);
          setTimeout(() => { if (c.card.isConnected) c.expire(); }, Math.max(0, expiresAt - Date.now()));
        }
      }
    } catch (error) {
      notice('Could not verify editions. ');
      for (const target of targets.filter(t => t.isConnected)) {
        const button = element('button', 'Try again', 'toolbar-btn'); button.onclick = retry; target.append(button);
      }
      console.error('[Canopy project Supporter sales]', error);
    }
  },
};
