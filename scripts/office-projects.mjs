import { canopySupporters } from './canopy-emblems.mjs';
import { getJSON, OFFICE, officeReader, repository, siteURL, SOURCES, validDate } from './office-public-feed.mjs';

export const JOLLY = '0x807061df657a7697c04045da7d16d941861caabc';
const JOLLY_ID = `decent-creator:${JOLLY}`;
const AGENCY_MAP = 'https://thejollylama.github.io/DecentCanopy/data/agency-map.json';
const editionCollection = '0xe63ec9f8228720baac2fd528c0a6d06b3dc5439b';
// Signed project keys are stable across renames. A name, website or shared repository is not a project key.
const publications = new Map(Object.entries({
  '0e78af11-6bb7-4907-aeb4-23f6ce3ed0e6': 'decent-canopy', 'cd695985-650e-472e-8f3b-64cbb9a7f682': 'decent-busking',
  'bb15e18e-41de-4f79-9479-9ebcc3e5e467': 'green-tea-party', 'b5053fb2-dfa8-4716-a53f-d7c8376daf6b': 'big-nuten',
  '28377fac-88b3-46a0-8d04-5939caf3868e': 'artfi', 'd7b0625b-6c51-4e32-acfc-9fb8491e1b01': 'green-tea-hut',
  '606f2aed-eb5b-40bb-841f-1abadca8f811': 'qart-code',
}));
const emblemCatalog = new Map(Object.entries({
  'thejollylama/decenthead': 'head', 'thejollylama/decentmarket': 'market', 'a-decent-agency/decentjukebox': 'decent-jukebox',
  'a-decent-agency/dvert': 'dvert', 'a-decent-agency/dbuskradio': 'dbusk-radio', 'thejollylama/decentbusking': 'decent-busking',
  'thejollylama/bignuten_vanilla': 'big-nuten', 'thejollylama/decentcalendar': 'calendar', 'thejollylama/decentpilgrimages': 'pilgrimages',
  'thejollylama/decentcanopy': 'decent-canopy', 'thejollylama/decentvoyager': 'asteroid', 'a-decent-agency/dhearse': 'dhearse',
  'a-decent-agency/dmtv': 'dmtv',
}));
const icons = new Map(canopySupporters.map(e => [emblemCatalog.get(e.project), e.icon]));
export const emblemFor = id => icons.get(id) || '';
export const signedCatalogId = (wallet,key) => wallet === JOLLY ? publications.get(key) || '' : '';
// The Agency's catalogued Supporter emblem for one of Jolly's signed projects (minted before the creator minter existed).
export function officeEdition(wallet, key) {
  const id = signedCatalogId(String(wallet || '').toLowerCase(), key);
  return id ? canopySupporters.find(e => emblemCatalog.get(e.project) === id) || null : null;
}
// Agency subnames can exist before a signed Canopy project does. Use published
// project identities, not fuzzy names; the two OutReach sessions are not the DReach widget.
function agencyEditionsByProject() {
  const byProject = new Map([['decent-outreach', [83, 84]]]);
  for (const emblem of canopySupporters) {
    const id = emblemCatalog.get(emblem.project);
    if (id) byProject.set(id, [...(byProject.get(id) || []), Number(emblem.tokenId)]);
  }
  return byProject;
}
export function agencyEditionOrigins(nodes) {
  const byProject = agencyEditionsByProject(), origins = new Map();
  for (const node of nodes) {
    if (node.kind !== 'project' || node.creatorDraft || !node.officeProject || node.officeProject.external ||
        (node.creatorRecord ? node.id !== `decent-project:${JOLLY}:${node.creatorProjectKey}` || node.creatorRecord.wallet !== JOLLY :
          node.id !== `office-project:${node.officeProject.id}`)) continue;
    for (const token of byProject.get(node.officeProject?.id) || []) {
      origins.set(String(token), origins.has(String(token)) ? null : { issuer: JOLLY, projectId: node.id });
    }
  }
  return origins;
}
export function agencySupporterEntries(publication) {
  const parent = 'decentagency.eth';
  if (publication?.parent !== parent) throw new Error('Agency ENS publication unavailable');
  const byProject = agencyEditionsByProject();
  const entry = (ens, title, editionIds) => ({ key: ens, kind: 'project', ens, title, supporters: { wallet: JOLLY, editionIds } });
  const entries = publication.projects.flatMap(project => {
    const ids = byProject.get(project.id);
    return ids ? project.names.filter(name => name.endsWith(`.${parent}`)).map(name => entry(name, project.name, ids)) : [];
  });
  if (!entries.length) throw new Error('No published Agency subnames match known Base editions');
  const all = [...new Set(entries.flatMap(item => item.supporters.editionIds))];
  return [entry(parent, 'A Decent Agency · all projects', all), ...entries];
}
const aliases = { artfi: 'ArtFi', 'jolly-sim-siddhi': 'JollySimSiddhi', asteroid: 'Asteroid' };
const projectId = id => `office-project:${id}`;
const keyFor = id => `office-${id}`;
const ghURL = repo => repo ? `https://github.com/${repo}` : '';
const latest = dates => dates.filter(validDate).sort((a,b) => Date.parse(b) - Date.parse(a))[0] || null;
const compareDates = (a,b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt);

