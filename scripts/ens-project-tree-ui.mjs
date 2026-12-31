import { walletProvider } from './canopy-wallet.mjs';
import { catalogRequests, checkedTreeBatch, checkedTreeTransaction, contractRequest, directoryRequest, editionRequests, ETH_TRANSACTION_GAS_LIMIT,
  indexedChildren, indexerEndpoint, prepareTreeBatch, prepareTreeStep, readTreeName, releaseTreeLink, scopedProjects, treeBatchCapability,
  agencyHomeUrl, sequenceTreeBatch, simulateTreeCalls, splitTreeBatch, verifiedEdition, withinProject } from './ens-project-tree.mjs?v=20261231-fill-tree';
import { CITY_NAME, treeFillRequests } from './ens-tree-fill.mjs?v=20261231-no-artizen';
import { fetchGoManifest } from './creator-qr-rules.mjs';
import { readMintPage } from './creator-mint-proof.mjs';
import { withBase } from './creator-history-reader.mjs';
import { PROJECT_ART_RECORD, readProjectArt, projectArtUri } from './vendor/busking/project-art.mjs';
import { validEnsName } from './canopy-ens-home.mjs';
import { ensGiftReadProvider, switchInjectedChain } from './vendor/busking/ens-name-gift.mjs';
import { DIRECTORY_KEY, DIRECTORY_ROOT, REVIEWED_DIRECTORY, validateDirectory } from './agency-ens-directory.mjs';
import { walletHtml } from './wallet-display.mjs';
import { shortCid, siteNames, siteRefresh } from './site-pins.mjs?v=20261231-fill-tree';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const lower = value => String(value || '').toLowerCase();
const button = (action, label) => `<button type="button" class="toolbar-btn" data-tree-action="${action}">${label}</button>`;
const field = (name, label, value = '', extra = '') => `<label>${label}<input data-tree-field="${name}" value="${esc(value)}" ${extra}></label>`;
const manager = name => `<a href="https://app.ens.domains/${encodeURIComponent(name)}" target="_blank" rel="noopener noreferrer">ENS Manager ↗</a>`;
const storedNamesKey = project => `canopy:ens-tree:names:${project}`;
const endpointKey = 'canopy:ens-tree:indexer';

export async function projectTreeEntries(win, { wallet, entries, focusKey = '', agencyTree = false }) {
  let projects = scopedProjects(entries, focusKey);
  if (!agencyTree && !projects.some(p => p.names.some(name => name.endsWith('.decentagency.eth')))) return projects;
  const publication = await win.DecentENS.loadPublication();
  for (const p of projects) {
    const id = win.CanopyOfficeProjects?.signedCatalogId(wallet, p.key);
    const published = publication.projects.find(row => row.id === id);
    if (published) p.names = [...new Set([...p.names, ...published.names])];
  }
  if (agencyTree && !focusKey) {
    const seen = new Set(projects.flatMap(p => p.names));
    for (const p of publication.projects) {
      const names = p.names.filter(name => !seen.has(name));
      if (!names.length) continue;
      const records = publication.profiles[names[0]].records;
      projects.push({ kind: 'project', key: `agency:${p.id}`, title: p.name, names,
        fields: { description: records.description, image: records.avatar, banner: records.header,
          website: records.url }, repositories: records['com.github'] ? [`https://github.com/${records['com.github']}`] : [] });
    }
  }
  return projects;
}

