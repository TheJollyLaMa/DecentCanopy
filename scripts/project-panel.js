(function (root) {
  'use strict';
  const e = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const https = value => {
    try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password ? u.href : ''; }
    catch { return ''; }
  };
  function activeText(value) {
    // The signed text is immutable. Omit sunset sentences in this view only.
    return String(value || '').split(/(?<=[.!?])\s+|\n+/).filter(s => !/\bartizen\b/i.test(s)).join(' ').trim();
  }
  const tool = (attr, label, glyph, url = '') => {
    const tag = url ? 'a' : 'button';
    return `<${tag} class="creator-tool" ${url ? `href="${e(url)}" target="_blank" rel="noopener noreferrer"` : 'type="button"'} ${attr} title="${e(label)}" aria-label="${e(label)}">${glyph}</${tag}>`;
  };
  const nav = (id, name) => `<button class="toolbar-btn" type="button" data-creator-view="${e(id)}">${e(name)}</button>`;
  const link = (label, url) => https(url) ? `<a href="${e(https(url))}" target="_blank" rel="noopener noreferrer">${e(label)} ↗</a>` : e(label);
  const section = (key, title, content, badge = '') => `<details class="project-leaf" name="project-panel-section" data-project-leaf="${key}"><summary>${e(title)}${badge}</summary><div class="project-leaf-body">${content}</div></details>`;
  const missing = (field, glyph) => tool(`data-construction="${field}" aria-haspopup="dialog" aria-controls="canopy-dreach"`, `${field} not linked yet`, glyph);

  function render(node, graph = {}) {
    const planned = node.officeProject, r = node.creatorRecord, p = r?.projects.find(p => p.key === node.creatorProjectKey);
    const name = p?.name || planned?.name || node.name;
    const own = !!p && root.decentCanopyWallet?.address?.toLowerCase() === r.wallet;
    const signed = !!p && !node.creatorDraft && root.DecentCreatorRecords.CID.test(node.creatorCid || '');
    const repo = https(p?.repositories?.[0] || planned?.repoURL), website = https(p?.website || planned?.website);
    const creatorId = p && `decent-creator:${r.wallet}`;
    const attributes = signed ? `data-creator-wallet="${e(r.wallet)}" data-project-key="${e(p.key)}"` : '';
    const ownMint = own && signed;
    const overview = activeText(p?.description) || activeText(planned?.summary);
    const officeUrl = planned?.role !== 'profile' && https(planned?.url);
    const excerpt = overview.match(/^.{1,240}(?:[.!?](?=\s|$)|$)/u)?.[0] || (overview.length > 245 ? `${overview.slice(0,240).replace(/\s+\S*$/, '')}…` : overview);
    const face = `<span class="project-creator-face" aria-hidden="true">${p ? `${e(r.name.slice(0,1))}<img data-project-creator-avatar alt="" referrerpolicy="no-referrer" hidden>` : '♙'}</span>`;
    const people = p ? tool(`data-creator-view="${e(creatorId)}"`, `View ${r.name}’s creator panel`, face) : missing('Creator',face);
    const title = `<header class="project-passport"><div class="project-hero">
      <img data-project-banner class="project-banner" alt="" referrerpolicy="no-referrer" hidden>
      <span class="project-mark">${e(name.slice(0,1))}<img data-project-avatar hidden referrerpolicy="no-referrer" alt="${e(name)} project artwork"></span>
      <span class="project-kicker">${p ? node.creatorDraft ? 'Local draft' : `By ${e(r.name)}` : 'Planning Office'}</span>
      ${own ? `<button class="project-art-edit" type="button" data-creator-wallet="${e(r.wallet)}" data-creator-project-edit="${e(p.key)}" data-edit-project-art aria-label="Edit project avatar and banner" title="Edit project avatar and banner">✎</button>` : ''}
      </div><div class="creator-tool-row project-tools" role="group" aria-label="Project actions">
      ${people}${website ? tool('', 'Open project website', '◎', website) : `<span data-project-website-fallback>${missing('Website','◎')}</span>`}
      ${repo ? tool('', 'Open project repository', '&lt;/&gt;', repo) : missing('Repository','&lt;/&gt;')}
      ${officeUrl ? tool('', 'Open project planning source', '⌂', officeUrl) : ''}
      ${own ? tool(`data-creator-wallet="${e(r.wallet)}" data-creator-project-edit="${e(p.key)}"`, 'Edit this project', '✎') : ''}
      ${own && signed ? tool(`data-ens-home="${e(r.wallet)}" data-ens-project="${e(p.key)}" aria-haspopup="dialog"`, p.ens ? 'ENS home · save updates' : 'Give this project an ENS home', '🪪<span class="ens-pending-dot" data-ens-pending hidden></span>') : ''}
      ${!node.creatorDraft ? tool('data-project-share', 'Share this project and map location', '↗') : ''}
      ${tool('data-dreach aria-haspopup="dialog" aria-controls="canopy-dreach"', 'DReach · planned connection', '☿🔊')}
      </div><h2 class="details-title">${e(name)}</h2>${excerpt ? `<p class="project-lede">${e(excerpt)}</p>` : ''}</header>`;
    const canAdopt = !p && planned?.adoptable && !planned.external && root.decentCanopyWallet?.address?.toLowerCase() === root.CanopyPlanningOffice?.JOLLY &&
      graph.projects?.some(n => n.kind === 'creator' && n.creatorCid && !n.creatorDraft && n.creatorRecord?.wallet === root.CanopyPlanningOffice.JOLLY);
    const launch = ownMint ? `<button type="button" class="project-mint-tile" data-creator-studio ${attributes} aria-haspopup="dialog"><span aria-hidden="true">✦</span><strong>Mint a new Supporter series</strong><small>Keep · List · Airdrop</small></button>` :
      canAdopt ? `<button type="button" class="toolbar-btn" data-office-adopt="${e(node.id)}">Add to my signed projects</button>` :
      own && node.creatorDraft ? '<button type="button" class="toolbar-btn" data-creator-open>Publish this project first</button>' : '';
    const tasks = (planned?.tasks || []).filter(t => activeText(t.title));
    const board = planned && planned.role !== 'profile' ? `${activeText(planned.summary) !== overview ? `<p>${e(activeText(planned.summary))}</p>` : ''}${tasks.length ? `<ul>${tasks.map(t => `<li>${link(activeText(t.title),t.url)}${t.status ? `<small>${e(t.status)}</small>` : ''}</li>`).join('')}</ul>` : ''}
      ${link('Planning source',officeUrl)}${planned.updatedAt ? `<small>Source updated · ${e(planned.updatedAt.slice(0,10))}</small>` : ''}` : '';
    const urls = (p?.repositories || []).map(url => link(url.replace('https://github.com/',''), url));
    const about = [overview && `<p>${e(overview)}</p>`, p?.status && `<small>Progress: ${e(p.status)}</small>`,website && link('Website', website), ...urls, board].filter(Boolean).join('');
    const updates = (r?.journey || []).filter(j => p && j.projectKey === p.key && j.type !== 'artizen-experience' && !root.DecentCreatorRecords.isLedger(j) && activeText(j.note));
    const connections = (graph.associations || []).filter(a => (a.source === node.id || a.target === node.id) && !['contract-link','creator-associated'].includes(a.type))
      .map(a => ({a, other:graph.projects?.find(n => n.id === (a.source === node.id ? a.target : a.source))}))
      .filter(x => x.other && !/^(?:artizen-|curated-)/.test(x.other.id));
    const publishedEns = root.DecentENS?.publishedSection(node, e, graph) || '';
    const ens = publishedEns + (p ? root.DecentENS?.section(r.wallet, p, own, e, graph) || '' : '');
    const ensName = own && root.DecentENS?.nameFor(r.wallet,p);
    const reminder = ensName ? '<span class="project-review-badge" data-ens-review-badge hidden>Weekly check due</span>' : '';
    return `<article class="decent-project-panel">${title}${launch}
      <section class="project-editions" data-project-editions><h3>Supporter editions</h3>
      <div data-project-edition-offers role="status">Checking editions…</div></section>
      ${root.CanopyLedgerThreads ? section('ledgers','Project ledgers & receipts',
        root.CanopyLedgerThreads.section(node,graph) + (own ? `<button class="toolbar-btn" type="button" data-creator-wallet="${e(r.wallet)}" data-creator-project-edit="${e(p.key)}" data-edit-project-ledgers>Link or edit Base contracts</button>` : '') +
        `<div data-ledger-receipts>${root.CanopyLedgerThreads.receipts(node,graph)}</div>`) : ''}
      ${about || updates.length ? section('board','Project & planning',about + updates.map(j => `<p><small>${e(j.date)}</small>${e(activeText(j.note))}</p>`).join('')) : ''}
      ${connections.length ? section('connections','Canopy connections',connections.map(({a,other}) => `<div>${nav(other.id,other.name)}<small>${a.type === 'repository-link' && root.CanopyLedgerThreads ? root.CanopyLedgerThreads.sources(a) : e(a.sourceLabel || a.type)}</small></div>`).join('')) : ''}
      ${signed ? section('series','Minted series & receipts',`<div data-creator-series ${attributes}></div>`) : ''}
      ${ens ? section('ens','ENS & website records',ens,reminder) : ''}
      ${repo ? section('activity','Repository activity','<div data-project-activity></div>') : ''}
      <div data-project-sources></div></article>`;
  }
  function mount(container,node) {
    const panel = container.querySelector('.decent-project-panel');
    if (!panel || panel.dataset.ready) return;
    panel.dataset.ready = 'true';
    const site = panel.querySelector('[data-project-website-fallback]');
    const project = node.creatorRecord?.projects.find(p => p.key === node.creatorProjectKey);
    if (site && project?.ens) {
      root.DecentENS.artworkProfile(project.ens,true).then(profile => {
        if (site.isConnected && https(profile.website)) site.innerHTML = tool('', 'Open project website', '◎', profile.website);
        else if (profile.notices?.length) site.title = profile.notices.join(' ');
      }, error => { site.title = `ENS website unavailable: ${error.message}`; });
    }
    for (const img of panel.querySelectorAll('.project-hero img,.project-creator-face img')) img.addEventListener('error', () => { img.hidden = true; });
    panel.querySelector('[data-project-share]')?.addEventListener('click', () => document.getElementById('share-details-view').click());
    const offers = panel.querySelector('[data-project-edition-offers]');
    if (panel.querySelector('[data-ens-review-badge]')) root.DecentENS?.mount(panel);
    void import('./project-panel-editions.mjs').then(mod => mod.mount(offers,node)).catch(err => {
      console.warn('[Canopy project editions]',err); offers.textContent = 'Edition details unavailable.';
    });
    for (const leaf of panel.querySelectorAll('[data-project-leaf]')) leaf.addEventListener('toggle', () => {
      if (!leaf.open || leaf.dataset.loaded) return;
      leaf.dataset.loaded = 'true';
      if (leaf.dataset.projectLeaf === 'series') root.CanopyMintedSeries?.mount(leaf);
      if (leaf.dataset.projectLeaf === 'ens') root.DecentENS?.mount(leaf);
      if (leaf.dataset.projectLeaf === 'activity') root.CanopyRepositoryActivityUI?.mount(leaf.querySelector('[data-project-activity]'),node);
    });
    root.CanopyPublicSourceUI?.mount(panel.querySelector('[data-project-sources]'),node);
    panel.querySelector('[data-project-sources] > details')?.setAttribute('name','project-panel-section');
  }
  root.CanopyProjectPanel = { render, mount, activeText };
}(typeof window === 'undefined' ? globalThis : window));
