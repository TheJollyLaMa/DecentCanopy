// 🔭 Off-map discovery: members' public repos that are not on the Canopy map yet.
// Owners come from people() (the map's repo owners) plus any github.com/<login> link in the member's signed creator record,
// unless that login already belongs to someone else. Only public, non-fork, non-archived repos pushed in the last 2 years count.
const lower = value => String(value || '').toLowerCase();
const YEAR = 365 * 86400000;
// github.com/<first segment> values that are not accounts.
const NOT_LOGINS = new Set(['orgs', 'sponsors', 'features', 'topics', 'collections', 'marketplace', 'apps', 'settings', 'login', 'about',
  'pricing', 'explore', 'issues', 'pulls', 'notifications', 'new', 'search', 'site', 'contact', 'enterprise', 'team', 'readme', 'trending']);

export const OFF_MAP = { perMember: 15, total: 80, maxKb: 200 * 1024, years: 2 };

/** GitHub logins per member key: the owners people() resolved to them, plus logins linked from their own creator record. */
export function memberLogins({ members, owners, creators }) {
  const out = new Map(members.map(m => [m.key, new Set()]));
  const taken = new Map([...owners].map(([login, person]) => [lower(login), person.key]));
  for (const [login, person] of owners) if (out.has(person.key)) out.get(person.key).add(lower(login));
  for (const c of creators?.creators || []) {
    const member = members.find(m => m.wallet === lower(c.record?.wallet));
    if (!member) continue;
    for (const [, login] of JSON.stringify(c.record).matchAll(/github\.com\/([a-z0-9](?:[a-z0-9-]{0,38}))(?=[/"'\s)?#]|$)/gi)) {
      const key = lower(login);
      if (NOT_LOGINS.has(key) || (taken.has(key) && taken.get(key) !== member.key)) continue;
      out.get(member.key).add(key);
    }
  }
  return new Map([...out].map(([key, set]) => [key, [...set].sort()]));
}

/**
 * Which listed repos to read: public, non-fork, non-archived, pushed within `years`, at most `maxKb`, not on the map; the
 * `perMember` most recently pushed per member and `total` overall (members take turns, most recent first).
 * `listed` is [{ memberKey, repo }] with GitHub API repo objects.
 */
export function pickOffMap({ listed, onMap, now = new Date(), perMember = OFF_MAP.perMember, total = OFF_MAP.total, maxKb = OFF_MAP.maxKb, years = OFF_MAP.years }) {
  const since = now.getTime() - years * YEAR, seen = new Set(), by = new Map();
  for (const { memberKey, repo } of listed) {
    const name = lower(repo.full_name);
    if (!name || seen.has(name) || onMap.has(name) || repo.fork || repo.archived || repo.private || repo.visibility === 'private') continue;
    // Empty repos, `.github` and profile-README repos (named like their owner) hold no code to read.
    const [owner, repoName] = name.split('/');
    if (!repo.size || repo.size > maxKb || repoName === '.github' || repoName === owner || !(Date.parse(repo.pushed_at) >= since)) continue;
    seen.add(name);
    by.set(memberKey, [...(by.get(memberKey) || []), { memberKey, fullName: repo.full_name, pushedAt: repo.pushed_at, sizeKb: repo.size || 0 }]);
  }
  const ranked = [];
  for (const list of by.values()) {
    list.sort((a, b) => b.pushedAt.localeCompare(a.pushedAt) || a.fullName.localeCompare(b.fullName));
    list.slice(0, perMember).forEach((row, rank) => ranked.push({ ...row, rank }));
  }
  return ranked.sort((a, b) => a.rank - b.rank || b.pushedAt.localeCompare(a.pushedAt) || a.fullName.localeCompare(b.fullName))
    .slice(0, total).map(({ rank, ...row }) => row);
}

/** One page of an owner's public repos, most recently pushed first (users and organisations alike). */
export const ownerRepos = (login, get) => get(`/users/${login}/repos?type=owner&sort=pushed&direction=desc&per_page=100`).then(list => list || []);
