// 🧭 Intent: where members are heading (needs) and what they say they already have (extra "Has"),
// from open issues, README roadmap/feature lines, the Canopy map, project details and signed creator records.
import { permalink, plain, readmeSections } from './capabilities.mjs';
import { HAS_TIERS } from './evidence.mjs';

export const SITE = 'https://thejollylama.github.io/DecentCanopy/';
export const profileUrl = wallet => `${SITE}?view=1&entity=decent-creator:${wallet}&details=1`;

const ROADMAP = /road\s?map|to-?\s?do|next steps?|planned|plans|coming soon|future|wish\s?list|help wanted|ideas|backlog|open questions|what'?s next|milestones?/i;
const FEATURES = /features?|what it does|highlights|capabilit|what you can do|what'?s inside|includes|key parts/i;
const clip = (text, n) => { text = String(text || '').trim(); return text.length > n ? `${text.slice(0, n - 1).replace(/\s+\S*$/, '')}…` : text; };

/** The first readable paragraph of an issue body (headings, templates, images and code skipped). */
export function firstParagraph(body = '') {
  const cleaned = String(body).replace(/<!--[\s\S]*?-->/g, '').replace(/```[\s\S]*?```/g, '').replace(/\r/g, '');
  for (const block of cleaned.split(/\n\s*\n/)) {
    const lines = block.split('\n').filter(line => !/^\s*#{1,6}\s/.test(line) && !/^\s*(!\[|<img|---|\|)/.test(line));
    const text = plain(lines.join(' '));
    if (text.length >= 20) return clip(text, 280);
  }
  return '';
}

/** Open issues (not pull requests) as needs. */
export function issueNeeds(repo) {
  return (repo.issues || []).map(issue => ({
    id: `${repo.repo}#${issue.number}`, kind: 'issue', person: repo.person.key, repo: repo.repo, fullName: repo.fullName,
    title: clip(issue.title, 140), detail: firstParagraph(issue.body), url: issue.url, source: `${repo.fullName} #${issue.number}`,
    evidence: { tier: 'issue-reported' },
  })).map(need => ({ ...need, text: `${need.title}. ${need.detail}`.trim() }));
}

const listItems = text => text.split('\n').map((line, i) => ({ line: i, m: line.match(/^\s*(?:[-*+]|\d+[.)])\s+(\[( |x|X)\]\s+)?(.+)$/) }))
  .filter(x => x.m).map(x => ({ offset: x.line, checked: /x/i.test(x.m[2] || ''), box: !!x.m[1], text: plain(x.m[3]) }))
  .filter(x => x.text.length >= 12);

/** README roadmap/todo lines become needs; README feature lines become extra "Has". */
export function readmeIntent(repo) {
  const needs = [], has = [];
  if (!repo.readme) return { needs, has };
  const file = repo.readmePath || 'README.md';
  for (const section of readmeSections(repo.readme)) {
    const items = listItems(section.text);
    const roadmap = ROADMAP.test(section.heading), features = !roadmap && FEATURES.test(section.heading);
    for (const item of items) {
      const line = section.line + 1 + item.offset, url = permalink(repo.fullName, repo.sha, file, line);
      const done = item.checked || /^(✅|✔️?|☑️?|~~)/u.test(item.text);
      if (!done && (roadmap || item.box) && needs.length < 15) {
        needs.push({ id: `${repo.repo}:readme:${line}`, kind: 'roadmap', person: repo.person.key, repo: repo.repo, fullName: repo.fullName,
          title: clip(item.text, 140), detail: section.heading ? `README · ${plain(section.heading)}` : 'README', text: item.text, url,
          source: `${repo.fullName} README`, evidence: { tier: 'roadmap' } });
      } else if (features && has.length < 12) {
        has.push({ id: `${repo.repo}:feature:${line}`, kind: 'feature', person: repo.person.key, repo: repo.repo, fullName: repo.fullName,
          sha: repo.sha, license: repo.license, name: clip(item.text, 90), summary: clip(item.text, 200), url, symbols: [], runtime: '',
          text: `${repo.fullName.split('/')[1]}: ${item.text}`, evidence: { tier: 'documented', source: 'readme' } });
      }
    }
  }
  return { needs, has };
}

/** A repo's own one-line description (and topics) as a "Has". */
export function repoHas(repo) {
  if (!repo.description) return [];
  return [{ id: `${repo.repo}:repo`, kind: 'repo', person: repo.person.key, repo: repo.repo, fullName: repo.fullName, sha: repo.sha,
    license: repo.license, name: repo.fullName.split('/')[1], summary: clip(repo.description, 200), url: repo.url, symbols: [], runtime: '',
    text: `${repo.fullName.split('/')[1]}: ${repo.description}${repo.topics?.length ? `. Topics: ${repo.topics.join(', ')}` : ''}`,
    evidence: { tier: 'documented', source: 'description' } }];
}