export function catalog(agency, { snapshot, mode }, publication) {
  const entries = new Map(agency.projects.map(p => [p.id, { ...p, repo: repository(p.repo), curated: true }]));
  for (const project of publication?.projects || []) {
    const primary = publication.profiles[project.names[0]];
    const existing = entries.get(project.id);
    entries.set(project.id, { ...existing, id: project.id, name: existing?.name || project.name,
      ens: project.names[0], ensNames: project.names, website: primary.records.url || '',
      repo: existing?.repo || repository(primary.records['com.github'] || ''),
      purpose: existing?.purpose || primary.records.description || 'Published ENS identity; other project metadata is not yet declared.',
      ensPublication: primary });
  }
  for (const emblem of canopySupporters) {
    const id = emblemCatalog.get(emblem.project);
    if (!id) continue;
    if (!entries.has(id)) entries.set(id, { id, name: emblem.name, repo: emblem.project, purpose: emblem.role });
    if (entries.get(id).repo === emblem.project) entries.get(id).emblem = emblem;
  }
  // Match an Office Portfolio by public identity (product + repo), never by repo alone.
  // Two portfolios in BabelBet stay separate; an unknown future product gets its own Office item ID.
  for (const card of snapshot?.cards.filter(c => c.portfolio) || []) {
    const label = card.title.replace(/^Portfolio:\s*/i, '');
    const candidates = [...entries.values()].filter(p => p.repo === card.repo && (p.name === label || aliases[p.id] === label));
    if (candidates.length === 1 && !candidates[0].portfolio) candidates[0].portfolio = card;
    else entries.set(`board-${card.id}`, { id: `board-${card.id}`, repo: card.repo, name: label, portfolio: card, context: true });
  }
  for (const r of snapshot?.repositories || []) {
    if (![...entries.values()].some(p => p.repo === r.repo)) {
      const id = `repo-${r.repo.replace('/', ':')}`;
      entries.set(id, { id, repo: r.repo, name: r.name || r.repo, context: true });
    }
  }
  const repoCounts = new Map();
  for (const p of entries.values()) if (p.repo) repoCounts.set(p.repo, (repoCounts.get(p.repo) || 0) + 1);
  return [...entries.values()].map(p => {
    const repoURL = ghURL(p.repo), external = !!p.external || !!p.context;
    const observation = snapshot?.repositories.find(r => r.repo === p.repo);
    const site = p.entityId ? siteURL(`entity:${p.entityId}`) : observation || p.portfolio?.repo ? siteURL(`project:${p.repo}`) : '';
    const url = p.portfolio?.url.startsWith(OFFICE) ? p.portfolio.url : site;
    // Do not transfer repo-wide work to any of several products in one repository.
    const bindWork = p.repo && repoCounts.get(p.repo) === 1 && !p.entityId;
    const boardRepo = p.id === 'planning-office';
    const cards = bindWork ? snapshot?.cards.filter(c => !c.portfolio && (c.repo === p.repo || boardRepo && !c.repo)) || [] : [];
    const issues = bindWork ? observation?.tasks || [] : [];
    const tasks = new Map();
    // Board state is dated; prefer a later linked issue or PR observation for the same exact URL.
    for (const t of [...issues, ...cards]) {
      const key = t.url.toLowerCase();
      if (!tasks.has(key)) tasks.set(key, { title: t.title, status: t.status, url: t.url, updatedAt: t.updatedAt, source: t.source });
    }
    const summary = p.purpose || p.currentState || p.repositoryNote || p.emblem?.role ||
      (p.portfolio ? 'A portfolio entry in the public Office export.' : 'Listed in the Agency planning catalog.');
    return { id: p.id, name: p.id === 'decent-agency' ? 'A Decent Agency' : p.name,
      summary, repoURL, url, ens: p.ens || (p.id === 'dmtv' && p.emblem ? 'dmtv.decentagency.eth' : ''),
      ensNames: p.ensNames || [], website: p.website || '', ensPublication: p.ensPublication,
      sourceURL: p.portfolio ? SOURCES.board : site ? site : p.curated ? AGENCY_MAP : p.ensPublication ? `https://explorer.ens.domains/${p.ens}` : repoURL,
      updatedAt: latest([p.reviewedAt || (p.curated && agency.reviewedAt), p.portfolio?.updatedAt, ...Array.from(tasks.values(), t => t.updatedAt)])
        || (p.emblem ? '2026-12-05T18:24:56.879Z' : null),
      tasks: [...tasks.values()].sort(compareDates), status: p.portfolio?.status || (external ? 'Planning reference' : 'Project inventory'),
      external, role: p.id === 'decent-agency' ? 'umbrella' : external ? 'reference' : 'project',
      adoptable: !external && p.id !== 'decent-agency' && /^[\w-]{1,43}$/.test(p.id),
      feedMode: mode, boardExportedAt: snapshot?.exportedAt || null, observedAt: bindWork && observation?.observedAt || null,
      checkedAt: snapshot?.checkedAt || null, partial: !!(bindWork && observation?.partial),
      ...(p.emblem ? { image: p.emblem.icon, edition: { chainId: 8453, collection: editionCollection,
        tokenId: p.emblem.tokenId, metadataURI: `ipfs://${p.emblem.cid}`, project: p.emblem.project, version: p.emblem.version } } : {}),
    };
  });
}