export async function openProjectEnsTree({ win = window, wallet = '', entries = [], focusKey = '', agencyTree = false, edition, version = '', link, assets = '' } = {}) {
  const doc = win.document, eth = win.ethers;
  if (!eth) throw Error('Wait for the wallet tools to finish loading.');
  if (link) {
    const release = releaseTreeLink(link);
    if (!release) throw Error('Not an ENS project-tree link.');
    entries = [{ key: release.name, kind: 'project', ens: release.name, title: release.name,
      fields: {}, repositories: release.repo ? [`https://github.com/${release.repo}`] : [] }];
    focusKey = release.name; edition = release.edition; version = release.version; assets = release.assets || '';
  }
  const dialog = doc.createElement('dialog');
  dialog.className = 'inviter-prompt ens-home ens-project-tree';
  dialog.setAttribute('aria-label', focusKey ? 'Project ENS tree' : 'Creator ENS trees');
  dialog.innerHTML = `<div class="inviter-card">
    <header class="ens-home-head"><span aria-hidden="true">🌳</span><h2>Finish ENS setup${focusKey ? ' · project' : ''}</h2>${button('wallet', 'Choose ENS wallet')}${button('close', 'Done')}</header>
    <p class="ens-home-note">Project → contract role → version. ENS names do not grant contract authority. Contract records use Base; ENS saves use Ethereum.</p>
    <ol class="tree-roadmap"><li>Tick identities</li><li>Review selected changes</li><li>Approve the wallet batch</li></ol>
    <section class="tree-batch-toolbar" aria-label="ENS batch selection">
      <label><input type="checkbox" data-tree-check-all> Select all prepared identities</label>
      <output data-tree-count aria-live="polite">0 selected</output>${button('batch-review', 'Review selected batch')}
      <small>Project checkboxes select their prepared children. Add custom edits to the batch below. The directory stays a separate, verified last step.</small>
      <div class="tree-sign-all" data-tree-sign-all hidden>${button('sign-all', '✍️ Sign all')}<span>🏠 links · 📦 sites · 🌳 names</span>
        <button type="button" class="tree-info" popovertarget="tree-sign-all-info" aria-label="About ✍️ Sign all">ⓘ</button>
        <div id="tree-sign-all-info" class="tree-popover" popover><p><strong>✍️ One press, one review.</strong> Canopy reads live ENS, lists every change below, then asks your wallet once.</p>
          <p>🏠 Old GitHub links move to decentagency.space. 📦 Sites point at their newest protected pin.</p>
          <p>🌳 New names for Decent City, every Canopy creator and projects without one. The Agency creates and holds them; a creator's address records point to the creator's wallet.</p>
          <p>No atomic batch in your wallet? The fewest plain transactions follow, one prompt each, with progress here.</p></div>
        <ol class="tree-steps" data-tree-steps aria-label="✍️ Sign all progress" hidden><li data-step="read">📖 Read</li><li data-step="review">🧾 Review</li>
          <li data-step="wallet">✍️ Wallet<output data-tree-step-count></output></li><li data-step="done">✅ Done</li></ol></div>
      <p class="tree-home" data-tree-home-links hidden>${button('home-links', '🏠 Move site links to decentagency.space')}
        <small>ⓘ Agency sites moved home. Names whose live link still uses the old GitHub address join one batch review.</small></p>
      <p class="tree-home" data-tree-site-refresh hidden>${button('refresh-sites', '📦 Refresh sites')}
        <small title="The weekly pin workflow protects each project's deployed GitHub Pages site and the City's own build in data/agency-pins.json. Names whose live contenthash is an unknown CID or an unconfirmed pin are left alone.">ⓘ Points each project name you can edit at its newest protected IPFS pin. Only names whose live website differs join the batch review, with any queued link moves, for one signature.</small></p>
    </section>
    <details class="tree-discovery"><summary>Find other children · own indexer</summary>
      <p>Known names remain available without an indexer. Discovery covers indexed ENS v1 children, not offchain names or every ENS deployment.</p>
      ${field('indexer', 'HTTPS ENS subgraph endpoint · stored in this tab only', '', 'type="password" autocomplete="off" spellcheck="false"')}
      ${button('indexer', 'Use endpoint')}${button('forget-indexer', 'Forget endpoint')}
      <a href="https://thegraph.com/studio/apikeys/" target="_blank" rel="noopener noreferrer">Get your own Graph endpoint ↗</a>
      <small>Your browser sends queries directly to your chosen provider. No key goes through Canopy.</small>
    </details>
    <div class="tree-layout"><nav data-tree-names aria-label="Scoped ENS names"></nav><section data-tree-editor aria-label="Selected ENS name"></section></div>
    <section data-tree-plan aria-label="Selected setup plan"></section>
    <section data-tree-review aria-label="Exact ENS changes"></section>
    <section data-tree-pending aria-label="Pending Ethereum transaction"></section>
    <p data-tree-status role="status" aria-live="polite">Reading known projects…</p></div>`;
  doc.body.append(dialog); dialog.showModal();
  const at = selector => dialog.querySelector(selector), say = text => { at('[data-tree-status]').textContent = text; };
  const account = () => lower(win.decentCanopyWallet?.address);
  const provider = ensGiftReadProvider(eth);
  let projects = [], selected, busy = false, review, requests, returnChain, endpoint = '', directory, formDirty = false, homeNames = [];
  const nodes = new Map(), pages = new Map(), choices = new Map(), checked = new Set();
  const pendingKey = (owner, project) => `canopy:ens-tree:pending:${owner}:${project}`;
  const planKey = (owner, project) => `canopy:ens-tree:plan:${owner}:${project}`;
  const batchKey = owner => `canopy:ens-tree:batch-pending:${owner}`;
  const batchPlanKey = () => `canopy:ens-tree:batch-plan:${account()}:${agencyTree ? 'agency' : lower(wallet)}:${focusKey || 'creator'}`;
  const batchPending = () => JSON.parse(win.localStorage.getItem(batchKey(account())) || 'null');
  const requestId = row => `${row.project}:${eth.namehash(row.name)}`;
  const selectedItems = () => [...checked].map(id => choices.get(id));
  const savedPlan = () => JSON.parse(win.localStorage.getItem(planKey(account(), selected.project)) || 'null');
  const lockKey = () => pendingKey(account(), selected.project);
  const pending = () => JSON.parse(win.localStorage.getItem(lockKey()) || 'null');
  const rememberName = (project, name) => {
    const names = JSON.parse(win.localStorage.getItem(storedNamesKey(project)) || '[]');
    if (!Array.isArray(names) || names.length > 2000) throw Error('Saved ENS name hints need review.');
    if (!names.includes(name)) win.localStorage.setItem(storedNamesKey(project), JSON.stringify([...names, name]));
  };
  const input = name => at(`[data-tree-field="${name}"]`)?.value.trim() || '';
  function addNode(p, project, name, extra = {}) {
    if (!validEnsName(name) || !withinProject(name, project)) throw Error('A name hint is outside its project.');
    const node = eth.namehash(name), parent = name === project ? '' : eth.namehash(name.split('.').slice(1).join('.'));
    nodes.set(`${project}:${node}`, { ...nodes.get(`${project}:${node}`), p, project, name, node, parent, ...extra });
    if (name !== project && name.split('.').slice(1).join('.') !== project) addNode(p, project, name.split('.').slice(1).join('.'));
  }
  function addChoice(request, proof) {
    const p = projects.find(row => row.names.includes(request.project));
    if (!p || !validEnsName(request.name) || !withinProject(request.name, request.project) || DIRECTORY_KEY in request.records)
      throw Error('Batch changes must stay inside the displayed project scope. Publish the directory separately.');
    addNode(p, request.project, request.name);
    choices.set(requestId(request), { request, ...(request.edition ? { proof } : {}) });
  }
  function saveBatchPlan() {
    if (account()) {
      if (checked.size) win.localStorage.setItem(batchPlanKey(), JSON.stringify({ items: selectedItems() }));
      else win.localStorage.removeItem(batchPlanKey());
    }
  }
  function restoreBatchPlan() {
    const plan = JSON.parse(win.localStorage.getItem(batchPlanKey()) || 'null');
    if (!plan) return;
    if (!Array.isArray(plan.items) || plan.items.length > 64) throw Error('The saved batch selection needs review.');
    for (const item of plan.items) { addChoice(item.request, item.proof); checked.add(requestId(item.request)); }
  }
  function choiceIds(node) {
    return node.name === node.project ? [...choices].filter(([, item]) => item.request.project === node.project).map(([id]) => id) :
      choices.has(`${node.project}:${node.node}`) ? [`${node.project}:${node.node}`] : [];
  }
  async function sitePinLedger() {
    const response = await win.fetch('data/agency-pins.json', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw Error(`The protected site pin list is unavailable (HTTP ${response.status}).`);
    const ledger = await response.json();
    if (ledger?.format !== 'decentcanopy-agency-pins' || !Array.isArray(ledger.pins)) throw Error('The protected site pin list has an unknown format.');
    return ledger;
  }
  // Website contenthashes change only through this explicit round, each to its name's newest protected pin.
  async function queueSiteRefresh() {
    const owner = account();
    if (!owner) throw Error('Choose the ENS wallet first.');
    say('Reading live ENS websites and protected pins…');
    const ledger = await sitePinLedger(), known = new Set(siteNames(ledger));
    const names = [...new Set(projects.flatMap(p => p.names))].filter(name => known.has(name)).sort();
    const live = await Promise.all(names.map(name => readTreeName(eth, name, owner, provider)));
    const rows = names.map((name, i) => ({ ...siteRefresh(ledger, name, live[i].contenthash ?? ''), edits: live[i].editsRecords && live[i].contenthash !== null }));
    const moves = rows.filter(row => row.status === 'refresh' && row.edits);
    const blocked = rows.filter(row => row.status === 'refresh' && !row.edits).map(row => row.name);
    const held = rows.filter(row => ['unknown-live', 'unconfirmed'].includes(row.status)), ids = [];
    for (const { name, value } of moves) {
      const prior = choices.get(`${name}:${eth.namehash(name)}`);
      const request = prior ? { ...prior.request, contenthash: value } : { project: name, name, records: {}, contenthash: value };
      addChoice(request, prior?.proof); checked.add(requestId(request)); ids.push(requestId(request));
    }
    paintNames();
    return { moves, blocked, held, ids };
  }
  function checkSiteChanges(ledger, changes) {
    for (const change of changes.filter(row => row.key === 'contenthash')) {
      const plan = siteRefresh(ledger, change.name, change.current);
      if (plan.status !== 'refresh' || plan.value !== change.value) throw Error(`The website for ${change.name} changed since it was queued. Press 📦 Refresh sites again.`);
    }
  }
  async function queueHomeLinks(names = homeNames) {
    const owner = account();
    if (!owner) throw Error('Choose the ENS wallet first.');
    say('Reading live ENS site links…');
    const live = await Promise.all(names.map(name => readTreeName(eth, name, owner, provider)));
    const moves = names.map((name, i) => ({ name, url: agencyHomeUrl(live[i].records.url), edits: live[i].editsRecords })).filter(row => row.url);
    const blocked = moves.filter(row => !row.edits).map(row => row.name), ids = [];
    for (const { name, url } of moves.filter(row => row.edits)) {
      const prior = choices.get(`${name}:${eth.namehash(name)}`);
      const request = prior ? { ...prior.request, records: { ...prior.request.records, url } } : { project: name, name, records: { url } };
      addChoice(request, prior?.proof); checked.add(requestId(request)); ids.push(requestId(request));
    }
    paintNames();
    return { moves, blocked, ids };
  }
  async function creatorRecords() {
    const live = win.DecentCreators?.publicRecords?.();
    if (Array.isArray(live) && live.length) return live;
    const response = await win.fetch('data/decent-creators.json', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw Error(`The public creator index is unavailable (HTTP ${response.status}).`);
    const index = await response.json();
    if (!Array.isArray(index?.creators)) throw Error('The public creator index has an unknown format.');
    return index.creators.map(entry => entry.record);
  }
  // Each creator project's lowest Supporter token, from the Base creator minter (the same pages the grove reads).
  async function supporterRecords(creators) {
    try {
      const response = await win.fetch('community-rewards.json', { cache: 'no-store', signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      const config = (await response.json()).firstProject;
      if (![config?.minterAddress, config?.collectionAddress].every(a => eth.isAddress(a) && a !== eth.ZeroAddress)) throw Error('minter not configured');
      const tokens = await withBase(eth, async base => {
        const found = new Map();
        let page;
        do {
          page = await readMintPage(config, { ethers: eth, provider: base, cursor: page?.cursor, blockTag: page?.blockTag });
          for (const row of page.rows) if (!found.has(row.projectHash) || BigInt(row.tokenId) < BigInt(found.get(row.projectHash))) found.set(row.projectHash, row.tokenId);
        } while (page.cursor > 0n);
        return found;
      });
      const supporters = new Map();
      for (const creator of creators) for (const project of creator.projects || []) {
        const entity = `decent-project:${lower(creator.wallet)}:${project.key}`, token = tokens.get(eth.id(entity));
        if (token) supporters.set(entity, `eip155:8453/erc1155:${lower(config.collectionAddress)}/${token}`);
      }
      return supporters;
    } catch (error) {
      throw Error(`Base Supporter tokens are unreadable right now (${error.shortMessage || error.message}). Nothing was sent; press ✍️ Sign all again.`);
    }
  }
  // 🌳 Agency-held names for the City, every creator and each project still without one. Names held elsewhere stay out.
  async function queueFill() {
    const owner = account(), catalogId = win.CanopyOfficeProjects?.signedCatalogId;
    if (typeof catalogId !== 'function') throw Error('Wait for the Office project catalog to finish loading, then press ✍️ Sign all again.');
    say('📖 Reading creators, short links, pins and Supporter tokens…');
    const creators = await creatorRecords();
    const [publication, ledger, manifest, root, supporters] = await Promise.all([win.DecentENS.loadPublication(), sitePinLedger(),
      fetchGoManifest(win.fetch.bind(win)), readTreeName(eth, DIRECTORY_ROOT, owner, provider), supporterRecords(creators)]);
    const pin = name => { const plan = siteRefresh(ledger, name, ''); return plan.status === 'refresh' ? plan.value : ''; };
    const fill = treeFillRequests({ publication, creators, manifest, supporters, cityAvatar: root.records.avatar, cityPin: pin(CITY_NAME),
      sitePin: pin, catalogId: (wallet, key) => catalogId(lower(wallet), key) });
    const live = await Promise.all(fill.requests.map(row => readTreeName(eth, row.name, owner, provider)));
    const skipped = [...fill.skipped], ids = [], rows = [];
    fill.requests.forEach((request, i) => {
      if (live[i].owner && !live[i].editsRecords) { skipped.push({ ...fill.rows[i], reason: 'held elsewhere' }); return; }
      addChoice(request); checked.add(requestId(request)); ids.push(requestId(request)); rows.push(fill.rows[i]);
    });
    paintNames();
    return { ids, rows, skipped };
  }
  function paintSelection() {
    for (const box of dialog.querySelectorAll('[data-tree-pick]')) {
      const ids = choiceIds(nodes.get(box.dataset.treePick)), count = ids.filter(id => checked.has(id)).length;
      box.checked = !!ids.length && count === ids.length;
      box.indeterminate = count > 0 && count < ids.length;
    }
    const all = at('[data-tree-check-all]');
    all.checked = !!choices.size && checked.size === choices.size;
    all.indeterminate = checked.size > 0 && checked.size < choices.size;
    at('[data-tree-count]').textContent = `${checked.size} selected${account() ? '' : ' · connect wallet to save selection'}`;
  }
  function paintNames() {
    // The directory root has no checkbox edits; its own panel publishes the directory after every identity verifies.
    const directoryRow = n => agencyTree && !focusKey && n.project === DIRECTORY_ROOT && n.name === DIRECTORY_ROOT;
    const branch = (project, parent) => [...nodes.values()].filter(n => n.project === project && n.parent === parent)
      .sort((a, b) => (a.name || a.label).localeCompare(b.name || b.label)).map(n =>
        `<li><div class="tree-name-row"><input type="checkbox" data-tree-pick="${esc(`${project}:${n.node}`)}"
        aria-label="${esc(n.name === project ? `Select prepared changes for ${n.name}` : `Include ${n.name || 'unknown name'}`)}"
        ${choiceIds(n).length ? '' : `disabled data-tree-disabled title="${directoryRow(n) ? 'Nothing to tick here. Click the name to publish the directory.' :
          'Add reviewed edits first; the directory is published separately.'}"`}>
        <button type="button" class="tree-name" data-tree-node="${esc(`${project}:${n.node}`)}" ${selected?.node === n.node && selected.project === project ? 'aria-current="true"' : ''}>
        <span aria-hidden="true">${directoryRow(n) ? '📒' : n.parent ? '⬡' : '🌱'}</span><span>${esc(n.name || `Unknown label ${n.label}`)}
        <small>${directoryRow(n) ? 'Last step · click to publish the directory' : n.proposal ? 'Proposed · not registration proof' :
          n.indexed ? 'Indexed · select to verify' : 'Known name · select to verify'}</small></span></button>
        </div><ul>${branch(project, n.node)}</ul></li>`).join('');
    at('[data-tree-names]').innerHTML = projects.map(p => `<section><h3>${esc(p.title)}</h3>${p.names.length ?
      p.names.map(name => `<ul class="tree-branches">${branch(name, '')}</ul>`).join('') :
      `<p>No ENS home linked.</p><button type="button" class="toolbar-btn" data-tree-home="${esc(p.key)}">Set up project ENS home</button>`}</section>`).join('') ||
      '<p>No published projects in this scope.</p>';
    paintSelection();
  }
  function paintPending() {
    const batch = batchPending();
    if (batch) {
      at('[data-tree-pending]').innerHTML = `<h3>Check the previous batch first</h3>
        <p>Its journal is saved in this browser. Do not resend while its outcome is unknown.</p>
        ${batch.mode === 'transaction' ? field('batch-receipt', 'Ethereum transaction hash', batch.hash || '') : `<code>${esc(batch.walletId || batch.id)}</code>`}
        ${button('batch-status', 'Check batch outcome')}`;
      return;
    }
    const entry = selected && pending();
    if (entry?.batchId) {
      at('[data-tree-pending]').textContent = 'This project has a pending batch, but its full journal is unavailable. Check the original browser and wallet; do not resend.';
      return;
    }
    at('[data-tree-pending]').innerHTML = entry ? `<h3>Check the previous wallet request first</h3>
      <p>Do not resend while its outcome is unknown.</p>${field('receipt', 'Ethereum transaction hash', entry.hash || '')}
      ${button('receipt', 'Check Ethereum receipt')}` : selected && savedPlan() ?
      `<h3>Saved setup plan</h3><p>Continue with fresh ownership and fee checks. Completed changes are skipped.</p>${button('resume', 'Resume remaining steps')}` : '';
  }
  async function select(node) {
    selected = node; review = null; requests = null; formDirty = false;
    at('[data-tree-review]').replaceChildren(); at('[data-tree-plan]').replaceChildren(); paintNames(); paintPending();
    const editor = at('[data-tree-editor]');
    editor.innerHTML = `<h3>${esc(node.name || 'Unknown ENS label')}</h3>${node.name ? manager(node.name) : '<p>The index has only the label hash. This name is read-only here.</p>'}
      ${button('children', pages.get(`${node.project}:${node.node}`)?.more ? 'Load more children' : 'Discover children')}`;
    if (!node.name || !validEnsName(node.name)) return;
    const current = await readTreeName(eth, node.name, account(), provider);
    if (!dialog.open || selected !== node) return;
    node.current = current;
    const root = node.name === node.project, fields = node.p.fields || {}, records = current.records;
    if (node.project === DIRECTORY_ROOT && agencyTree && !focusKey) {
      editor.querySelector('[data-tree-action=children]').remove();
      editor.insertAdjacentHTML('beforeend', `<section class="tree-release"><h3>Publish the Agency directory · last step</h3>
        <p>First complete the known contract identities. This verifies the approved IPFS snapshot and every listed name, Base address and identity record before updating the root text record.</p>
        <p>Snapshot: ${esc(directory.generatedAt)} · ${directory.contracts.length} contracts. New private or locally added branches are not published.</p>
        <a href="https://gateway.pinata.cloud/ipfs/${esc(REVIEWED_DIRECTORY.uri.slice(7))}" target="_blank" rel="noopener noreferrer">Inspect the approved public directory ↗</a>
        ${button('directory', 'Verify identities & review directory publication')}</section>`);
      say('The directory is published only after its contract identities verify. Website contenthash is not changed.'); return;
    }
    const proposed = node.proposal || {};
    const repo = node.p.repositories?.[0]?.replace(/^https:\/\/github.com\//, '').replace(/\/$/, '') || '';
    editor.insertAdjacentHTML('beforeend', `<p class="tree-owner">${current.owner ? `ENS owner ${walletHtml(current.owner)}` : 'Name not registered'}
      <small>${current.editsRecords ? 'This wallet can edit records.' : 'Connect the ENS owner or its record delegate to save.'}</small></p>
      ${root && directory?.contracts.some(row => row.project === node.project) ? `<section class="tree-release"><h3>Finish this project's known contracts</h3>
        <p>Tick the project checkbox for one batch review. These controls also keep the original one-step-at-a-time alternative available.</p>
        ${button('catalog', 'Review known identities step by step')}</section>` : ''}
      <form data-tree-form class="tree-fields">
      ${field('label', root ? 'New child label (for example requests)' : 'Child label · leave empty to edit this name', '', 'maxlength="63"')}
      ${field('address', 'Base contract address', proposed.address || (!root && current.address !== '0x' ? current.address : ''), 'spellcheck="false"')}
      ${field('display', 'Readable identity', records.display || proposed.display || '', 'maxlength="120"')}
      <details><summary>Project artwork &amp; source records</summary>
        ${field('avatar', 'Avatar · HTTPS or IPFS', records.avatar || proposed.avatar || fields.image || '')}
        ${field('header', 'Banner · HTTPS or IPFS', records.header || proposed.header || fields.banner || '')}
        ${field('url', 'Project / release URL', records.url || proposed.url || fields.website || fields.fallbackUrl || '')}
        ${field('com.github', 'Source · owner/repository', records['com.github'] || proposed.repository || repo)}
        ${field('description', 'Short description', records.description || proposed.description || fields.description || '', 'maxlength="1200"')}
      </details>
      <label>Project art &amp; style manifest · immutable IPFS URI<input data-tree-field="${PROJECT_ART_RECORD}"
        value="${esc(assets || records[PROJECT_ART_RECORD] || '')}" placeholder="ipfs://..." maxlength="2048"></label>
      <small>Created in DVert Studio from your ENS art or selected project folder. Each version review includes this pointer; old version children keep their previous pointers. Artwork credits are not a copyright license.</small>
      ${root ? button('art-record', 'Review project art record') : ''}
      <div class="participation-actions">${button('find', 'Find child by name')}${button('queue', 'Add contract edits to batch')}${button('review', 'Review one wallet step')}</div>
      </form>
      ${root ? `<section class="tree-release"><h3>Supporter release</h3>
        <p class="ens-home-note">A version identifies editions in the existing collection, not a new contract. Existing edition lists are preserved.</p>
        ${field('version', 'Version (for example v0.2.0)', version)}
        ${field('collection', 'Base Supporter collection', edition?.collection || '')}
        ${field('token', 'Token ID', edition?.tokenId ?? '', 'inputmode="numeric"')}
        ${field('mint', 'Confirmed Base mint transaction', edition?.mintHash || '', 'spellcheck="false"')}
        ${button('edition', 'Verify mint & review version tree')}</section>` : ''}`);
    say(current.owner ? 'Live ownership and records read. No transaction requested.' : 'Proposed name only. Review before registering.');
  }
  function formRecords() {
    return Object.fromEntries(['display', 'description', 'avatar', 'header', 'url', 'com.github', PROJECT_ART_RECORD].map(key => [key, input(key)]).filter(([, value]) => value));
  }
  async function verifyPlan(readProvider, rows = requests, proofs = [edition].filter(Boolean)) {
    for (const uri of new Set(rows.map(row => row.records[PROJECT_ART_RECORD]).filter(Boolean))) {
      const manifest = await readProjectArt(uri, win.fetch.bind(win));
      if (manifest.project.ens && rows.some(row => row.records[PROJECT_ART_RECORD] === uri && row.project !== manifest.project.ens))
        throw Error('This art library belongs to a different ENS project.');
      if (!manifest.assets.length || manifest.assets.some(asset => !asset.name)) throw Error('Publish a nonempty art library with every artwork contributor named first.');
    }
    const used = new Set();
    for (const row of rows.filter(row => row.edition)) {
      const proof = proofs.find(p => lower(p?.collection) === lower(row.edition.collection) && String(p?.tokenId) === String(row.edition.tokenId));
      if (!proof) throw Error('Saved edition proof does not match the requested edition.');
      if (!used.has(proof)) { await verifiedEdition(eth, proof); used.add(proof); }
    }
    if (rows.some(row => DIRECTORY_KEY in row.records)) {
      if (!agencyTree || focusKey || selected.project !== DIRECTORY_ROOT) throw Error('Open the creator Agency directory panel first.');
      const wanted = await directoryRequest(eth, directory, readProvider, win.fetch.bind(win));
      if (JSON.stringify(rows) !== JSON.stringify([wanted])) throw Error('Review the current approved directory before publishing.');
    }
  }
  async function quote() {
    if (pending() || batchPending()) throw Error('Check the previous Ethereum request before preparing another.');
    await verifyPlan(provider);
    const owner = account(), step = await prepareTreeStep(eth, requests, owner, { provider });
    if (owner !== account()) throw Error('Wallet changed; review again.');
    if (step.kind === 'done') {
      review = null; at('[data-tree-review]').replaceChildren();
      at('[data-tree-plan]').replaceChildren(); win.localStorage.removeItem(planKey(owner, selected.project));
      say('These ENS records match the reviewed plan. No transaction needed.'); return;
    }
    const gasLimit = (await provider.estimateGas({ ...step.tx, from: owner })) * 120n / 100n;
    const fees = await provider.getFeeData();
    if (!fees.maxFeePerGas || fees.maxPriorityFeePerGas === null) throw Error('Ethereum fee estimate unavailable.');
    review = { ...step, owner, expires: Date.now() + 120000,
      tx: { ...step.tx, chainId: 1, gasLimit, maxFeePerGas: fees.maxFeePerGas, maxPriorityFeePerGas: fees.maxPriorityFeePerGas } };
    win.localStorage.setItem(planKey(owner, selected.project), JSON.stringify({ requests, edition }));
    at('[data-tree-plan]').innerHTML = `<h3>${requests.length} name${requests.length === 1 ? '' : 's'} in this setup plan</h3>
      <ul>${requests.map(row => `<li>${esc(row.name)}</li>`).join('')}</ul><small>The fee below covers only the next transaction, not the whole plan. No steps are automatically signed.</small>`;
    at('[data-tree-review]').innerHTML = `<h3>${step.kind === 'create' ? 'Create child name' : 'Save identity records'}</h3>
      <ul class="tree-diff">${step.changes.map(c => `<li><strong>${esc(c.name)}</strong><small>${esc(c.key)}</small>
        <span>${esc(c.current || '(unset)')} → ${esc(c.value)}</span></li>`).join('')}</ul>
      <p>Ethereum · maximum execution fee ${eth.formatEther(gasLimit * fees.maxFeePerGas)} ETH. Ownership, project payment addresses and website contenthashes are unchanged. A changed contract address can redirect transfers sent to that contract name.</p>
      ${button('send', 'Confirm this step in wallet')}
      ${requests.some(row => DIRECTORY_KEY in row.records) ? '' : button('queue-plan', 'Add this whole plan to the batch instead')}`;
    formDirty = false;
    say('Exact changes ready. Missing role/version names are created first; record changes are then grouped by resolver.');
  }
  async function resume(plan = savedPlan()) {
    if (!plan || !Array.isArray(plan.requests) || !plan.requests.length || plan.requests.length > 64 ||
      !plan.requests.every(row => row.project === selected.project && validEnsName(row.name) && withinProject(row.name, selected.project)))
      throw Error('Saved ENS setup plan is invalid for this project. Review the intended changes again.');
    requests = plan.requests; edition = plan.edition;
    await quote();
  }
  async function checkedReceipt(entry, hash) {
    const receipt = await checkedTreeTransaction(entry, hash, provider);
    win.localStorage.removeItem(pendingKey(entry.account, entry.project));
    win.dispatchEvent(new win.CustomEvent('decentcanopy:ens-tree-refresh'));
    paintPending(); review = null; at('[data-tree-review]').replaceChildren();
    if (Number(receipt.status) === 1) {
      const plan = entry.plan || savedPlan();
      if (plan) {
        try {
          await resume(plan);
          for (const row of requests) addNode(selected.p, row.project, row.name);
          paintNames();
        } catch (error) { throw Error(`Ethereum receipt confirmed: ${receipt.hash}. Remaining steps need review: ${error.message}`); }
      }
      say(`Ethereum receipt confirmed: ${receipt.hash}. ${plan ? at('[data-tree-status]').textContent : 'Review any remaining steps.'}`);
    } else say(`Ethereum transaction reverted: ${receipt.hash}. No ENS changes applied by this transaction; gas was spent.`);
  }
  async function sendReview() {
    const approved = review;
    if (!approved || approved.owner !== account() || Date.now() >= approved.expires) throw Error('Get a fresh review for this wallet.');
    if (!win.navigator.locks) throw Error('This browser needs Web Locks to protect ENS requests across tabs.');
    await win.navigator.locks.request(lockKey(), { ifAvailable: true }, async lock => {
      if (!lock || pending() || batchPending()) throw Error('An ENS request is already in progress. Check its receipt instead.');
      returnChain ??= await walletProvider(win).request({ method: 'eth_chainId' });
      await switchInjectedChain('0x1', walletProvider(win));
      const signingProvider = new eth.BrowserProvider(walletProvider(win), 'any', { cacheTimeout: -1 });
      try {
        const signer = await signingProvider.getSigner();
        if (lower(await signer.getAddress()) !== approved.owner || account() !== approved.owner ||
          (await signingProvider.getNetwork()).chainId !== 1n) throw Error('Wallet or network changed; review again.');
        await verifyPlan(signingProvider);
        const fresh = await prepareTreeStep(eth, requests, approved.owner, { provider: signingProvider });
        if (fresh.tx?.to !== approved.tx.to || fresh.tx?.data !== approved.tx.data ||
          JSON.stringify(fresh.changes) !== JSON.stringify(approved.changes)) throw Error('ENS records or authority changed. Review the new changes before signing.');
        if (Date.now() >= approved.expires) throw Error('The gas review expired. Review again before signing.');
        for (const row of requests) rememberName(row.project, row.name);
        const key = lockKey(), entry = { account: approved.owner, project: selected.project, plan: { requests, edition },
          tx: { to: approved.tx.to, data: approved.tx.data } };
        win.localStorage.setItem(key, JSON.stringify(entry));
        let sent;
        try {
          sent = await signer.sendTransaction(approved.tx);
          entry.hash = sent.hash; win.localStorage.setItem(key, JSON.stringify(entry)); paintPending();
          say(`Waiting for Ethereum receipt ${sent.hash}`);
          await sent.wait();
          await checkedReceipt(entry, sent.hash);
        } catch (error) {
          if (error.code === 'ACTION_REJECTED' || error.code === 4001) win.localStorage.removeItem(key);
          else if (error.code === 'TRANSACTION_REPLACED' && error.receipt && error.replacement?.nonce === sent?.nonce) {
            if (error.cancelled) { win.localStorage.removeItem(key); throw Error('The Ethereum request was cancelled in your wallet. Review again before retrying.'); }
            await checkedReceipt(entry, error.replacement.hash); return;
          }
          throw error;
        }
      } finally { signingProvider.destroy(); }
    });
  }
  function queuePlan() {
    if (!requests?.length) throw Error('Prepare the edits before adding them to the batch.');
    for (const request of requests) { addChoice(request, edition); checked.add(requestId(request)); }
    review = null; formDirty = false;
    at('[data-tree-review]').replaceChildren(); at('[data-tree-plan]').replaceChildren();
    saveBatchPlan(); paintNames();
    say('Edits added. Tick or untick identities, then review the selected batch once.');
  }
  function checkNoPending(owner, rows) {
    if (win.localStorage.getItem(batchKey(owner)) ||
      rows.some(row => win.localStorage.getItem(pendingKey(owner, row.project))))
      throw Error('Check the previous Ethereum request before preparing another batch.');
  }
  async function quoteBatch() {
    if (formDirty) throw Error('Add the edited form to the batch first, or reselect the name to discard those edits.');
    const items = selectedItems(), rows = items.map(item => item.request), proofs = items.map(item => item.proof).filter(Boolean), owner = account();
    if (!rows.length) throw Error('Tick at least one prepared identity.');
    checkNoPending(owner, rows);
    await verifyPlan(provider, rows, proofs);
    const step = await prepareTreeBatch(eth, rows, owner, { provider });
    if (owner !== account()) throw Error('Wallet changed; review again.');
    const sites = step.changes.some(change => change.key === 'contenthash');
    if (sites) checkSiteChanges(await sitePinLedger(), step.changes);
    saveBatchPlan();
    if (step.kind === 'done') {
      review = null; at('[data-tree-review]').replaceChildren(); at('[data-tree-plan]').replaceChildren();
      say('The selected ENS identities already match. No transaction needed.'); return;
    }
    const capability = await treeBatchCapability(walletProvider(win), owner);
    const native = capability === 'supported', direct = !native && step.calls.length === 1;
    let fee, tx, blocked = '';
    if (direct) {
      const estimate = await provider.estimateGas({ ...step.calls[0], from: owner });
      if (estimate > ETH_TRANSACTION_GAS_LIMIT) throw Error('Split the selection: this transaction exceeds Ethereum’s 16,777,216 gas limit.');
      const buffered = estimate * 120n / 100n, gasLimit = buffered > ETH_TRANSACTION_GAS_LIMIT ? ETH_TRANSACTION_GAS_LIMIT : buffered;
      const fees = await provider.getFeeData();
      if (!fees.maxFeePerGas || fees.maxPriorityFeePerGas === null) throw Error('Ethereum fee estimate unavailable.');
      tx = { ...step.calls[0], chainId: 1, gasLimit, maxFeePerGas: fees.maxFeePerGas, maxPriorityFeePerGas: fees.maxPriorityFeePerGas };
      fee = `One ordinary transaction is enough. Maximum execution fee ${eth.formatEther(gasLimit * fees.maxFeePerGas)} ETH. No wallet upgrade is needed.`;
    } else {
      fee = 'One Canopy batch request. Your wallet controls its confirmation screens, actual transactions and final fees. Ethereum limits each transaction to 16,777,216 gas; split the selection if the wallet reports it is too large.';
      if (!native) blocked = capability === 'ready' ?
        'Wallet setup required: this wallet can enable atomic batching, but it is not enabled yet. Choose that setup in your wallet, then review again. Canopy has not requested an upgrade.' :
        'This wallet does not currently offer atomic batching on Ethereum. Choose a compatible wallet or use the explicit single-step controls. Nothing will be sent as a sequence of hidden approvals.';
    }
    if (owner !== account()) throw Error('Wallet changed; review again.');
    review = blocked ? null : { ...step, owner, requests: rows, proofs, mode: native ? 'wallet-batch' : 'transaction', expires: Date.now() + 120000,
      parts: [{ calls: step.calls, changes: step.changes, names: step.names, tx }] };
    at('[data-tree-plan]').innerHTML = `<h3>${rows.length} selected identities · ${step.calls.length} ordered contract calls</h3>
      <p>${step.names.length} missing names, including any required parents. Only checked identities get record updates.</p>`;
    at('[data-tree-review]').innerHTML = `<h3>Review the whole selection</h3>
      <ul class="tree-diff">${step.changes.map(c => c.key === 'contenthash' ? `<li><strong>${esc(c.name)}</strong><small>📦 website</small>
        <span>${esc(shortCid(c.current))} → ${esc(shortCid(c.value))} <abbr title="${esc(`Live: ${c.current || '(unset)'}\nNew: ${c.value} (newest protected pin)`)}">ⓘ</abbr></span></li>` :
        `<li><strong>${esc(c.name)}</strong><small>${esc(c.key)}</small>
        <span>${esc(c.current || '(unset)')} → ${esc(c.value)}</span></li>`).join('')}</ul>
      <p>${esc(fee)}</p><p>New children belong to this wallet. ${sites ?
        'Existing ownership, project payment addresses and operator approvals are unchanged. Only the 📦 names listed get a new website contenthash, each its newest protected IPFS pin.' :
        'Existing ownership, project payment addresses, website contenthashes and operator approvals are unchanged.'} Contract address updates can redirect transfers sent to those contract names.</p>
      ${blocked ? `<p class="tree-batch-blocked" role="alert">${esc(blocked)}</p>` : button('batch-send', native ? 'Approve selected batch in wallet' : 'Approve selected transaction in wallet')}`;
    say(blocked || 'All selected changes are ready for one wallet request. Nothing is signed automatically.');
  }
  // ✍️ Sign all progress: 📖 Read → 🧾 Review → ✍️ Wallet → ✅ Done, or ⛔ where it stopped.
  function progress(stage, note = '') {
    const list = at('[data-tree-steps]'), order = ['read', 'review', 'wallet', 'done'], now = order.indexOf(stage);
    list.hidden = false;
    if (stage === 'stop') { list.querySelector('[aria-current]')?.setAttribute('data-stopped', ''); return; }
    for (const item of list.children) {
      const index = order.indexOf(item.dataset.step);
      item.toggleAttribute('data-done', index < now || stage === 'done');
      item.removeAttribute('data-stopped');
      if (index === now) item.setAttribute('aria-current', 'step'); else item.removeAttribute('aria-current');
    }
    if (stage === 'wallet' || stage === 'read') at('[data-tree-step-count]').textContent = note;
  }
  const treeGroup = (fill, change) => fill.has(change.name) ? '🌳' : change.key === 'contenthash' ? '📦' : change.key === 'url' ? '🏠' : '✏️';
  function changeRow(change) {
    const value = change.key === 'contenthash' ? `${shortCid(change.current)} → ${shortCid(change.value)}` :
      change.key === 'owner' ? `🆕 created · held by this wallet` : `${change.current || '(unset)'} → ${change.value}`;
    const label = change.key === 'contenthash' ? '📦 website' : change.key === 'owner' ? 'name' : change.key;
    const link = change.key === 'url' && /^https:\/\//.test(change.value) ? ` <a href="${esc(change.value)}" target="_blank" rel="noopener noreferrer">↗</a>` : '';
    return `<span><small>${esc(label)}</small> ${esc(value)}${link}${change.key === 'contenthash' ?
      ` <abbr title="${esc(`Live: ${change.current || '(unset)'}\nNew: ${change.value} (newest protected pin)`)}">ⓘ</abbr>` : ''}</span>`;
  }
  // One entry per name, its record changes listed underneath.
  function nameRows(list) {
    const names = new Map();
    for (const change of list) names.set(change.name, [...(names.get(change.name) || []), change]);
    return [...names].map(([name, rows]) => `<li><strong>${esc(name)}</strong>${rows.map(changeRow).join('')}</li>`).join('');
  }
  // One press: queue 🏠 + 📦 + 🌳 from live state, show the exact review, then one wallet request (or the fewest transactions).
  async function signAll() {
    if (!account()) {
      if (!win.CanopyWalletAccounts?.selectAccount) throw Error('Wait for the Canopy wallet tools to finish loading.');
      await win.CanopyWalletAccounts.selectAccount(); restoreBatchPlan();
    }
    const owner = account();
    if (!owner) throw Error('Choose the ENS wallet first.');
    if (batchPending()) throw Error('Check the previous Ethereum request before preparing another batch.');
    progress('read');
    const home = await queueHomeLinks([...new Set([DIRECTORY_ROOT, ...homeNames])]);
    const sites = await queueSiteRefresh(), fill = await queueFill();
    const ids = [...new Set([...home.ids, ...sites.ids, ...fill.ids])], items = ids.map(id => choices.get(id));
    const rows = items.map(item => item.request), proofs = items.map(item => item.proof).filter(Boolean);
    saveBatchPlan();
    const notes = [home.blocked.length || sites.blocked.length ? `Skipped (another wallet manages them): ${[...home.blocked, ...sites.blocked].join(', ')}.` : '',
      sites.held.length ? `Left alone: ${sites.held.map(row => row.name).join(', ')}.` : '',
      fill.skipped.length ? `🌳 kept out: ${fill.skipped.map(row => `${row.name} (${row.reason})`).join(', ')}.` : ''].filter(Boolean).join(' ');
    if (!rows.length) { progress('done'); say(`✅ Nothing to sign: every 🏠 link, 📦 site and 🌳 name already matches. ${notes}`.trim()); return; }
    checkNoPending(owner, rows);
    progress('review');
    say('🧾 Checking live ownership and every record…');
    await verifyPlan(provider, rows, proofs);
    const step = await prepareTreeBatch(eth, rows, owner, { provider });
    if (owner !== account()) throw Error('Wallet changed; press ✍️ Sign all again.');
    if (step.changes.some(change => change.key === 'contenthash')) checkSiteChanges(await sitePinLedger(), step.changes);
    if (step.kind === 'done') { progress('done'); say(`✅ Nothing to sign: the live names already match. ${notes}`.trim()); return; }
    const gas = await simulateTreeCalls(provider, owner, step.calls), capability = await treeBatchCapability(walletProvider(win), owner);
    const native = capability === 'supported', parts = native ? splitTreeBatch(step, gas) : sequenceTreeBatch(step);
    const fees = await provider.getFeeData(), total = gas?.reduce((sum, used) => sum + used, 0n);
    const writes = step.changes.filter(change => change.key !== 'owner').length, fillNames = new Set(fill.rows.map(row => row.name));
    const groups = ['🌳', '🏠', '📦', '✏️'].map(icon => [icon, step.changes.filter(change => treeGroup(fillNames, change) === icon)
      .sort((a, b) => a.name.localeCompare(b.name))]).filter(([, list]) => list.length);
    const titles = { '🌳': 'New names', '🏠': 'Site links', '📦': 'Sites', '✏️': 'Other queued edits' };
    const mode = native ? parts.length === 1 ? `✍️ One atomic wallet request with ${step.calls.length} calls.` :
      `✍️ ${parts.length} atomic wallet requests in order: Ethereum caps each transaction at 16,777,216 gas.` :
      `✍️ ${parts.length} plain transaction${parts.length === 1 ? '' : 's'}, one wallet prompt each, in order. ${capability === 'ready' ?
        'Turn on atomic batching (smart account) in your wallet to sign once instead. ' : ''}Stop any time; ✍️ Sign all continues from live state.`;
    review = { ...step, owner, requests: rows, proofs, mode: native ? 'wallet-batch' : 'transaction', parts, signAll: true, expires: Date.now() + 120000 };
    at('[data-tree-plan]').innerHTML = `<h3>✍️ Sign all · ${step.names.length} new · ${writes} writes · ${step.calls.length} calls${total ? ` · ≈${total.toLocaleString('en-US')} gas` : ''}</h3>
      <p>${esc(mode)}${total && fees.maxFeePerGas ? ` Fee at most ≈${esc(Number(eth.formatEther(total * fees.maxFeePerGas)).toFixed(5))} ETH; your wallet shows the final fee.` : ' Your wallet shows the fee.'}</p>`;
    at('[data-tree-review]').innerHTML = `<h3>🧾 Review</h3>${groups.map(([icon, list]) => `<section class="tree-group"><h4>${icon} ${titles[icon]}
      <small>${new Set(list.map(change => change.name)).size} names</small></h4><ul class="tree-diff">${nameRows(list)}</ul>
      ${icon === '🌳' ? '<p class="tree-note">ⓘ The Agency holds these names; a creator can ask to have their name handed over later.</p>' : ''}</section>`).join('')}
      <p>Existing owners, project payment addresses and operator approvals stay unchanged.${notes ? ` ${esc(notes)}` : ''}</p>`;
    say(`🧾 ${step.calls.length} calls ready. Confirm in your wallet.`);
    const outcome = await sendBatch();
    if (outcome === 'confirmed') { progress('done'); say(`✅ Signed and confirmed: ${step.names.length} new names, ${writes} record writes. ${notes}`.trim()); }
    else if (!batchPending()) progress('stop');
  }
  function clearBatchJournal(entry) {
    for (const project of entry.projects) {
      const key = pendingKey(entry.account, project), marker = JSON.parse(win.localStorage.getItem(key) || 'null');
      if (marker?.batchId === entry.id) win.localStorage.removeItem(key);
    }
    const current = JSON.parse(win.localStorage.getItem(batchKey(entry.account)) || 'null');
    if (current?.id === entry.id) win.localStorage.removeItem(batchKey(entry.account));
  }
  async function checkBatch(entry = batchPending(), hash = input('batch-receipt')) {
    if (!entry || entry.account !== account() || !entry.calls?.length || !entry.requests?.length) throw Error('No saved batch for this connected wallet.');
    let outcome;
    if (entry.mode === 'transaction') {
      const receipt = await checkedTreeTransaction(entry, hash || entry.hash, provider);
      outcome = Number(receipt.status) === 1 ? 'confirmed' : 'reverted';
    } else {
      const id = entry.walletId || entry.id;
      const status = await walletProvider(win).request({ method: 'wallet_getCallsStatus', params: [id] });
      outcome = await checkedTreeBatch(eth, { ...entry, id }, status, provider);
    }
    if (outcome === 'pending') { say('The wallet is still processing this batch. Its saved ID can be checked here without signing again.'); return false; }
    // One step of a ✍️ Sign all sequence: later steps continue from live state on the next press.
    const step = entry.parts > 1 ? `Step ${entry.part}/${entry.parts}: ` : '', more = entry.part < entry.parts;
    const resume = more ? ' Press ✍️ Sign all to continue from live state.' : '';
    clearBatchJournal(entry); review = null; paintPending();
    if (!more || outcome !== 'confirmed') at('[data-tree-review]').replaceChildren();
    if (outcome !== 'confirmed') {
      say(step + (outcome === 'reverted' ? `The ${entry.mode === 'transaction' ? 'transaction' : 'atomic batch'} reverted. No reviewed ENS changes were applied; gas may have been spent. Review again before retrying.` :
        'The wallet reports this batch was not submitted and will not retry. Review again before requesting a new batch.'));
      return outcome;
    }
    win.dispatchEvent(new win.CustomEvent('decentcanopy:ens-tree-refresh'));
    for (const row of [...entry.requests, ...entry.names]) {
      const p = projects.find(project => project.names.includes(row.project));
      if (p) addNode(p, row.project, row.name);
    }
    if (more) { paintNames(); say(`✅ ${step}confirmed on Ethereum.${resume}`); return outcome; }
    let remaining;
    try { remaining = await prepareTreeBatch(eth, entry.requests, entry.account, { provider }); }
    catch (error) { paintNames(); say(`Batch confirmed on Ethereum. Live recheck needs attention: ${error.message}`); return outcome; }
    if (remaining.kind === 'done') {
      for (const row of entry.requests) if (JSON.stringify(choices.get(requestId(row))?.request) === JSON.stringify(row)) checked.delete(requestId(row));
      saveBatchPlan();
    }
    paintNames(); at('[data-tree-plan]').replaceChildren();
    say(remaining.kind === 'done' ? 'Batch confirmed on Ethereum. All selected ENS changes now match.' :
      'Batch confirmed on Ethereum, but some live records have changed. Review the remaining selection before any further signature.');
    return remaining.kind === 'done' ? outcome : 'changed';
  }
  // A ✍️ Sign all step without atomic batching: gas is read only now, after the earlier steps confirmed.
  async function stepTransaction(call, owner) {
    const estimate = await provider.estimateGas({ to: call.to, data: call.data, from: owner });
    if (estimate > ETH_TRANSACTION_GAS_LIMIT) throw Error('Split the selection: this transaction exceeds Ethereum’s 16,777,216 gas limit.');
    const buffered = estimate * 120n / 100n, fees = await provider.getFeeData();
    if (!fees.maxFeePerGas || fees.maxPriorityFeePerGas === null) throw Error('Ethereum fee estimate unavailable.');
    return { ...call, chainId: 1, gasLimit: buffered > ETH_TRANSACTION_GAS_LIMIT ? ETH_TRANSACTION_GAS_LIMIT : buffered,
      maxFeePerGas: fees.maxFeePerGas, maxPriorityFeePerGas: fees.maxPriorityFeePerGas };
  }
  async function sendBatch() {
    const approved = review;
    if (approved?.kind !== 'batch' || approved.owner !== account() || Date.now() >= approved.expires) throw Error('Get a fresh batch review for this wallet.');
    if (!win.navigator.locks) throw Error('This browser needs Web Locks to protect ENS requests across tabs.');
    const projectsToLock = [...new Set(approved.requests.map(row => row.project))].sort();
    async function lockProject(index) {
      if (index < projectsToLock.length) return win.navigator.locks.request(pendingKey(approved.owner, projectsToLock[index]),
        { ifAvailable: true }, lock => {
          if (!lock) throw Error('An overlapping ENS request is already in progress.');
          return lockProject(index + 1);
        });
      checkNoPending(approved.owner, approved.requests);
      returnChain ??= await walletProvider(win).request({ method: 'eth_chainId' });
      await switchInjectedChain('0x1', walletProvider(win));
      const signingProvider = new eth.BrowserProvider(walletProvider(win), 'any', { cacheTimeout: -1 });
      try {
        const signer = await signingProvider.getSigner();
        if (lower(await signer.getAddress()) !== approved.owner || account() !== approved.owner ||
          (await signingProvider.getNetwork()).chainId !== 1n) throw Error('Wallet or network changed; review again.');
        if (approved.mode === 'wallet-batch' && await treeBatchCapability(walletProvider(win), approved.owner) !== 'supported')
          throw Error('Wallet batch support changed. Review again; no upgrade or transaction was requested.');
        await verifyPlan(signingProvider, approved.requests, approved.proofs);
        const fresh = await prepareTreeBatch(eth, approved.requests, approved.owner, { provider: signingProvider });
        if (['calls', 'changes', 'authority'].some(key => JSON.stringify(fresh[key]) !== JSON.stringify(approved[key])))
          throw Error('ENS records or authority changed. Review the new changes before signing.');
        if (Date.now() >= approved.expires) throw Error('The batch review expired. Review again before signing.');
        let outcome;
        for (const [i, part] of approved.parts.entries()) {
          const count = approved.parts.length > 1 ? { part: i + 1, parts: approved.parts.length } : {};
          if (approved.signAll) progress('wallet', count.part ? ` ${count.part}/${count.parts}` : '');
          if (i && account() !== approved.owner) throw Error('Wallet changed. Press ✍️ Sign all again to continue from live state.');
          const tx = approved.mode === 'transaction' ? part.tx || await stepTransaction(part.calls[0], approved.owner) : null;
          const entry = { account: approved.owner, projects: projectsToLock, id: eth.hexlify(eth.randomBytes(32)), mode: approved.mode,
            requests: approved.requests, proofs: approved.proofs, calls: part.calls, changes: part.changes, names: part.names, ...count,
            ...(tx ? { tx: { to: tx.to, data: tx.data } } : {}) };
          for (const row of [...entry.requests, ...entry.names]) rememberName(row.project, row.name);
          win.localStorage.setItem(batchKey(entry.account), JSON.stringify(entry));
          try {
            for (const project of entry.projects) win.localStorage.setItem(pendingKey(entry.account, project),
              JSON.stringify({ account: entry.account, project, batchId: entry.id }));
          } catch (error) { clearBatchJournal(entry); throw error; }
          if (count.part) say(`✍️ ${count.part}/${count.parts}: confirm in your wallet (${part.calls.length} call${part.calls.length === 1 ? '' : 's'}).`);
          let sent;
          try {
            if (entry.mode === 'wallet-batch') {
              const result = await walletProvider(win).request({ method: 'wallet_sendCalls', params: [{
                version: '2.0.0', id: entry.id, chainId: '0x1', from: entry.account, atomicRequired: true, calls: entry.calls,
              }] });
              if (result?.id !== entry.id) {
                const returned = typeof result === 'string' ? result : result?.id;
                if (typeof returned === 'string' && returned.length > 0 && returned.length <= 8194) {
                  entry.walletId = returned; win.localStorage.setItem(batchKey(entry.account), JSON.stringify(entry));
                }
                throw Error('The wallet did not preserve the saved batch ID. Its returned ID was retained when available; check the batch outcome before doing anything else.');
              }
            } else {
              sent = await signer.sendTransaction(tx);
              entry.hash = sent.hash; win.localStorage.setItem(batchKey(entry.account), JSON.stringify(entry));
            }
          } catch (error) {
            if (error.code === 'ACTION_REJECTED' || [4001, 4100, 4200, 5700, 5710, 5740, 5750, 5760, -32601, -32602].includes(Number(error.code)))
              clearBatchJournal(entry);
            if (Number(error.code) === 5740) throw Error('Split the selection: the wallet rejected this batch as too large. Untick some identities and review a smaller batch. No automatic retry was made.');
            if (i) throw Error(`Stopped at step ${i + 1}/${approved.parts.length}: ${error.shortMessage || error.message} Press ✍️ Sign all to continue from live state.`);
            throw error;
          }
          paintPending();
          if (sent) {
            try { await sent.wait(1, count.part ? 180000 : 60000); }
            catch (error) {
              if (error.code !== 'TRANSACTION_REPLACED' || !error.receipt || error.replacement?.nonce !== sent.nonce) throw error;
              if (error.cancelled) {
                const replacement = await provider.getTransaction(error.replacement.hash);
                const receipt = await provider.getTransactionReceipt(error.replacement.hash);
                if (!replacement || !receipt || ![0, 1].includes(receipt.status) || !receipt.blockNumber ||
                  lower(receipt.hash) !== lower(replacement.hash) || lower(replacement.from) !== entry.account ||
                  replacement.nonce !== sent.nonce || BigInt(replacement.chainId) !== 1n) throw error;
                clearBatchJournal(entry);
                throw Error('This Ethereum transaction was replaced or cancelled in your wallet. Nothing will be resent automatically.');
              }
              entry.hash = error.replacement.hash; win.localStorage.setItem(batchKey(entry.account), JSON.stringify(entry));
            }
            outcome = await checkBatch(entry, entry.hash);
          }
          else for (let attempt = 0, tries = count.part ? 45 : 6; attempt < tries; attempt++) {
            outcome = await checkBatch(entry);
            if (outcome) break;
            if (attempt < tries - 1) await new Promise(resolve => win.setTimeout(resolve, 4000));
          }
          if (outcome !== 'confirmed') return outcome;
        }
        return outcome;
      } finally { signingProvider.destroy(); }
    }
    return win.navigator.locks.request(batchKey(approved.owner), { ifAvailable: true }, lock => {
      if (!lock) throw Error('Another batch is already being prepared for this wallet.');
      return lockProject(0);
    });
  }
  async function action(kind) {
    if (kind === 'wallet') {
      if (!win.CanopyWalletAccounts?.selectAccount) throw Error('Wait for the Canopy wallet tools to finish loading.');
      await win.CanopyWalletAccounts.selectAccount();
      restoreBatchPlan();
      if (selected) await select(selected);
      return;
    }
    if (kind === 'indexer') {
      endpoint = indexerEndpoint(input('indexer'));
      win.sessionStorage.setItem(endpointKey, endpoint);
      pages.clear(); say('Endpoint saved in this tab. Select a name and choose Discover children.'); return;
    }
    if (kind === 'forget-indexer') {
      endpoint = ''; win.sessionStorage.removeItem(endpointKey); at('[data-tree-field=indexer]').value = '';
      pages.clear(); say('Indexer forgotten. Known and already displayed names remain.'); return;
    }
    if (kind === 'batch-review') { await quoteBatch(); return; }
    if (kind === 'sign-all') {
      try { await signAll(); } catch (error) { progress('stop'); throw error; }
      return;
    }
    if (kind === 'home-links') {
      const { blocked, ids, moves } = await queueHomeLinks();
      if (!ids.length) throw Error(moves.length ? `This wallet cannot edit ${blocked.join(', ')}.` : 'Every Agency ENS site link already points to decentagency.space.');
      await quoteBatch();
      if (blocked.length) say(`${at('[data-tree-status]').textContent} Skipped (another wallet manages them): ${blocked.join(', ')}.`);
      return;
    }
    if (kind === 'refresh-sites') {
      const { moves, blocked, held } = await queueSiteRefresh();
      if (!moves.length) {
        say(`${blocked.length ? `This wallet cannot edit ${blocked.join(', ')}. ` : 'Every editable Agency website already serves its newest protected pin. '}${held.length ?
          `Left alone: ${held.map(row => `${row.name} (${row.status === 'unconfirmed' ? 'newest pin not yet confirmed' : 'live site is not a Canopy pin'})`).join(', ')}.` : ''}`);
        return;
      }
      await quoteBatch();
      const notes = [`📦 ${moves.map(row => `${row.name} ${shortCid(row.current)}→${shortCid(row.value)}`).join(' · ')}.`];
      if (blocked.length) notes.push(`Skipped (another wallet manages them): ${blocked.join(', ')}.`);
      if (held.length) notes.push(`Left alone: ${held.map(row => row.name).join(', ')}.`);
      say(`${at('[data-tree-status]').textContent} ${notes.join(' ')}`);
      return;
    }
    if (kind === 'batch-send') { await sendBatch(); return; }
    if (kind === 'batch-status') { await checkBatch(); return; }
    if (!selected) throw Error('Select a project name first.');
    if (kind === 'queue-plan') {
      if (!review || review.kind === 'batch') throw Error('Review this setup plan first.');
      queuePlan(); win.localStorage.removeItem(planKey(account(), selected.project)); return;
    }
    if (kind === 'children') {
      if (!endpoint) { at('.tree-discovery').open = true; at('[data-tree-field=indexer]').focus(); throw Error('Add your own ENS indexer endpoint to discover other children.'); }
      const key = `${selected.project}:${selected.node}`, prior = pages.get(key);
      const page = await indexedChildren(eth, endpoint, selected, prior?.more ? prior.cursor : '');
      for (const child of page.children) {
        const id = `${selected.project}:${child.node}`, known = nodes.get(id);
        nodes.set(id, { ...child, ...known, p: selected.p, project: selected.project, indexed: true });
      }
      pages.set(key, page); paintNames();
      at('[data-tree-action=children]').textContent = page.more ? 'Load more children' : 'Refresh indexed children';
      say(`${page.children.length} children returned at Ethereum index block ${page.block}.${page.more ? ' More children remain: load the next page.' : ' This indexed page is complete; expand children to explore deeper.'}`); return;
    }
    if (kind === 'receipt') {
      const entry = pending();
      if (!entry) throw Error('No pending request in this project.');
      await checkedReceipt(entry, input('receipt')); return;
    }
    if (kind === 'send') { await sendReview(); paintPending(); return; }
    if (kind === 'resume') { await resume(); return; }
    if (kind === 'catalog') {
      requests = catalogRequests(directory, selected.project); edition = undefined;
      await quote(); return;
    }
    if (kind === 'directory') {
      if (!agencyTree || focusKey || selected.project !== DIRECTORY_ROOT) throw Error('Open the creator Agency directory panel first.');
      requests = [{ project: DIRECTORY_ROOT, name: DIRECTORY_ROOT, records: { [DIRECTORY_KEY]: REVIEWED_DIRECTORY.uri } }]; edition = undefined;
      await quote(); return;
    }
    const label = input('label'), records = formRecords();
    if (kind === 'find') {
      if (!label) throw Error('Enter a child label to find.');
      const name = `${label.toLowerCase()}.${selected.name}`;
      addNode(selected.p, selected.project, name); rememberName(selected.project, name);
      await select(nodes.get(`${selected.project}:${eth.namehash(name)}`)); return;
    }
    if (kind === 'art-record') {
      if (selected.name !== selected.project) throw Error('Select the project root to update its art library.');
      const uri = projectArtUri(input(PROJECT_ART_RECORD), { ipfsOnly: true });
      requests = [{ project: selected.project, name: selected.project, records: { [PROJECT_ART_RECORD]: uri } }];
      edition = undefined;
    } else if (kind === 'edition') {
      edition = await verifiedEdition(eth, { collection: input('collection'), tokenId: input('token'), mintHash: lower(input('mint')),
        ...(edition?.metadataURI ? { metadataURI: edition.metadataURI } : {}), confirmations: edition?.confirmations || 1 });
      version = input('version');
      requests = editionRequests(selected.project, version, edition, records);
    } else if (kind === 'review' || kind === 'queue') {
      if (!label && selected.name === selected.project) throw Error('Enter a contract role for the new child. Project payment records are not edited here.');
      const parent = label ? selected.name : selected.name.split('.').slice(1).join('.');
      requests = [contractRequest(selected.project, parent, label || selected.name.split('.')[0], input('address'), records)];
    } else throw Error('Unknown ENS tree action.');
    if (kind === 'queue') queuePlan();
    else await quote();
  }
  async function run(work) {
    if (busy) return;
    busy = true; dialog.setAttribute('aria-busy', 'true');
    dialog.querySelectorAll('button,input').forEach(el => { el.disabled = true; });
    try { await work(); }
    catch (error) { review = null; at('[data-tree-review]').replaceChildren(); say(`Not completed: ${error.shortMessage || error.message}`); }
    finally {
      busy = false; dialog.removeAttribute('aria-busy');
      dialog.querySelectorAll('button,input').forEach(el => { el.disabled = el.hasAttribute('data-tree-disabled'); });
      if (selected) { try { paintPending(); } catch (error) { say(`Pending ENS state unavailable: ${error.message}`); } }
    }
  }
  const walletChanged = () => { if (!busy) { review = null; at('[data-tree-review]').replaceChildren(); say('Wallet changed. Select the name again to check control.'); } };
  win.addEventListener('decentcanopy:wallet-change', walletChanged);
  dialog.addEventListener('input', event => {
    if (!event.target.matches('[data-tree-field]')) return;
    if (!['indexer', 'receipt', 'batch-receipt'].includes(event.target.dataset.treeField)) formDirty = true;
    review = null; at('[data-tree-review]').replaceChildren();
  });
  dialog.addEventListener('change', event => {
    if (!event.target.matches('[data-tree-pick],[data-tree-check-all]')) return;
    const include = event.target.checked, ids = event.target.hasAttribute('data-tree-check-all') ? [...choices.keys()] :
      choiceIds(nodes.get(event.target.dataset.treePick));
    void run(async () => {
      for (const id of ids) if (include) checked.add(id); else checked.delete(id);
      review = null; at('[data-tree-review]').replaceChildren(); at('[data-tree-plan]').replaceChildren();
      saveBatchPlan(); paintSelection();
      say(`${checked.size} identities selected. Review the whole selection before requesting a wallet signature.`);
    });
  });
  dialog.addEventListener('submit', event => event.preventDefault());
  dialog.addEventListener('click', event => {
    const node = event.target.closest('[data-tree-node]')?.dataset.treeNode;
    if (node) { void run(() => select(nodes.get(node))); return; }
    const home = event.target.closest('[data-tree-home]')?.dataset.treeHome;
    if (home && !busy) {
      dialog.close();
      win.CanopyEnsHome.open({ wallet, entries, focusKey: home, onLinked: (key, name) => win.DecentCreators?.linkProjectEns?.(key, name) });
      return;
    }
    const kind = event.target.closest('[data-tree-action]')?.dataset.treeAction;
    if (kind === 'close') { if (!busy) dialog.close(); return; }
    if (kind) void run(() => action(kind));
  });
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  dialog.addEventListener('close', async () => {
    win.removeEventListener('decentcanopy:wallet-change', walletChanged); dialog.remove();
    if (returnChain && await walletProvider(win).request({ method: 'eth_chainId' }).catch(() => '') === '0x1')
      await switchInjectedChain(returnChain, walletProvider(win)).catch(error => console.warn('[ENS tree] Return to the previous network in your wallet.', error));
  }, { once: true });
  await run(async () => {
    endpoint = win.sessionStorage.getItem(endpointKey) || '';
    at('[data-tree-field=indexer]').value = endpoint;
    projects = await projectTreeEntries(win, { wallet, entries, focusKey, agencyTree });
    for (const p of projects) for (const name of p.names) {
      addNode(p, name, name);
      const stored = JSON.parse(win.localStorage.getItem(storedNamesKey(name)) || '[]');
      if (!Array.isArray(stored) || stored.length > 2000) throw Error('Saved ENS name hints need review.');
      for (const child of stored) addNode(p, name, child);
    }
    if (projects.some(p => p.names.some(name => name.endsWith('.decentagency.eth')))) {
      const response = await win.fetch('data/agency-ens-directory.json', { signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw Error(`Known Agency contract catalog unavailable (HTTP ${response.status}).`);
      directory = validateDirectory(await response.json());
      for (const p of projects) for (const project of p.names) {
        for (const row of directory.contracts.filter(c => c.project === project)) addNode(p, project, row.name, { proposal: row });
        if (directory.contracts.some(row => row.project === project)) for (const request of catalogRequests(directory, project)) addChoice(request);
      }
    }
    if (agencyTree && !focusKey && directory) {
      const root = { kind: 'project', key: 'agency:directory', title: 'Agency directory · finish last', names: [DIRECTORY_ROOT], fields: {} };
      projects.push(root); addNode(root, DIRECTORY_ROOT, DIRECTORY_ROOT);
      // The published snapshot flags stale subname links; the root has no snapshot and is checked live on press.
      const stale = projects.flatMap(p => p.names.filter(name => name.endsWith(`.${DIRECTORY_ROOT}`) && agencyHomeUrl(p.fields?.website)));
      if (stale.length) { homeNames = [DIRECTORY_ROOT, ...new Set(stale)]; at('[data-tree-home-links]').hidden = false; }
      at('[data-tree-site-refresh]').hidden = false; at('[data-tree-sign-all]').hidden = false;
    }
    restoreBatchPlan(); paintNames();
    const first = nodes.values().next().value;
    if (first) await select(first);
    else say('Give a published project an ENS home to start its tree.');
  });
  return dialog;
}