/**
 * Needs and offers the Canopy already records: data/agency-map.json needs/offers, data/project-details.json plans and
 * signed creator project descriptions. `repoBy(repo)` finds a collected public repo.
 */
export function canopyIntent({ agency, creators, details }, { personOfRepo, members, repoBy }) {
  const needs = [], has = [];
  for (const p of agency.projects || []) {
    if (!p.repo || p.external) continue;
    const person = personOfRepo(p.repo), repo = repoBy(p.repo);
    if (!person?.member) continue;
    const mapUrl = `https://github.com/TheJollyLaMa/DecentCanopy/blob/main/data/agency-map.json`;
    for (const n of p.needs || []) {
      needs.push({ id: `map:${p.id}:${n.id}`, kind: 'map-need', person: person.key, repo: repo?.repo || p.repo.toLowerCase(), fullName: repo?.fullName || p.repo,
        title: clip(n.label, 140), detail: clip(n.detail, 280), url: n.evidence?.[0]?.url || mapUrl, source: `Canopy map · ${p.name}`,
        text: `${p.name}: ${n.label}. ${n.detail || ''}`.trim(), evidence: { tier: n.state === 'issue-reported' ? 'issue-reported' : 'documented', source: 'map' } });
    }
    for (const o of p.offers || []) {
      has.push({ id: `map:${p.id}:${o.id}`, kind: 'offer', person: person.key, repo: repo?.repo || p.repo.toLowerCase(), fullName: repo?.fullName || p.repo,
        sha: repo?.sha, license: repo?.license ?? null, name: clip(o.label, 90), summary: clip(o.detail, 200), url: o.evidence?.[0]?.url || mapUrl,
        symbols: [], runtime: '', text: `${p.name}: ${o.label}. ${o.detail || ''}`.trim(),
        evidence: { tier: o.state === 'code-observed' ? 'code-observed' : 'documented', source: 'map' }, evidenceUrls: (o.evidence || []).map(e => e.url).filter(Boolean) });
    }
  }
  for (const p of details.projects || []) {
    const person = personOfRepo(p.repoUrl?.replace(/^https:\/\/github\.com\//i, '') || '');
    if (!person?.member || !p.summary) continue;
    needs.push({ id: `details:${p.slug}`, kind: 'plan', person: person.key, repo: '', fullName: '', title: clip(`${p.name}: ${p.stage || p.summary}`, 140),
      detail: clip(p.summary, 280), url: p.ledgerUrl || p.repoUrl, source: `Canopy project details · ${p.name}`,
      text: `${p.name}. ${p.summary}${p.stage ? ` Stage: ${p.stage}.` : ''}`, evidence: { tier: 'documented', source: 'profile' } });
  }
  for (const c of creators.creators || []) {
    const r = c.record, person = members.find(m => m.wallet === String(r?.wallet).toLowerCase());
    if (!person) continue;
    const profile = profileUrl(person.wallet);
    for (const p of r.projects || []) {
      const first = String(p.description || '').split(/\n\s*\n/)[0];
      if (!first || ['complete', 'archived', 'paused'].includes(p.status)) continue;
      needs.push({ id: `record:${person.wallet}:${p.key}`, kind: 'project', person: person.key, repo: '', fullName: '', title: clip(`${p.name}: ${plain(first)}`, 140),
        detail: clip(plain(first), 280), url: profile, source: `${r.name}'s Canopy profile · ${p.name}`, text: `${p.name}: ${plain(first)}`.slice(0, 600),
        evidence: { tier: 'documented', source: 'profile' } });
    }
  }
  return { needs, has };
}

/**
 * A map offer whose evidence links to a file we read takes that code's tier (and entry points) when it is stronger,
 * so "code-observed" becomes "used"/"tested" when the parse shows it.
 */
export function linkOfferEvidence(offer, repoBy) {
  let best = null;
  for (const url of offer.evidenceUrls || []) {
    const m = String(url).match(/github\.com\/([^/]+\/[^/#?]+)\/(?:blob|tree)\/[^/]+\/([^#?]+)/i);
    const repo = m && repoBy(m[1]);
    const file = m && decodeURIComponent(m[2]).replace(/\/$/, '');
    for (const cap of repo?.caps || []) {
      if (!cap.files.some(f => f === file || f.startsWith(`${file}/`))) continue;
      if (!best || HAS_TIERS[cap.evidence.tier] > HAS_TIERS[best.evidence.tier]) best = cap;
    }
  }
  if (!best || HAS_TIERS[best.evidence.tier] <= HAS_TIERS[offer.evidence.tier]) return offer;
  return { ...offer, evidence: { ...best.evidence, via: best.id }, symbols: best.symbols, runtime: best.runtime, sha: best.sha, license: best.license };
}