export function officeOverlay(graph, agency, feed, publication) {
  const rows = catalog(agency, feed, publication), byId = new Map(rows.map(p => [p.id, p]));
  const reserved = new Set(graph.projects.filter(n => n.kind === 'project' && n.creatorRecord?.wallet === JOLLY &&
    n.id === `decent-project:${JOLLY}:${n.creatorProjectKey}`).map(n => publications.get(n.creatorProjectKey)).filter(Boolean));
  const merged = new Map(), projects = graph.projects.map(n => {
    const key = n.creatorProjectKey, record = n.creatorRecord;
    if (n.kind !== 'project' || record?.wallet !== JOLLY || n.id !== `decent-project:${JOLLY}:${key}`) return n;
    const signed = record.projects.find(p => p.key === key);
    if (!signed) return n;
    const adopted = key.startsWith('office-') && byId.get(key.slice(7))?.adoptable ? key.slice(7) : null;
    const planned = byId.get(publications.get(key) || (!reserved.has(adopted) && adopted));
    if (planned && !merged.has(planned.id)) {
      merged.set(planned.id, n.id);
      return { ...n, officeProject: { ...planned, adoptable: false } };
    }
    // Planning annotations never overwrite the signed graph node, its record, or its project key.
    const sourceURL = n.creatorCid ? `https://gateway.pinata.cloud/ipfs/${n.creatorCid}` : '';
    return { ...n, officeProject: { id: `profile-${key}`, tasks: [], external: false, role: 'profile',
      feedMode: 'profile', status: signed.status, sourceURL, updatedAt: record.updatedAt, url: '',
      name: signed.name, summary: signed.description || '', repoURL: signed.repositories?.[0] || '', image: signed.image || null, adoptable: false } };
  });
  for (const p of rows) if (!merged.has(p.id)) projects.push({ id: projectId(p.id), kind: 'project', track: 'Projects',
    name: p.name, status: 'planning', raised: null, goal: null, sourceLabel: 'Public Agency planning context · not a signed project',
    description: p.summary, officeProject: p, websiteUrl: p.url, repoUrl: p.repoURL || null, image: p.image || null });
  const associations = graph.associations.slice(), umbrella = merged.get('decent-agency') || projectId('decent-agency');
  const link = (source, target, type, note) => associations.push({ source, target, type, note, sourceLabel: 'Public Agency planning catalog' });
  if (byId.has('decent-agency')) {
    const steward = agency.projects.find(p => p.id === 'decent-agency')?.stewardWallet;
    if (projects.some(p => p.kind === 'creator' && !p.creatorDraft && p.creatorCid && p.id === `decent-creator:${steward}` && p.creatorRecord?.wallet === steward)) {
      link(`decent-creator:${steward}`, umbrella, 'office-context', 'Current Agency steward. Separate identity; no signing authority is granted here.');
    }
    for (const p of rows) if (p.id !== 'decent-agency') {
      link(umbrella, merged.get(p.id) || projectId(p.id), p.external ? 'office-reference' : 'office-project',
        p.external ? 'External planning reference, not an Agency-owned project.' : 'Part of the public planning catalog; not ownership or mint approval.');
    }
  }
  return { ...graph, projects, associations };
}

