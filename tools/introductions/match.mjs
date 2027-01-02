// 🤝 Matcher: needs (where someone is heading) ↔ "Has" (what someone else already built), by meaning.
// Pure and deterministic: the embedder is injected, scores are rounded, and ties break on ids.
// strength = similarity × the weaker side's evidence; only used/tested code reaches introductions, the rest is "maybe".
import { headline, strength } from './evidence.mjs';

export const QUERY_PREFIX = 'Represent this sentence for searching relevant passages: ';
export const DEFAULTS = { minScore: 0.7, mutualK: 5, perNeed: 3, perDirection: 3, perMember: 3, maybePerMember: 3, promiseScore: 0.6 };

const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const round = x => Math.round(x * 1e4) / 1e4;
const byStrength = (a, b) => b.strength - a.strength || b.score - a.score || a.need.id.localeCompare(b.need.id) || a.has.id.localeCompare(b.has.id);

/** Embeds texts in batches. `embed(texts, { query })` resolves to one unit-length vector per text. */
export async function embedTexts(embed, texts, { query = false, batch = 32 } = {}) {
  const out = [];
  for (let i = 0; i < texts.length; i += batch) out.push(...await embed(texts.slice(i, i + batch), { query }));
  return out;
}

function group(pairs, perDirection) {
  const groups = new Map();
  for (const pair of pairs) {
    const people = [pair.need.person, pair.has.person].sort(), id = people.join('--');
    if (!groups.has(id)) groups.set(id, { id, people, directions: new Map() });
    const directions = groups.get(id).directions;
    directions.set(pair.need.person, [...(directions.get(pair.need.person) || []), pair]);
  }
  const introductions = [];
  for (const g of groups.values()) {
    const receives = {};
    for (const [person, list] of [...g.directions].sort((a, b) => a[0].localeCompare(b[0]))) {
      const usedNeeds = new Set(), usedHas = new Set(), chosen = [];
      for (const pair of list.sort(byStrength)) {
        if (usedNeeds.has(pair.need.id) || usedHas.has(pair.has.id)) continue;
        usedNeeds.add(pair.need.id); usedHas.add(pair.has.id); chosen.push(pair);
        if (chosen.length === perDirection) break;
      }
      receives[person] = chosen;
    }
    const lists = Object.values(receives);
    introductions.push({ id: g.id, people: g.people, strength: Math.max(...lists.map(l => l[0].strength)),
      score: Math.max(...lists.map(l => l[0].score)), twoWay: lists.length === 2, receives });
  }
  return introductions.sort((a, b) => b.strength - a.strength || Number(b.twoWay) - Number(a.twoWay) || a.id.localeCompare(b.id));
}

/**
 * Scores every need against every "Has" owned by a different person.
 * Returns { pairs, introductions, maybe, promises }:
 * - introductions: people pairs built only from used/tested code, strongest first;
 * - maybe: weaker documented / map-listed matches (name-only ones are dropped and counted per person in `dropped`);
 * - promises: README/map claims of a person checked against their own code (best same-repo code similarity).
 */
export async function findIntroductions({ needs, has, embed, options = {}, samePerson = (a, b) => a === b, isAbout = () => false }) {
  const { minScore, perNeed, perDirection, promiseScore, mutualK } = { ...DEFAULTS, ...options };
  const needVecs = await embedTexts(embed, needs.map(n => n.text), { query: true });
  const hasVecs = await embedTexts(embed, has.map(h => h.text));
  // A page someone else wrote about you is not an introduction, so those pairs are skipped like same-person ones.
  const scores = needs.map((need, i) => has.map((item, j) => samePerson(need.person, item.person) || isAbout(item, need.person) ? null : round(dot(needVecs[i], hasVecs[j]))));
  // Mutual picks: an offer must also rank the need among its own closest few, so one broad "hub" offer can't match everything.
  const picked = has.map((item, j) => new Set(needs.map((need, i) => [i, scores[i][j]]).filter(([, score]) => score !== null)
    .sort((a, b) => b[1] - a[1] || needs[a[0]].id.localeCompare(needs[b[0]].id)).slice(0, mutualK).map(([i]) => i)));
  const strong = [], weak = [];
  const dropped = {};
  needs.forEach((need, i) => {
    const scored = { strong: [], weak: [] };
    has.forEach((item, j) => {
      const score = scores[i][j];
      if (score === null || score < minScore || !picked[j].has(i)) return;
      const pair = { need, has: item, score, strength: strength(score, item, need) };
      if (headline(item)) scored.strong.push(pair);
      else if (item.evidence?.tier === 'name-only') for (const p of [need.person, item.person]) dropped[p] = (dropped[p] || 0) + 1;
      else scored.weak.push(pair);
    });
    strong.push(...scored.strong.sort(byStrength).slice(0, perNeed));
    weak.push(...scored.weak.sort(byStrength).slice(0, 1));
  });
  const code = has.map((h, j) => [h, j]).filter(([h]) => h.kind === 'code');
  const promises = has.map((h, j) => [h, j]).filter(([h]) => h.kind === 'feature' || h.kind === 'offer').map(([h, j]) => {
    let best = null;
    for (const [c, k] of code) {
      if (c.repo !== h.repo) continue;
      const score = round(dot(hasVecs[j], hasVecs[k]));
      if (!best || score > best.score || (score === best.score && c.id < best.cap.id)) best = { cap: c, score };
    }
    return { has: h, best, missing: !best || best.score < promiseScore };
  });
  return { pairs: [...strong, ...weak].sort(byStrength), introductions: group(strong, perDirection), maybe: weak.sort(byStrength), dropped, promises };
}

/** The top introductions for one person key (never with themselves). */
export function forPerson(introductions, key, { perMember = DEFAULTS.perMember } = {}) {
  return introductions.filter(intro => intro.people.includes(key) && intro.people[0] !== intro.people[1]).slice(0, perMember)
    .map(intro => {
      const other = intro.people.find(p => p !== key);
      return { ...intro, me: key, other, forMe: intro.receives[key] || [], forThem: intro.receives[other] || [] };
    });
}

/** A short "maybe" list for one person: weaker matches not already in their introductions. */
export function maybeFor(maybe, key, introduced = [], { maybePerMember = DEFAULTS.maybePerMember } = {}) {
  const seen = new Set(introduced.flatMap(i => [...i.forMe, ...i.forThem]).flatMap(p => [p.need.id, p.has.id]));
  const out = [];
  for (const pair of maybe) {
    if (pair.need.person !== key && pair.has.person !== key) continue;
    if (seen.has(pair.need.id) || seen.has(pair.has.id)) continue;
    seen.add(pair.need.id); seen.add(pair.has.id); out.push(pair);
    if (out.length === maybePerMember) break;
  }
  return out;
}
