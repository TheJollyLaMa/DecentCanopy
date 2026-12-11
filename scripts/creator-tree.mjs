import { NFT, SELLER, ESCROW } from './supporter-connections.mjs';
import { MINTER, HASH } from './creator-history-index.mjs';
import { editionProjectId, projectEmblem } from './canopy-emblems.mjs';
import { expiry } from './creator-sale-inventory.mjs';
import market from './vendor/market/market-buy.mjs';

const creatorId = wallet => `decent-creator:${wallet}`;
const editionId = token => `supporter-edition:8453:${NFT}:${token}`;
const tokenId = id => typeof id === 'string' && /^(0|[1-9]\d{0,77})$/.test(id);
const natural = n => Number.isSafeInteger(n) && n >= 0;
const releaseWindow = 12 * 3600000; // Two scheduled Supporter inventory intervals.
const txLink = (tx, label) => ({ label, url: `https://basescan.org/tx/${tx}#eventlog` });
const publication = n => ({ label: `${n.name} · signed profile`, url: `https://gateway.pinata.cloud/ipfs/${n.creatorCid}` });
const path = (kind, label, route, detail, links) => ({ kind, label, route, detail, links });
export function editionRoutes(nodes, edges) {
  const kinds = new Map(nodes.map(n => [n.id,n.kind])), hosts = new Map(), projects = new Map(), links = new Map();
  const agency = nodes.find(n=>n.officeProject?.id==='decent-agency' && n.officeProject.role==='umbrella' && !n.creatorDraft);
  const evidence = edges.filter(e => (['held-edition','received-edition','purchased-edition'].includes(e.type) && kinds.get(e.source)==='creator' ||
    e.type==='agency-mint-share' && agency?.id===e.source) && kinds.get(e.target)==='edition' && kinds.get(creatorId(e.issuer))==='creator');
  function identify(map, id, value) { map.set(id, map.has(id) && map.get(id) !== value ? null : value); }
  for (const e of evidence) {
    identify(hosts, e.target, creatorId(e.issuer));
    if (kinds.get(e.projectId) === 'project') identify(projects, e.target, e.projectId);
  }
  for (const [id, host] of hosts) if (!host) hosts.delete(id);
  for (const e of evidence) {
    const host = hosts.get(e.target), project = projects.get(e.target);
    if (!host || !project || e.source === host || e.type==='agency-mint-share') continue;
    const key = `${e.source}|${project}`;
    if (!links.has(key)) links.set(key,{ source:e.source, target:project, type:'supports-project', sourceLabel:'Supporter edition connection', editions:[] });
    const editions = links.get(key).editions;
    if (!editions.includes(e.target)) editions.push(e.target);
  }
  for (const [source, target] of hosts) links.set(source,{ source, target, type:'issued-by', sourceLabel:'Edition issuer' });
  for (const e of edges) if (e.type === 'issued-by' && hosts.get(e.source) === e.target) links.delete(e.source);
  return { hosts, associations:[...links.values()] };
}
function append(map, key, value) {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(value);
}

// Only the verified publication overlay can supply the publisher leg. In particular an
// Office umbrella, an external planning card, and a project receiving wallet cannot.
function publications(graph, R) {
  const nodes = new Map(graph.projects.map(n => [n.id, n]));
  const publicNode = n => n && !n.creatorDraft && R.CID.test(n.creatorCid || '') && n.creatorRecord;
  const creators = new Map(graph.projects.filter(n => publicNode(n) && n.kind === 'creator' &&
    n.id === creatorId(n.creatorRecord.wallet)).map(n => [n.id, n]));
  const projects = new Map();
  for (const edge of graph.associations) {
    const signer = creators.get(edge.source), n = nodes.get(edge.target);
    if (edge.type !== 'creator-associated' || !signer || !publicNode(n) || n.kind !== 'project' ||
        signer.creatorCid !== n.creatorCid || n.creatorRecord.wallet !== signer.creatorRecord.wallet) continue;
    const record = signer.creatorRecord.projects.find(p => p.key === n.creatorProjectKey);
    if (record && n.id === R.projectId(signer.creatorRecord.wallet, record.key)) projects.set(n.id, { signer, n, record });
  }
  return { nodes, projects, creators };
}