export function adoptionDraft(node, wallet) {
  const p = node?.officeProject;
  if (wallet?.toLowerCase() !== JOLLY || !p?.adoptable || p.external || node.kind !== 'project' ||
      node.creatorRecord || node.id !== projectId(p.id) || !/^[\w-]{1,43}$/.test(p.id)) return null;
  // Carry a published ENS home and https site so adopting never asks for a name the project already has.
  const ens = typeof p.ens === 'string' && /^[a-z0-9-]+(\.[a-z0-9-]+)*\.eth$/.test(p.ens) ? p.ens : '';
  const website = typeof p.website === 'string' && /^https:\/\//.test(p.website) ? p.website : '';
  return { wallet: JOLLY, key: keyFor(p.id), name: p.name.slice(0,100), description: p.summary.slice(0,1200), image: '', ens, website };
}
const read = officeReader();
if (typeof window !== 'undefined') {
  window.CanopyOfficeProjects = {
    emblemFor, signedCatalogId, officeEdition, agencySupporterEntries, agencyEditionOrigins,
    async overlay(graph) {
      const [agency, feed] = await Promise.all([getJSON('data/agency-map.json'), read()]);
      return officeOverlay(graph, agency, feed, window.DecentENS?.publication);
    },
  };
  document.addEventListener('click', e => {
    const button = e.target.closest('[data-office-adopt]');
    if (!button) return;
    const node = window.GTPData?.getProjectById(button.dataset.officeAdopt);
    const owner = window.GTPData?.getProjectById(JOLLY_ID);
    if (!owner?.creatorCid || owner.creatorDraft || owner.creatorRecord?.wallet !== JOLLY) return;
    const draft = adoptionDraft(node, window.decentCanopyWallet?.address);
    if (draft) window.DecentCreators?.openEditor(null, draft);
  });
}
