const element = (tag, text) => {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  return el;
};
function nav(id, text) {
  const b = element('button',text);
  b.type = 'button'; b.className = 'related-entity'; b.dataset.relatedNode = id; b.title = id;
  return b;
}

export function mountTreePanel(container) {
  const section = element('details'), summary = element('summary'), coverage = element('p'), list = element('div');
  section.className = 'details-group creator-tree-paths'; section.dataset.creatorPaths = '';
  summary.textContent = 'Connections to other creators';
  coverage.className = 'details-muted'; coverage.setAttribute('role','status');
  section.append(summary, element('p','Supporter lines meet the edition in its issuer’s ring and link directly to the identified project. Follow a route below for its evidence. Shared links don’t establish ownership, contribution or payment.'), list, coverage);
  const gallery = container.querySelector('.creator-portfolio');
  if (gallery) gallery.before(section); else container.append(section);
  return section;
}

export function updateTreePanel(section, id, edges, nodes, status) {
  const list = section.querySelector('div'), coverage = section.querySelector('[role="status"]');
  const peers = edges.filter(e => e.type === 'creator-path' && (e.source === id || e.target === id));
  const notice = peers.length ? status : `No paths in the available evidence. ${status}`;
  if (coverage.textContent !== notice) coverage.textContent = notice;
  const wanted = new Set();
  for (const pair of peers) {
    const peer = nodes[pair.source === id ? pair.target : pair.source];
    if (!peer) continue;
    wanted.add(peer.id);
    let group = [...list.children].find(el => el.dataset.peer === peer.id);
    if (!group) {
      group = element('section'); group.dataset.peer = peer.id;
      const title = element('h3'); title.append(nav(peer.id,`Open ${peer.name}’s tree`));
      group.append(title,element('ul')); list.append(group);
    }
    // Leave unchanged route controls in place across ledger/balance refreshes.
    const ul = group.querySelector('ul'), prior = new Map([...ul.children].map(li => [li.dataset.path,li]));
    for (const p of pair.paths) {
      const key = JSON.stringify(p);
      if (prior.delete(key)) continue;
      const li = element('li'), route = element('span'), sources = element('small');
      li.dataset.path = key;
      for (const hop of p.route) {
        if (route.childNodes.length) route.append(' → ');
        route.append(hop === id ? nodes[hop].name : nav(hop,nodes[hop].name));
      }
      for (const {label,url} of p.links) if (/^https:\/\//.test(url)) {
        const a = element('a',label); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
        if (sources.childNodes.length) sources.append(' · '); sources.append(a);
      }
      li.append(element('strong',p.label),route,element('small',p.detail),sources); ul.append(li);
    }
    for (const li of prior.values()) {
      if (li.contains(document.activeElement)) group.querySelector('button').focus({preventScroll:true});
      li.remove();
    }
  }
  for (const group of [...list.children]) if (!wanted.has(group.dataset.peer)) {
    if (group.contains(document.activeElement)) section.querySelector('summary').focus({preventScroll:true});
    group.remove();
  }
  const summary = `Connections to other creators (${peers.length})`;
  if (section.firstChild.textContent !== summary) section.firstChild.textContent = summary;
}
