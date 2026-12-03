import { campaignSettlementKind, campaignRewards } from './first-project-settlement.mjs';

const OPEN = ['submitted', 'needs-evidence', 'approved', 'payment-pending'];
const COMPLETE = ['paid', 'delivered', 'not-earned'];

export function canopyPayrollClaims(state = {}) {
  const campaigns = new Map((state.campaigns || []).filter(campaignSettlementKind).map(c => [c.id, c]));
  return (state.claims || []).filter(claim => claim.application === 'decentcanopy' && campaigns.has(claim.campaignId))
    .map(claim => ({ claim, campaign: campaigns.get(claim.campaignId) }));
}

export function canopyPayrollActions(state = {}) {
  return canopyPayrollClaims(state).filter(({ claim }) => OPEN.includes(claim.status) ||
    claim.status === 'paid' && campaignRewards(state, claim.id).some(reward => !COMPLETE.includes(reward.status)));
}

export function renderCampaignPayrollTrail(doc, state, isOwner) {
  const actions = isOwner ? canopyPayrollActions(state) : [];
  function badge(target, count) {
    if (!target) return;
    let node = target.querySelector(':scope > .cc-payroll-badge');
    if (!node && !count) return;
    if (!node) {
      node = doc.createElement('span');
      node.className = 'cc-payroll-badge';
      node.setAttribute('role', 'status');
      target.append(node);
    }
    node.textContent = String(count);
    node.hidden = !count;
    node.setAttribute('aria-label', `${count} Canopy campaign claims need attention · Payroll → Campaign payouts`);
  }
  badge(doc.getElementById('admin-tree-button'), actions.length);
  badge(doc.querySelector('#canopy-campaign-payroll > summary'), actions.length);
  badge(doc.getElementById('canopy-campaign-payroll-title'), actions.length);
  for (const [selector, firstProject] of [['#first-project-payroll-title', true], ['#canopy-pinner-payroll-title', false]]) {
    badge(doc.querySelector(selector), actions.filter(({ campaign }) => (campaign.template === 'first-project') === firstProject).length);
  }
  doc.querySelectorAll('#canopy-campaign-payroll [data-claim]').forEach(card =>
    badge(card.querySelector('header, p'), actions.some(({ claim }) => claim.id === card.dataset.claim) ? 1 : 0));
}
