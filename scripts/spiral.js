/**
 * spiral.js — Branch Constellation Exploration View
 * DecentCanopy · v0.1  (extracted from TheJollyLaMa/TheGreenTeaParty v0.33)
 */

(function () {
  'use strict';

  // ---- Constants ----------------------------------------------------------------

  const TRACK_COLORS = {
    'Season 1 · Founding': '#22c55e',
    'Season 2 · Public Goods': '#3b82f6',
    'Season 3 · Art + Science': '#ef4444',
    'Season 4 · Community Systems': '#a855f7',
    'Season 5 · Creator Infrastructure': '#f59e0b',
    'Season 6 · Cultural Commons': '#94a3b8',
    Projects: '#34d399',
    Funds: '#a78bfa',
    Creators: '#fbbf24',
    Repositories: '#60a5fa',
    Contracts: '#c4b5fd',
    Editions: '#73ebde',
    Radar: '#77e5dc',
    'Intellectual wealth': '#c4a5ff',
    'Monetary funding': '#ffd16a',
    Initiatives: '#fbbf24'
  };

  const TRACK_ORDER = Object.keys(TRACK_COLORS);

  const STATUS_COLORS = {
    curation: '#3b82f6',
    competition: '#f59e0b',
    funded: '#22c55e',
    archived: '#94a3b8',
    active: '#22c55e',
    planning: '#f59e0b',
    completed: '#94a3b8',
    paused: '#ef4444',
    'not-reported': '#64748b',
    'not-in-feed': '#f59e0b',
    curated: '#fbbf24',
    'community-verified': '#34d399',
    inactive: '#94a3b8'
  };

  const ASSOCIATION_PRIORITY = {
    'parent-child': 4,
    'shared-steward': 3,
    collaboration: 2,
    'funding-pool': 1.5,
    'research-link': 1,
    'same-track': 0.5,
    submitted: 3,
    curated: 4,
    funded: 5,
    'creator-associated': 5,
    'associated-project': 4,
    'fund-steward': 4,
    'fund-member': 3,
    boosted: 2,
    'collected-artifacts': 2,
    'contract-link': 2, 'repo-contract': 1, 'repository-link': 1, 'repository-reference': 2, 'ledger-payout': 4, 'ledger-permission': 1
  };

  const MIN_ZOOM = 0.35;
  const MAX_ZOOM = 8;
  const FAR_LOD_ZOOM = 0.78;
  const NEAR_LOD_ZOOM = 1.8;
  const META_LOD_ZOOM = 2.65;
  const TRACK_RING_RADIUS = 270;
  const BASE_BRANCH_LENGTH = 92;
  const BRANCH_DECAY = 0.74;
  const BRANCH_SPREAD = Math.PI * 0.94;
  const VIEW_MARGIN = 120;
  const DRAG_THRESHOLD = 4;

  // ---- Application state --------------------------------------------------------

  let allProjects = [];
  let allAssociations = [];
  let allNeighborIds = {};
  let allEntitiesById = {};
  let paymentRoutes = new Map();
  let tree, treePanel, treeBalanceBlocks, treePurchaseThrough, treeReceiptCoverage, creatorRoutes = new Map();
  let isArtizenMode = false;
  let isGreenTeaMode = false;
  let isCreatorMode = false;
  let whole, layerBar, layoutButton, layerStatus;
  let mapLayout = 'mandala';
  const hiddenLayers = new Set();
  const minZoom = () => whole ? .05 : MIN_ZOOM;
  let screenMap;
  let isRadarMode = false;
  let isAgencyMode = false;
  let agencyLens = 'all';
  let archiveOnly = false;
  let fundCanopyId = null;
  let artizenMetrics = null;

  let nodes = [];
  let nodeMap = {};
  let adjacency = {};
  let relationTypes = {};
  let branchEdges = [];
  let relationEdges = [];
  let parentById = {};
  let childrenById = {};
  let subtreeSize = {};
  let descendantCache = {};
  let trackClusters = [];

  let pan = { x: 0, y: 0 };
  let zoom = 1;
  let homeCamera = { pan: { x: 0, y: 0 }, zoom: 1 };

  let pointerDown = false;
  let isPanning = false;
  let suppressClick = false;
  let panLast = { x: 0, y: 0 };
  let pointerStart = { x: 0, y: 0 };

  let hoveredNode = null;
  let selectedNode = null;
  let focusMode = false;
  let showAssoc = true;
  let focusHistory = [];

  let filterTrack = 'all';
  let filterStatus = 'all';
  let filterSearch = '';
  let searchTimeout = null;

  let rafId = null;
  let needRender = true;
  let dpr = 1;
  let cameraAnimation = null;
  let activityReplay = null;
  let purchaseWave = null;
  let graphIdentity;
  let connectionPositions = new Map();
  let connectionSignature = '';
  let layoutTransition = null;
  let refreshingGraph = false;

  let touchPrev = null;
  let touchPinchDist = null;

  // ---- DOM references -----------------------------------------------------------

  let canvas;
  let ctx;
  let tooltipEl;
  let syncSaleOrbits, syncContractMarks;
  let editionHosts = new Map(), orbitMembers = new Map();
  let detailsPanel;
  let detailsContentEl;
  let assocBtn;
  let focusBtn;
  let resetBtn;
  let zoomInBtn;
  let zoomOutBtn;
  let backBtn;
  let closeDetailsBtn;
  let breadcrumbsEl;
  let trackSel;
  let statusSel;
  let searchInput;
  let modeBadgeEl;
  let visionNoteEl;
  let loadingEl;
  let emptyEl;

  // ---- Initialisation -----------------------------------------------------------

  async function init() {
    canvas = document.getElementById('spiral-canvas');
    ctx = canvas.getContext('2d');
    tooltipEl = document.getElementById('spiral-tooltip');
    detailsPanel = document.getElementById('details-panel');
    detailsContentEl = document.getElementById('details-content');
    assocBtn = document.getElementById('toggle-assoc');
    focusBtn = document.getElementById('toggle-focus');
    resetBtn = document.getElementById('reset-view');
    zoomInBtn = document.getElementById('zoom-in');
    zoomOutBtn = document.getElementById('zoom-out');
    backBtn = document.getElementById('focus-back');
    closeDetailsBtn = document.getElementById('close-details');
    breadcrumbsEl = document.getElementById('spiral-breadcrumbs');
    trackSel = document.getElementById('spiral-track-filter');
    statusSel = document.getElementById('spiral-status-filter');
    searchInput = document.getElementById('spiral-search');
    modeBadgeEl = document.querySelector('.mode-badge');
    visionNoteEl = document.querySelector('.prototype-vision-note');
    const canopy = new URLSearchParams(window.location.search).get('canopy');
    isAgencyMode = canopy === 'agency';
    isGreenTeaMode = canopy === 'green-tea';
    isRadarMode = canopy === 'radar';
    isCreatorMode = isRadarMode || canopy === 'creators' ||
      (!canopy && GTPModeRouter.getModeInfo(window.location).mode === 'prototype');
    if (isCreatorMode && !isRadarMode) whole = window.CanopyWhole;
    archiveOnly = canopy === 'artizen';
    isArtizenMode = isAgencyMode || archiveOnly || isCreatorMode || isGreenTeaMode ||
      (!canopy && GTPModeRouter.getModeInfo(window.location).mode === 'prototype');
    loadingEl = document.getElementById('spiral-loading');
    emptyEl = document.getElementById('spiral-empty');

    if (isRadarMode) {
      if (!window.CanopyRadar?.enter) {
        loadingEl.textContent = 'Radar access check unavailable. Reload Canopy to try again.';
        return;
      }
      const label = loadingEl.lastElementChild;
      label.textContent = 'Checking Supporter #79 on Base…';
      await window.CanopyRadar.enter();
      label.textContent = 'Loading constellation…';
    }
    setupCanvas();
    bindEvents();

    try {
      // Use the shared data layer when available, otherwise fall back to own fetch.
      if (typeof GTPData !== 'undefined') {
        await GTPData.load();
        allProjects = GTPData.getProjects();
        allAssociations = GTPData.getAssociations();
        artizenMetrics = GTPData.getAdapterMetrics();
      } else {
        const [pRes, aRes] = await Promise.all([
          fetch('data/projects.json'),
          fetch('data/associations.json')
        ]);
        if (!pRes.ok || !aRes.ok) throw new Error('Fetch failed');
        allProjects = await pRes.json();
        allAssociations = await aRes.json();
      }

      if (isCreatorMode && window.CanopyRadar) {
        const graph = await window.CanopyRadar.load({projects:allProjects,associations:allAssociations},isRadarMode);
        allProjects = graph.projects;
        allAssociations = graph.associations;
      }
      if (isGreenTeaMode) filterToGreenTeaCluster();
      if (archiveOnly) {
        allProjects = allProjects.filter(p => !p.creatorRecord);
        const visible = new Set(allProjects.map(p => p.id));
        allAssociations = allAssociations.filter(a => visible.has(a.source) && visible.has(a.target));
      }

    } catch (err) {
      console.error('[spiral] Failed to load data:', err);
      if (loadingEl) loadingEl.style.display = 'none';
      if (emptyEl) {
        emptyEl.querySelector('strong').textContent = 'Could not load project data.';
        emptyEl.querySelector('p').textContent = isAgencyMode
          ? 'Check data/agency-map.json and the agency adapter. The curated map could not be loaded; no substitute data is shown.'
          : isArtizenMode
          ? 'Check that the frozen archive and creator index files are available. Artizen data refreshes are disabled.'
          : 'Check that data/projects.json and data/associations.json exist.';
        emptyEl.style.display = 'block';
      }
      return;
    }

    if (loadingEl) loadingEl.style.display = 'none';

    graphIdentity = window.CanopyGraphIdentity.create({
      ens: window.DecentENS,
      primaryName: async address => (await import('./primary-ens.mjs')).ensNameOf(window, address),
      repaint: scheduleRender,
      loadImage: url => new Promise((resolve, reject) => {
        const image = new Image();
        const timeout = window.setTimeout(() => { image.src = ''; reject(new Error('Image request timed out.')); }, 15000);
        image.referrerPolicy = 'no-referrer';
        image.onload = () => { window.clearTimeout(timeout); resolve(image); };
        image.onerror = () => { window.clearTimeout(timeout); reject(new Error('Image could not load.')); };
        image.src = url;
      }),
      changed: id => {
        if (selectedNode?.id === id && detailsPanel.classList.contains('open')) {
          if (isProjectPanel(selectedNode)) window.CanopyProjectArt.mount(detailsContentEl, selectedNode);
          else if (!['contract','repository'].includes(selectedNode.kind)) graphIdentity.mount(detailsContentEl, selectedNode);
        }
        scheduleRender();
      }
    });
    window.CanopyProjectArt.use(graphIdentity);
    const fixed = {projects:allProjects, associations:allAssociations,
      agencyWallet:window.DecentENS?.publishedProfile?.('decentagency.eth')?.records?.['addr(Base)']?.toLowerCase()};
    let editions = {projects:[],associations:[]}, references = [], graphKey = '', holderHistory, mintShares, routeEditions, linkedEdition;
    let purchaseUntil = 0, expiryTimer, observationEpoch = 0, minReceiptRevision = 0;
    if (isCreatorMode && !isRadarMode) {
      try {
        const [model, panel] = await Promise.all([import('./creator-tree.mjs'), import('./creator-tree-panel.mjs')]);
        tree = model.createCreatorTree(fixed,{records:window.DecentCreatorRecords,weave:window.CanopyWeave,changed:() => queueMicrotask(() => compose())});
        routeEditions = model.editionRoutes;
        treePanel = panel;
        window.CanopyCreatorTree = {visit:node => navigator.onLine ? tree.visit(node) : null};
      } catch (err) { console.warn('[Canopy creator paths]',err); }
    }
    function compose(initial = false) {
      const time = Date.now(), receiptUntil = window.CanopyLedgerThreads?.expiresAt() || 0;
      treePurchaseThrough = navigator.onLine && purchaseUntil > time ? editions.through : null;
      treeReceiptCoverage = navigator.onLine && receiptUntil > time && window.CanopyLedgerThreads.revision() >= minReceiptRevision;
      const receipts = (treeReceiptCoverage ? window.CanopyLedgerThreads.edges() : window.CanopyLedgerThreads?.historical()) || [];
      const extra = tree?.project(treePurchaseThrough != null ? editions : null, receipts, holderHistory, mintShares, references);
      treeBalanceBlocks = extra?.balanceBlocks;
      clearTimeout(expiryTimer);
      const until = Math.min(...[extra?.nextExpiry,purchaseUntil,receiptUntil].filter(t => t > time));
      if (tree && Number.isFinite(until)) expiryTimer = setTimeout(compose,until-time+1);
      const key = JSON.stringify([linkedEdition?.id,editions.projects.map(n=>n.id),editions.associations,references,receipts,extra?.associations]);
      if (key === graphKey) { if (!initial) updateCreatorPaths(); return; }
      graphKey = key;
      const editionNodes = new Map(editions.projects.map(n => [n.id,n]));
      for (const n of extra?.projects || []) if (!editionNodes.has(n.id)) editionNodes.set(n.id,n);
      if (linkedEdition) editionNodes.set(linkedEdition.id,{...linkedEdition,...editionNodes.get(linkedEdition.id)});
      allProjects = [...fixed.projects,...editionNodes.values()];
      const editionsHave = new Set(editions.associations.map(e => `${e.source}|${e.target}|${e.type}`));
      allAssociations = [...fixed.associations,...editions.associations,...references,...receipts,
        ...(extra?.associations || []).filter(e => !editionsHave.has(`${e.source}|${e.target}|${e.type}`))];
      if (routeEditions) {
        const { hosts, associations } = routeEditions(allProjects, allAssociations);
        editionHosts = hosts;
        if (linkedEdition && !hosts.has(linkedEdition.id)) {
          const host = `decent-creator:${linkedEdition.issuer}`;
          if (fixed.projects.some(n=>n.id===host && n.creatorCid && !n.creatorDraft)) {
            hosts.set(linkedEdition.id,host);
            if (!allAssociations.some(e=>e.source===linkedEdition.id && e.target===host && e.type==='issued-by')) associations.push({source:linkedEdition.id,target:host,type:'issued-by',sourceLabel:'Verified Base edition issuer'});
          }
        }
        allAssociations.push(...associations);
      }
      if (!initial) {
        buildGlobalNeighbors();
        if (editionNodes.size && ![...trackSel.options].some(o=>o.value==='edition')) trackSel.add(new Option('Supporter editions','edition'));
        const atHome = whole && !selectedNode && !cameraAnimation && sameCamera({zoom,pan},homeCamera);
        buildLayout(false);
        if (atHome) applyHomeCamera(false);
        scheduleRender();
        updateCreatorPaths();
        if (selectedNode?.officeProject?.role==='umbrella')
          window.CanopyProjectPanel.updateAgencySeries(detailsContentEl,selectedNode,{projects:allProjects,associations:allAssociations});
        const slot = detailsContentEl.querySelector('[data-edition-support]');
        if (slot && selectedNode?.kind === 'edition') {
          const links = supporterLinks(selectedNode);
          if (slot.renderedLinks !== links) {
            const active = slot.contains(document.activeElement) && document.activeElement.dataset.relatedNode;
            slot.innerHTML = links; slot.renderedLinks = links;
            if (active) {
              const button = [...slot.querySelectorAll('button')].find(b=>b.dataset.relatedNode===active);
              (button || detailsContentEl.querySelector('h2')).focus({preventScroll:true});
            }
          }
        }
      }
    }
    if (tree) {
      window.addEventListener('offline', () => {
        observationEpoch++; purchaseUntil=0; minReceiptRevision=(window.CanopyLedgerThreads?.revision() || 0)+1;
        tree.clear(); compose();
      });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) compose(); });
    }
    const sharedEdition = new URLSearchParams(location.search).get('entity')?.startsWith('supporter-edition:');
    let historyReady, projectReceiptsReady;
    if (tree && window.CanopyLedgerThreads) {
      projectReceiptsReady=(async()=>{
        const r=await fetch('data/project-receipts.json',{cache:'no-store',signal:AbortSignal.timeout(15000)});
        if (!r.ok) throw new Error(`Project receipt index HTTP ${r.status}`);
        const history=await r.json();
        if (history.collection!=='0xe63ec9f8228720baac2fd528c0a6d06b3dc5439b') throw new Error('Unexpected mint share collection');
        window.CanopyLedgerThreads.installHistory(fixed,history,window.ethers);
        const ens=window.DecentENS?.publication;
        mintShares={gifts:history.gifts,through:history.through,agency:ens?.profiles?.['decentagency.eth']?.records?.['addr(Base)']?.toLowerCase()};
      })().catch(error=>console.warn('[Canopy project receipts]',error));
    }
    if (tree && window.CanopyOfficeProjects) {
      historyReady = (async () => {
        const { checkHolders } = await import('./supporter-holders.mjs');
        const response = await fetch('data/supporter-holders.json', { cache:'no-store', signal:AbortSignal.timeout(15000) });
        if (!response.ok) throw new Error(`Base holder history HTTP ${response.status}`);
        holderHistory = { index:checkHolders(await response.json()), catalog:window.CanopyOfficeProjects.agencyEditionOrigins(fixed.projects) };
      })().catch(error => console.warn('[Canopy supporter transfer history]', error));
    }
    let refreshSupport;
    if (isCreatorMode && !isRadarMode && allProjects.some(n => n.kind === 'creator' && n.creatorCid && !n.creatorDraft)) {
      let busy = false;
      refreshSupport = async (initial = false) => {
        if (busy) return;
        busy = true;
        const epoch = observationEpoch;
        try {
          const mod = await import('./supporter-connections.mjs');
          const graph = await mod.loadSupportGraph(fixed.projects, window.ethers, fixed.agencyWallet);
          editions = graph;
          purchaseUntil = navigator.onLine && epoch === observationEpoch ? Date.now()+300000 : 0;
          compose(initial);
          const note = document.getElementById('support-history-status');
          if (note) note.textContent = `Base purchases checked through block ${graph.through}.`;
        } catch (error) {
          purchaseUntil = 0; compose(initial);
          console.warn('[Canopy supporter connections]', error);
          const note = document.getElementById('support-history-status');
          if (note) note.textContent = 'Purchase check unavailable. Previously checked connections are not a live count.';
        } finally { busy = false; }
      };
      if (sharedEdition) {
        try {
          const {resolveSharedEdition} = await import('./creator-sale-inventory.mjs');
          linkedEdition = await resolveSharedEdition(new URLSearchParams(location.search).get('entity'));
        } catch (error) { console.warn('[Canopy shared edition]',error); }
        if (!linkedEdition) await Promise.all([historyReady,projectReceiptsReady,refreshSupport(true)]);
      }
      window.addEventListener('decentcanopy:purchase-confirmed', () => setTimeout(() => refreshSupport(), 8000));
    }
    if (tree) compose(true);
    buildGlobalNeighbors();
    if (!archiveOnly) syncSaleOrbits = window.CanopyProjectSales?.createSaleOrbits(canvas.parentElement, undefined, scheduleRender);
    if (isCreatorMode && !isRadarMode) syncContractMarks = window.CanopyLedgerThreads?.marks(canvas.parentElement);
    updateCanopyDescription();
    populateFilters();
    if (whole) setupLayers();
    if (isAgencyMode) populateAgencyIndex();
    buildLayout();
    applyHomeCamera(false);
    updateBreadcrumbs();
    updateBackButton();
    restoreSharedView(sharedEdition);
    scheduleRender();
    if (!sharedEdition || linkedEdition) historyReady?.then(() => compose());
    if (!sharedEdition || linkedEdition) projectReceiptsReady?.then(() => {
      compose();
      const slot=detailsContentEl.querySelector('[data-ledger-receipts]');
      if (slot && selectedNode) window.CanopyLedgerThreads.updateReceipts(slot,selectedNode,fixed);
      const shares=detailsContentEl.querySelector('[data-project-mint-shares]');
      if (shares && selectedNode) shares.innerHTML=window.CanopyProjectPanel.mintShares(selectedNode,{associations:allAssociations});
    });
    if (isCreatorMode && window.CanopyLedgerThreads) {
      // Same graph the user sees, including the source evidence on each edge.
      window.CanopyWeave.currentGraph = () => isRadarMode && !window.CanopyRadar.viewer() ? null
        : structuredClone({projects:allProjects,associations:allAssociations});
      if (!isRadarMode) window.CanopyLedgerThreads.start(fixed, () => {
        compose();
        const slot = detailsContentEl.querySelector('[data-ledger-receipts]');
        if (slot && selectedNode) window.CanopyLedgerThreads.updateReceipts(slot,selectedNode,fixed);
        scheduleRender();
      });
    }
    if (refreshSupport) {
      const button = document.createElement('button'), status = document.createElement('small');
      button.type = 'button'; button.className = 'toolbar-btn'; button.textContent = 'Refresh supporter connections';
      status.id = 'support-history-status'; status.setAttribute('role', 'status');
      button.onclick = () => refreshSupport(); visionNoteEl.append(button, status);
      void refreshSupport();
    }
    if (isAgencyMode) {
      window.setInterval(refreshAgencyGraph, 60000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshAgencyGraph(); });
    }
    if (!archiveOnly && allProjects.some(node => window.CanopyRepositoryActivity.repositoriesForNode(node).length)) {
      window.CanopyRepositoryActivityUI.start(() => {
        if (isCreatorMode) {
          const observed = window.CanopyRepositoryActivity.repositoryEdges(window.CanopyRepositoryActivityUI.getData(),fixed.projects);
          const changed = JSON.stringify(observed) !== JSON.stringify(references);
          references = observed;
          compose();
          const slot = detailsContentEl.querySelector('[data-repo-references]');
          if (changed && slot && selectedNode) slot.innerHTML = repoReferences(selectedNode);
        }
        if (selectedNode && detailsPanel.classList.contains('open') && !detailsContentEl.contains(document.activeElement)) {
          if (isProjectPanel(selectedNode)) {
            const activity = detailsContentEl.querySelector('[data-project-leaf="activity"][open] [data-project-activity]');
            if (activity) window.CanopyRepositoryActivityUI.mount(activity, selectedNode);
          } else {
            window.CanopyRepositoryActivityUI.mount(detailsContentEl, selectedNode);
            window.CanopySupporterDNFTs?.mount(detailsContentEl, selectedNode);
          }
        }
        scheduleRender();
      });
    }
    window.dispatchEvent(new CustomEvent('decentcanopy:ready', { detail: { artizen: isArtizenMode && !isAgencyMode, greenTea: isGreenTeaMode, agency: isAgencyMode } }));
  }

  function setupLayers() {
    const shell = document.querySelector('.spiral-shell');
    shell.classList.add('whole-mode');
    const toolbar = shell.querySelector('.spiral-toolbar');
    const tools = document.createElement('div');
    tools.className = 'whole-tools';
    // Keep every secondary action reachable without wrapping over the map.
    const secondary = [...toolbar.children].slice([...toolbar.children].indexOf(document.getElementById('tour-open')));
    tools.append(...secondary);
    tools.prepend(zoomOutBtn,zoomInBtn,resetBtn,focusBtn,backBtn,tools.querySelector('#share-view'),tools.querySelector('#share-view-status'));
    toolbar.append(tools);
    canvas.tabIndex = 0;
    canvas.parentElement.append(tooltipEl);
    searchInput.placeholder='Find by name or tag';
    trackSel.setAttribute('aria-label','View entities');
    if (![...trackSel.options].some(o=>o.value==='edition')) trackSel.add(new Option('Supporter editions','edition'));
    layerBar = shell.querySelector('.spiral-legend');
    layerBar.setAttribute('aria-label','Whole Canopy layers');
    layerBar.replaceChildren();
    function button(html, action) {
      const el = document.createElement('button');
      el.type = 'button';
      el.innerHTML = html;
      el.onclick = action;
      layerBar.append(el);
      return el;
    }
    for (const [kind,[symbol,name]] of Object.entries(whole.layers)) {
      if (kind==='fund' && !allProjects.some(p=>p.kind==='fund')) continue;
      const el = button(`<span aria-hidden="true">${symbol}</span> ${name} <b></b>`,()=>{
        if (hiddenLayers.has(kind)) hiddenLayers.delete(kind);
        else hiddenLayers.add(kind);
        buildLayout(false);
        scheduleRender();
      });
      el.dataset.layer=kind;
      el.style.setProperty('--ink',TRACK_COLORS[`${capitalize(kind)}s`]);
    }
    assocBtn.append(' ',document.createElement('b'));
    layerBar.append(assocBtn);
    const restore = () => {
      hiddenLayers.clear();
      const empty = !nodes.length;
      if (empty) {
        if (fundCanopyId) {
          fundCanopyId=null;
          updateCanopyDescription();
        }
        clearTimeout(searchTimeout); searchTimeout = null;
        filterStatus = statusSel.value = filterTrack = trackSel.value = 'all';
        filterSearch = searchInput.value = '';
      }
      buildLayout(false);
      if (empty) resetView(false);
      scheduleRender();
    };
    button('Show all',restore);
    layoutButton = button('Mandala',()=>{
      mapLayout = mapLayout === 'mandala' ? 'classic' : 'mandala';
      buildLayout(false);
      applyHomeCamera(false);
    });
    const retry = document.createElement('button');
    retry.type='button'; retry.className='toolbar-btn'; retry.textContent='Show all';
    retry.onclick=()=>{ restore(); canvas.focus({preventScroll:true}); };
    emptyEl.append(retry);
    layerStatus=document.createElement('span');
    layerStatus.setAttribute('role','status');
    layerStatus.className='sr-only';
    layerBar.append(layerStatus);
    resizeCanvas();
    // The radio header and toolbar can change size after the first paint.
    new ResizeObserver(resizeWholeCanvas).observe(canvas.parentElement);
  }

  function sameCamera(a,b) {
    return Math.abs(a.zoom-b.zoom)<1e-6 && Math.hypot(a.pan.x-b.pan.x,a.pan.y-b.pan.y)<.01;
  }

  function resizeWholeCanvas() {
    const wrap=canvas.parentElement;
    if (wrap.clientWidth===cw() && wrap.clientHeight===ch() && dpr===(window.devicePixelRatio || 1)) return;
    // A late header or legend measurement must not replace a shared or
    // panned camera with the (possibly much smaller) filtered bounds.
    const atHome=sameCamera({zoom,pan},homeCamera);
    resizeCanvas();
    buildLayout(false);
    if (atHome && !selectedNode) applyHomeCamera(false);
    scheduleRender();
  }

  function updateLayers() {
    if (!layerBar) return;
    for (const button of layerBar.querySelectorAll('[data-layer]')) {
      const kind=button.dataset.layer;
      button.setAttribute('aria-pressed',String(!hiddenLayers.has(kind)));
      button.querySelector('b').textContent=allProjects.filter(n=>n.kind===kind).length;
    }
    layoutButton.textContent = mapLayout === 'mandala' ? '✳ Mandala' : '✣ Classic';
    layoutButton.title = mapLayout === 'mandala' ? 'Compare with the classic layout' : 'Switch to the mandala layout';
    layoutButton.setAttribute('aria-label',`Layout: ${capitalize(mapLayout)}. ${layoutButton.title}`);
    layerStatus.textContent=`${nodes.length} entities · ${relationEdges.length} relationships in view`;
    assocBtn.querySelector('b').textContent=relationEdges.length;
    assocBtn.title=`${layerStatus.textContent} before zoom-based pruning. Toggle connection lines.`;
    canvas.setAttribute('aria-label',`Whole Canopy · ${layerStatus.textContent}. Search by name to open a card.`);
    focusHistory = focusHistory.filter(id=>nodeMap[id]);
    if (hoveredNode && !nodeMap[hoveredNode.id]) {
      hoveredNode = null;
      hideTooltip();
      canvas.style.cursor = 'grab';
    }
  }

  async function refreshAgencyGraph() {
    if (document.hidden || refreshingGraph) return;
    refreshingGraph = true;
    const status = document.getElementById('agency-graph-status');
    try {
      if (await GTPData.refreshAgency()) {
        allProjects = GTPData.getProjects();
        allAssociations = GTPData.getAssociations();
        artizenMetrics = GTPData.getAdapterMetrics();
        buildGlobalNeighbors();
        updateAgencyIndexOptions();
        buildLayout();
        if (selectedNode && detailsPanel.classList.contains('open')) showDetails(selectedNode);
        scheduleRender();
      }
      if (status) status.textContent = 'Recorded connections checked; layout uses links, not commit volume or verified impact.';
    } catch (error) {
      console.warn('[Canopy graph] Refresh failed; retaining last validated graph.', error);
      if (status) status.textContent = `Connection refresh unavailable: ${error.message} Last validated map retained.`;
    } finally { refreshingGraph = false; }
  }

  function restoreSharedView(sharedEdition) {
    const note = document.getElementById('share-view-status');
    try {
      const state = window.CanopyShareView.read(window.location.href);
      if (!state) return;
      if (state.fund) {
        const fund = allEntitiesById[state.fund];
        if (!fund || fund.kind !== 'fund') throw new Error('The shared fund is not available in this canopy.');
        fundCanopyId = fund.id;
        updateFundCanopyDescription();
      }
      for (const [key, select] of [['track', trackSel], ['status', statusSel]]) {
        if (state[key] && ![...select.options].some(option => option.value === state[key])) {
          throw new Error(`The shared ${key} filter is not available.`);
        }
      }
      filterTrack = state.track || 'all';
      filterStatus = state.status || 'all';
      filterSearch = state.q || '';
      if (whole) {
        mapLayout = state.layout || (state.z !== undefined ? 'classic' : 'mandala');
        if (state.layers) {
          const enabled = state.layers.split(',');
          for (const kind of Object.keys(whole.layers)) if (!enabled.includes(kind)) hiddenLayers.add(kind);
        }
      }
      agencyLens = state.lens || 'all';
      if (isAgencyMode) document.getElementById('agency-lens').value = agencyLens;
      trackSel.value = filterTrack;
      statusSel.value = filterStatus;
      searchInput.value = filterSearch;
      buildLayout();
      if (state.entity) {
        if (!nodeMap[state.entity]) throw new Error(sharedEdition
          ? 'Could not verify this Base edition. Check the link or reload to retry.'
          : 'The shared project or creator is unavailable in this view. Browser-local data is not included in shared links.');
        selectedNode = nodeMap[state.entity];
      }
      focusMode = Boolean(selectedNode && state.focus);
      showAssoc = state.lines !== false;
      focusBtn.classList.toggle('active', focusMode);
      focusBtn.setAttribute('aria-pressed', String(focusMode));
      assocBtn.classList.toggle('active', showAssoc);
      assocBtn.setAttribute('aria-pressed', String(showAssoc));
      if (selectedNode && state.details) showDetails(selectedNode);
      cameraAnimation = null;
      if (state.z !== undefined) {
        zoom = clamp(state.z, minZoom(), MAX_ZOOM);
        pan = { x: -state.x * zoom, y: -state.y * zoom };
      } else if (whole && state.layout==='mandala' && focusMode && selectedNode) {
        ({ zoom, pan } = focusTarget(selectedNode));
      } else if (focusMode && selectedNode) {
        zoom = 1.2;
        const area=mapArea();
        pan = { x: -selectedNode.x * zoom+(area.width-cw())/2, y: -selectedNode.y * zoom+(area.height-ch())/2 };
      } else applyHomeCamera(false);
      updateBreadcrumbs();
      updateBackButton();
      note.textContent = 'Shared view opened.';
    } catch (error) {
      console.error('[Canopy shared view]', error);
      note.textContent = `Could not fully open shared view: ${error.message}`;
    }
  }

  async function shareView(event) {
    const note = document.getElementById(event?.currentTarget?.id === 'share-details-view' ? 'share-details-status' : 'share-view-status');
    try {
      if (searchTimeout !== null) {
        window.clearTimeout(searchTimeout);
        applySearch();
      }
      if (selectedNode?.creatorDraft || selectedNode?.id.startsWith('local-') || fundCanopyId?.startsWith('local-')) {
        throw new Error('Browser-local imported blips and private drafts cannot be shared as public data.');
      }
      const entity = selectedNode?.id;
      if (note.id === 'share-details-status' && /^decent-(creator|project):/.test(entity)) {
        note.textContent = 'Getting panel link…';
        const link = import('./creator-qr-rules.mjs').then(async ({ goManifest, qrTarget }) =>
          qrTarget(entity, await goManifest()).url);
        // WebKit requires the clipboard write itself to start during the click.
        if (navigator.clipboard.write && window.ClipboardItem) {
          const text = link.then(url => new Blob([url], { type: 'text/plain' }));
          await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text })]);
        } else await navigator.clipboard.writeText(await link);
        if (selectedNode?.id === entity) note.textContent = 'Panel link copied.';
        return;
      }
      const camera = cameraAnimation ? { pan: cameraAnimation.toPan, zoom: cameraAnimation.toZoom } : { pan, zoom };
      // Mandala fits its sectors to the screen. Refit automatic views on
      // the recipient's device; keep an intentional pan or zoom verbatim.
      const autoFit = whole && mapLayout==='mandala' && (selectedNode
        ? focusMode && sameCamera(camera,focusTarget(selectedNode))
        : sameCamera(camera,homeCamera));
      const url = window.CanopyShareView.create(window.location.href, {
        q: filterSearch, entity: selectedNode?.id, fund: fundCanopyId,
        track: filterTrack, status: filterStatus, focus: focusMode, lines: showAssoc,
        ...(isAgencyMode ? { lens: agencyLens } : {}),
        ...(whole ? { layout: mapLayout, layers: [...layerBar.querySelectorAll('[data-layer][aria-pressed=true]')].map(el=>el.dataset.layer).join(',') || 'none' } : {}),
        details: detailsPanel.classList.contains('open'),
        ...(!autoFit ? {x: -camera.pan.x / camera.zoom, y: -camera.pan.y / camera.zoom, z: camera.zoom} : {})
      });
      window.history.replaceState(null, '', url);
      await navigator.clipboard.writeText(url);
      note.textContent = note.id === 'share-details-status' && selectedNode?.kind === 'creator'
        ? 'Creator panel link copied.' : 'View link copied. Local imports and private drafts are not included.';
    } catch (error) {
      console.error('[Canopy share view]', error);
      note.textContent = `Could not copy view link: ${error.message} You can copy the address bar if it contains the shared view.`;
    }
  }

  function applySearch() {
    searchTimeout = null;
    if (isArtizenMode && selectedNode) closeDetails({ clearSelection: true });
    buildLayout();
    const term = filterSearch.trim().toLowerCase();
    const exactNameMatches = term ? nodes.filter(node => node.name.trim().toLowerCase() === term) : [];
    const partialNameMatches = term ? nodes.filter(node => node.name.toLowerCase().includes(term)) : [];
    const uniqueMatch = exactNameMatches.length === 1 ? exactNameMatches[0]
      : partialNameMatches.length === 1 ? partialNameMatches[0] : null;
    if (isArtizenMode && uniqueMatch) focusNode(uniqueMatch, { recordHistory: false, openDetails: true });
    else if (!selectedNode) applyHomeCamera(true);
    scheduleRender();
  }

  function filterToGreenTeaCluster() {
    const root = allProjects.find(project => project.creatorRecord?.wallet === window.CanopyPlanningOffice?.JOLLY &&
      project.creatorProjectKey === 'bb15e18e-41de-4f79-9479-9ebcc3e5e467');
    if (!root) throw new Error('The published Green Tea Party project is unavailable.');

    const associations = allAssociations.filter((edge) =>
      ['related-project','associated-project','parent-child'].includes(edge.type) && (edge.source === root.id || edge.target === root.id)
    );
    const projectIds = new Set([root.id]);
    associations.forEach((edge) => {
      const candidateId = edge.source === root.id ? edge.target : edge.source;
      const candidate = allProjects.find((project) => project.id === candidateId);
      if (candidate?.kind === 'project') projectIds.add(candidateId);
    });
    allProjects = allProjects.filter((project) => projectIds.has(project.id));
    allAssociations = associations.filter((edge) => projectIds.has(edge.source) && projectIds.has(edge.target));
  }

  function buildGlobalNeighbors() {
    allNeighborIds = {};
    allEntitiesById = {};
    paymentRoutes = new Map();
    creatorRoutes = new Map();
    allProjects.forEach((project) => {
      allNeighborIds[project.id] = new Set();
      allEntitiesById[project.id] = project;
    });
    allAssociations.forEach((edge) => {
      if (!allNeighborIds[edge.source] || !allNeighborIds[edge.target]) return;
      allNeighborIds[edge.source].add(edge.target);
      allNeighborIds[edge.target].add(edge.source);
      if (edge.type === 'creator-path' || edge.type === 'agency-path') for (const id of [edge.source,edge.target]) {
        if (!creatorRoutes.has(id)) creatorRoutes.set(id,new Set());
        for (const p of edge.paths) for (const hop of p.route) creatorRoutes.get(id).add(hop);
      }
      if (edge.type === 'ledger-payout') for (const ev of edge.evidence) {
        if (!ev.projectId) continue;
        const route = [ev.projectId,edge.source,edge.target];
        for (const id of route) {
          if (!paymentRoutes.has(id)) paymentRoutes.set(id,new Set());
          for (const hop of route) paymentRoutes.get(id).add(hop);
        }
      }
    });
  }

  // ---- Canvas setup -------------------------------------------------------------

  function setupCanvas() {
    resizeCanvas();
    window.addEventListener('resize', () => {
      if (layerBar) return resizeWholeCanvas();
      resizeCanvas();
      if (isAgencyMode && allProjects.length) {
        buildLayout();
        if (!selectedNode) applyHomeCamera(false);
      } else homeCamera = computeHomeCamera();
      scheduleRender();
    });
  }

  function resizeCanvas() {
    dpr = window.devicePixelRatio || 1;
    const wrap = canvas.parentElement;
    const w = wrap.clientWidth || window.innerWidth;
    const h = wrap.clientHeight || window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    needRender = true;
  }

  function cw() {
    return canvas.width / dpr;
  }

  function ch() {
    return canvas.height / dpr;
  }

  // ---- Layout -------------------------------------------------------------------

  function buildLayout(refreshPanel = true) {
    // Apply the mask last, after search, payment and two-hop View expansion.
    // A hidden issuer remains in connectionPositions, never in the hit graph.
    const matches = filteredProjects();
    const view = whole?.project(matches,allAssociations,hiddenLayers);
    const filtered = view?.nodes || matches;

    if (filtered.length === 0) {
      nodes = [];
      nodeMap = {};
      adjacency = {};
      relationTypes = {};
      branchEdges = [];
      relationEdges = [];
      parentById = {};
      childrenById = {};
      subtreeSize = {};
      descendantCache = {};
      trackClusters = [];
      orbitMembers.clear();
      updateLayers();
      if (selectedNode) closeDetails({ clearSelection: true });
      if (emptyEl) {
        if (isArtizenMode) {
          emptyEl.querySelector('strong').textContent = isCreatorMode && !allProjects.length ? 'A new canopy starts with you.' : 'No entities match this search or view.';
          emptyEl.querySelector('p').textContent = isCreatorMode && !allProjects.length ? 'Choose My creator to add your projects, progress and next chapter. The Artizen archive remains available in its own view.' : 'Try a different name, tag, or entity type.';
        }
        emptyEl.style.display = 'block';
      }
      needRender = true;
      updateBreadcrumbs();
      updateBackButton();
      return;
    }

    if (emptyEl) emptyEl.style.display = 'none';

    const sorted = [...filtered].sort((a, b) => {
      const ai = TRACK_ORDER.indexOf(a.track);
      const bi = TRACK_ORDER.indexOf(b.track);
      return ai !== bi ? ai - bi : a.id.localeCompare(b.id);
    });

    nodes = sorted.map((project) => {
      const progress = project.goal > 0 ? project.raised / project.goal : 0;
      const size = 6 + Math.min(progress, 1) * 7;
      return {
        ...project,
        x: 0,
        y: 0,
        size: project.kind === 'creator' ? 12 : project.kind === 'fund' ? 8.5 : size,
        degree: 0,
        depth: 0,
        trackIndex: TRACK_ORDER.indexOf(project.track),
        screenX: 0,
        screenY: 0
      };
    });

    nodeMap = {};
    orbitMembers = new Map();
    nodes.forEach((node) => {
      nodeMap[node.id] = node;
      const host = editionHosts.get(node.id);
      if (host) {
        if (!orbitMembers.has(host)) orbitMembers.set(host, []);
        orbitMembers.get(host).push(node);
      }
    });

    adjacency = {};
    childrenById = {};
    relationTypes = {};
    nodes.forEach((node) => {
      adjacency[node.id] = new Set();
      childrenById[node.id] = [];
    });

    const edgesInView = view?.edges || allAssociations.filter(edge=>Object.hasOwn(nodeMap,edge.source) && Object.hasOwn(nodeMap,edge.target));
    relationEdges = edgesInView
      .filter((edge) => !isAgencyMode || agencyLens !== 'crossovers' || edge.type === 'capability-match')
      .map((edge) => {
        adjacency[edge.source].add(edge.target);
        adjacency[edge.target].add(edge.source);
        relationTypes[relationKey(edge.source, edge.target)] = edge.type;
        return {
          source: nodeMap[edge.source],
          target: nodeMap[edge.target],
          type: edge.type,
          priority: associationPriority(edge.type),
          sourceLabel: edge.sourceLabel,
          relationshipState: edge.relationshipState,
          decentClaim: edge.decentClaim,
          tokenShortcut: edge.type === 'creator-path' && edge.paths.every(p => ['received','holding','purchase'].includes(p.kind))
        };
      });

    nodes.forEach((node) => {
      node.degree = isArtizenMode ? (allNeighborIds[node.id]?.size || 0) : adjacency[node.id].size;
      if (isArtizenMode) {
        const baseSize = node.kind === 'creator' ? 11 : node.kind === 'fund' ? 6 : 4.5;
        node.size = Math.min(baseSize + Math.sqrt(node.degree) * 0.8, node.kind === 'creator' ? 13 : 10.5);
      }
      if (isCreatorMode && node.kind === 'project') node.size = node.officeProject?.role === 'umbrella' ? 16 : node.creatorProjectKey ? 12 : 10;
      if (isCreatorMode && node.kind === 'contract') node.size = 12;
      if (node.radar) node.size = node.kind === 'organization' ? 22 : node.kind === 'mystery' ? 9 : 16;
      if (isAgencyMode) {
        node.size = node.kind === 'initiative' ? 25 : node.kind === 'repository' ? 14
          : node.status === 'now' ? 24 : node.status === 'next' ? 22 : 20;
      }
    });

    parentById = {};
    subtreeSize = {};
    descendantCache = {};
    trackClusters = [];

    const groups = TRACK_ORDER
      .map((track) => nodes.filter((node) => node.track === track))
      .filter((group) => group.length > 0);

    if (isAgencyMode || isCreatorMode && (!fundCanopyId || whole && !nodeMap[fundCanopyId])) {
      const radial = whole && mapLayout==='mandala';
      const aspect = radial ? clamp((cw()-36)/Math.max(1,ch()-36),.65,2.4) : 1;
      const signature = JSON.stringify([radial,aspect,radial && ch(),allProjects.map(n => [n.id, n.kind, editionHosts.get(n.id)]), allAssociations.map(e => [e.source, e.target, e.type])]);
      const changed = signature !== connectionSignature;
      const old = new Map(nodes.map(n => [n.id, connectionPositions.get(n.id)]).filter(([, p]) => p));
      if (changed) {
        const previous = isRadarMode && !connectionPositions.size ? window.CanopyRadar.anchors(allProjects) : connectionPositions;
        const entities = allProjects.filter(n => !editionHosts.has(n.id));
        const edges = allAssociations.filter(e => !editionHosts.has(e.source) && !editionHosts.has(e.target));
        const solve = window.CanopyConnectionLayout.solve;
        connectionPositions = radial ? whole.mandala(entities,edges,aspect,solve,ch())
          : solve(entities,edges,whole ? new Map() : previous);
        connectionSignature = signature;
      }
      nodes.forEach(node => {
        Object.assign(node, connectionPositions.get(editionHosts.get(node.id) || node.id));
        node.depth = 0;
        parentById[node.id] = null;
      });
      layoutTransition = !whole && changed && old.size && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? { from: old, startedAt: performance.now() } : null;
    } else if (fundCanopyId) {
      layoutFundCanopy();
    } else if (isArtizenMode) {
      layoutArtizenGroups(groups);
    } else {
      groups.forEach((group, index) => buildTrackHierarchy(group, index, groups.length));
      groups.forEach((group) => {
        const rootId = trackClusters.find((cluster) => cluster.track === group[0].track)?.rootId;
        if (rootId) {
          computeSubtreeSize(rootId);
          buildDescendantCache(rootId);
        }
      });

      trackClusters.forEach((cluster, index) => {
        const root = nodeMap[cluster.rootId];
        if (!root) return;
        const angle = groups.length === 1 ? -Math.PI / 2 : -Math.PI / 2 + (Math.PI * 2 * index) / groups.length;
        const hubRadius = groups.length === 1 ? 0 : TRACK_RING_RADIUS;
        const hubX = Math.cos(angle) * hubRadius;
        const hubY = Math.sin(angle) * hubRadius;
        cluster.x = hubX;
        cluster.y = hubY;
        placeBranch(root.id, hubX, hubY, angle, BRANCH_SPREAD, 0);
      });
    }

    branchEdges = isArtizenMode ? [] : Object.entries(parentById)
      .filter(([, parentId]) => Boolean(parentId))
      .map(([childId, parentId]) => ({
        parent: nodeMap[parentId],
        child: nodeMap[childId]
      }))
      .filter((edge) => edge.parent && edge.child);

    homeCamera = computeHomeCamera();

    if (selectedNode && nodeMap[selectedNode.id]) {
      selectedNode = nodeMap[selectedNode.id];
      if (focusMode && refreshPanel) showDetails(selectedNode);
    } else if (selectedNode) {
      closeDetails({ clearSelection: true });
      focusHistory = [];
    }

    updateLayers();
    updateBreadcrumbs();
    updateBackButton();
    needRender = true;
  }

  function layoutFundCanopy() {
    const selectedFund = nodeMap[fundCanopyId];
    if (!selectedFund) return;

    const directProjectIds = new Set(
      allAssociations.flatMap((edge) => {
        if (edge.source === fundCanopyId && nodeMap[edge.target]?.kind === 'project') return [edge.target];
        if (edge.target === fundCanopyId && nodeMap[edge.source]?.kind === 'project') return [edge.source];
        return [];
      })
    );
    const projects = nodes.filter((node) => node.kind === 'project');
    const primaryProjects = projects.filter((node) => directProjectIds.has(node.id));
    const otherProjects = projects.filter((node) => !directProjectIds.has(node.id));
    const orbitRadius = Math.max(210, 90 + Math.sqrt(primaryProjects.length) * 42);

    selectedFund.x = 0;
    selectedFund.y = 0;
    selectedFund.depth = 0;
    parentById[selectedFund.id] = null;

    primaryProjects.forEach((node, index) => {
      const angle = index * 2.399963229728653 + stableUnit(node.id) * 0.08;
      const radius = 105 + Math.sqrt(index) * Math.min(29, orbitRadius / 12);
      node.x = Math.cos(angle) * radius;
      node.y = Math.sin(angle) * radius;
      node.depth = 1;
      parentById[node.id] = selectedFund.id;
    });

    otherProjects.forEach((node, index) => {
      const angle = index * 2.399963229728653 + stableUnit(node.id) * 0.08;
      const radius = orbitRadius + Math.sqrt(index) * 25;
      node.x = Math.cos(angle) * radius;
      node.y = Math.sin(angle) * radius;
      node.depth = 2;
      parentById[node.id] = null;
    });

    const outerEntities = nodes.filter((node) =>
      (node.kind === 'fund' && node.id !== fundCanopyId) || ['creator','edition','contract','repository'].includes(node.kind)
    );
    outerEntities.forEach((node, index) => {
      const angle = -Math.PI / 2 + (Math.PI * 2 * index) / Math.max(outerEntities.length, 1);
      const radius = orbitRadius + Math.max(110, Math.sqrt(otherProjects.length) * 24);
      node.x = Math.cos(angle) * radius;
      node.y = Math.sin(angle) * radius;
      node.depth = 2;
      parentById[node.id] = null;
    });

    trackClusters = [{
      track: 'Fund canopy',
      rootId: selectedFund.id,
      count: nodes.length,
      index: 0,
      total: 1,
      x: 0,
      y: 0
    }];
    nodes.forEach((node) => {
      subtreeSize[node.id] = 1;
      descendantCache[node.id] = new Set();
    });
    primaryProjects.forEach((node) => {
      childrenById[selectedFund.id]?.push(node.id);
      descendantCache[selectedFund.id]?.add(node.id);
    });
  }

  function layoutArtizenGroups(groups) {
    const compactAgency = isAgencyMode && cw() < 720;
    const settings = compactAgency ? {
      Initiatives: { x: 0, y: -340, spacing: 45 },
      Projects: { x: -190, y: 0, spacing: 45 },
      Repositories: { x: 190, y: 0, spacing: 45 }
    } : isAgencyMode ? {
      Initiatives: { x: 0, y: -480, spacing: 60 },
      Projects: { x: -360, y: 0, spacing: 65 },
      Repositories: { x: 400, y: 0, spacing: 65 }
    } : isGreenTeaMode ? {
      Projects: { x: 0, y: 0, spacing: 115 }
    } : {
      Projects: { x: -300, y: 30, spacing: 10.2 },
      Funds: { x: 390, y: 30, spacing: 10.4 },
      Creators: { x: 40, y: 720, spacing: 18 }
    };
    if (!isAgencyMode) settings.Repositories = { x: -300, y: -500, spacing: 48 };
    if (isCreatorMode) {
      settings.Projects = { x: -300, y: 30, spacing: 51 };
      settings.Editions = { x: -60, y: 475, spacing: 42 };
    }

    groups.forEach((group, index) => {
      group.sort(compareNodePriority);
      const track = group[0].track;
      const center = settings[track] || { x: 0, y: 0, spacing: 10 };
      const root = group[0];
      trackClusters.push({
        track: track,
        rootId: root.id,
        count: group.length,
        index: index,
        total: groups.length,
        x: center.x,
        y: center.y
      });
      group.forEach((node, nodeIndex) => {
        const angle = nodeIndex * 2.399963229728653 + stableUnit(node.id) * 0.1;
        const radius = center.spacing * Math.sqrt(nodeIndex);
        node.x = center.x + Math.cos(angle) * radius;
        node.y = center.y + Math.sin(angle) * radius;
        node.depth = 0;
        parentById[node.id] = null;
      });
    });
  }

  function buildTrackHierarchy(group, groupIndex, groupCount) {
    const root = chooseTrackRoot(group);
    const assigned = new Set([root.id]);
    const queue = [root.id];
    parentById[root.id] = null;

    while (queue.length) {
      const currentId = queue.shift();
      const childIds = sortedTrackNeighbours(currentId)
        .filter((id) => nodeMap[id]?.track === root.track)
        .filter((id) => !assigned.has(id));

      childIds.forEach((childId) => {
        assigned.add(childId);
        parentById[childId] = currentId;
        childrenById[currentId].push(childId);
        queue.push(childId);
      });
    }

    group
      .filter((node) => !assigned.has(node.id))
      .sort(compareNodePriority)
      .forEach((node) => {
        const parentId = findFallbackParent(node, group, assigned, root.id);
        assigned.add(node.id);
        parentById[node.id] = parentId;
        childrenById[parentId].push(node.id);
      });

    sortChildren(root.id);

    trackClusters.push({
      track: root.track,
      rootId: root.id,
      count: group.length,
      index: groupIndex,
      total: groupCount,
      x: 0,
      y: 0
    });
  }

  function chooseTrackRoot(group) {
    return [...group].sort(compareNodePriority)[0];
  }

  function compareNodePriority(a, b) {
    if (isAgencyMode) {
      if (a.kind === 'initiative' || b.kind === 'initiative') return a.kind === b.kind ? 0 : a.kind === 'initiative' ? -1 : 1;
      const order = ['now', 'next', 'inventory'];
      const focusDiff = order.indexOf(a.status) - order.indexOf(b.status);
      if (focusDiff) return focusDiff;
    }
    const degreeDiff = b.degree - a.degree;
    if (degreeDiff) return degreeDiff;
    const stewardDiff = (b.stewards || 0) - (a.stewards || 0);
    if (stewardDiff) return stewardDiff;
    const fundedDiff = (b.raised || 0) - (a.raised || 0);
    if (fundedDiff) return fundedDiff;
    return a.id.localeCompare(b.id);
  }

  function sortedTrackNeighbours(nodeId) {
    const source = nodeMap[nodeId];
    if (!source) return [];
    return [...(adjacency[nodeId] || [])].sort((aId, bId) => {
      const a = nodeMap[aId];
      const b = nodeMap[bId];
      const aTrackBonus = a?.track === source.track ? 1 : 0;
      const bTrackBonus = b?.track === source.track ? 1 : 0;
      if (bTrackBonus !== aTrackBonus) return bTrackBonus - aTrackBonus;
      const pa = associationPriority(relationTypes[relationKey(nodeId, aId)]);
      const pb = associationPriority(relationTypes[relationKey(nodeId, bId)]);
      if (pb !== pa) return pb - pa;
      const degreeDiff = (nodeMap[bId]?.degree || 0) - (nodeMap[aId]?.degree || 0);
      if (degreeDiff) return degreeDiff;
      return aId.localeCompare(bId);
    });
  }

  function findFallbackParent(node, group, assigned, rootId) {
    const sameTrackAssigned = group.filter((candidate) => assigned.has(candidate.id));
    const associated = sortedTrackNeighbours(node.id).find((candidateId) => assigned.has(candidateId));
    if (associated) return associated;
    const byIndex = [...sameTrackAssigned].sort((a, b) => {
      const ai = Math.abs(a.id.localeCompare(node.id));
      const bi = Math.abs(b.id.localeCompare(node.id));
      return ai - bi || compareNodePriority(a, b);
    })[0];
    return byIndex ? byIndex.id : rootId;
  }

  function sortChildren(nodeId) {
    const children = childrenById[nodeId] || [];
    children.sort((aId, bId) => {
      const ap = associationPriority(relationTypes[relationKey(nodeId, aId)] || 'same-track');
      const bp = associationPriority(relationTypes[relationKey(nodeId, bId)] || 'same-track');
      if (bp !== ap) return bp - ap;
      return compareNodePriority(nodeMap[aId], nodeMap[bId]);
    });
    children.forEach(sortChildren);
  }

  function computeSubtreeSize(nodeId) {
    const children = childrenById[nodeId] || [];
    const total = 1 + children.reduce((sum, childId) => sum + computeSubtreeSize(childId), 0);
    subtreeSize[nodeId] = total;
    return total;
  }

  function buildDescendantCache(nodeId) {
    const children = childrenById[nodeId] || [];
    const ids = [];
    children.forEach((childId) => {
      ids.push(childId);
      buildDescendantCache(childId);
      ids.push(...(descendantCache[childId] || []));
    });
    descendantCache[nodeId] = ids;
  }

  function placeBranch(nodeId, x, y, angle, spread, depth) {
    const node = nodeMap[nodeId];
    if (!node) return;

    node.x = x;
    node.y = y;
    node.depth = depth;

    const children = childrenById[nodeId] || [];
    if (!children.length) return;

    const offsets = angleOffsets(children.length, depth === 0 ? spread * 0.54 : spread * 0.7);
    const baseLength = BASE_BRANCH_LENGTH * Math.pow(BRANCH_DECAY, depth);

    children.forEach((childId, index) => {
      const child = nodeMap[childId];
      if (!child) return;
      const bias = (stableUnit(childId) - 0.5) * 0.2;
      const childAngle = angle + offsets[index] + bias;
      const weightBoost = 1 + Math.min((subtreeSize[childId] || 1) * 0.035, 0.34);
      const length = baseLength * weightBoost;
      const childX = x + Math.cos(childAngle) * length;
      const childY = y + Math.sin(childAngle) * length;
      placeBranch(childId, childX, childY, childAngle, Math.max(0.34, spread * 0.7), depth + 1);
    });
  }

  function angleOffsets(count, spread) {
    if (count === 1) return [0];
    const offsets = [];
    const step = spread / Math.max(1, count - 1);
    for (let i = 0; i < count; i += 1) {
      offsets.push(-spread / 2 + step * i);
    }
    return offsets;
  }

  function filteredProjects() {
    const search = filterSearch.trim().toLowerCase();
    const radarTrack = isRadarMode && TRACK_ORDER.includes(filterTrack);
    const lensIds = isAgencyMode ? window.GTPAgencyDataAdapter.lensIds(allProjects, allAssociations, agencyLens) : null;
    const fundCanopyIds = fundCanopyId ? fundCanopyEntityIds(fundCanopyId) : null;
    let creatorContext = null;
    if (filterTrack === 'creator') {
      creatorContext = new Set();
      const creators = allProjects.filter((project) => project.kind === 'creator');
      creators.forEach((creator) => {
        creatorContext.add(creator.id);
        const directIds = allAssociations
          .filter((edge) => edge.source === creator.id || edge.target === creator.id)
          .map((edge) => edge.source === creator.id ? edge.target : edge.source);
        directIds.forEach((id) => {
          creatorContext.add(id);
          allAssociations.forEach((edge) => {
            if (edge.source === id) creatorContext.add(edge.target);
            else if (edge.target === id) creatorContext.add(edge.source);
          });
        });
      });
    }
    const contractContext = new Set();
    if (isCreatorMode && filterTrack === 'contract') {
      for (const edge of allAssociations) if (['contract-link','repo-contract','ledger-payout','ledger-permission'].includes(edge.type)) {
        contractContext.add(edge.source);
        contractContext.add(edge.target);
      }
    }

    const matchingProjects = allProjects.filter((project) => {
      if (lensIds && !lensIds.has(project.id)) return false;
      if (fundCanopyIds && !fundCanopyIds.has(project.id)) return false;
      const okTrack = filterTrack === 'all'
        || (radarTrack && project.track === filterTrack)
        || project.kind === filterTrack
        || (filterTrack === 'creator' && creatorContext.has(project.id))
        || contractContext.has(project.id);
      const okStatus = filterStatus === 'all' || project.status === filterStatus;
      const haystack = [project.name, project.description, project.creator]
        .concat(project.tags || [], project.facets || [])
        .join(' ')
        .toLowerCase();
      return okTrack && okStatus && (!search || haystack.includes(search));
    });

    if (!isArtizenMode || !search || isAgencyMode || radarTrack) return matchingProjects;
    const matchingIds = new Set(matchingProjects.map((project) => project.id));
    const visibleIds = new Set(matchingIds);
    for (const id of matchingIds) for (const hop of paymentRoutes.get(id) || []) visibleIds.add(hop);
    for (const id of matchingIds) for (const hop of creatorRoutes.get(id) || []) visibleIds.add(hop);
    allAssociations.forEach((edge) => {
      if (matchingIds.has(edge.source)) visibleIds.add(edge.target);
      if (matchingIds.has(edge.target)) visibleIds.add(edge.source);
    });
    return allProjects.filter((project) =>
      visibleIds.has(project.id) && (!fundCanopyIds || fundCanopyIds.has(project.id))
    );
  }

  function fundCanopyEntityIds(fundId) {
    const directProjectIds = new Set(
      allAssociations.flatMap((edge) => {
        if (edge.source === fundId && allEntitiesById[edge.target]?.kind === 'project') return [edge.target];
        if (edge.target === fundId && allEntitiesById[edge.source]?.kind === 'project') return [edge.source];
        return [];
      })
    );
    const ids = new Set([fundId, ...directProjectIds]);
    directProjectIds.forEach((projectId) => {
      allAssociations.forEach((edge) => {
        if (edge.source !== projectId && edge.target !== projectId) return;
        const relatedId = edge.source === projectId ? edge.target : edge.source;
        if (allEntitiesById[relatedId]) ids.add(relatedId);
      });
    });
    for (const edge of allAssociations) {
      if (edge.type === 'purchased-edition' && ids.has(edge.target)) ids.add(edge.source);
    }
    return ids;
  }

  // ---- Render loop --------------------------------------------------------------

  function scheduleRender() {
    needRender = true;
    if (ambientTimer) { window.clearTimeout(ambientTimer); ambientTimer = null; }
    if (!document.hidden && !rafId) rafId = requestAnimationFrame(onAnimFrame);
  }

  let ambientTimer = null;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      if (ambientTimer) { window.clearTimeout(ambientTimer); ambientTimer = null; }
    } else scheduleRender();
  });

  function showRepositoryActivity() {
    return !whole || !hiddenLayers.has('repository') && zoom>=FAR_LOD_ZOOM;
  }

  function onAnimFrame(now) {
    rafId = null;
    if (document.hidden) return;
    const animating = stepCameraAnimation(now);
    const arranging = stepConnectionLayout(now);
    const replaying = activityReplay && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      && now - activityReplay.startedAt < activityReplay.duration + 1800;
    const heating = showRepositoryActivity() && window.CanopyRepositoryActivityUI?.animate() &&
      nodes.some(node => !['unknown', 'quiet'].includes(window.CanopyRepositoryActivityUI.nodeHeat(node)));
    const communityPulsing = showRepositoryActivity() && window.CanopyRepositoryActivityUI?.pulses().length > 0 ||
      window.CanopyLedgerThreads?.pulses(now).length > 0 && isCreatorMode && showAssoc && zoom >= NEAR_LOD_ZOOM;
    if (activityReplay && !replaying) activityReplay = null;
    const intro = introductionTick();
    if (needRender || animating || arranging || replaying || heating || communityPulsing || purchaseWave || intro.render) {
      needRender = false;
      render(now);
    }
    if (animating || arranging || needRender || replaying || intro.fast) {
      if (!rafId) rafId = requestAnimationFrame(onAnimFrame);
    } else if ((heating || communityPulsing || purchaseWave || intro.wait) && !rafId && !ambientTimer) {
      // Ambient heat and traveling lights do not need a full canvas redraw at display refresh rate; introduction lines twinkle at ~30 fps.
      const ambient = heating || communityPulsing || purchaseWave ? 1000 / 12 : Infinity;
      ambientTimer = window.setTimeout(() => {
        ambientTimer = null;
        if (!document.hidden && !rafId) rafId = requestAnimationFrame(onAnimFrame);
      }, Math.min(ambient, intro.wait || Infinity));
    }
  }

  function stepConnectionLayout(now) {
    if (!layoutTransition) return false;
    const t = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1
      : Math.min(1, Math.max(0, (now - layoutTransition.startedAt) / 1200));
    nodes.forEach(node => {
      const id = editionHosts.get(node.id) || node.id;
      const target = connectionPositions.get(id), from = layoutTransition.from.get(id) || target;
      Object.assign(node, window.CanopyConnectionLayout.interpolate(from, target, t));
    });
    if (t === 1) layoutTransition = null;
    return true;
  }

  function render(now = performance.now()) {
    const W = cw();
    const H = ch();
    const lod = currentLod();
    const world = worldBounds(VIEW_MARGIN / zoom);
    const focusContext = focusContextIds();

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, W, H);
    drawStarField(W, H);

    screenMap = null;
    if (!nodes.length) { syncSaleOrbits?.([]); syncContractMarks?.([]); return; }

    if (whole) screenMap = planWholeScreen(lod,focusContext);
    else positionSaleOrbits(lod, focusContext);
    ctx.save();
    ctx.translate(W / 2 + pan.x, H / 2 + pan.y);
    ctx.scale(zoom, zoom);

    drawTrackHubs(lod, focusContext, world);
    drawBranchEdges(lod, focusContext, world);
    if (showAssoc && (isAgencyMode || isCreatorMode || lod !== 'far')) drawAssociationEdges(focusContext, world);
    drawIntroductionLines(world, now);
    if (showRepositoryActivity()) {
      drawRepositoryHeat(focusContext, world);
      drawCommunityPulses(focusContext, world);
    }
    if (isCreatorMode && showAssoc && lod === 'near') drawLedgerPulses(focusContext, world);
    drawNodes(lod, focusContext, world);
    drawActivityReplay();
    if (purchaseWave) drawPurchaseWave(purchaseWave);

    ctx.restore();
  }

  function startPurchaseWave({ tokenId, creator, projectKey, origins }) {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    if (motion.matches || document.hidden) return;
    purchaseWave?.stop();
    const sprite = document.createElement('video');
    sprite.muted = sprite.playsInline = true;
    sprite.src = 'assets/blue-sprite.mp4';
    sprite.playbackRate = 2;
    sprite.className = 'purchase-sprite';
    sprite.setAttribute('aria-hidden', 'true');
    // One decoder supplies both the chart and a glimmer above a modal backdrop.
    const dialog = document.activeElement?.closest('dialog[open]') || document.querySelector('dialog[open]');
    dialog?.append(sprite);
    const wallet = creator?.toLowerCase();
    const ids = origins || [nodes.find(n => n.kind === 'edition' && n.id.endsWith(`:${tokenId}`))?.id,
      `decent-project:${wallet}:${projectKey}`, `decent-creator:${wallet}`];
    const stop = () => {
      clearTimeout(timeout);
      motion.removeEventListener('change', stop);
      document.removeEventListener('visibilitychange', stop);
      sprite.pause();
      sprite.remove();
      purchaseWave = null;
      scheduleRender();
    };
    const timeout = setTimeout(stop, 5200);
    motion.addEventListener('change', stop);
    document.addEventListener('visibilitychange', stop);
    purchaseWave = { ids, sprite, started: performance.now(), stop };
    sprite.play().catch(error => {
      if (error.name !== 'AbortError') console.warn('[Canopy purchase animation]', error);
    });
    scheduleRender();
  }

  function drawPurchaseWave({ ids, sprite, started }) {
    const elapsed = performance.now() - started;
    const bounds = worldBounds(0);
    const visible = n => n && !screenMap?.blocked.has(n.id) && pointInBounds(n.x,n.y,bounds,0);
    const origin = ids.map(id => nodeMap[id]).find(visible) || screenToWorld(cw()/2, ch()/2);
    const reach = Math.hypot(cw(),ch()) / zoom;
    const arrival = n => 3300 * Math.hypot(n.x-origin.x, n.y-origin.y) / reach;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = '#8fffff';
    ctx.strokeStyle = '#58efff';
    ctx.lineWidth = 1.3 / zoom;
    if (showAssoc) for (const {source,target,priority} of relationEdges) {
      if (!visible(source) || !visible(target)) continue;
      const a = arrival(source), b = arrival(target);
      const t = (elapsed - Math.min(a,b)) / Math.max(420, Math.abs(a-b));
      if (t < 0 || t > 1) continue;
      const point = window.CanopyRepositoryActivity.curvePoint(source, target, priority, a < b ? t : 1-t);
      ctx.beginPath();
      ctx.arc(point.x,point.y,1.6/zoom,0,Math.PI*2);
      ctx.fill();
    }
    for (const n of nodes) {
      if (!visible(n)) continue;
      const t = (elapsed - arrival(n)) / 1800;
      if (t < 0 || t > 1) continue;
      const major = n === origin || n.kind === 'creator';
      ctx.globalAlpha = Math.sin(t*Math.PI) * (major ? .95 : .55);
      const width = (n === origin ? 250 : major ? 145 : 46) / zoom;
      if (sprite.readyState >= 2) ctx.drawImage(sprite,n.x-width/2,n.y-width*9/32,width,width*9/16);
      ctx.beginPath();
      ctx.arc(n.x,n.y,(major ? 14+21*t : 3)/zoom,0,Math.PI*2);
      if (major) ctx.stroke();
      else ctx.fill();
    }
    ctx.restore();
  }

  function currentLod() {
    if (zoom < FAR_LOD_ZOOM) return 'far';
    if (zoom < NEAR_LOD_ZOOM) return 'mid';
    return 'near';
  }

  function drawRepositoryHeat(focusContext, world) {
    const ui = window.CanopyRepositoryActivityUI;
    if (!ui?.enabled()) return;
    const model = window.CanopyRepositoryActivity;
    const pulse = ui.animate() ? 1 + Math.sin(performance.now() / 900) * 0.12 : 1;
    const active = state => !['unknown', 'quiet'].includes(state);
    ctx.save();
    ctx.setLineDash([]);
    nodes.forEach(node => {
      if (screenMap?.blocked.has(node.id) || !model.repositoriesForNode(node).length || !pointInBounds(node.x, node.y, world, 30 / zoom)) return;
      if (focusMode && focusContext && !focusContext.has(node.id)) return;
      const state = ui.nodeHeat(node);
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.size + (active(state) ? 7 * pulse : 5) / zoom, 0, Math.PI * 2);
      ctx.strokeStyle = hexAlpha(model.LEVELS[state].color, 0.8);
      ctx.lineWidth = (active(state) ? 2.5 : 1) / zoom;
      ctx.stroke();
    });
    if (showAssoc) relationEdges.forEach(({ source, target }) => {
      if (!edgeVisible(source, target, world) || (focusMode && focusContext &&
          (!focusContext.has(source.id) || !focusContext.has(target.id)))) return;
      const { source: a, target: b, activeTogether } = ui.edgeHeat(source, target);
      if (!activeTogether) return;
      // Two stationary accents indicate endpoint activity, not a transfer along the relationship.
      [a, b].forEach((state, index) => {
        const t = index ? 0.55 : 0.45;
        ctx.beginPath();
        ctx.arc(lerp(source.x, target.x, t), lerp(source.y, target.y, t), 2.5 * pulse / zoom, 0, Math.PI * 2);
        ctx.fillStyle = model.LEVELS[state].color;
        ctx.fill();
      });
    });
    ctx.restore();
  }

  function drawCommunityPulses(focusContext, world) {
    const ui = window.CanopyRepositoryActivityUI;
    if (!showAssoc || (isArtizenMode && !isAgencyMode && !selectedNode && zoom < 0.55)) return;
    if (!isAgencyMode && currentLod() === 'far') return;
    const pulses = ui?.pulses() || [];
    if (!pulses.length) return;
    const visible = relationEdges.filter(({ source, target }) => edgeVisible(source, target, world) &&
      (!focusMode || !focusContext || focusContext.has(source.id) || focusContext.has(target.id)));
    const model = window.CanopyRepositoryActivity;
    const routes = model.referenceRoutes(pulses.map(pulse => pulse.event), visible);
    ctx.save();
    routes.forEach(({ event, edge, reverse }) => {
      const pulse = pulses.find(item => item.event.id === event.id);
      if (pulse.progress < 0 || pulse.progress > 1) return;
      const t = reverse ? 1 - pulse.progress : pulse.progress;
      const point = model.curvePoint(edge.source, edge.target, edge.priority, t);
      const color = pulse.replay ? '#c4b5fd' : '#fef08a';
      const radius = (3 + Math.sin(Math.PI * pulse.progress) * 1.5) / zoom;
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius * 3, 0, Math.PI * 2);
      ctx.fillStyle = hexAlpha(color, 0.15);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    });
    ctx.restore();
  }

  function drawActivityReplay() {
    if (!activityReplay) return;
    const elapsed = performance.now() - activityReplay.startedAt;
    ctx.save();
    activityReplay.events.forEach((event, index) => {
      const progress = (elapsed - index * activityReplay.interval) / 1800;
      if (progress < 0 || progress > 1) return;
      const target = nodeMap[event.target];
      if (!target || screenMap?.blocked.has(target.id)) return;
      const color = event.type === 'purchase' ? '#fbbf24' : '#6ee7b7';
      const strength = event.type === 'purchase'
        ? 1.5 + Math.min(3, Math.log10(1 + event.amount)) : 0.8;
      ctx.beginPath();
      ctx.arc(target.x, target.y, target.size + (8 + progress * 25) * strength / zoom, 0, Math.PI * 2);
      ctx.strokeStyle = hexAlpha(color, (1 - progress) * 0.85);
      ctx.lineWidth = strength * 2 / zoom;
      ctx.stroke();
      const source = event.actor && nodeMap[event.actor];
      if (source && (!whole || showAssoc && !screenMap.blocked.has(source.id))) {
        ctx.setLineDash([4 / zoom, 4 / zoom]);
        ctx.beginPath();
        ctx.moveTo(source.x, source.y);
        ctx.lineTo(target.x, target.y);
        ctx.strokeStyle = hexAlpha(color, (1 - progress) * 0.3);
        ctx.lineWidth = 1 / zoom;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(lerp(source.x, target.x, progress), lerp(source.y, target.y, progress), 4 / zoom, 0, Math.PI * 2);
        ctx.fillStyle = hexAlpha(color, 1 - progress);
        ctx.fill();
      }

    });
    ctx.restore();
  }

  function drawLedgerPulses(focusContext, world) {
    ctx.save();
    for (const {ev,t,replay} of window.CanopyLedgerThreads?.pulses() || []) {
      const contract = window.CanopyWeave.cid(ev.address), recipient = `decent-creator:${ev.wallet}`;
      if (whole && (!nodeMap[recipient] || !nodeMap[contract] || ev.projectId && !nodeMap[ev.projectId])) continue;
      if (focusContext && ![ev.projectId,contract,recipient].some(id=>focusContext.has(id))) continue;
      const routed = ev.projectId && nodeMap[ev.projectId], first = routed && t < .5;
      const a = nodeMap[first ? ev.projectId : contract], b = nodeMap[first ? contract : recipient];
      if (!a || !b || !edgeVisible(a,b,world)) continue;
      const u = routed ? first ? t*2 : (t-.5)*2 : t;
      const pt = window.CanopyRepositoryActivity.curvePoint(a,b,associationPriority(first ? 'contract-link' : ev.type),u);
      const color = replay ? '#c4b5fd' : ev.type === 'ledger-payout' ? '#69ffcd' : '#ff9edb';
      ctx.beginPath(); ctx.arc(pt.x,pt.y,11/zoom,0,Math.PI*2); ctx.fillStyle=hexAlpha(color,.25); ctx.fill();
      ctx.beginPath(); ctx.arc(pt.x,pt.y,4.5/zoom,0,Math.PI*2); ctx.fillStyle=color; ctx.fill();
    }
    ctx.restore();
  }

  // ---- Star field ---------------------------------------------------------------

  const STARS = (function () {
    const stars = [];
    let seed = 0x9e3779b9;
    function rand() {
      seed = (seed * 1664525 + 1013904223) & 0xffffffff;
      return (seed >>> 0) / 0x100000000;
    }
    for (let i = 0; i < 180; i += 1) {
      stars.push({ x: rand(), y: rand(), r: rand() * 1.2 + 0.3, a: rand() * 0.35 + 0.15 });
    }
    return stars;
  }());

  function drawStarField(W, H) {
    ctx.save();
    STARS.forEach((star) => {
      ctx.beginPath();
      ctx.arc(star.x * W, star.y * H, star.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(226,232,240,${star.a})`;
      ctx.fill();
    });
    ctx.restore();
  }

  // ---- Edges --------------------------------------------------------------------

  function drawTrackHubs(lod, focusContext, world) {
    ctx.save();
    trackClusters.forEach((cluster) => {
      if (isAgencyMode) {
        if (cluster.track === 'Initiatives') return;
        ctx.fillStyle = hexAlpha(TRACK_COLORS[cluster.track], 0.8);
        ctx.font = `${12 / zoom}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        const group = nodes.filter(node => node.track === cluster.track);
        const top = Math.min(...group.map(node => node.y));
        ctx.fillText(`${cluster.track} (${cluster.count})`, cluster.x, top - 35 / zoom);
        return;
      }
      if (!pointInBounds(cluster.x, cluster.y, world, 90 / zoom)) return;
      const root = nodeMap[cluster.rootId];
      // A singleton track hub sits exactly on its creator blip. Its extra
      // "Creators / 1 entities" label obscures the creator and the sale orbit.
      if (cluster.count === 1 && root?.kind === 'creator' && root.creatorCid && !root.creatorDraft) return;
      const selectedTrack = selectedNode?.track;
      const isDimmed = focusContext && selectedTrack && cluster.track !== selectedTrack;
      const alpha = isDimmed ? 0.16 : lod === 'far' ? 0.6 : 0.3;
      const color = TRACK_COLORS[cluster.track] || '#94a3b8';
      const radius = lod === 'far' ? 24 : 16;

      ctx.beginPath();
      ctx.arc(cluster.x, cluster.y, radius / zoom, 0, Math.PI * 2);
      ctx.fillStyle = hexAlpha(color, alpha * 0.35);
      ctx.fill();
      ctx.strokeStyle = hexAlpha(color, alpha);
      ctx.lineWidth = (lod === 'far' ? 2.5 : 1.4) / zoom;
      ctx.stroke();

      if (lod === 'far') {
        ctx.fillStyle = hexAlpha('#e5e7eb', isDimmed ? 0.4 : 0.82);
        ctx.font = `${Math.max(9, 12 / zoom)}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(cluster.track, cluster.x, cluster.y - 11 / zoom);
        ctx.fillStyle = hexAlpha('#cbd5e1', isDimmed ? 0.3 : 0.65);
        ctx.font = `${Math.max(8, 10 / zoom)}px Inter, system-ui, sans-serif`;
        ctx.textBaseline = 'top';
        ctx.fillText(`${cluster.count} ${isArtizenMode ? 'entities' : 'projects'}`, cluster.x, cluster.y + 9 / zoom);
      } else if (root && root.depth === 0 && !isCreatorMode) {
        ctx.fillStyle = hexAlpha(color, isDimmed ? 0.25 : 0.45);
        ctx.font = `${Math.max(8, 10 / zoom)}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(cluster.track, cluster.x, cluster.y - 16 / zoom);
      }
    });
    ctx.restore();
  }

  function drawBranchEdges(lod, focusContext, world) {
    ctx.save();
    branchEdges.forEach(({ parent, child }) => {
      if (!edgeVisible(parent, child, world)) return;
      const isContext = !focusContext || focusContext.has(parent.id) || focusContext.has(child.id);
      if (!isContext && focusMode) return;

      const color = TRACK_COLORS[parent.track] || '#94a3b8';
      const alpha = focusContext && !isContext ? 0.06 : lod === 'far' ? 0.42 : 0.28;
      const bend = 0.18 + (stableUnit(`${parent.id}:${child.id}`) * 0.18);
      const mx = (parent.x + child.x) / 2;
      const my = (parent.y + child.y) / 2;
      const dx = child.x - parent.x;
      const dy = child.y - parent.y;

      ctx.beginPath();
      ctx.moveTo(parent.x, parent.y);
      ctx.quadraticCurveTo(mx - dy * bend, my + dx * bend, child.x, child.y);
      ctx.strokeStyle = hexAlpha(color, alpha);
      ctx.lineWidth = (lod === 'far' ? 2.2 : 1.8) / zoom;
      ctx.stroke();
    });
    ctx.restore();
  }

  function drawAssociationEdges(focusContext, world) {
    if (isArtizenMode && !isAgencyMode && !isCreatorMode && !selectedNode && zoom < 0.55) return;
    ctx.save();
    relationEdges.forEach(({ source, target, type, priority, sourceLabel, decentClaim, relationshipState, tokenShortcut }) => {
      if (tokenShortcut || type === 'edition-of' && editionHosts.has(source.id) && nodeMap[editionHosts.get(source.id)]) return;
      if (!edgeVisible(source, target, world)) return;
      const touchesSelection = selectedNode && (source.id === selectedNode.id || target.id === selectedNode.id);
      const overview = isCreatorMode && zoom < FAR_LOD_ZOOM;
      if (whole && overview && !touchesSelection && !['creator-associated','fund-steward','issued-by'].includes(type)) return;
      if (whole && hiddenLayers.has('edition') && type==='supports-project') return;
      if (overview && !touchesSelection && type !== 'radar' &&
          !['repository-link','repository-reference','contract-link','repo-contract','creator-associated','purchased-edition','held-edition','received-edition','agency-mint-share','supports-project','edition-of','issued-by','creator-path','agency-path','office-context','office-project'].includes(type) && !type.startsWith('ledger-')) return;
      const inFocusContext = !focusContext || focusContext.has(source.id) || focusContext.has(target.id);
      if (focusMode && !touchesSelection && !inFocusContext) return;

      const sameTrack = source.track === target.track;
      const isCurated = Boolean(sourceLabel && /curated|participant-reported|participant-declared|self-declared/i.test(sourceLabel));
      const color = isCurated ? '#fbbf24' : sameTrack ? (TRACK_COLORS[source.track] || '#94a3b8') : '#94a3b8';
      const alpha = touchesSelection ? (whole ? .68 : .5) : focusMode ? 0.07 : whole && overview ? .48 : 0.13;
      const control = window.CanopyRepositoryActivity.curve(source, target, priority);

      ctx.beginPath();
      ctx.moveTo(source.x, source.y);
      ctx.quadraticCurveTo(control.x, control.y, target.x, target.y);
      if (isCreatorMode && ['agency-path','office-context','office-project'].includes(type)) {
        ctx.strokeStyle = hexAlpha('#f1bd65', touchesSelection ? .94 : type==='office-context' ? .5 : .16);
        ctx.lineWidth = (touchesSelection ? 1.8 : 1)/zoom;
        ctx.setLineDash([2/zoom,5/zoom]); ctx.stroke(); return;
      }
      if (isCreatorMode && ['creator-path','held-edition','received-edition','agency-mint-share','supports-project','edition-of','issued-by'].includes(type)) {
        ctx.strokeStyle = hexAlpha('#d9c69e', touchesSelection ? .95 : overview ? .27 : .5);
        ctx.lineWidth = (touchesSelection ? 2 : 1.25)/zoom;
        ctx.setLineDash([2/zoom,4/zoom]); ctx.stroke(); return;
      }
      if (isCreatorMode && ['repository-link','repository-reference','contract-link','repo-contract','ledger-payout','ledger-permission'].includes(type)) {
        const hues = {'repository-link':'#70b9ff','repository-reference':'#ffd984','contract-link':'#c4b5fd','repo-contract':'#7dd3dc','ledger-payout':'#69ffcd','ledger-permission':'#ff9edb'};
        const evidence = type.startsWith('ledger-');
        const quiet = overview && type === 'repository-link' && target.degree === 1;
        const catalogOverview=overview && (type==='repo-contract' || type==='contract-link');
        ctx.strokeStyle=hexAlpha(hues[type],touchesSelection ? .97 : catalogOverview ? .12 : focusMode ? .21 : evidence ? .8 : quiet ? .28 : .45);
        ctx.lineWidth=(touchesSelection || evidence ? 2 : 1.2)/zoom;
        ctx.setLineDash(evidence ? [] : [4/zoom,4/zoom]); ctx.stroke(); return;
      }
      if (isAgencyMode) {
        const style = window.GTPAgencyDataAdapter.STATES[relationshipState];
        ctx.strokeStyle = hexAlpha(style.color, touchesSelection ? 0.95 : type === 'under-umbrella' ? 0.16 : 0.5);
        ctx.lineWidth = (touchesSelection ? 2 : 1) / zoom;
        ctx.setLineDash(style.dashed ? [4 / zoom, 5 / zoom] : []);
        ctx.stroke();
        return;
      }
      if (type === 'purchased-edition') {
        ctx.strokeStyle = hexAlpha('#73ebde', touchesSelection ? .98 : .72);
        ctx.lineWidth = (touchesSelection ? 2.8 : 1.8) / zoom; ctx.setLineDash([]); ctx.stroke();
        return;
      }
      if (decentClaim) {
        const claimColor = { claimed: '#fbbf24', mutual: '#7dd3fc', ledger: '#34d399' }[decentClaim];
        ctx.strokeStyle = hexAlpha(claimColor, touchesSelection ? 0.9 : focusMode ? 0.12 : decentClaim === 'claimed' ? 0.35 : 0.55);
        ctx.lineWidth = (decentClaim === 'ledger' ? 2 : decentClaim === 'mutual' ? 1.4 : 1) / zoom;
        ctx.setLineDash(decentClaim === 'claimed' ? [4 / zoom, 5 / zoom] : []);
        ctx.shadowColor = decentClaim === 'ledger' ? claimColor : 'transparent';
        ctx.shadowBlur = decentClaim === 'ledger' ? 10 : 0;
        ctx.stroke();
        ctx.shadowBlur = 0;
        return;
      }
      ctx.strokeStyle = hexAlpha(color, alpha);
      ctx.lineWidth = (touchesSelection ? 1.2 : whole && overview ? 1.1 : 0.75) / zoom;
      ctx.setLineDash(type === 'research-link' || isCurated ? [4 / zoom, 5 / zoom] : []);
      ctx.stroke();
    });
    ctx.setLineDash([]);
    ctx.restore();
  }

  // ---- Nodes --------------------------------------------------------------------

  function nodeRadius(node,lod,emphasis=false) {
    const r = node.size * (lod==='far' ? .9 : 1);
    if (!whole) return emphasis ? r*1.28 : r;
    const floor = node.kind==='creator' ? 11 : node.kind==='repository' ? 2.7 : node.kind==='edition' ? 3.5 : 4.8;
    return Math.max(r, floor/zoom)*(emphasis ? 1.18 : 1);
  }

  function mapArea() {
    const area = {width:cw(),height:ch()};
    if (whole && detailsPanel.classList.contains('open')) {
      if (detailsPanel.offsetWidth>=cw()) area.height-=detailsPanel.offsetHeight;
      else area.width-=detailsPanel.offsetWidth;
    }
    return area;
  }

  function planWholeScreen(lod,focusContext) {
    const {width,height}=mapArea(), occupied=[], names=new Map(), blocked=new Set(), places=[];
    const coarse=matchMedia('(pointer: coarse)').matches;
    // Screen-space artwork is independent of zoom. Reserve avatars first,
    // then names and buttons, before deciding which small blips will fit.
    const creators=[];
    for (const node of nodes) {
      if (node.kind!=='creator') continue;
      const {x,y}=worldToScreen(node.x,node.y);
      if (x<0 || y<0 || x>width || y>height) continue;
      const radius=Math.ceil(nodeRadius(node,lod,true)*zoom);
      occupied.push(whole.box(x,y,2*radius,2*radius));
      if (!focusContext || focusContext.has(node.id)) creators.push({node,x,y,radius});
    }
    ctx.font='600 12px system-ui';
    for (const c of creators) {
      const w=Math.min(width-12,Math.max(84,width*.21),ctx.measureText(c.node.name).width+10);
      const point=whole.place(c,w,17,width,height,occupied,true);
      if (point) names.set(c.node.id,{...point,w});
    }
    if (!hiddenLayers.has('edition') && (filterStatus==='all' || filterStatus==='active')) {
      for (const c of creators) {
        const node=c.node;
        if (!node.creatorCid || node.creatorDraft || !node.creatorRecord) continue;
        const badge=whole.place(c,60,coarse ? 32 : 27,width,height,occupied,false);
        if (badge) places.push({...c,badge,width,height,editions:orbitMembers.get(node.id),hovered:node.id===hoveredNode?.id});
      }
    }
    const saleCoins = syncSaleOrbits?.(places) || new Map();
    for (const [host,editions] of orbitMembers) {
      const anchor=nodeMap[host] || connectionPositions.get(host);
      if (!anchor) continue;
      const origin=worldToScreen(anchor.x,anchor.y);
      const r=Math.max(21,editions.length*2.6,zoom*16+10);
      editions.forEach((coin,i)=>{
        // A historical observation need not have a live offer. Give it
        // a selectable point, never an invented sale or a hidden issuer.
        const side=i%2 ? -1 : 1;
        const angle=((Math.floor(i/2)+.5)/Math.ceil(editions.length/2)-.5)*1.65;
        const point=saleCoins.get(coin.id) || {x:origin.x+side*Math.cos(angle)*r,y:origin.y+Math.sin(angle)*r};
        Object.assign(coin,screenToWorld(point.x,point.y));
      });
    }
    const reserved=occupied.slice();
    for (const node of nodes) {
      if (node.kind==='creator') continue;
      const {x,y}=worldToScreen(node.x,node.y);
      const d=nodeRadius(node,lod)*zoom*2+2;
      const b=whole.box(x,y,d,d);
      if (node.kind!=='edition' && node.id!==selectedNode?.id && reserved.some(o=>whole.intersects(b,o))) blocked.add(node.id);
      else occupied.push(b);
    }
    const associated = new Set();
    if (selectedNode?.kind==='creator') {
      for (const edge of relationEdges) if (edge.type==='creator-associated' && edge.source===selectedNode) associated.add(edge.target.id);
    }
    return {occupied,names,blocked,saleCoins,width,height,associated};
  }

  function positionSaleOrbits(lod, focusContext) {
    if (!syncSaleOrbits) return;
    const places = [];
    for (const node of nodes) {
      if (node.kind !== 'creator' || !node.creatorRecord) continue;
      const editions = orbitMembers.get(node.id);
      if (editions) for (const coin of editions) { coin.x = node.x; coin.y = node.y; }
      if (focusMode && focusContext && !focusContext.has(node.id) && !editions?.some(n => focusContext.has(n.id))) continue;
      const {x,y} = worldToScreen(node.x,node.y);
      const margin = editions?.length ? 160 : 0;
      if (x < -margin || x > cw()+margin || y < -margin || y > ch()+margin) continue;
      const hovered = node.id === hoveredNode?.id;
      const radius = node.size * zoom * (hovered || selectedNode?.id === node.id ? 1.28 : 1) * (lod === 'far' ? .9 : 1);
      places.push({node,x,y,radius,hovered,editions});
    }
    for (const [id, point] of syncSaleOrbits(places) || []) Object.assign(nodeMap[id],screenToWorld(point.x,point.y));
  }

  function drawNodes(lod, focusContext, world) {
    const labels = [], captions = [];
    const contractPlaces = [];
    const visibleNodes = nodes
      .filter(node => screenMap ? !screenMap.saleCoins.has(node.id) && !screenMap.blocked.has(node.id) : !editionHosts.has(node.id))
      .filter((node) => pointInBounds(node.x, node.y, world, node.size + 18 / zoom))
      .filter((node) => isArtizenMode || lod !== 'far' || node.depth <= 1 || hoveredNode?.id === node.id || selectedNode?.id === node.id)
      .sort((a, b) => isAgencyMode ? compareNodePriority(a, b) : a.depth - b.depth || a.size - b.size);

    visibleNodes.forEach((node) => {
      const isHovered = hoveredNode?.id === node.id;
      const isSelected = selectedNode?.id === node.id;
      const isContext = !focusContext || focusContext.has(node.id);
      const isDimmed = focusMode && !isContext && !isSelected;
      const color = TRACK_COLORS[node.track] || '#94a3b8';
      const alpha = isDimmed ? 0.16 : 1;
      const visSize = nodeRadius(node,lod,isHovered || isSelected);

      if ((isHovered || isSelected) && !isDimmed) {
        ctx.beginPath();
        ctx.arc(node.x, node.y, visSize * 2.5, 0, Math.PI * 2);
        ctx.fillStyle = hexAlpha(color, 0.08);
        ctx.fill();
      }

      const haloRaised = node.funding ? node.funding.raised : node.financialCapture?.status === 'captured' ? node.financialCapture.metrics.raised : node.publicStats ? node.publicStats.total : null;
      if (isArtizenMode && haloRaised != null && !isDimmed) {
        const intensity = Math.min(1, Math.log10(1 + haloRaised) / 6);
        ctx.beginPath();
        ctx.arc(node.x, node.y, visSize * (1.4 + intensity), 0, Math.PI * 2);
        ctx.fillStyle = hexAlpha(color, 0.025 + intensity * 0.14);
        ctx.fill();
      }

      const projectMark = !!(node.creatorProjectKey || node.officeProject || node.id.startsWith('agency-project:'));
      const identity = projectMark || node.linkedIdentity || (!['contract','repository'].includes(node.kind) && (visSize * zoom >= 10 || isSelected || isHovered)) ? graphIdentity?.get(node) : null;
      const avatar = identity?.image, mark = !avatar && projectMark && identity?.badge;
      if (syncContractMarks && node.kind === 'contract' && !avatar) contractPlaces.push({id:node.id,...worldToScreen(node.x,node.y),size:visSize*zoom*1.95,alpha});
      ctx.beginPath();
      if (avatar || mark || node.radar || whole && node.kind==='edition') ctx.arc(node.x, node.y, visSize, 0, Math.PI * 2);
      else traceNodeShape(node, visSize);
      ctx.fillStyle = node.kind === 'mystery' ? '#0a1122' : mark ? mark.color : hexAlpha(color, alpha * (lod === 'far' ? 0.55 : 0.74));
      ctx.save();
      if (mark) ctx.globalAlpha = alpha;
      ctx.fill();
      ctx.restore();
      if (avatar) {
        ctx.save();
        ctx.clip();
        ctx.globalAlpha = alpha;
        const side = Math.min(avatar.naturalWidth, avatar.naturalHeight);
        ctx.drawImage(avatar, (avatar.naturalWidth - side) / 2, (avatar.naturalHeight - side) / 2, side, side,
          node.x - visSize, node.y - visSize, visSize * 2, visSize * 2);
        ctx.restore();
      } else if (node.radar) {
        ctx.save(); ctx.fillStyle = node.kind === 'mystery' ? '#87b4c9' : '#062433';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `bold ${visSize}px system-ui`;
        ctx.fillText(node.kind === 'mystery' ? '?' : node.kind === 'contract' ? '◇' : node.name.slice(0,1),node.x,node.y);
        ctx.restore();
      } else if (mark) {
        ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = '#f1fff4';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `600 ${visSize * .8}px system-ui`;
        ctx.fillText(mark.initials,node.x,node.y,visSize * 1.7); ctx.restore();
      }
      ctx.strokeStyle = hexAlpha(color, alpha);
      ctx.lineWidth = (isSelected ? 2.2 : node.depth === 0 ? 1.6 : 1) / zoom;
      if (node.fundingStatus === 'unverified') ctx.setLineDash([4 / zoom,3 / zoom]);
      ctx.stroke();
      if (node.fundingStatus === 'unverified') ctx.setLineDash([]);

      if ((!isArtizenMode || node.funding) && lod !== 'far' && node.goal > 0 && alpha > 0.25) {
        const progress = Math.min(node.raised / node.goal, 1);
        if (progress > 0) {
          ctx.beginPath();
          ctx.arc(node.x, node.y, visSize + 3.5 / zoom, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
          ctx.strokeStyle = hexAlpha(color, alpha * 0.48);
          ctx.lineWidth = 2 / zoom;
          ctx.stroke();
        }
      }

      if (!isArtizenMode && lod !== 'far') {
        const sdot = STATUS_COLORS[node.status] || '#94a3b8';
        ctx.beginPath();
        ctx.arc(node.x + visSize * 0.64, node.y - visSize * 0.64, Math.max(1.8, 2.8 / zoom), 0, Math.PI * 2);
        ctx.fillStyle = hexAlpha(sdot, alpha);
        ctx.fill();
      }

      if (!(whole && node.kind==='creator') && shouldDrawLabel(node, lod, isHovered, isSelected, isDimmed)) {
        const priority = isHovered ? 4 : isSelected ? 3 : node.radarLabel ? 2
          : node.officeProject?.role === 'umbrella' || node.kind === 'creator' ? 1 : 0;
        captions.push({node, visSize, alpha, priority});
      }
    });
    // Paint labels last, so a later blip cannot cover the selected name.
    const budget = Math.max(isRadarMode ? 4 : 3, Math.floor(cw() * ch() / (zoom < NEAR_LOD_ZOOM ? 60000 : 19000)));
    captions.sort((a,b) => b.priority-a.priority || b.node.degree-a.node.degree);
    if (screenMap) {
      ctx.save();
      ctx.setTransform(dpr,0,0,dpr,0,0);
      ctx.textAlign='center'; ctx.textBaseline='middle';
      ctx.font='600 12px system-ui';
      for (const [id,{x,y,w}] of screenMap.names) {
        ctx.fillStyle='#10192ef2';
        ctx.fillRect(x-w/2,y-8.5,w,17);
        ctx.fillStyle='#ffdf92';
        ctx.fillText(nodeMap[id].name,x,y,w-8);
      }
      ctx.restore();
    }
    for (const c of captions) {
      if (labels.length >= budget) break;
      drawNodeLabel(c.node,c.visSize,lod,c.alpha,labels);
    }
    syncContractMarks?.(contractPlaces);
  }

  function traceNodeShape(node, radius) {
    if (node.kind === 'contract') { ctx.arc(node.x,node.y,radius,0,Math.PI*2); return; }
    if (node.kind === 'repository') {
      ctx.moveTo(node.x, node.y - radius);
      ctx.lineTo(node.x + radius, node.y);
      ctx.lineTo(node.x, node.y + radius);
      ctx.lineTo(node.x - radius, node.y);
      ctx.closePath();
      return;
    }
    if (node.kind !== 'fund' && node.kind !== 'creator') {
      if (isArtizenMode) {
        ctx.moveTo(node.x - radius * 0.18, node.y + radius);
        ctx.lineTo(node.x - radius * 0.18, node.y + radius * 0.34);
        ctx.lineTo(node.x - radius * 0.45, node.y + radius * 0.34);
        ctx.lineTo(node.x, node.y - radius);
        ctx.lineTo(node.x + radius * 0.45, node.y + radius * 0.34);
        ctx.lineTo(node.x + radius * 0.18, node.y + radius * 0.34);
        ctx.lineTo(node.x + radius * 0.18, node.y + radius);
        ctx.closePath();
        return;
      }
      ctx.arc(node.x, node.y, radius, 0, Math.PI * 2);
      return;
    }
    const sides = node.kind === 'creator' ? 6 : 4;
    const rotation = node.kind === 'fund' ? Math.PI / 4 : 0;
    for (let i = 0; i < sides; i += 1) {
      const angle = rotation + (Math.PI * 2 * i) / sides;
      const x = node.x + Math.cos(angle) * radius;
      const y = node.y + Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function shouldDrawLabel(node, lod, isHovered, isSelected, isDimmed) {
    if (isHovered || isSelected) return true;
    if (isDimmed) return false;
    if (node.radar || screenMap?.associated.has(node.id)) return true;
    if (filterSearch && nodes.length <= 6) return true;
    if (isCreatorMode || isAgencyMode || isGreenTeaMode) {
      if (zoom < 1.45) return node.kind === 'creator' || node.officeProject?.role === 'umbrella' || node.kind === 'initiative';
      if (zoom < NEAR_LOD_ZOOM) return node.kind === 'creator' || node.officeProject?.role === 'umbrella' || Boolean(node.creatorProjectKey) || node.status === 'now';
      return node.kind !== 'repository' || zoom >= 2.3;
    }
    if (lod === 'far') return false;
    if (lod === 'mid') return node.depth <= 1 || node.degree >= 4;
    return node.depth <= 2 || node.degree >= 3 || node.size >= 10;
  }

  function drawNodeLabel(node, visSize, lod, alpha, labels) {
    const nameSize = 11 / zoom, metaSize = 10 / zoom;
    const screen = worldToScreen(node.x, node.y);
    const lines = [node.radar && node.name.length > 28 && zoom < 2 ? `${node.name.slice(0,26)}…` : node.name];
    if (node.radarLabel) lines.push(node.radarLabel);

    const nameOnly = isCreatorMode || isAgencyMode || isGreenTeaMode;
    if (!nameOnly && isArtizenMode && lod !== 'far' && zoom >= META_LOD_ZOOM) {
      lines.push(`${capitalize(node.kind)} · ${node.degree} connection${node.degree === 1 ? '' : 's'}`);
    } else if (!nameOnly && isArtizenMode && lod === 'near') {
      lines.push(capitalize(node.kind));
    } else if (!nameOnly && lod === 'near' && zoom >= META_LOD_ZOOM) {
      const gap = Math.max(0, (node.goal || 0) - (node.raised || 0));
      lines.push(`${capitalize(node.status)} · ${gap > 0 ? `${shortCurrency(gap)} to go` : 'Goal met'}`);
      lines.push(shortActionLabel(node));
    } else if (!nameOnly && lod === 'near') {
      lines.push(`${capitalize(node.status)} · ${Math.round(progressPct(node))}% funded`);
    }

    const widths = lines.map((line, index) => {
      ctx.font = `${index === 0 ? '600' : '400'} ${index === 0 ? nameSize : metaSize}px Inter, system-ui, sans-serif`;
      return ctx.measureText(line).width;
    });

    const width = Math.max(...widths) * zoom + 12;
    if (screenMap) {
      const w=Math.min(width,screenMap.width-10);
      const p=whole.place({...screen,radius:visSize*zoom},w,17,screenMap.width,screenMap.height,screenMap.occupied,false);
      if (!p) return;
      labels.push(p);
      ctx.save();
      ctx.setTransform(dpr,0,0,dpr,0,0);
      ctx.fillStyle='#10192ef2';
      ctx.fillRect(p.x-w/2,p.y-8.5,w,17);
      ctx.fillStyle='#f8fafc'; ctx.textAlign='center'; ctx.textBaseline='middle';
      ctx.font='600 11px system-ui';
      ctx.fillText(node.name,p.x,p.y,w-8);
      ctx.restore();
      return;
    }
    const lineHeight = zoom >= META_LOD_ZOOM && lod === 'near' ? 12 : 11;
    const height = lines.length * lineHeight + 2;
    const bounds = {
      left: screen.x - width / 2,
      right: screen.x + width / 2,
      top: screen.y + visSize * zoom + 5,
      bottom: screen.y + visSize * zoom + 7 + height
    };
    if (bounds.right < 0 || bounds.left > cw() || bounds.bottom < 0 || bounds.top > ch()) return;
    if (!reserveLabel(bounds, labels)) return;

    lines.forEach((line, index) => {
      ctx.fillStyle = index && node.radarLabel ? hexAlpha(TRACK_COLORS[node.track],alpha)
        : hexAlpha(index === 0 ? '#f8fafc' : '#cbd5e1', alpha * (index === 0 ? 0.92 : 0.76));
      ctx.font = `${index === 0 ? '600' : '400'} ${index === 0 ? nameSize : metaSize}px Inter, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(line, node.x, node.y + visSize + (6 + index * lineHeight) / zoom);
    });
    ctx.textBaseline = 'alphabetic';
  }

  function reserveLabel(bounds, labels) {
    const overlaps = labels.some((other) => !(bounds.right < other.left || bounds.left > other.right || bounds.bottom < other.top || bounds.top > other.bottom));
    if (overlaps) return false;
    labels.push(bounds);
    return true;
  }

  // ---- Hit testing --------------------------------------------------------------

  // 🤝 Introductions light show (scripts/introductions-for-you.mjs; reader v3 connections). Drawn only when that module publishes
  // lines: a published week on the live Canopy, any week in beta. One neon hairline per strand (up to 12, slightly fanned) so
  // pairs with many reasons glow brighter. ✨ suggested: two halves almost meet, the count sits in the gap · 🔗 connected: the gap
  // closes · 💞 bonded: a solid glowing line. The count badge opens that pair. Twinkles at ~30 fps while on screen, static when
  // the visitor prefers reduced motion; the first visit in a new week ignites the lines one after another.
  const INTRO_NEON = { suggested: '#ff4fd8', connected: '#35f2ff', bonded: '#c8ff3e', self: '#ffd76a' };
  const INTRO_MAX_STRANDS = 12, INTRO_IGNITE_MS = 600;
  let introductionMarks = [], introFilter = null, introIgnite = null, introDrawn = 0, introIgniteEnd = 0;
  const introReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const introBlocked = () => !!document.querySelector('dialog[open]');
  function introHash(value) {
    let h = 2166136261;
    for (const c of String(value)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
    return (h >>> 0) / 4294967296;
  }
  // The piece of a quadratic curve between t0 and t1 (blossoming), so halves can grow toward the middle.
  function introSegment(p0, c, p1, t0, t1) {
    const at = (u, v) => ({ x: (1 - u) * (1 - v) * p0.x + ((1 - u) * v + u * (1 - v)) * c.x + u * v * p1.x,
      y: (1 - u) * (1 - v) * p0.y + ((1 - u) * v + u * (1 - v)) * c.y + u * v * p1.y });
    return [at(t0, t0), at(t0, t1), at(t1, t1)];
  }
  function introStroke(p0, c, p1, ranges) {
    ctx.beginPath();
    for (const [t0, t1] of ranges) {
      if (t1 - t0 <= 0.001) continue;
      const [a, q, b] = introSegment(p0, c, p1, t0, t1);
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(q.x, q.y, b.x, b.y);
    }
    ctx.stroke();
  }
  const introBend = (p0, p1, bend) => ({ x: (p0.x + p1.x) / 2 - (p1.y - p0.y) * bend, y: (p0.y + p1.y) / 2 + (p1.x - p0.x) * bend });
  function introStrands(line) {
    const listed = Array.isArray(line.strands) ? line.strands.filter(strand => strand && strand.id) : [];
    const count = Math.max(1, Math.min(INTRO_MAX_STRANDS, listed.length || Number(line.count) || 1));
    const strands = listed.length ? listed : Array.from({ length: count }, (_, k) => ({ id: `${line.id}#${k}`, score: Number(line.score) || .5 }));
    const lit = introFilter && introFilter.strands.size ? strands.filter(strand => introFilter.strands.has(strand.id)) : strands;
    return [...(lit.length ? lit : strands)].sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0)).slice(0, INTRO_MAX_STRANDS);
  }
  function drawIntroductionLines(world, now = performance.now()) {
    introductionMarks = [];
    const lines = Array.isArray(window.CanopyIntroductionLines) ? window.CanopyIntroductionLines : [];
    const selves = Array.isArray(window.CanopyIntroductionSelf) ? window.CanopyIntroductionSelf : [];
    const badges = [];
    introDrawn = 0;
    if (!lines.length && !selves.length) { window.CanopyIntroductionLightsState = { drawn: 0, animating: false, igniting: false, pending: false, badges }; return; }
    const reduced = introReduced(), lod = currentLod();
    const drawable = lines.map(line => ({ line, source: nodeMap[`decent-creator:${line.a}`], target: nodeMap[`decent-creator:${line.b}`] }))
      .filter(item => item.source && item.target && edgeVisible(item.source, item.target, world));
    // ✨ First visit in a new week: wait until the map is in view (no dialog on top), then ignite one line after another.
    if (window.CanopyIntroductionIgnite && drawable.length && !introBlocked() && !reduced) {
      const step = drawable.length > 1 ? Math.min(360, 1400 / (drawable.length - 1)) : 0;
      introIgnite = { start: now, step, order: new Map(drawable.map((item, i) => [item.line.id, i])) };
      introIgniteEnd = now + step * (drawable.length - 1) + INTRO_IGNITE_MS;
      try { window.CanopyIntroductionIgnite.done?.(); } catch {}
      window.CanopyIntroductionIgnite = null;
    } else if (window.CanopyIntroductionIgnite && reduced) {
      try { window.CanopyIntroductionIgnite.done?.(); } catch {}
      window.CanopyIntroductionIgnite = null;
    }
    const pending = !!window.CanopyIntroductionIgnite;
    if (introIgnite && now > introIgniteEnd) introIgnite = null;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const { line, source, target } of drawable) {
      let reach = 1;
      if (pending) reach = 0;
      else if (introIgnite) {
        const order = introIgnite.order.get(line.id) ?? introIgnite.order.size;
        reach = Math.max(0, Math.min(1, (now - introIgnite.start - order * introIgnite.step) / INTRO_IGNITE_MS));
        reach = 1 - (1 - reach) ** 3;
      }
      if (reach <= 0) continue;
      introDrawn++;
      const state = INTRO_NEON[line.state] ? line.state : 'suggested', colour = INTRO_NEON[state];
      const matches = !introFilter || introFilter.pairs.has(line.pair || line.id);
      const lit = selectedNode && (selectedNode === source || selectedNode === target);
      const dim = (matches ? 1 : .12) * (lit ? 1.25 : 1);
      const len = Math.hypot(target.x - source.x, target.y - source.y) || 1;
      const gap = state === 'suggested' ? Math.min(.2, (15 / zoom) / len) : 0;
      const half = reach * .5;
      const ranges = [[0, Math.min(half, .5 - gap)], [Math.max(1 - half, .5 + gap), 1]];
      const centre = introBend(source, target, .1);
      ctx.globalCompositeOperation = 'lighter';
      // Soft two-layer underglow, then the hairlines (additive, so a pile of strands reads as a brighter, more solid line).
      ctx.strokeStyle = hexAlpha(colour, Math.min(1, .035 * dim));
      ctx.lineWidth = 18 / zoom;
      introStroke(source, centre, target, ranges);
      ctx.strokeStyle = hexAlpha(colour, Math.min(1, (state === 'bonded' ? .16 : .09) * dim));
      ctx.lineWidth = (state === 'bonded' ? 9 : 6) / zoom;
      introStroke(source, centre, target, ranges);
      const strands = introStrands(line), n = strands.length;
      strands.forEach((strand, k) => {
        const phase = introHash(strand.id), speed = 1.1 + phase * 1.9;
        const twinkle = reduced ? .85 : .5 + .5 * Math.sin(now / 1000 * speed + phase * Math.PI * 2);
        const score = Math.max(0, Math.min(1, Number(strand.score) || (strand.strength === 'strong' ? .8 : strand.strength === 'medium' ? .55 : .3)));
        ctx.strokeStyle = hexAlpha(colour, Math.min(1, (.26 + .6 * score) * (.35 + .65 * twinkle) * dim));
        ctx.lineWidth = 1 / zoom;
        introStroke(source, introBend(source, target, .1 + (k - (n - 1) / 2) * .009), target, ranges);
      });
      if (state === 'bonded') {
        ctx.strokeStyle = hexAlpha(colour, Math.min(1, .8 * dim));
        ctx.lineWidth = 2.2 / zoom;
        introStroke(source, centre, target, ranges);
      }
      // ✨ Sparks: racing tips while igniting; then flowing toward the gap (suggested), meeting (connected) or crossing (bonded).
      if (!reduced && matches) {
        const flow = (now / (state === 'bonded' ? 3200 : 2400) + introHash(line.id)) % 1, reachGap = .5 - gap;
        const heads = reach < 1 ? [half, 1 - half] : state === 'bonded' ? [flow] : [flow * reachGap, 1 - flow * reachGap];
        const fade = reach < 1 ? 1 : Math.sin(Math.PI * flow);
        for (const t of heads) {
          const p = introSegment(source, centre, target, t, t)[0], r = 6 / zoom;
          const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
          glow.addColorStop(0, `rgba(255,255,255,${(.9 * fade).toFixed(3)})`);
          glow.addColorStop(.35, hexAlpha(colour, .7 * fade));
          glow.addColorStop(1, hexAlpha(colour, 0));
          ctx.fillStyle = glow;
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.globalCompositeOperation = 'source-over';
      if (reach < .85) continue;
      const m = introSegment(source, centre, target, .5, .5)[0];
      const r = 9.5 / zoom, pulse = reduced ? 0 : .5 + .5 * Math.sin(now / 700 + introHash(line.id) * 6);
      if (state === 'suggested' && matches) {
        ctx.strokeStyle = hexAlpha(colour, .18 + .22 * pulse);
        ctx.lineWidth = 1 / zoom;
        ctx.beginPath(); ctx.arc(m.x, m.y, r + (3 + 3 * pulse) / zoom, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = hexAlpha('#0f172a', matches ? .92 : .6);
      ctx.strokeStyle = hexAlpha(colour, matches ? .95 : .3);
      ctx.lineWidth = 1.6 / zoom;
      ctx.beginPath(); ctx.arc(m.x, m.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      const count = Math.max(0, Math.floor(Number(line.count) || 0));
      ctx.fillStyle = matches ? '#ffffff' : 'rgba(255,255,255,.35)';
      ctx.font = `700 ${(count > 9 ? 9 : 10.5) / zoom}px system-ui, sans-serif`;
      ctx.fillText(count ? String(count) : state === 'bonded' ? '💞' : '🔗', m.x, m.y + .5 / zoom);
      introductionMarks.push({ x: m.x, y: m.y, r: Math.max(r, 16 / zoom), line });
      const screen = worldToScreen(m.x, m.y);
      badges.push({ id: line.id, pair: line.pair || '', state, count, x: screen.x, y: screen.y, dim: !matches });
    }
    // 🪞 Own-repo strands: a slowly turning dashed ring around the member's blip, with the count.
    for (const self of pending ? [] : selves) {
      const node = nodeMap[`decent-creator:${self.wallet}`];
      if (!node || !pointInBounds(node.x, node.y, world, 40 / zoom)) continue;
      introDrawn++;
      const matches = !introFilter || introFilter.pairs.has(self.pair);
      const ring = nodeRadius(node, lod) + 7 / zoom;
      ctx.strokeStyle = hexAlpha(INTRO_NEON.self, matches ? .75 : .12);
      ctx.lineWidth = 1.2 / zoom;
      ctx.setLineDash([3 / zoom, 4 / zoom]);
      ctx.lineDashOffset = reduced ? 0 : -(now / 90) / zoom;
      ctx.beginPath(); ctx.arc(node.x, node.y, ring, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]); ctx.lineDashOffset = 0;
      const r = 7.5 / zoom, bx = node.x + ring + r * .6, by = node.y;
      ctx.fillStyle = '#0f172a'; ctx.strokeStyle = hexAlpha(INTRO_NEON.self, matches ? .95 : .3); ctx.lineWidth = 1.3 / zoom;
      ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = matches ? '#ffffff' : 'rgba(255,255,255,.35)';
      ctx.font = `700 ${8.5 / zoom}px system-ui, sans-serif`;
      ctx.fillText(String(self.count), bx, by + .5 / zoom);
      const line = { id: self.pair, pair: self.pair, member: self.slug };
      introductionMarks.push({ x: bx, y: by, r: Math.max(r, 14 / zoom), line });
      const screen = worldToScreen(bx, by);
      badges.push({ id: self.pair, pair: self.pair, state: 'self', count: self.count, x: screen.x, y: screen.y, dim: !matches });
    }
    ctx.restore();
    window.CanopyIntroductionLightsState = { drawn: introDrawn, animating: introDrawn > 0 && !reduced && !introBlocked(), igniting: !!introIgnite, pending, badges };
  }
  /** How the render loop ticks for the light show: igniting → every frame, twinkling → ~30 fps, behind a dialog → a cheap poll. */
  let introWasBlocked = false;
  function introductionTick() {
    const none = { render: false, fast: false, wait: 0 }, waiting = !!window.CanopyIntroductionIgnite, reduced = introReduced();
    if (!introDrawn && !waiting || reduced && !waiting && !introWasBlocked) return none;
    if (introIgnite) return { render: true, fast: true, wait: 0 };
    if (introBlocked()) { introWasBlocked = true; return { render: false, fast: false, wait: 500 }; }
    const reopened = introWasBlocked;
    introWasBlocked = false;
    if (reduced || !introDrawn) return { render: reopened, fast: false, wait: 0 };
    return { render: true, fast: false, wait: 1000 / 30 };
  }
  function introductionAt(mx, my) {
    if (!introductionMarks.length) return null;
    const world = screenToWorld(mx, my);
    let best = null, bestD = Infinity;
    for (const mark of introductionMarks) {
      const d = Math.hypot(mark.x - world.x, mark.y - world.y);
      if (d <= mark.r && d < bestD) { best = mark.line; bestD = d; }
    }
    return best;
  }
  function openIntroduction(line) {
    const detail = line.pair ? { pair: line.pair } : { member: line.member, focus: line.id };
    window.dispatchEvent(new CustomEvent('decentcanopy:introductions-open', { detail }));
  }
  window.addEventListener('decentcanopy:introduction-filter', event => {
    const detail = event.detail;
    introFilter = detail ? { pairs: new Set(detail.pairs || []), strands: new Set(detail.strands || []) } : null;
    scheduleRender();
  });

  function hitTest(mx, my) {
    if (screenMap) for (const [id,{x,y,w}] of screenMap.names) {
      if (Math.abs(mx-x)<=w/2 && Math.abs(my-y)<=8.5) return nodeMap[id] || null;
    }
    const world = screenToWorld(mx, my);
    let best = null;
    let bestDist = Infinity;

    nodes.forEach((node) => {
      if (screenMap ? screenMap.saleCoins.has(node.id) || screenMap.blocked.has(node.id) : editionHosts.has(node.id)) return;
      const dx = node.x - world.x;
      const dy = node.y - world.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const hitR = whole ? nodeRadius(node,currentLod())+5/zoom : node.size * 1.45 + 6 / zoom;
      if (dist < hitR && dist < bestDist) {
        best = node;
        bestDist = dist;
      }
    });

    return best;
  }

  // ---- Events -------------------------------------------------------------------

  function bindEvents() {
    document.getElementById('radar-index')?.addEventListener('change',event=>{
      const node = allEntitiesById[event.target.value];
      if (!node) return;
      if (node.track !== filterTrack) filterTrack = trackSel.value = 'all';
      filterStatus = statusSel.value = 'all';
      filterSearch = searchInput.value = '';
      buildLayout();
      focusNode(nodeMap[node.id],{recordHistory:true,openDetails:true});
      event.target.value = '';
    });
    document.getElementById('canopy-map').addEventListener('change', event => {
      const url = new URL(window.location.href);
      url.search = '';
      url.hash = '';
      if (event.target.value !== 'creators') url.searchParams.set('canopy', event.target.value);
      window.location.assign(url.href);
    });
    document.getElementById('share-view')?.addEventListener('click', shareView);
    document.getElementById('share-details-view')?.addEventListener('click', shareView);
    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('mousedown', onMouseDown);
    canvas.addEventListener('mouseup', onMouseUp);
    canvas.addEventListener('mouseleave', onMouseLeave);
    canvas.addEventListener('click', onClick);
    canvas.addEventListener('dblclick', onDblClick);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    canvas.addEventListener('touchstart', onTouchStart, { passive: false });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchend', onTouchEnd);

    assocBtn?.addEventListener('click', () => {
      showAssoc = !showAssoc;
      assocBtn.setAttribute('aria-pressed', String(showAssoc));
      assocBtn.classList.toggle('active', showAssoc);
      scheduleRender();
    });

    focusBtn?.addEventListener('click', () => {
      if (focusMode) {
        exitFocus({ keepHistory: true });
      } else if (selectedNode && nodeMap[selectedNode.id]) {
        focusMode = true;
        focusBtn.setAttribute('aria-pressed', 'true');
        focusBtn.classList.add('active');
        showDetails(selectedNode);
        scheduleRender();
      }
    });

    resetBtn?.addEventListener('click', () => resetView(true));
    zoomInBtn?.addEventListener('click', () => zoomAtViewportCenter(1.25));
    zoomOutBtn?.addEventListener('click', () => zoomAtViewportCenter(0.8));
    backBtn?.addEventListener('click', goToPreviousFocus);
    closeDetailsBtn?.addEventListener('click', () => closeDetails({ clearSelection: true }));
    breadcrumbsEl?.addEventListener('click', onBreadcrumbClick);

    trackSel?.addEventListener('change', () => {
      filterTrack = trackSel.value;
      buildLayout();
      if (!selectedNode) applyHomeCamera(true);
      scheduleRender();
    });

    statusSel?.addEventListener('change', () => {
      filterStatus = statusSel.value;
      buildLayout();
      if (!selectedNode) applyHomeCamera(true);
      scheduleRender();
    });

    searchInput?.addEventListener('input', () => {
      filterSearch = searchInput.value;
      window.clearTimeout(searchTimeout);
      searchTimeout = window.setTimeout(applySearch, 180);
    });

    detailsContentEl?.addEventListener('click', (event) => {
      const walletRead = event.target.closest('[data-read-wallet]');
      if (walletRead) {
        window.CanopyParticipation.readPublicWallet(allEntitiesById[walletRead.dataset.readWallet]);
        return;
      }
      const website = event.target.closest('[data-edit-website]');
      if (website) {
        window.CanopyParticipation.openWebsite(allEntitiesById[website.dataset.editWebsite]);
        return;
      }
      const exploreFund = event.target.closest('[data-fund-canopy]');
      if (exploreFund) {
        openFundCanopy(allEntitiesById[exploreFund.dataset.fundCanopy]);
        return;
      }
      if (event.target.closest('[data-return-artizen]')) {
        returnToArtizenCanopy();
        return;
      }
      const related = event.target.closest('[data-related-node]');
      if (!related) return;
      if (hiddenLayers.has(allEntitiesById[related.dataset.relatedNode]?.kind)) {
        document.getElementById('share-details-status').textContent='This map layer is off. Turn it on to follow the link.';
        return;
      }
      const fromTree = related.closest('[data-creator-paths]');
      if (fromTree && fundCanopyId && !nodeMap[related.dataset.relatedNode]) returnToArtizenCanopy();
      let node = nodeMap[related.dataset.relatedNode];
      if (!node && isAgencyMode) {
        clearAgencyFilters();
        node = nodeMap[related.dataset.relatedNode];
      }
      if (!node && isArtizenMode) {
        filterTrack = 'all';
        if (trackSel) trackSel.value = 'all';
        if (isCreatorMode || selectedNode?.kind === 'repository' || allEntitiesById[related.dataset.relatedNode]?.kind === 'repository') {
          filterStatus = 'all';
          filterSearch = '';
          if (statusSel) statusSel.value = 'all';
          if (searchInput) searchInput.value = '';
        }
        buildLayout();
        node = nodeMap[related.dataset.relatedNode];
      }
      if (node) {
        focusNode(node, { recordHistory: true, openDetails: true });
        if (fromTree) {
          const title = detailsContentEl.querySelector('h2');
          if (title) { title.tabIndex=-1; title.focus({preventScroll:true}); }
        }
      }
    });

    window.addEventListener('decentcanopy:wallet-change', () => {
      if ((['creator','edition'].includes(selectedNode?.kind) || selectedNode?.creatorRecord || selectedNode?.officeProject) && detailsPanel?.classList.contains('open')) showDetails(selectedNode);
    });
    window.addEventListener('decentcanopy:purchase-confirmed', ({detail}) => {
      if (!detail) return;
      if (/^0x[\da-f]{64}$/i.test(detail.hash)) startPurchaseWave(detail);
      if (!detailsPanel?.classList.contains('open')) return;
      const owner = selectedNode?.creatorRecord?.wallet?.toLowerCase();
      if ((selectedNode?.kind === 'edition' && selectedNode.id.split(':').at(-1) === detail.tokenId) ||
          (owner && owner === detail.creator?.toLowerCase() && (!selectedNode.creatorProjectKey || selectedNode.creatorProjectKey === detail.projectKey)) ||
          (selectedNode?.kind === 'creator' && [detail.buyer,detail.seller].some(address=>address && owner === address.toLowerCase()))) showDetails(selectedNode);
    });

    // A just-published creator or project: hone in on its blip and let the funds-style wave ripple out from it.
    window.addEventListener('decentcanopy:celebrate-entity', ({ detail: id }) => {
      const node = nodeMap[id];
      if (!node) return;
      focusNode(node, { recordHistory: false, openDetails: true });
      startPurchaseWave({ origins: [id] });
    });

    window.addEventListener('decentcanopy:introduction-lines', scheduleRender);
    window.addEventListener('decentcanopy:focus-entity', event => {
      if (!allEntitiesById[event.detail]) return;
      if (!nodeMap[event.detail]) {
        window.dispatchEvent(new CustomEvent('decentcanopy:select-entity', { detail: event.detail }));
        return;
      }
      focusNode(nodeMap[event.detail], { recordHistory: true, openDetails: true });
    });

    window.addEventListener('decentcanopy:select-entity', event => {
      const entity = allEntitiesById[event.detail];
      if (!entity || hiddenLayers.has(entity.kind)) return;
      if (isAgencyMode) {
        agencyLens = 'all';
        document.getElementById('agency-lens').value = 'all';
      }
      if (fundCanopyId) returnToArtizenCanopy();
      if (isAgencyMode || isCreatorMode || entity.kind === 'repository' || selectedNode?.kind === 'repository') {
        filterStatus = 'all';
        if (statusSel) statusSel.value = 'all';
      }
      filterTrack = 'all';
      filterSearch = entity.name;
      if (trackSel) trackSel.value = 'all';
      if (searchInput) searchInput.value = filterSearch;
      buildLayout();
      if (nodeMap[entity.id]) focusNode(nodeMap[entity.id], { recordHistory: true, openDetails: true });
    });

    document.getElementById('participation-replay')?.addEventListener('click', () => {
      const events = [...new Map(allProjects.flatMap(node => node.participationEvents || [])
        .map(event => [event.id, event])).values()]
        .filter(event => nodeMap[event.target])
        .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
      const note = document.getElementById('participation-status');
      if (!events.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        note.textContent = events.length ? 'Reduced motion is enabled. View the historical activity in the data cards instead.'
          : 'No imported activity targets are visible. Import activity or clear the map filters first.';
        document.getElementById('participation-dialog').showModal();
        return;
      }
      activityReplay = {
        events, startedAt: performance.now(), interval: Math.min(700, 15000 / events.length),
        duration: Math.min(700, 15000 / events.length) * events.length,
      };
      document.getElementById('participation-replay').textContent = 'Replay reported history (not live)';
      scheduleRender();
    });

    document.addEventListener('keydown', (event) => {
      if (document.querySelector('dialog[open]') || event.target.closest('input, textarea, select')) return;
      if (event.key === 'Escape') {
        closeDetails({ clearSelection: true });
      } else if (event.key === '+' || event.key === '=') {
        zoomAtViewportCenter(1.18);
      } else if (event.key === '-') {
        zoomAtViewportCenter(0.85);
      } else if (event.key === '0') {
        resetView(true);
      }
    });
  }

  // ---- Mouse events -------------------------------------------------------------

  function onMouseMove(event) {
    const { mx, my } = mousePos(event);

    if (pointerDown) {
      const moved = Math.hypot(mx - pointerStart.x, my - pointerStart.y) > DRAG_THRESHOLD;
      if (moved) {
        suppressClick = true;
        isPanning = true;
        pan.x += mx - panLast.x;
        pan.y += my - panLast.y;
        panLast = { x: mx, y: my };
        canvas.style.cursor = 'grabbing';
        scheduleRender();
        return;
      }
    }

    const hit = hitTest(mx, my);
    if (!hit) canvas.style.cursor = introductionAt(mx, my) ? 'pointer' : 'grab';
    if (hit !== hoveredNode) {
      hoveredNode = hit;
      canvas.style.cursor = hit || introductionAt(mx, my) ? 'pointer' : 'grab';
      if (hit) showTooltip(hit, mx, my);
      else hideTooltip();
      scheduleRender();
    } else if (hit) {
      moveTooltip(mx, my);
    }

    panLast = { x: mx, y: my };
  }

  function onMouseDown(event) {
    const { mx, my } = mousePos(event);
    pointerDown = true;
    isPanning = false;
    suppressClick = false;
    pointerStart = { x: mx, y: my };
    panLast = { x: mx, y: my };
  }

  function onMouseUp() {
    pointerDown = false;
    isPanning = false;
    canvas.style.cursor = hoveredNode ? 'pointer' : 'grab';
  }

  function onMouseLeave() {
    pointerDown = false;
    isPanning = false;
    hoveredNode = null;
    hideTooltip();
    scheduleRender();
  }

  function onClick(event) {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    const { mx, my } = mousePos(event);
    const hit = hitTest(mx, my);
    const introduction = hit ? null : introductionAt(mx, my);
    if (hit) {
      focusNode(hit, { recordHistory: true, openDetails: true });
    } else if (introduction) {
      openIntroduction(introduction);
    } else if (focusMode) {
      exitFocus({ keepHistory: true });
    }
  }

  function onDblClick() {
    resetView(true);
  }

  function onWheel(event) {
    event.preventDefault();
    const { mx, my } = mousePos(event);
    const factor = Math.exp(-event.deltaY * 0.0015);
    zoomAtScreenPoint(mx, my, factor);
  }

  // ---- Touch events -------------------------------------------------------------

  function onTouchStart(event) {
    event.preventDefault();
    if (event.touches.length === 1) {
      pointerDown = true;
      isPanning = true;
      touchPrev = touch1(event);
      panLast = touchPrev;
    } else if (event.touches.length === 2) {
      touchPrev = null;
      pointerDown = false;
      isPanning = false;
      touchPinchDist = pinchDist(event);
    }
  }

  function onTouchMove(event) {
    event.preventDefault();
    if (event.touches.length === 1 && isPanning) {
      const cur = touch1(event);
      if (touchPrev && Math.hypot(cur.x-touchPrev.x,cur.y-touchPrev.y)>DRAG_THRESHOLD) touchPrev=null;
      pan.x += cur.x - panLast.x;
      pan.y += cur.y - panLast.y;
      panLast = cur;
      scheduleRender();
    } else if (event.touches.length === 2) {
      const dist = pinchDist(event);
      if (touchPinchDist && dist > 0) {
        const rect = canvas.getBoundingClientRect();
        const mx = ((event.touches[0].clientX + event.touches[1].clientX) / 2) - rect.left;
        const my = ((event.touches[0].clientY + event.touches[1].clientY) / 2) - rect.top;
        zoomAtScreenPoint(mx, my, dist / touchPinchDist);
        touchPinchDist = dist;
      }
    }
  }

  function onTouchEnd() {
    // touchstart prevents the synthetic click so a tap needs its own hit test.
    if (whole && touchPrev) {
      const hit = hitTest(touchPrev.x,touchPrev.y);
      const introduction = hit ? null : introductionAt(touchPrev.x, touchPrev.y);
      if (hit) focusNode(hit);
      else if (introduction) openIntroduction(introduction);
      else if (focusMode) exitFocus();
    }
    pointerDown = false;
    isPanning = false;
    touchPrev = null;
    touchPinchDist = null;
  }

  function touch1(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: event.touches[0].clientX - rect.left,
      y: event.touches[0].clientY - rect.top
    };
  }

  function pinchDist(event) {
    const dx = event.touches[0].clientX - event.touches[1].clientX;
    const dy = event.touches[0].clientY - event.touches[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }

  // ---- Focus / camera -----------------------------------------------------------

  function focusNode(node, options = {}) {
    const { recordHistory = true, openDetails = true } = options;
    const actual = nodeMap[node.id] || node;
    if (!actual) return;
    if (isArtizenMode && actual.kind === 'fund' && actual.id !== fundCanopyId) {
      openFundCanopy(actual);
      return;
    }

    if (recordHistory && selectedNode && selectedNode.id !== actual.id) {
      focusHistory.push(selectedNode.id);
      focusHistory = focusHistory.slice(-24);
    }

    selectedNode = actual;
    focusMode = true;
    focusBtn?.classList.add('active');
    focusBtn?.setAttribute('aria-pressed', 'true');
    updateBackButton();
    updateBreadcrumbs();

    if (openDetails) showDetails(actual);

    const target = focusTarget(actual);
    animateCameraTo(target.pan, target.zoom, 620);
    scheduleRender();
  }

  function openFundCanopy(fund) {
    if (!fund || fund.kind !== 'fund') return;
    fundCanopyId = fund.id;
    filterTrack = 'all';
    filterStatus = 'all';
    filterSearch = '';
    if (trackSel) trackSel.value = 'all';
    if (statusSel) statusSel.value = 'all';
    if (searchInput) searchInput.value = '';
    focusHistory = [];
    focusMode = false;
    focusBtn?.classList.remove('active');
    focusBtn?.setAttribute('aria-pressed', 'false');
    buildLayout();
    selectedNode = nodeMap[fund.id] || null;
    if (selectedNode) showDetails(selectedNode);
    updateFundCanopyDescription();
    updateBreadcrumbs();
    updateBackButton();
    applyHomeCamera(true);
    scheduleRender();
  }

  function returnToArtizenCanopy() {
    if (!fundCanopyId) return;
    fundCanopyId = null;
    closeDetails({ clearSelection: true });
    buildLayout();
    updateCanopyDescription();
    applyHomeCamera(true);
    scheduleRender();
  }

  function focusTarget(node) {
    const ids = new Set([node.id]);
    const parentId = parentById[node.id];
    if (parentId) ids.add(parentId);
    (childrenById[node.id] || []).slice(0, 6).forEach((id) => ids.add(id));
    Array.from(descendantCache[node.id] || []).slice(0, 8).forEach((id) => ids.add(id));

    let sx = 0;
    let sy = 0;
    let weight = 0;

    [...ids].forEach((id) => {
      const candidate = nodeMap[id];
      if (!candidate) return;
      const w = id === node.id ? 3 : 1;
      sx += candidate.x * w;
      sy += candidate.y * w;
      weight += w;
    });

    const centerX = weight ? sx / weight : node.x;
    const centerY = weight ? sy / weight : node.y;
    const area=mapArea();
    const targetZoom = area.height<ch() ? 1.65 : clamp(1.45 + Math.max(0, 3 - Math.min(node.depth, 3)) * 0.38, 1.45, 3.3);
    if (whole && node.kind==='creator' && area.height>200) {
      const group=[node,...relationEdges.filter(e=>e.source===node && e.type==='creator-associated').map(e=>e.target)];
      const xs=group.map(n=>n.x), ys=group.map(n=>n.y);
      const left=Math.min(...xs), right=Math.max(...xs), top=Math.min(...ys), bottom=Math.max(...ys);
      const z=clamp(Math.min((area.width-170)/Math.max(1,right-left),(area.height-136)/Math.max(1,bottom-top)),minZoom(),targetZoom);
      return {zoom:z,pan:{x:-(left+right)*z/2+(area.width-cw())/2,y:-(top+bottom)*z/2+(area.height-ch())/2}};
    }

    return {
      zoom: targetZoom,
      pan: {
        x: -centerX * targetZoom+(area.width-cw())/2,
        y: -centerY * targetZoom+(area.height-ch())/2
      }
    };
  }

  function goToPreviousFocus() {
    while (focusHistory.length) {
      const previousId = focusHistory.pop();
      if (nodeMap[previousId]) {
        focusNode(nodeMap[previousId], { recordHistory: false, openDetails: true });
        updateBackButton();
        return;
      }
    }
    updateBackButton();
  }

  function exitFocus(options = {}) {
    const { keepHistory = true } = options;
    focusMode = false;
    selectedNode = null;
    focusBtn?.classList.remove('active');
    focusBtn?.setAttribute('aria-pressed', 'false');
    if (!keepHistory) focusHistory = [];
    closeDetails({ clearSelection: false, preserveFocusState: false });
    updateBackButton();
    updateBreadcrumbs();
    scheduleRender();
  }

  function resetView(animate) {
    focusHistory = [];
    focusMode = false;
    selectedNode = null;
    focusBtn?.classList.remove('active');
    focusBtn?.setAttribute('aria-pressed', 'false');
    closeDetails({ clearSelection: false, preserveFocusState: true });
    updateBackButton();
    updateBreadcrumbs();
    applyHomeCamera(animate);
  }

  function applyHomeCamera(animate) {
    homeCamera = computeHomeCamera();
    if (animate) {
      animateCameraTo(homeCamera.pan, homeCamera.zoom, 520);
    } else {
      cameraAnimation = null;
      pan = { ...homeCamera.pan };
      zoom = homeCamera.zoom;
      scheduleRender();
    }
  }

  function computeHomeCamera() {
    if (!nodes.length) {
      return { pan: { x: 0, y: 0 }, zoom: 1 };
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    if (whole && (!fundCanopyId || !nodeMap[fundCanopyId])) {
      const points = nodes.map(n=>connectionPositions.get(editionHosts.get(n.id) || n.id));
      const sx=points.map(p=>p.x), sy=points.map(p=>p.y);
      minX=Math.min(...sx); maxX=Math.max(...sx);
      minY=Math.min(...sy); maxY=Math.max(...sy);
      const pad=nodes.length<15 ? 68 : 18;
      const z=clamp(Math.min((cw()-2*pad)/Math.max(1,maxX-minX),(ch()-2*pad)/Math.max(1,maxY-minY)),minZoom(),1.05);
      return {zoom:z,pan:{x:-(maxX+minX)*z/2,y:-(maxY+minY)*z/2}};
    }
    nodes.forEach((node) => {
      minX = Math.min(minX, node.x - node.size - 40);
      minY = Math.min(minY, node.y - node.size - 40);
      maxX = Math.max(maxX, node.x + node.size + 40);
      maxY = Math.max(maxY, node.y + node.size + 40);
    });

    const W = Math.max(1, cw());
    const H = Math.max(1, ch());
    const width = maxX - minX + 160;
    const height = maxY - minY + 180;
    const topInset = isAgencyMode || isRadarMode ? Math.min(H * 0.55,
      document.querySelector('.spiral-toolbar').getBoundingClientRect().bottom - canvas.getBoundingClientRect().top + 30) : 0;
    const fitZoom = clamp(Math.min(W / width, (H - topInset) / height), MIN_ZOOM, 1.05);
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;

    return {
      zoom: fitZoom,
      pan: {
        x: -centerX * fitZoom,
        y: -centerY * fitZoom + topInset / 2
      }
    };
  }

  function zoomAtViewportCenter(factor) {
    zoomAtScreenPoint(cw() / 2, ch() / 2, factor, { animate: true });
  }

  function zoomAtScreenPoint(mx, my, factor, options = {}) {
    const { animate = false, duration = 240 } = options;
    const targetZoom = clamp(zoom * factor, minZoom(), MAX_ZOOM);
    const world = screenToWorld(mx, my);
    const targetPan = {
      x: mx - cw() / 2 - world.x * targetZoom,
      y: my - ch() / 2 - world.y * targetZoom
    };

    if (animate) animateCameraTo(targetPan, targetZoom, duration);
    else {
      zoom = targetZoom;
      pan = targetPan;
      scheduleRender();
    }
  }

  function animateCameraTo(targetPan, targetZoom, duration) {
    cameraAnimation = {
      fromPan: { ...pan },
      toPan: { ...targetPan },
      fromZoom: zoom,
      toZoom: clamp(targetZoom, minZoom(), MAX_ZOOM),
      start: performance.now(),
      duration: whole && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : duration
    };
    scheduleRender();
  }

  function stepCameraAnimation(now) {
    if (!cameraAnimation) return false;
    const elapsed = now - cameraAnimation.start;
    const t = cameraAnimation.duration <= 0 ? 1 : clamp(elapsed / cameraAnimation.duration, 0, 1);
    const eased = 1 - Math.pow(1 - t, 3);

    pan = {
      x: lerp(cameraAnimation.fromPan.x, cameraAnimation.toPan.x, eased),
      y: lerp(cameraAnimation.fromPan.y, cameraAnimation.toPan.y, eased)
    };
    zoom = lerp(cameraAnimation.fromZoom, cameraAnimation.toZoom, eased);

    if (t >= 1) {
      cameraAnimation = null;
      return false;
    }
    return true;
  }

  // ---- Tooltip ------------------------------------------------------------------

  function showTooltip(node, mx, my) {
    if (!tooltipEl) return;
    const connCount = isArtizenMode
      ? (allNeighborIds[node.id]?.size || 0)
      : adjacency[node.id] ? adjacency[node.id].size : 0;
    if (isArtizenMode) {
      tooltipEl.innerHTML =
        `<strong>${escHtml(node.name)}</strong>` +
        `<span class="tip-track" style="color:${TRACK_COLORS[node.track] || '#94a3b8'}">${escHtml(node.radarLabel || capitalize(node.kind))}</span>` +
        `<span>${connCount} recorded connection${connCount === 1 ? '' : 's'}</span>`;
      tooltipEl.classList.add('visible');
      moveTooltip(mx, my);
      return;
    }
    tooltipEl.innerHTML =
      `<strong>${escHtml(node.name)}</strong>` +
      `<span class="tip-track" style="color:${TRACK_COLORS[node.track] || '#94a3b8'}">${escHtml(node.track)}</span>` +
      `<span>${capitalize(node.status)} &middot; ${Math.round(progressPct(node))}% funded</span>` +
      `<span>${node.stewards} steward${node.stewards !== 1 ? 's' : ''}` +
      (connCount ? ` &middot; ${connCount} connection${connCount !== 1 ? 's' : ''}` : '') +
      `</span>`;
    tooltipEl.classList.add('visible');
    moveTooltip(mx, my);
  }

  function moveTooltip(mx, my) {
    if (!tooltipEl) return;
    const W = cw();
    const H = ch();
    const offset = 16;
    const ttW = 230;
    const ttH = 84;
    const gap = hoveredNode?.kind === 'creator' && hoveredNode.creatorCid && !hoveredNode.creatorDraft ? 135 : offset;
    const spaceRight = mx + gap + ttW <= W, spaceLeft = mx - gap - ttW >= 0;
    const left = spaceRight ? mx + gap : spaceLeft ? mx - gap - ttW : Math.max(0, Math.min(mx, W - ttW));
    const dy = (spaceRight || spaceLeft) ? offset : gap;
    const top = my + dy + ttH > H ? Math.max(0, my - dy - ttH) : my + dy;
    tooltipEl.style.left = left + 'px';
    tooltipEl.style.top = top + 'px';
  }

  function hideTooltip() {
    tooltipEl?.classList.remove('visible');
  }

  // ---- Details panel ------------------------------------------------------------

  function isProjectPanel(node) {
    return !archiveOnly && !isAgencyMode && !!(node.officeProject || node.creatorProjectKey);
  }
  function showDetails(node) {
    const creator = node.kind === 'creator' && !!node.creatorRecord;
    const project = isProjectPanel(node);
    const agency = project && node.officeProject?.role==='umbrella';
    const heading = node.radar ? 'On The Radar' : agency ? 'Agency creator' : creator ? 'Decent Creator' : project ? 'Decent Project' : node.contract ? 'Base contract' : node.github ? 'GitHub repository' : 'Project details';
    detailsPanel.querySelector('.details-header h3').textContent = heading;
    detailsPanel.setAttribute('aria-label', heading);
    document.getElementById('close-details').setAttribute('aria-label', `Close ${heading}`);
    document.getElementById('share-details-view').hidden = creator || project;
    document.getElementById('share-details-status').textContent = '';
    if (node.radar) {
      window.CanopyRadar.panel(detailsContentEl,node,allEntitiesById,allAssociations);
      detailsPanel.classList.add('open');
      detailsPanel.setAttribute('aria-hidden','false');
      return;
    }
    if (project) {
      // Visit-scoped holding controls live in the updating tree and edition
      // sections, not in a project disclosure that outlives its balance check.
      detailsContentEl.innerHTML = window.CanopyProjectPanel.render(node, { projects:allProjects, associations:allAssociations.filter(e=>!e.balanceOrigin) });
      detailsPanel.classList.add('open');
      detailsPanel.setAttribute('aria-hidden', 'false');
      window.CanopyProjectPanel.mount(detailsContentEl,node);
      window.CanopyProjectArt.mount(detailsContentEl,node);
      if (agency) window.CanopyProjectPanel.updateAgencySeries(detailsContentEl,node,{projects:allProjects,associations:allAssociations});
      if (treePanel && !node.creatorDraft) { treePanel.mountTreePanel(detailsContentEl,!agency); updateCreatorPaths(); }
      return;
    }
    showDetailsContent(node);
    if (isCreatorMode && node.contract) return;
    window.CanopySupporterDNFTs?.mount(detailsContentEl, node);
    window.CanopyRepositoryActivityUI?.mount(detailsContentEl, node);
    window.CanopyPublicSourceUI?.mount(detailsContentEl, node);
    if (node.kind !== 'repository') graphIdentity?.mount(detailsContentEl, node);
    if (!creator && node.creatorRecord) {
      for (const [selector, title] of [
        [':scope > figure', 'Saved project / creator artwork'],
        ['[data-project-ens]', 'ENS records & website controls']
      ]) {
        const content = detailsContentEl.querySelector(selector);
        if (!content || content.parentElement.dataset.identityDetails) continue;
        const disclosure = document.createElement('details'), summary = document.createElement('summary');
        disclosure.dataset.identityDetails = 'true'; disclosure.className = 'details-group';
        summary.textContent = title;
        content.before(disclosure); disclosure.append(summary, content);
      }
    }
  }

  function showDetailsContent(node) {
    if (!detailsPanel || !detailsContentEl) return;

    const color = TRACK_COLORS[node.track] || '#94a3b8';
    if (isAgencyMode) {
      detailsContentEl.innerHTML = window.CanopyAgencyMap.render(
        node, allEntitiesById, allAssociations, escHtml, window.GTPAgencyDataAdapter
      );
      detailsPanel.classList.add('open');
      detailsPanel.setAttribute('aria-hidden', 'false');
      return;
    }
    if (isArtizenMode) {
      showArtizenDetails(node, color);
      if (treePanel && !node.creatorDraft && ['contract','repository','edition','fund'].includes(node.kind)) {
        treePanel.mountTreePanel(detailsContentEl,true); updateCreatorPaths();
      }
      return;
    }
    const progress = Math.round(progressPct(node));
    const gap = Math.max(0, (node.goal || 0) - (node.raised || 0));
    const matchFunding = typeof node.matchFunding === 'number' ? node.matchFunding : null;
    const communityRaised = typeof node.communityRaised === 'number' ? node.communityRaised : null;
    const parentId = parentById[node.id];
    const children = (childrenById[node.id] || []).map((id) => nodeMap[id]).filter(Boolean);
    const neighbours = [...(adjacency[node.id] || [])]
      .map((id) => nodeMap[id])
      .filter(Boolean)
      .filter((candidate) => candidate.id !== parentId && !children.some((child) => child.id === candidate.id));

    const parentHtml = parentId && nodeMap[parentId]
      ? `<div class="details-group">
          <h3>Parent branch</h3>
          <ul>
            <li style="border-left:3px solid ${TRACK_COLORS[nodeMap[parentId].track] || '#94a3b8'}">${escHtml(nodeMap[parentId].name)}</li>
          </ul>
        </div>`
      : '';

    const childHtml = children.length
      ? `<div class="details-group">
          <h3>Descendants (${children.length})</h3>
          <ul>${children.slice(0, 8).map((child) =>
            `<li style="border-left:3px solid ${TRACK_COLORS[child.track] || '#94a3b8'}">${escHtml(child.name)}</li>`
          ).join('')}</ul>
        </div>`
      : '';

    const assocHtml = neighbours.length
      ? `<div class="details-group">
          <h3>Shared stewardship + domain links (${neighbours.length})</h3>
          <ul>${neighbours.slice(0, 8).map((neighbour) =>
            `<li style="border-left:3px solid ${TRACK_COLORS[neighbour.track] || '#94a3b8'}">${escHtml(neighbour.name)} <small>· ${escHtml(relationLabel(node.id, neighbour.id))}</small></li>`
          ).join('')}</ul>
        </div>`
      : '';

    const repoLink = safeUrl(node.repoUrl)
      ? `<a href="${escAttr(safeUrl(node.repoUrl))}" target="_blank" rel="noreferrer">Repository ↗</a>`
      : '';
    const artizenLink = safeUrl(node.artizenUrl)
      ? `<a href="${escAttr(safeUrl(node.artizenUrl))}" target="_blank" rel="noreferrer">Artizen ↗</a>`
      : '';
    const linksHtml = repoLink || artizenLink ? `<div class="details-links">${repoLink}${artizenLink}</div>` : '';
    const seasonMeta = node.seasonTitle ? `<span>${escHtml(node.seasonTitle)}</span>` : '';
    const phaseMeta = node.phase ? `<span>${escHtml(capitalize(node.phase))} phase</span>` : '';
    const outcomeMeta = node.fundingOutcome ? `<span>${escHtml(capitalize(node.fundingOutcome))} outcome</span>` : '';
    const fundingFlowMeta = [
      communityRaised != null ? `<span>Community ${formatCurrency(communityRaised)}</span>` : '',
      matchFunding != null ? `<span>Match ${formatCurrency(matchFunding)}</span>` : ''
    ].join('');

    detailsContentEl.innerHTML =
      `<p class="details-track" style="color:${color}">${escHtml(node.track)}</p>` +
      `<h2 class="details-title">${escHtml(node.name)}</h2>` +
      `<div class="details-priority">` +
        `<h3>Season status</h3>` +
        `<p>${escHtml(primaryAction(node))}</p>` +
      `</div>` +
      `<p class="details-desc">${escHtml(node.description || '')}</p>` +
      `<div class="details-meta">` +
        `<span class="badge badge-${node.status}">${capitalize(node.status)}</span>` +
        seasonMeta +
        phaseMeta +
        outcomeMeta +
        `<span>${node.stewards} steward${node.stewards !== 1 ? 's' : ''}</span>` +
        `<span>Updated ${escHtml(node.lastUpdate)}</span>` +
        fundingFlowMeta +
      `</div>` +
      `<div class="details-funding">` +
        `<div class="funding-bar-track">` +
          `<div class="funding-bar-fill" style="width:${progress}%;background:${color}"></div>` +
        `</div>` +
        `<p>${formatCurrency(node.raised)} / ${formatCurrency(node.goal)} &middot; ${progress}%` +
          (gap > 0 ? ` &middot; ${formatCurrency(gap)} remaining` : ' &middot; Goal reached') +
        `</p>` +
        `<p>${escHtml(node.publicUpdate || '')}</p>` +
      `</div>` +
      parentHtml +
      childHtml +
      assocHtml +
      linksHtml;

    detailsPanel.classList.add('open');
    detailsPanel.setAttribute('aria-hidden', 'false');
  }

  function repoReferences(node) {
    const refs = allAssociations.filter(a=>a.type==='repository-reference' && [a.source,a.target].includes(node.id));
    if (!refs.length) return '';
    return `<h3>References between repos</h3><ul>${refs.map(a=>{
      const outgoing=a.source===node.id, other=allEntitiesById[outgoing?a.target:a.source];
      const items=a.evidence.map(ev=>`<small><a href="${escAttr(safeUrl(ev.url))}" target="_blank" rel="noopener noreferrer">${escHtml(ev.label)} · ${escHtml(ev.date.slice(0,10))} ↗</a></small>`).join('');
      return `<li>${outgoing?'References':'Referenced by'} <button class="related-entity" type="button" data-related-node="${escAttr(other.id)}">${escHtml(other.name)}</button>${items}</li>`;
    }).join('')}</ul>`;
  }
  function updateCreatorPaths() {
    const section = detailsContentEl.querySelector('[data-creator-paths]');
    if (!section || !treePanel || !selectedNode) return;
    const block = treeBalanceBlocks?.get(selectedNode.id);
    const status = [treePurchaseThrough != null ? `Purchases checked through Base block ${treePurchaseThrough}.` : 'Purchase history unknown or out of date.',
      treeReceiptCoverage ? 'Live project receipts: limited reader coverage.' : 'Live project receipts unavailable or out of date.',
      window.CanopyLedgerThreads?.historyNote() || 'Indexed payout history unavailable.',
      ...(section.hasAttribute('data-agency-network-tree') || section.hasAttribute('data-agency-only') ? [] : [block != null ? `Signer balances checked at Base block ${block}.` : 'Current signer holdings unknown.',
      'Only editions identified in a recently opened creator panel can add holding paths.'])].join(' ');
    treePanel.updateTreePanel(section,selectedNode.id,allAssociations,allEntitiesById,status);
  }
  function supporterLinks(node) {
    const supportEdges = allAssociations.filter(e => (['purchased-edition','edition-of','issued-by'].includes(e.type) && (!e.balanceOrigin || node.kind === 'edition') ||
      node.kind === 'edition' && ['held-edition','received-edition'].includes(e.type) || ['supports-project','agency-mint-share'].includes(e.type)) && (e.source === node.id || e.target === node.id));
    return supportEdges.length ? `<section class="details-group"><h3>Supporter connections</h3><ul>${supportEdges.map(edge => {
      const outgoing = edge.source === node.id, other = allEntitiesById[outgoing ? edge.target : edge.source];
      if (edge.type==='agency-mint-share') return `<li><button type="button" class="related-entity" data-related-node="${escHtml(other.id)}">Agency mint share · ${escHtml(other.name)}</button>
        <small>${escHtml(edge.note)} <a href="https://basescan.org/tx/${escHtml(edge.receipt)}#eventlog" target="_blank" rel="noopener noreferrer">Base receipt ↗</a></small></li>`;
      const label = edge.type === 'purchased-edition' ? outgoing ? 'Bought' : 'Supported by' :
        edge.type === 'held-edition' ? outgoing ? 'Observed holding' : 'Held at last balance check by' :
        edge.type === 'received-edition' ? 'Received by' :
        edge.type === 'supports-project' ? outgoing ? 'Supports via edition' : 'Edition supporter' :
        outgoing ? edge.type === 'issued-by' ? 'Issued by' : 'Edition of' : 'Supporter edition';
      return `<li><button type="button" class="related-entity" data-related-node="${escHtml(other.id)}">${label} · ${escHtml(other.name)}</button></li>`;
    }).join('')}</ul></section>` : '';
  }
  function showArtizenDetails(node, color) {
    const supportLinks = supporterLinks(node);
    if (node.kind === 'edition') {
      detailsContentEl.innerHTML = `<p class="details-track">Supporter edition</p><h2 class="details-title" tabindex="-1">${escHtml(node.name)}</h2><div data-project-editions></div><div data-edition-support>${supportLinks}</div><small>Purchases record past sales. A checked balance does not establish how a copy was acquired.</small>`;
      void window.CanopyProjectSales?.edition(detailsContentEl.querySelector('[data-project-editions]'),node.id,
        node.issuer || allEntitiesById[editionHosts.get(node.id)]?.creatorRecord?.wallet);
      detailsContentEl.querySelector('[data-edition-support]').renderedLinks = supportLinks;
      detailsPanel.classList.add('open'); detailsPanel.setAttribute('aria-hidden', 'false'); return;
    }
    if (isCreatorMode && node.contract) {
      const ui = window.CanopyLedgerThreads, graph = {projects:allProjects,associations:allAssociations};
      detailsContentEl.innerHTML = `<article class="weave-panel">${ui.passport(node,graph)}
        <div class="details-links"><a href="https://basescan.org/address/${escAttr(node.contract.address)}" target="_blank" rel="noopener noreferrer">View address on BaseScan ↗</a></div>
        <h3>Linked projects</h3>${ui.section(node,graph)}
        <h3>Repositories documenting this contract</h3>${ui.section(node,graph,'repo-contract')}
        <h3>Creator receipts</h3><div data-ledger-receipts>${ui.receipts(node,graph)}</div>
        <small>A project link is not control of this contract. Router permissions are not GitHub access.</small></article>`;
      window.CanopyProjectArt.mount(detailsContentEl,node);
      detailsPanel.classList.add('open'); detailsPanel.setAttribute('aria-hidden','false'); return;
    }
    if (node.kind === 'repository' && node.github && !node.agencyDetails) {
      const connections = allAssociations.filter(edge => edge.type === 'repository-link' && edge.target === node.id);
      detailsContentEl.innerHTML = `<article class="weave-panel"><p class="details-track">Public code repository</p>
        <h2 class="details-title">${escHtml(node.name)}</h2>
        <p class="details-muted">Projects can share source code without sharing owners. Each link names its source; none establishes GitHub membership.</p>
        <div class="details-links"><a href="${escAttr(safeUrl(node.repoUrl))}" target="_blank" rel="noopener noreferrer">Open GitHub repository</a></div>
        <div class="details-group"><h3>Linked projects (${connections.length})</h3><ul>${connections.map(edge =>
          `<li><button type="button" class="related-entity" data-related-node="${escAttr(edge.source)}">${escHtml(allEntitiesById[edge.source]?.name || edge.source)}</button><small>${window.CanopyLedgerThreads.sources(edge)}</small></li>`
        ).join('')}</ul></div><h3>Documented Base contracts</h3>${window.CanopyLedgerThreads.section(node,{projects:allProjects,associations:allAssociations},'repo-contract')}<div data-repo-references>${repoReferences(node)}</div></article>`;
      detailsPanel.classList.add('open');
      detailsPanel.setAttribute('aria-hidden', 'false');
      return;
    }
    if (node.creatorRecord) {
      const image = window.DecentCreatorImages.imageUrl(safeUrl(node.image));
      const creator = node.kind === 'creator';
      const ledger = creator && isCreatorMode && !node.creatorDraft ? `<details class="details-group" name="creator-public-project"><summary>Project ledger connections</summary><div data-ledger-receipts>${window.CanopyLedgerThreads.receipts(node,{projects:allProjects})}</div></details>` : '';
      detailsContentEl.innerHTML = creator ? window.DecentCreators.renderDetails(node, escHtml) + ledger + supportLinks :
        `<p class="details-track" style="color:${color}">Decent ${escHtml(capitalize(node.kind))}</p>` +
        (image ? `<figure class="${node.kind === 'creator' ? 'details-avatar' : 'details-artwork'}"><img data-creator-image src="${escAttr(image)}" alt="${escAttr(node.name)}" loading="${node.kind === 'creator' ? 'eager' : 'lazy'}" referrerpolicy="no-referrer" /></figure>` : '') +
        `<h2 class="details-title">${escHtml(node.name)}</h2><p class="details-desc">${escHtml(node.description)}</p>` +
        supportLinks + window.DecentCreators.renderDetails(node, escHtml);
      window.DecentENS?.mount(detailsContentEl);
      window.CanopyEnsHome?.mount(detailsContentEl);
      window.CanopyProjectPanel?.siteFavicons(detailsContentEl);
      if (creator) window.CanopyCreatorPortfolio?.mount(detailsContentEl);
      else {
        void window.CanopyProjectSales?.mount(detailsContentEl);
        window.CanopyMintedSeries?.mount(detailsContentEl);
      }
      if (tree && creator && !node.creatorDraft && window.DecentCreatorRecords.CID.test(node.creatorCid || '')) {
        treePanel.mountTreePanel(detailsContentEl); updateCreatorPaths();
      }
      detailsPanel.classList.add('open');
      detailsPanel.setAttribute('aria-hidden', 'false');
      return;
    }
    const neighbourIds = [...(allNeighborIds[node.id] || [])];
    const neighbours = neighbourIds
      .map((id) => nodeMap[id] || allEntitiesById[id])
      .filter(Boolean)
      .sort((a, b) => a.name.localeCompare(b.name));
    let linksHtml = safeUrl(node.artizenUrl)
      ? `<div class="details-links"><a href="${escAttr(safeUrl(node.artizenUrl))}" target="_blank" rel="noreferrer">${node.dataState === 'not-in-feed' ? 'Search Artizen ↗' : 'Artizen record ↗'}</a></div>`
      : '';
    if (safeUrl(node.artizenPageUrl)) {
      linksHtml += `<div class="details-links"><a href="${escAttr(safeUrl(node.artizenPageUrl))}" target="_blank" rel="noopener noreferrer">${node.kind === 'creator' ? 'Artizen profile' : node.kind === 'fund' ? 'Artizen fund page' : 'Artizen project page'} ↗</a></div>`;
    }
    const curatedLinks = (node.curatedLinks || []).filter(link => safeUrl(link.url));
    let curatedLinksHtml = '';
    if (curatedLinks.length) {
      curatedLinksHtml = `<div class="details-group curated-links"><h3>Creator-curated links</h3><ul>${curatedLinks.map(link => `<li><a href="${escAttr(safeUrl(link.url))}" target="_blank" rel="noopener noreferrer">${/discord/i.test(link.url) ? '💬 ' : /^https:\/\/github\.com\//i.test(link.url) ? '🛠️ ' : '🌐 '}${escHtml(link.label)} ↗</a>${link.note ? `<small>${escHtml(link.note)}</small>` : ''}</li>`).join('')}</ul><p class="participation-card-note">${node.status === 'community-verified' ? 'Public links from the creator’s airdrop claim.' : 'Public links curated by the creator in DecentCanopy.'}</p></div>`;
    }
    if (safeUrl(node.websiteUrl)) {
      linksHtml += `<div class="details-links"><a href="${escHtml(safeUrl(node.websiteUrl))}" target="_blank" rel="noopener noreferrer">Website: ${escHtml(new URL(node.websiteUrl).hostname)} ↗</a><p class="participation-card-note">Local participant website draft · unverified</p></div>`;
    }
    linksHtml += `<button type="button" class="toolbar-btn" data-edit-website="${escHtml(node.id)}">Edit website / wallet / location</button>`;
    const walletInfo = node.publicWallet;
    const network = walletInfo && window.CanopyParticipationModel.networks[walletInfo.chainId];
    const walletHtml = network
      ? `<div class="details-group"><h3>Public ledger link · ${escHtml(network.name)}</h3><div class="details-links"><a href="${network.explorer}/address/${walletInfo.address}" target="_blank" rel="noopener noreferrer">${escHtml(walletInfo.address)} ↗</a></div><p class="participation-card-note">${node.communityVerification?.method === 'base-art-mint' ? 'Artizen wallet: Artizen ART was minted to it on Base. This does not prove who controls it, and it is not proof of personal wealth.' : 'Participant-declared wallet association. Ownership and Artizen identity unverified; not proof of purchases or personal wealth.'}</p><button class="toolbar-btn" type="button" data-read-wallet="${escHtml(node.id)}">Read public native balance (provider request)</button></div>` : '';
    const place = node.sharedLocation;
    const locationHtml = place
      ? `<div class="details-group"><h3>Opt-in location</h3><p>${escHtml(place.label)} · ${escHtml(place.precision)}${place.latitude != null ? ` · ${place.latitude}, ${place.longitude}` : ''}</p><p class="participation-card-note">${place.precision === 'space' ? 'Symbolic space placement, not an astronomical coordinate.' : (node.communityVerification ? 'Shared publicly by the creator in their airdrop claim; rounded and unverified.' : 'Participant-declared location; local only and unverified.')}</p></div>` : '';
    const verify = node.communityVerification;
    const verificationHtml = verify
      ? `<div class="details-group community-verification"><h3>${verify.method === 'base-art-mint' ? '✅ Artizen wallet verified on Base' : '🤝 Maintainer-approved community creator'}</h3>${verify.method === 'base-art-mint' ? `<p>${escHtml(Number(verify.artMinted || 0).toLocaleString(undefined, { maximumFractionDigits: 0 }))} ART minted to this wallet by Artizen funding${verify.firstMintTx ? ` · <a href="https://basescan.org/tx/${escAttr(verify.firstMintTx)}" target="_blank" rel="noopener noreferrer">first mint ↗</a>` : ''}</p>` : ''}<p class="participation-card-note">Joined the canopy via ${/^[\w.-]+\/[\w.-]+#\d+$/.test(verify.claimIssue || '') ? `<a href="https://github.com/${escAttr(verify.claimIssue.replace('#', '/issues/'))}" target="_blank" rel="noopener noreferrer">claim ${escHtml(verify.claimIssue.split('#')[1] ? '#' + verify.claimIssue.split('#')[1] : verify.claimIssue)}</a>` : 'a public claim'} ${verify.github ? `by GitHub @${escHtml(verify.github)}` : `in the app, signed by wallet ${escHtml(String(verify.signer || '').slice(0, 6))}…${escHtml(String(verify.signer || '').slice(-4))}`}${verify.checkedAt ? ` · checked ${escHtml(String(verify.checkedAt).slice(0, 10))}` : ''}. Project links are self-declared.</p></div>` : '';
    const importedFunding = node.funding
      ? `<div class="details-funding"><strong>${formatCurrency(node.funding.raised)} raised / ${formatCurrency(node.funding.goal)} goal</strong><p>Season ${node.funding.season} · as of ${escHtml(node.funding.asOf)} · USD</p><p class="participation-card-note">Participant-reported, unverified; not live. Brightness reflects reported raised USD, not creator wealth.</p></div>` : '';
    const stats = node.publicStats;
    const publicStatsHtml = stats
      ? `<div class="details-funding details-funding--public"><strong>${formatCurrency(stats.total)} total on Artizen</strong>${stats.boosts ? `<p>${stats.boosts.toLocaleString()} boosts · ${formatCurrency(stats.bonus || 0)} boost bonus</p>` : ''}${stats.season7Submissions && stats.season7Submissions.length ? `<p>Season ${stats.season} submissions${stats.submissionStatus === 'pending' ? ' (pending review, not membership)' : ''}: ${stats.season7Submissions.map(escHtml).join(', ')}</p>` : ''}<p class="participation-card-note">${escHtml(stats.source)} · captured ${escHtml(stats.capturedAt)} · USD. Not a live feed.</p></div>` : '';
    const curationNoteHtml = node.curationNote ? `<p class="details-muted">${escHtml(node.curationNote)}</p>` : '';
    const events = node.participationEvents || [];
    const boosts = events.filter(event => event.type === 'boost' && event.actor === node.id);
    const boostTotal = boosts.reduce((sum, event) => sum + event.amount, 0);
    const boostTargets = [...new Set(boosts.map(event => event.target))].map(id => {
      const total = boosts.filter(event => event.target === id).reduce((sum, event) => sum + event.amount, 0);
      return `<li>${escHtml(allEntitiesById[id]?.name || id)}: ${total.toLocaleString()} reported boosts</li>`;
    }).join('');
    const activityHtml = events.length
      ? `<div class="details-group"><h3>Imported activity · not live</h3><p class="participation-card-note">Participant-reported, unverified. Coverage: ${escHtml(node.importCoverage)}. Not a verified lifetime tally.</p>${node.kind === 'creator' ? `<p>${boostTotal.toLocaleString()} reported boosts across this import</p><ul>${boostTargets}</ul>` : ''}<ul>${events.slice(-20).reverse().map(event => `<li>${escHtml(event.date)} · ${escHtml(event.type)} · ${event.type === 'purchase' ? formatCurrency(event.amount) : event.amount.toLocaleString()}${event.actor ? ' · reported actor: ' + escHtml(allEntitiesById[event.actor]?.name || event.actor) : ' · no actor attributed'}</li>`).join('')}</ul>${events.length > 20 ? '<p>Showing the latest 20 records. Export local data for the full history.</p>' : ''}</div>` : '';
    const tagsHtml = node.tags && node.tags.length
      ? `<div class="details-group"><h3>Tags</h3><p class="details-tags">${node.tags.slice(0, 18).map((tag) => `<span>${escHtml(tag)}</span>`).join('')}</p></div>`
      : '';
    const associationRows = neighbours.slice(0, 24).map((neighbour) => {
      const matchingEdges = allAssociations.filter((edge) =>
        (edge.source === node.id && edge.target === neighbour.id)
        || (edge.source === neighbour.id && edge.target === node.id)
      );
      const edgeNotes = matchingEdges.map((edge) => {
        const details = [edge.type.replace(/-/g, ' ')];
        if (edge.seasonNumbers && edge.seasonNumbers.length) {
          details.push('season ' + edge.seasonNumbers.slice().sort((a, b) => a - b).join(', '));
        }
        if (edge.records > 1) details.push(edge.records + ' source records');
        if (edge.createdAt) details.push('latest record ' + edge.createdAt.slice(0, 10));
        if (edge.sourceLabel) details.push(edge.sourceLabel);
        if (edge.note) details.push(edge.note);
        return details.join(' · ');
      });
      const connectionText = [...new Set(edgeNotes)].join(' / ') || 'Associated';
      return `<li><button type="button" class="related-entity" data-related-node="${escAttr(neighbour.id)}" style="--entity-color:${TRACK_COLORS[neighbour.track] || '#94a3b8'}"><strong>${escHtml(neighbour.name)}</strong><small>${escHtml(connectionText)}</small></button></li>`;
    }).join('');
    const associationsHtml = neighbours.length
      ? `<div class="details-group"><h3>Recorded connections (${neighbours.length})</h3><ul>${associationRows}</ul>${neighbours.length > 24 ? `<p class="details-muted">Showing 24 of ${neighbours.length}. Use the search box to find a specific connection.</p>` : ''}</div>`
      : '';
    const recordLabel = node.dataState === 'not-in-feed'
      ? '<p class="data-provenance data-provenance--curated">Curator-curated entry · no exact-name match in the latest Artizen index</p>'
      : `<p class="data-provenance">${escHtml(node.sourceLabel || 'Artizen public graph snapshot')}${node.generatedAt ? ` · snapshot ${escHtml(node.generatedAt.slice(0, 10))}` : ''}</p>`;
    const valueHtml = node.kind === 'fund' && node.available !== null
      ? `<div class="details-funding"><p>Available funds reported by Artizen: <strong>${formatCurrency(node.available)}</strong></p></div>`
      : '';
    const fundCanopyHtml = node.kind === 'fund' && node.id !== fundCanopyId
      ? `<button type="button" class="fund-canopy-explore" data-fund-canopy="${escAttr(node.id)}">Explore this fund canopy <span aria-hidden="true">↗</span><small>See its projects, related funds, and connected creators</small></button>`
      : '';
    const returnCanopyHtml = fundCanopyId
      ? '<button type="button" class="fund-canopy-return" data-return-artizen>← All Artizen projects and funds</button>'
      : '';
    const availableNotes = node.id.startsWith('local-creator:')
      ? '<p class="details-muted">Locally imported creator. A connected wallet does not verify this identity, Artizen account, or ownership.</p>'
      : node.kind === 'creator'
      ? `<p class="details-muted">Creator profile records are not included in the Artizen public graph feed. ${node.status === 'community-verified' ? 'This creator joined through a public airdrop claim on GitHub.' : 'This creator node and its links were added locally at the creator’s request.'}</p>`
      : node.kind === 'project' && node.dataState !== 'not-in-feed'
        ? `<p class="details-muted">The public graph feed does not report project fundraising totals, creator identities, or artifact purchases${node.publicStats ? ' (the total above is a separate dated capture of the public Artizen page)' : ''}. A connection means the relationship label shown below; it is not proof of a ledger transaction.</p>`
        : '';

    const accountHtml = node.kind === 'creator'
      ? '<div class="details-group"><h3>Your next chapter</h3><p>This is a historical creator card. Create a separate wallet-authorized Decent Creator profile to record your projects, progress and experiences without changing the archive.</p><button class="toolbar-btn" type="button" data-creator-open>Create / edit my Decent Creator</button></div>'
      : '';

    const imageUrl = safeUrl(node.image);
    const pageUrl = safeUrl(node.artizenPageUrl);
    const pageLabel = node.kind === 'creator' ? 'Artizen profile' : node.kind === 'fund' ? 'Artizen fund page' : 'Artizen project page';
    const linkImage = (img) => pageUrl
      ? `<a class="details-image-link" href="${escAttr(pageUrl)}" target="_blank" rel="noopener noreferrer" title="Open ${escAttr(node.name)} on Artizen">${img}</a>`
      : img;
    const imageHtml = !imageUrl ? '' : node.kind === 'creator'
      ? `<figure class="details-avatar">${linkImage(`<img src="${escAttr(imageUrl)}" alt="${escAttr(node.name)} profile picture${pageUrl ? ` — opens ${pageLabel}` : ''}" referrerpolicy="no-referrer" />`)}<figcaption>${escHtml(node.imageSource || 'Creator-supplied image')}</figcaption></figure>`
      : `<figure class="details-artwork">${linkImage(`<img src="${escAttr(imageUrl)}" alt="${escAttr(node.name)} artwork${pageUrl ? ` — opens ${pageLabel}` : ''}" loading="lazy" referrerpolicy="no-referrer" onerror="this.closest('figure').hidden=true" />`)}<figcaption>Artwork · Artizen public index${pageUrl ? ` · <a href="${escAttr(pageUrl)}" target="_blank" rel="noopener noreferrer">${pageLabel} ↗</a>` : ''}</figcaption></figure>`;

    detailsContentEl.innerHTML =
      `<p class="details-track" style="color:${color}">${capitalize(node.kind)}</p>` +
      imageHtml +
      `<h2 class="details-title">${escHtml(node.name)}</h2>` +
      recordLabel +
      (node.id.startsWith('artizen-supplement:')
        ? '<p class="details-muted">Separate public leaderboard capture, not part of the frozen archive. No creator or fund relationships were supplied by this source. Reported totals do not establish whether any payout was or was not made.</p>'
        : '<p class="details-muted">Frozen historical base record. Any supplementary captures are dated and labeled separately. Relationship labels and reported totals do not establish whether any payout was or was not made.</p>') +
      `<p class="details-desc">${escHtml(node.description || '')}</p>` +
      (window.CanopyProjectDetails ? window.CanopyProjectDetails.render(node, escHtml) : '') +
      curationNoteHtml +
      publicStatsHtml +
      (window.ArtizenFinancials ? window.ArtizenFinancials.renderHistory(node.financialCaptures, escHtml, formatCurrency) : '') +
      curatedLinksHtml +
      valueHtml +
      importedFunding +
      verificationHtml +
      walletHtml +
      locationHtml +
      activityHtml +
      fundCanopyHtml +
      returnCanopyHtml +
      tagsHtml +
      availableNotes +
      accountHtml +
      associationsHtml +
      linksHtml;

    detailsPanel.classList.add('open');
    detailsPanel.setAttribute('aria-hidden', 'false');
  }

  function closeDetails(options = {}) {
    const { clearSelection = true, preserveFocusState = false } = options;
    detailsPanel?.classList.remove('open');
    detailsPanel?.setAttribute('aria-hidden', 'true');
    if (clearSelection) selectedNode = null;
    if (!preserveFocusState) {
      focusMode = false;
      focusBtn?.classList.remove('active');
      focusBtn?.setAttribute('aria-pressed', 'false');
    }
    updateBreadcrumbs();
    scheduleRender();
  }

  // ---- Breadcrumbs + filters ----------------------------------------------------

  function clearAgencyFilters() {
    agencyLens = 'all';
    document.getElementById('agency-lens').value = 'all';
    filterTrack = 'all';
    filterStatus = 'all';
    filterSearch = '';
    trackSel.value = 'all';
    statusSel.value = 'all';
    searchInput.value = '';
    buildLayout();
  }

  function populateAgencyIndex() {
    document.getElementById('agency-index-control').hidden = false;
    document.getElementById('agency-lens-control').hidden = false;
    document.getElementById('agency-lens').addEventListener('change', event => {
      agencyLens = event.target.value;
      closeDetails({ clearSelection: true });
      filterTrack = 'all';
      filterStatus = 'all';
      filterSearch = '';
      trackSel.value = 'all';
      statusSel.value = 'all';
      searchInput.value = '';
      buildLayout();
      applyHomeCamera(true);
      scheduleRender();
    });
    document.getElementById('agency-overview').addEventListener('click', () => {
      closeDetails({ clearSelection: true });
      detailsContentEl.innerHTML = window.CanopyAgencyMap.overview(allEntitiesById, allAssociations, escHtml, window.GTPAgencyDataAdapter);
      detailsPanel.classList.add('open');
      detailsPanel.setAttribute('aria-hidden', 'false');
      document.getElementById('close-details').focus({ preventScroll: true });
    });
    updateAgencyIndexOptions();
    const index = document.getElementById('agency-index');
    index.addEventListener('change', () => {
      if (!index.value) return;
      clearAgencyFilters();
      focusNode(nodeMap[index.value], { recordHistory: true, openDetails: true });
      document.getElementById('close-details').focus({ preventScroll: true });
    });
  }

  function updateAgencyIndexOptions() {
    const index = document.getElementById('agency-index');
    const value = index.value;
    index.querySelectorAll('optgroup').forEach(group => group.remove());
    for (const kind of ['initiative', 'project', 'repository']) {
      const group = document.createElement('optgroup');
      group.label = capitalize(kind);
      allProjects.filter(node => node.kind === kind).sort((a, b) => a.name.localeCompare(b.name)).forEach(node => {
        const option = document.createElement('option');
        option.value = node.id;
        option.textContent = `${node.name} (${window.GTPAgencyDataAdapter.FOCUS[node.status]})`;
        group.appendChild(option);
      });
      index.appendChild(group);
    }
    index.value = value;
  }

  function populateFilters() {
    if (!trackSel || !statusSel) return;

    const trackLabel = trackSel.closest('.toolbar-filter')?.querySelector('label');
    if (trackLabel) trackLabel.textContent = isArtizenMode ? 'View' : 'Track';
    if (trackSel.options[0]) trackSel.options[0].textContent = isArtizenMode ? 'All entities' : 'All tracks';
    const tracks = [...new Set(allProjects.map((project) => isArtizenMode ? project.kind : project.track))].sort();
    tracks.forEach((track) => {
      const option = document.createElement('option');
      option.value = track;
      option.textContent = track === 'project' ? 'Projects' : track === 'fund' ? 'Funds' : track === 'creator' ? 'Creators'
        : track === 'organization' ? 'Organizations' : track === 'mystery' ? 'Unidentified recipients'
        : track === 'repository' ? 'Repositories' : track === 'contract' ? 'Base contracts' : whole && track==='edition' ? 'Supporter editions' : track;
      trackSel.appendChild(option);
    });

    [...new Set(allProjects.map((project) => project.status))].sort().forEach((status) => {
      const option = document.createElement('option');
      option.value = status;
      option.textContent = isAgencyMode ? window.GTPAgencyDataAdapter.FOCUS[status] : capitalize(status);
      statusSel.appendChild(option);
    });
    if (isAgencyMode) {
      statusSel.closest('.toolbar-filter').querySelector('label').textContent = 'Focus';
      statusSel.setAttribute('aria-label', 'Filter by planning focus');
      statusSel.options[0].textContent = 'All focus levels';
    }
    if (isArtizenMode && !isCreatorMode && !isAgencyMode) statusSel.closest('.toolbar-filter')?.setAttribute('hidden', '');
  }

  function updateCanopyDescription() {
    document.getElementById('canopy-map').value = isAgencyMode ? 'agency'
      : isRadarMode ? 'radar' : isGreenTeaMode ? 'green-tea' : isCreatorMode ? 'creators' : archiveOnly ? 'artizen' : '';
    if (!isArtizenMode) return;
    document.querySelector('.spiral-shell')?.classList.add('artizen-mode');
    if (isAgencyMode) {
      document.querySelector('.spiral-shell').classList.add('agency-mode');
      modeBadgeEl.querySelector('.mode-badge-label').textContent = 'DecentAgency · purpose, repositories & reuse';
      modeBadgeEl.classList.remove('mode-badge--prototype');
      const summary = document.createElement('p');
      summary.textContent = `Capabilities reviewed ${artizenMetrics.generatedAt}. Now: DecentCanopy + DecentBusking. Next: BigNuten. Other projects are inventory, not declared inactive. Offers, needs and candidate crossovers remain curated, not automatically verified compatibility. Public GitHub activity and releases refresh separately on a scheduled snapshot below, not push-based real time or GitHub account verification. Blue solid lines: source-observed; amber dashed: steward-reported; purple dashed: proposed only; gray dashed: unresolved. Heat rings do not change those evidence states. No balance or payout is inferred.`;
      visionNoteEl.replaceChildren(summary);
      visionNoteEl.setAttribute('aria-label', 'DecentAgency scope, focus, and evidence legend');
      document.querySelector('.spiral-status-legend').hidden = true;
      const legend = document.querySelector('.spiral-legend');
      legend.innerHTML = Object.values(window.GTPAgencyDataAdapter.STATES).map(state =>
        `<div class="legend-item"><span class="legend-dot" style="background:${state.color}"></span> ${state.label}${state.dashed ? ' (dashed)' : ' (solid)'}</div>`
      ).join('');
      legend.setAttribute('aria-label', 'Agency relationship evidence legend');
      const graphStatus = document.createElement('p');
      graphStatus.id = 'agency-graph-status';
      graphStatus.setAttribute('role', 'status');
      graphStatus.textContent = 'Connection-aware clusters · project-specific artwork · map checks published connections every minute. Links show offerings and needs, not verified adoption or impact.';
      visionNoteEl.appendChild(graphStatus);
      document.querySelector('.spiral-hint').textContent = 'Connected communities cluster together · Select DecentHead to inspect foundational offerings · Project / repo index supports keyboard navigation';
      document.getElementById('spiral-canvas').setAttribute('aria-label', 'DecentAgency project and repository map; use the project / repo index to open every node without the canvas');
      return;
    }
    if (modeBadgeEl) {
      modeBadgeEl.querySelector('.mode-badge-label').textContent = isGreenTeaMode
        ? 'Green Tea Canopy · curated project cluster'
        : isRadarMode ? 'On The Radar · knowledge & funding' : isCreatorMode ? 'Whole Canopy · Decent Creators'
        : archiveOnly ? 'Artizen archive · frozen historical records'
        : 'DecentCanopy · living creators + historical archive';
      modeBadgeEl.classList.remove('mode-badge--prototype');
      modeBadgeEl.classList.add('mode-badge--artizen');
    }
    if (!visionNoteEl) return;
    if (isRadarMode) {
      window.CanopyRadar.controls(allProjects,visionNoteEl,TRACK_COLORS);
      return;
    }
    if (fundCanopyId) {
      updateFundCanopyDescription();
      return;
    }
    if (isGreenTeaMode) {
      const summary = document.createElement('p');
      summary.textContent =
        'A focused cluster around The Green Tea Party and the projects associated with it. Dashed connections are locally curated; they describe project relationships, not verified transactions.';
      visionNoteEl.replaceChildren(summary);
      visionNoteEl.setAttribute('aria-label', 'Green Tea Canopy scope');
      const hint = document.querySelector('.spiral-hint');
      if (hint) hint.textContent = 'The Green Tea Party project cluster · Click a node to explore its connections';
      const legend = document.querySelector('.spiral-legend');
      if (legend) {
        legend.innerHTML =
          '<div class="legend-item"><span class="legend-dot" style="background:#34d399"></span> Projects</div>' +
          '<div class="legend-item"><span class="legend-dot" style="background:#fbbf24"></span> Curated connections</div>';
        legend.setAttribute('aria-label', 'Green Tea Canopy entity legend');
      }
      return;
    }
    const counts = artizenMetrics?.sourceCounts || {};
    const date = artizenMetrics?.generatedAt ? artizenMetrics.generatedAt.slice(0, 10) : 'date unavailable';
    const summary = document.createElement('p');
    summary.textContent =
      `Frozen Artizen archive · snapshot ${date} · ${counts.projects || 0} projects, ${counts.funds || 0} funds, ` +
      `${counts.relationships || 0} project–fund records. Lines reflect submitted, curated, or funded relationships. ` +
      'No further Artizen updates. None of these records establishes whether payouts were or were not made. ' +
      'New Decent Creator profiles, projects, funding sources and journeys are separate wallet-signed self-reports; signatures prove wallet control, not the truth of claims. Browser-local previews are labeled as drafts. Node size reflects connections, not money.';
    if (isCreatorMode) summary.textContent = 'In Mandala, gold creators sit near their associated projects. The center holds work without a direct creator association; repositories and contracts form the outer rings. Proximity is not ownership. Gold dotted lines show Agency connections, teal lines purchases, sand dots other creator or edition paths. Zoom in or select a blip for more links. Open endpoints for evidence. Local drafts are not public.';
    visionNoteEl.replaceChildren(summary);
    visionNoteEl.setAttribute('aria-label', isCreatorMode ? 'Decent Creators scope and limitations' : 'Artizen data source and limitations');
    const hint = document.querySelector('.spiral-hint');
    if (hint) hint.textContent = 'Zoom to reveal connections · Click a node for source details · Search a project, fund, creator, or tag';
    const legend = document.querySelector('.spiral-legend');
    if (legend && !layerBar) {
      legend.innerHTML =
        '<div class="legend-item"><span class="legend-dot" style="background:#34d399"></span> Projects</div>' +
        '<div class="legend-item"><span class="legend-dot" style="background:#a78bfa"></span> Funds</div>' +
        '<div class="legend-item"><span class="legend-dot" style="background:#fbbf24"></span> Creators / curated links</div>' +
        (isCreatorMode ? '<div class="legend-item"><span class="legend-dot" style="background:#f1bd65"></span> Gold dotted · Agency connection (follow the evidence)</div><div class="legend-item"><span class="legend-dot" style="background:#73ebde"></span> Supporter → edition purchased</div>' : '') +
        (isCreatorMode ? '<div class="legend-item"><span class="legend-dot" style="background:#d9c69e"></span> Dotted · creator paths &amp; edition support (not necessarily a purchase)</div>' : '') +
        (allProjects.some(node => node.kind === 'repository') ? '<div class="legend-item"><span class="legend-dot" style="background:#60a5fa"></span> Repositories · signed or Planning Office links</div>' : '') +
        (isCreatorMode ? '<div class="legend-item"><span class="legend-dot" style="background:#c4b5fd"></span> Base contracts · dashed links are declarations</div>' : '');
      legend.setAttribute('aria-label', isCreatorMode ? 'Decent Creators entity legend' : 'Artizen entity legend');
    }
  }

  function updateFundCanopyDescription() {
    if (!visionNoteEl || !fundCanopyId) return;
    const fund = allEntitiesById[fundCanopyId];
    if (!fund) return;
    const projectIds = new Set(
      allAssociations.flatMap((edge) => {
        if (edge.source === fundCanopyId && allEntitiesById[edge.target]?.kind === 'project') return [edge.target];
        if (edge.target === fundCanopyId && allEntitiesById[edge.source]?.kind === 'project') return [edge.source];
        return [];
      })
    );
    const ids = fundCanopyEntityIds(fundCanopyId);
    const connectedEntities = [...ids].map((id) => allEntitiesById[id]).filter(Boolean);
    const relatedFunds = connectedEntities.filter((entity) => entity.kind === 'fund' && entity.id !== fundCanopyId).length;
    const creators = connectedEntities.filter((entity) => entity.kind === 'creator').length;
    const publicRecords = allAssociations.filter((edge) =>
      (edge.source === fundCanopyId || edge.target === fundCanopyId)
      && edge.sourceLabel === 'Artizen public graph'
    ).reduce((total, edge) => total + (edge.records || 1), 0);
    const curatedLinks = allAssociations.filter((edge) =>
      ids.has(edge.source) && ids.has(edge.target)
      && String(edge.sourceLabel || '').includes('Creator-curated')
    ).length;

    const summary = document.createElement('p');
    summary.textContent =
      `${fund.name} fund canopy · ${projectIds.size} directly associated projects · ` +
      `${relatedFunds} linked funds · ${creators} connected creator${creators === 1 ? '' : 's'}. ` +
      `${publicRecords} direct Artizen project–fund records; ${curatedLinks} local curated connection${curatedLinks === 1 ? '' : 's'}. ` +
      'Links show recorded or curated associations; only glowing Decent lines are ledger-verified transfers.';
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'fund-canopy-return';
    back.textContent = '← All Artizen projects and funds';
    back.addEventListener('click', returnToArtizenCanopy);
    visionNoteEl.replaceChildren(summary, back);
    visionNoteEl.setAttribute('aria-label', `${fund.name} fund canopy summary`);
    if (modeBadgeEl) modeBadgeEl.querySelector('.mode-badge-label').textContent = `${fund.name} · fund canopy`;
    const hint = document.querySelector('.spiral-hint');
    if (hint) hint.textContent = 'A fund-centered canopy · Click connected funds to explore their project clusters';
  }

  function updateBreadcrumbs() {
    if (!breadcrumbsEl) return;

    const crumbs = [{ label: 'Home', type: 'home' }];

    if (selectedNode && nodeMap[selectedNode.id]) {
      const chain = [];
      let currentId = selectedNode.id;
      while (currentId) {
        const current = nodeMap[currentId];
        if (!current) break;
        chain.unshift({ label: current.name, type: 'node', id: current.id });
        currentId = parentById[currentId];
      }
      if (chain.length) {
        crumbs.push({ label: chain[0].label, type: 'root', id: chain[0].id, track: nodeMap[chain[0].id]?.track });
        chain.slice(1).forEach((crumb) => crumbs.push(crumb));
      }
    } else if (filterTrack !== 'all') {
      const cluster = trackClusters.find((entry) => entry.track === filterTrack);
      if (cluster) crumbs.push({ label: cluster.track, type: 'root', id: cluster.rootId, track: cluster.track });
    }

    const seen = new Set();
    breadcrumbsEl.innerHTML = crumbs
      .filter((crumb, index) => {
        const key = `${crumb.type}:${crumb.id || crumb.label}:${index}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((crumb, index) => {
        const attrs = crumb.type === 'home'
          ? 'data-home="true"'
          : `data-node-id="${escAttr(crumb.id || '')}"`;
        const classes = ['crumb-btn'];
        if (selectedNode && crumb.id === selectedNode.id) classes.push('active');
        const sep = index === 0 ? '' : '<span class="crumb-sep" aria-hidden="true">›</span>';
        const style = crumb.track ? ` style="--crumb-color:${TRACK_COLORS[crumb.track] || '#94a3b8'}"` : '';
        return `${sep}<button type="button" class="${classes.join(' ')}" ${attrs}${style}>${escHtml(crumb.label)}</button>`;
      })
      .join('');
  }

  function onBreadcrumbClick(event) {
    const btn = event.target.closest('button');
    if (!btn) return;
    if (btn.dataset.home === 'true') {
      resetView(true);
      return;
    }
    const nodeId = btn.dataset.nodeId;
    if (nodeId && nodeMap[nodeId]) {
      focusNode(nodeMap[nodeId], { recordHistory: true, openDetails: true });
    }
  }

  function updateBackButton() {
    if (!backBtn) return;
    backBtn.disabled = focusHistory.length === 0;
    backBtn.setAttribute('aria-disabled', String(backBtn.disabled));
  }

  // ---- Utilities ----------------------------------------------------------------

  function mousePos(event) {
    const rect = canvas.getBoundingClientRect();
    return { mx: event.clientX - rect.left, my: event.clientY - rect.top };
  }

  function worldBounds(margin) {
    const W = cw();
    const H = ch();
    return {
      left: (-W / 2 - pan.x) / zoom - margin,
      right: (W / 2 - pan.x) / zoom + margin,
      top: (-H / 2 - pan.y) / zoom - margin,
      bottom: (H / 2 - pan.y) / zoom + margin
    };
  }

  function edgeVisible(source, target, bounds) {
    if (screenMap && (screenMap.blocked.has(source.id) || screenMap.blocked.has(target.id))) return false;
    const minX = Math.min(source.x, target.x) - 80 / zoom;
    const maxX = Math.max(source.x, target.x) + 80 / zoom;
    const minY = Math.min(source.y, target.y) - 80 / zoom;
    const maxY = Math.max(source.y, target.y) + 80 / zoom;
    return !(maxX < bounds.left || minX > bounds.right || maxY < bounds.top || minY > bounds.bottom);
  }

  function pointInBounds(x, y, bounds, pad) {
    return x >= bounds.left - pad && x <= bounds.right + pad && y >= bounds.top - pad && y <= bounds.bottom + pad;
  }

  function screenToWorld(mx, my) {
    return {
      x: (mx - cw() / 2 - pan.x) / zoom,
      y: (my - ch() / 2 - pan.y) / zoom
    };
  }

  function worldToScreen(x, y) {
    return {
      x: x * zoom + cw() / 2 + pan.x,
      y: y * zoom + ch() / 2 + pan.y
    };
  }

  function focusContextIds() {
    if (!focusMode || !selectedNode) return null;
    const ids = new Set([selectedNode.id]);
    const parentId = parentById[selectedNode.id];
    if (parentId) ids.add(parentId);
    (childrenById[selectedNode.id] || []).forEach((id) => ids.add(id));
    (descendantCache[selectedNode.id] || []).forEach((id) => ids.add(id));
    (adjacency[selectedNode.id] || []).forEach((id) => ids.add(id));
    for (const id of paymentRoutes.get(selectedNode.id) || []) ids.add(id);
    for (const id of creatorRoutes.get(selectedNode.id) || []) ids.add(id);
    return ids;
  }

  function progressPct(node) {
    return node.goal > 0 ? Math.min(100, (node.raised / node.goal) * 100) : 0;
  }

  function primaryAction(node) {
    const gap = Math.max(0, (node.goal || 0) - (node.raised || 0));
    if (node.status === 'curation') {
      return gap > 0
        ? `Finish the curation shortlist and close the ${formatCurrency(gap)} launch gap before the competition phase opens.`
        : 'Finish the curation shortlist and prepare the season for competition.';
    }
    if (node.status === 'competition') {
      return gap > 0
        ? `Keep artifact sales moving and raise the remaining ${formatCurrency(gap)} before the match pool closes.`
        : 'Keep artifact sales moving and record the final allocation outcome.';
    }
    if (node.status === 'funded') {
      return 'Capture the allocation result, document what the match funding unlocked, and seed the next branch.';
    }
    if (node.status === 'archived') {
      return 'Archive the learnings, keep the season record public, and note what should re-enter curation next time.';
    }
    return gap > 0
      ? `Coordinate the next steward action and raise the remaining ${formatCurrency(gap)} needed to reach this project’s goal.`
      : 'Document the next milestone, keep steward roles clear, and seed the most promising child branch.';
  }

  function shortActionLabel(node) {
    if (node.status === 'curation') return 'Needs curation';
    if (node.status === 'competition') return 'In competition';
    if (node.status === 'funded') return 'Funded';
    if (node.status === 'archived') return 'Archived';
    return Math.max(0, (node.goal || 0) - (node.raised || 0)) > 0 ? 'Needs next action' : 'Ready for next branch';
  }

  function relationLabel(aId, bId) {
    const raw = relationTypes[relationKey(aId, bId)] || 'same-track';
    return raw.replace(/-/g, ' ');
  }

  function relationKey(aId, bId) {
    return [aId, bId].sort().join('::');
  }

  function associationPriority(type) {
    return ASSOCIATION_PRIORITY[type] || 0;
  }

  function stableUnit(seedInput) {
    const text = String(seedInput);
    let hash = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return ((hash >>> 0) % 1000) / 1000;
  }

  function formatCurrency(value) {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 0
    }).format(value || 0);
  }

  function shortCurrency(value) {
    if (value >= 1000) return `$${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}k`;
    return formatCurrency(value);
  }

  function hexAlpha(hex, alpha) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
  }

  function clamp(value, min, max) {
    return value < min ? min : value > max ? max : value;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function capitalize(text) {
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
  }

  function escHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function escAttr(text) {
    return String(text).replace(/"/g, '%22');
  }

  function safeUrl(url) {
    if (!url) return null;
    try {
      var parsed = new URL(String(url));
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
      return parsed.href;
    } catch (_) {
      return null;
    }
  }

  // ---- Boot ---------------------------------------------------------------------

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
}());