function sharedPaths(graph, { nodes, projects }, W) {
  const paths = [], resources = new Map(), references = new Map();
  // Common currencies and collections in the reviewed Base inventory are not a
  // creator connection. Edition evidence must identify an individual series.
  const commonTokens = new Set([...Object.keys(W.assets), NFT, market.BASE.BNUT.toLowerCase(),
    market.BASE.DNFT_BUSKING.toLowerCase(), '0x4200000000000000000000000000000000000006']);
  for (const e of graph.associations) {
    const a = projects.get(e.source), b = projects.get(e.target);
    if (!a) continue;
    if (e.type === 'collaboration' && b) {
      const claims = [[a,b], [b,a]].filter(([from,to]) => from.record.related?.includes(to.n.id));
      for (const [from,to] of claims) append(references, to.n.id, from);
      if (!claims.length || a.signer === b.signer) continue;
      const [from,to] = claims[0];
      paths.push(path('project', 'Explicit project association', [from.signer.id,from.n.id,to.n.id,to.signer.id],
        claims.length === 2 ? 'Both signers listed the other project.' :
          `${from.signer.name} listed ${to.n.name} as related. Only that side signed this association.`,
        claims.map(([side]) => publication(side.signer))));
      continue;
    }
    const resource = nodes.get(e.target);
    if (!resource || resource.creatorDraft) continue;
    let links;
    if (e.type === 'repository-link' && resource.kind === 'repository' && resource.github && resource.id === W.repoId(resource.github.fullName) &&
        a.record.repositories?.includes(`https://github.com/${resource.github.fullName}`)) {
      links = [publication(a.signer)];
    } else if (e.type === 'contract-link' && resource.kind === 'contract' && resource.contract?.chainId === W.BASE &&
        resource.id === W.cid(resource.contract.address) && !commonTokens.has(resource.contract.address)) {
      links = e.evidence?.filter(ev => ['signed','deployment'].includes(ev.kind) ||
        ev.kind === 'catalog' && ev.projectId === a.n.id && ['use','deployment'].includes(ev.relation))
        .map(ev => ({ label: `${a.n.name} · ${ev.role || ev.label}`, url: ev.url }));
    }
    if (links?.length) append(resources, resource.id, { ...a, links });
  }
  function join(groups, build) {
    for (const [via, legs] of groups) for (let i = 0; i < legs.length; i++) {
      for (const b of legs.slice(i+1)) if (b.signer !== legs[i].signer) {
        const a = legs[i];
        paths.push(build(via, a, b, [a.signer.id, a.n.id, via, b.n.id, b.signer.id]));
      }
    }
  }
  join(references, (_, a, b, route) => path('project', 'Same referenced project', route,
    'Each signer explicitly listed this project as related.', [publication(a.signer), publication(b.signer)]));
  join(resources, (via, a, b, route) => {
    const repo = nodes.get(via).kind === 'repository';
    return path(repo ? 'repository' : 'contract', repo ? 'Same repository' : 'Same Base contract', route,
      repo ? 'Both signed project records link this exact repository.' : 'Both projects link this Base address. Each source describes its own role.',
      [...a.links, ...b.links]);
  });
  return paths;
}

