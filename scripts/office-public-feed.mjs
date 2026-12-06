// Only these anonymous static exports. Never read the source GitHub Project or the Office's local map.
export const OFFICE = 'https://a-decent-agency.github.io/';
export const SOURCES = Object.freeze({
  board: `${OFFICE}data/project.json`,
  recall: `${OFFICE}data/project-recall.json`,
  progress: `${OFFICE}data/progress.json`,
});
const townHall = 'a-decent-agency/a-decent-agency.github.io';
export const validDate = v => typeof v === 'string' && /^\d{4}-\d\d-\d\d(?:T|$)/.test(v) && Number.isFinite(Date.parse(v));
export const repository = v => typeof v === 'string' && /^[a-z\d][a-z\d-]*\/[\w.-]+$/i.test(v)
  && !['.', '..'].includes(v.split('/')[1]) ? v.toLowerCase() : '';
const ghItem = url => typeof url === 'string' && url.match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(issues|pull)\/([1-9]\d*)$/i);
const title = v => typeof v === 'string' ? v.trim().slice(0, 300) : '';
export const siteURL = (site, card) => {
  const url = new URL(OFFICE);
  url.searchParams.set('site', site);
  if (card) url.searchParams.set('card', card);
  return url.href;
};
function boardCard(item, exportedAt) {
  if (!item || item.private || item.redacted || item.isPrivate || item.bodyRedacted || item.repository?.isPrivate ||
      typeof item.id !== 'string' || !/^[\w-]{1,100}$/.test(item.id) || !title(item.title)) return null;
  const issue = ghItem(item.url), fields = item.fields || {}, portfolio = fields.Kind === 'Portfolio';
  const explicit = repository(fields.Project), direct = repository(item.repository) || repository(issue?.[1]);
  // Office's published Calendar checkpoint is deliberately hosted in Town Hall's issue tracker.
  const repo = item.id === 'PVTI_lADODD7ovc4Bn91hzhELHuo' ? 'thejollylama/decentcalendar'
    : explicit || direct || (portfolio && repository(item.body?.match(/(?:^|\n)Repository:\s*https:\/\/github\.com\/([\w.-]+\/[\w.-]+)(?=[\s/]|$)/i)?.[1])) || '';
  const canonical = repo === 'thejollylama/asteroid' ? 'thejollylama/decentvoyager' : repo;
  const url = issue ? item.url : siteURL(`project:${canonical || townHall}`, item.id);
  return { id: item.id, repo: canonical, portfolio, title: title(item.title), url,
    status: title(fields.Status) || 'Unspecified', updatedAt: exportedAt, source: 'board' };
}
function work(row, repo, lane, state, source) {
  const match = ghItem(row?.url), at = row?.at || row?.mergedAt;
  if (!match || repository(match[1]) !== repo || match[2] !== lane || Number(match[3]) !== row.number ||
      !title(row.title) || !validDate(at)) return null;
  return { title: title(row.title), url: row.url, status: state, updatedAt: at, source };
}
export function projectSnapshot(board, recall, progress) {
  if (board?.schemaVersion !== 1 || board.error || !validDate(board.exportedAt) || !Array.isArray(board.items) ||
      !board.items.every(i => i && typeof i.id === 'string' && typeof i.title === 'string' && i.fields && typeof i.fields === 'object') ||
      new Set(board.items.map(i => i.id)).size !== board.items.length ||
      recall?.schemaVersion !== 2 || recall.error || !validDate(recall.observedAt) || !Array.isArray(recall.projects) ||
      progress?.schemaVersion !== 2 || progress.error || !validDate(progress.checkedAt) || !Array.isArray(progress.repositories)) {
    throw Error('Unsupported public Office snapshot');
  }
  const repos = new Map();
  for (const r of recall.projects) {
    const repo = repository(r.repository);
    if (!repo) continue;
    const tasks = [];
    for (const [key, lane, status] of [['recentMerged','pull','Merged'], ['recentClosed','issues','Closed'],
      ['openPulls','pull','Open PR'], ['open','issues','Open issue']]) {
      for (const item of r[key] || []) {
        const task = work(item, repo, lane, status, 'recall');
        if (task) tasks.push(task);
      }
    }
    repos.set(repo, { repo, name: title(r.name), partial: !!r.partial, tasks,
      observedAt: validDate(r.observedAt) ? r.observedAt : recall.observedAt });
  }
  for (const r of progress.repositories) {
    const repo = repository(r.repository);
    if (!repo) continue;
    const project = repos.get(repo) || { repo, name: '', tasks: [], observedAt: null };
    project.progressState = title(r.state);
    if (r.state === 'available') for (const item of r.mergedPulls || []) {
      const task = work(item, repo, 'pull', 'Merged', 'progress');
      if (task && !project.tasks.some(t => t.url.toLowerCase() === task.url.toLowerCase())) project.tasks.push(task);
    }
    repos.set(repo, project);
  }
  return { version: 1, exportedAt: board.exportedAt, observedAt: recall.observedAt, checkedAt: progress.checkedAt,
    cards: board.items.map(i => boardCard(i, board.exportedAt)).filter(Boolean), repositories: [...repos.values()] };
}
export async function getJSON(url, fetchImpl = fetch) {
  const response = await fetchImpl(url, { credentials: 'omit', redirect: 'error', cache: 'no-store',
    referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw Error(`Public Office file unavailable (${response.status})`);
  return response.json();
}
export async function readOffice(fetchImpl) {
  const [board, recall, progress] = await Promise.all(Object.values(SOURCES).map(url => getJSON(url, fetchImpl)));
  return projectSnapshot(board, recall, progress);
}
export function officeReader({ live = readOffice, bundled = () => getJSON('data/office-public-cache.json') } = {}) {
  let lastGood;
  return async () => {
    try {
      lastGood = await live();
      return { snapshot: lastGood, mode: 'public' };
    } catch {
      if (lastGood) return { snapshot: lastGood, mode: 'cached' };
      try {
        const copy = await bundled();
        if (copy.version !== 1 || !validDate(copy.exportedAt) || !validDate(copy.observedAt) ||
          !validDate(copy.checkedAt) || !Array.isArray(copy.repositories) || !Array.isArray(copy.cards)) throw Error();
        lastGood = copy;
        return { snapshot: copy, mode: 'cached' };
      } catch { return { snapshot: null, mode: 'unavailable' }; }
    }
  };
}