// Reads nothing. Shelf visits feed only results that their normal, scoped readers
// already checked; a later visit or offline transition invalidates late callbacks.
export function createCreatorTree(fixed, { records, weave, changed, now = Date.now }) {
  const index = publications(fixed, records), { creators, projects } = index;
  const shared = sharedPaths(fixed, index, weave), visits = new Map(), inventories = new Map();
  function visit(n) {
    if (creators.size < 2 || !creators.has(n.id) || n.creatorDraft || n.creatorCid !== creators.get(n.id).creatorCid) return;
    const view = { facts: new Map() }, wallet = creators.get(n.id).creatorRecord.wallet;
    visits.set(n.id, view); changed();
    const current = () => visits.get(n.id) === view;
    return {
      balances(result, snapshot) {
        if (!current()) return;
        view.result = result?.wallet === wallet ? result : null;
        const chain = snapshot?.chains?.[8453];
        view.releaseUntil = ['ok','partial'].includes(chain?.status) ? Date.parse(chain.attemptedAt) + releaseWindow : 0;
        changed();
      },
      inventory(issuer, result) {
        if (!current() || !creators.has(creatorId(issuer))) return;
        if (result?.record?.wallet === issuer && result.record.revision === creators.get(creatorId(issuer)).creatorRecord.revision &&
            Number.isFinite(result.expiresAt)) inventories.set(issuer, result);
        else inventories.delete(issuer);
        changed();
      },
      activity(rows) {
        if (!current()) return;
        for (const t of rows) if (t.to === wallet && ['gift','mint-gift','purchase'].includes(t.kind) &&
            HASH.test(t.tx) && natural(t.block) && natural(t.index) && tokenId(t.tokenId)) {
          view.facts.set(`${t.tx}:${t.index}`, t);
        }
        changed();
      }
    };
  }
  function project(purchases, receipts = [], holderHistory, mintShares) {
    const time = now(), paths = shared.slice(), heldNodes = new Map(), heldLinks = new Map(), origins = new Map();
    const balanceBlocks = new Map();
    let nextExpiry = Infinity;
    function origin(id, issuer, pid) {
      const signer = creators.get(creatorId(issuer));
      if (!signer) return;
      const p = projects.get(pid);
      // A verified issuer can be known even when there is no signed project leg.
      return { signer, project: p?.signer === signer ? p.n.id : null, id };
    }
    function remember(o) {
      if (!o) return;
      const was = origins.get(o.id);
      if (was === null || was && (was.signer !== o.signer || was.project && o.project && was.project !== o.project)) origins.set(o.id,null);
      else if (!was || o.project) origins.set(o.id,o);
    }
    function via(holder, o) { return [holder, o.id, o.project, o.signer.id].filter(Boolean); }
    const pyramid=mintShares && fixed.projects.find(n=>n.officeProject?.id==='decent-agency' && n.officeProject.role==='umbrella' && !n.creatorDraft);
    if (pyramid) for (const g of mintShares.gifts) {
      const p=projects.get(g.projectId), id=editionId(g.tokenId);
      if (!p || p.signer.creatorRecord.wallet!==g.issuer || !mintShares.agency || g.recipient!==mintShares.agency ||
          g.issuer===g.recipient || !HASH.test(g.txHash) || !tokenId(g.tokenId) || !natural(g.logIndex) ||
          !natural(g.blockNumber) || g.blockNumber>mintShares.through || !/^[1-9]\d{0,77}$/.test(g.quantity) ||
          !/^[1-9]\d{0,77}$/.test(g.total) || BigInt(g.total)/10n!==BigInt(g.quantity)) continue;
      remember(origin(id,g.issuer,g.projectId));
      heldNodes.set(id,{id,kind:'edition',track:'Editions',status:'active',name:`Supporter #${g.tokenId}`,raised:null,goal:null});
      heldLinks.set(`${pyramid.id}|${id}`,{source:pyramid.id,target:id,type:'agency-mint-share',issuer:g.issuer,projectId:g.projectId,
        sourceLabel:'Agency mint share',note:`Received ${g.quantity} of ${g.total} at mint (not a purchase).`,receipt:g.txHash,logIndex:g.logIndex});
      heldLinks.set(`${id}|${g.projectId}`,{source:id,target:g.projectId,type:'edition-of',sourceLabel:'Signed project mint'});
    }
    const bought = new Map();
    for (const e of purchases?.associations || []) {
      if (e.type !== 'purchased-edition' || !creators.has(e.source) || !HASH.test(e.receipt) || !natural(e.logIndex)) continue;
      const o = origin(e.target, e.issuer, e.projectId);
      if (!o) continue;
      remember(o);
      if (e.source === o.signer.id) continue;
      bought.set(`${e.source}|${o.id}`, e);
      paths.push(path('purchase', 'Confirmed edition purchase', via(e.source,o),
        `${creators.get(e.source).name} bought this edition. This path does not establish a current balance or who received the proceeds.`,
        [txLink(e.receipt, `Base purchase · log ${e.logIndex}`)]));
    }
    for (const e of receipts) if (e.type === 'ledger-payout' && creators.has(e.target)) {
      for (const row of e.evidence) {
        const p = projects.get(row.projectId);
        if (!p || p.signer.id === e.target || e.source !== weave.cid(row.address) || e.target !== creatorId(row.wallet)) continue;
        paths.push(path('receipt', row.label, [p.signer.id,p.n.id,e.source,e.target],
          `${creators.get(e.target).name} received the project-attributed payout from the contract, not necessarily from the project signer.`,
          [txLink(row.txHash, `Base receipt · log ${row.logIndex}`), { label: 'How identified', url: row.source }]));
      }
    }
    // A sidecar binding or official creatorOf check already read on an open shelf
    // can identify a held edition without a purchase by this wallet (or any sale).
    for (const [issuer, result] of inventories) {
      if (result.expiresAt <= time) { inventories.delete(issuer); continue; }
      nextExpiry = Math.min(nextExpiry, result.expiresAt);
      for (const r of result.rows) {
        if (r.collection?.toLowerCase() !== NFT || !tokenId(r.tokenId)) continue;
        const sidecar = r.source === 'Creator project listing' && r.minter?.toLowerCase() === MINTER && r.market?.toLowerCase() === SELLER;
        if (!sidecar && !(r.source === 'Official collection escrow' && r.market?.toLowerCase() === ESCROW && projectEmblem(r))) continue;
        // Only the sidecar verified a project key. For official escrow use the
        // reviewed release tuple, never a listing's display/navigation hint.
        const id = editionId(r.tokenId), o = origin(id, issuer, editionProjectId(fixed.projects,issuer,sidecar ? r : {...r,projectKey:null}));
        if (o && (!sidecar || o.project)) remember(o);
      }
    }
    for (const [token, known] of holderHistory?.catalog || []) {
      const signer = known && creators.get(creatorId(known.issuer));
      if (signer) remember({ id:editionId(token), signer, project:known.projectId });
    }
    for (const [holder, {result, facts, releaseUntil}] of visits) {
      const wallet = creators.get(holder).creatorRecord.wallet;
      const obs = result?.observations?.find(o => o.chainId === 8453 && o.contract?.toLowerCase() === NFT && natural(o.block));
      if (!obs || !Array.isArray(result.holdings)) continue;
      let until;
      try { until = Math.min(expiry(obs.blockTime, time),expiry(Date.parse(result.checkedAt)/1000,time)); } catch { continue; }
      nextExpiry = Math.min(nextExpiry, until);
      balanceBlocks.set(holder,obs.block);
      for (const {token, quantity, block} of result.holdings) {
        if (block !== obs.block || token.chainId !== 8453 || token.contract?.toLowerCase() !== NFT ||
            !tokenId(token.tokenId) || !/^[1-9]\d{0,77}$/.test(quantity)) continue;
        const id = editionId(token.tokenId), history = [...facts.values()].filter(t => t.tokenId === token.tokenId && t.block <= block);
        const mintGift = history.find(t => t.kind === 'mint-gift');
        const series = { tokenId: token.tokenId, collection: NFT, metadataURI: typeof token.metadataUri === 'string'
          ? token.metadataUri.replace(/^https:\/\/(?:ipfs\.io|gateway\.pinata\.cloud)\/ipfs\//,'ipfs://') : '' };
        const issuer = token.creator?.toLowerCase();
        // This helper matches a reviewed release tuple and its specific issuer, not
        // the snapshot's guess at a project name or a planning association.
        const release = token.metadataStatus === 'ok' && releaseUntil > time && releaseUntil <= time+releaseWindow &&
          editionProjectId(fixed.projects, issuer, series);
        if (release) nextExpiry = Math.min(nextExpiry,releaseUntil);
        const o = origins.get(id) || (mintGift && origin(id,mintGift.giver,null)) || (release && origin(id,issuer,release));
        if (!o || origins.get(id) === null || o.signer.id === holder || mintGift && creatorId(mintGift.giver) !== o.signer.id ||
            release && creatorId(issuer) !== o.signer.id) continue;
        const name = `Supporter #${token.tokenId}`;
        heldNodes.set(id,{ id, kind:'edition', track:'Editions', status:'active', name, image:index.nodes.get(o.project)?.officeProject?.image, raised:null, goal:null });
        const links = [{ label:`Base balance · block ${block}`, url:`https://basescan.org/block/${block}` }];
        const types = new Set(), sale = bought.get(`${holder}|${id}`);
        if (sale && sale.block <= block) { types.add('purchase'); links.push(txLink(sale.receipt,'Purchase receipt')); }
        for (const t of history) {
          const type = t.kind === 'purchase' ? 'purchase' : 'gift';
          if (types.has(type)) continue;
          types.add(type); links.push(txLink(t.tx, type === 'purchase' ? 'Purchase receipt' : 'Gift receipt'));
        }
        const detail = `${creators.get(holder).name} held ${quantity} at Base block ${block}. ` + (types.size ?
          `Separate receipt evidence: ${[...types].join(' and ')}. Individual copies are not tracked.` : 'How it was acquired is unknown.');
        const target = o.project || o.signer.id;
        heldLinks.set(`${holder}|${id}`, { source:holder, target:id, type:'held-edition', issuer:o.signer.creatorRecord.wallet, projectId:o.project, sourceLabel:'Checked Base balance', note:detail });
        heldLinks.set(`${id}|${target}`, { source:id, target, type:o.project ? 'edition-of' : 'issued-by', sourceLabel:'Edition origin', balanceOrigin:true });
        paths.push(path('holding', 'Observed edition holding', via(holder,o), detail, links));
      }
    }
    if (holderHistory) {
      const { index:history } = holderHistory, exclude = new Set(history.platform);
      for (const [token, wallet, block] of history.holders) {
        const holder = creatorId(wallet), id = editionId(token);
        if (!creators.has(holder) || exclude.has(wallet) || heldLinks.has(`${holder}|${id}`) || bought.has(`${holder}|${id}`)) continue;
        const o = origins.get(id);
        if (!o?.signer || holder === o.signer.id) continue;
        heldNodes.set(id,{ id, kind:'edition', track:'Editions', status:'active', name:`Supporter #${token}`,
          image:index.nodes.get(o.project)?.officeProject?.image, raised:null, goal:null });
        const detail = `Received this edition by Base block ${block}. Not proof of a purchase or current balance.`;
        heldLinks.set(`${holder}|${id}`, { source:holder, target:id, type:'received-edition', issuer:o.signer.creatorRecord.wallet,
          projectId:o.project, sourceLabel:'Base transfer history', note:detail });
        const target = o.project || o.signer.id;
        heldLinks.set(`${id}|${target}`, { source:id, target, type:o.project ? 'edition-of' : 'issued-by', sourceLabel:'Edition origin' });
        paths.push(path('received','Received an edition',via(holder,o),detail,[{ label:`Base block ${block}`, url:`https://basescan.org/block/${block}` }]));
      }
    }
    const pairs = new Map();
    for (const p of paths) {
      const [source,target] = [p.route[0], p.route.at(-1)].sort(), key = `${source}|${target}`;
      if (!pairs.has(key)) pairs.set(key,{ source, target, type:'creator-path', sourceLabel:'Paths between published creators', paths:[] });
      pairs.get(key).paths.push(p);
    }
    return { projects:[...heldNodes.values()], associations:[...heldLinks.values(),...pairs.values()], nextExpiry, balanceBlocks };
  }
  return { visit, project, clear: () => { visits.clear(); inventories.clear(); } };
}
