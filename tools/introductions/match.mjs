// 🤝 Matcher: needs (where someone is heading) ↔ "Has" (what someone else already built), by meaning.
// Pure and deterministic: the embedder is injected, scores are rounded, and ties break on ids.
// strength = similarity × the weaker side's evidence; only used/tested code reaches introductions, the rest is "maybe".
import { genericHelper, headline, strength } from './evidence.mjs';

export const QUERY_PREFIX = 'Represent this sentence for searching relevant passages: ';
// Parts (see intent.mjs needParts) are short, so their similarities run lower and noisier than whole needs (2026-W53: map-wide best
// 0.746, and most hits ≥ 0.72 were wrong on inspection). A part counts as covered only when the offer (or another used/tested
// capability of the same person) is the closest used/tested code on the whole map to that part AND reaches partMin.
// A need whose whole text stays below minScore is introduced through a part only when that part reaches partQualify, the offer is
// the part's closest on the map and ranks it among its own partMutualK closest parts, and the whole need still reaches partFloor.
// Such a match counts at partDiscount of its part similarity.
// Faint threads, drawn on the map but never called introductions: used/tested code whose whole match reaches faintFloor (and the
// offer ranks the need among its mutualK closest), or that is the closest used/tested code on the map to one part at faintPart.
// One per need, the best one; generic helpers (genericHelper: layout, styles, format, config, utils…, or under 15 lines) are skipped.
export const DEFAULTS = { minScore: 0.7, mutualK: 5, perNeed: 3, perDirection: 3, perMember: 3, maybePerMember: 3, promiseScore: 0.6,
  partMin: 0.66, partQualify: 0.75, partFloor: 0.62, partMutualK: 3, partDiscount: 0.9, freshPerMember: 3, faintFloor: 0.62, faintPart: 0.7, faintPerOffer: 2 };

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
export async function findIntroductions({ needs, has, embed, options = {}, samePerson = (a, b) => a === b, isAbout = () => false, offMap = () => false }) {
  const opts = { ...DEFAULTS, ...options };
  const { minScore, perNeed, perDirection, promiseScore, mutualK } = opts;
  const needVecs = await embedTexts(embed, needs.map(n => n.text), { query: true });
  const hasVecs = await embedTexts(embed, has.map(h => h.text));
  const partList = needs.flatMap((need, i) => (need.parts || []).length >= 2 ? need.parts.map(part => ({ i, text: part.text })) : []);
  const partVecs = await embedTexts(embed, partList.map(p => p.text), { query: true });
  const partsOf = needs.map(() => []);
  partList.forEach((p, n) => partsOf[p.i].push(n));
  const rows = new Map();
  const partRow = n => { if (!rows.has(n)) rows.set(n, Float32Array.from(hasVecs, v => dot(partVecs[n], v))); return rows.get(n); };
  const lead = has.map((h, j) => j).filter(j => headline(has[j]));
  // A page someone else wrote about you is not an introduction, so those pairs are skipped like same-person ones.
  const scores = needs.map((need, i) => has.map((item, j) => samePerson(need.person, item.person) || isAbout(item, need.person) ? null : round(dot(needVecs[i], hasVecs[j]))));
  // Mutual picks: an offer must also rank the need among its own closest few, so one broad "hub" offer can't match everything.
  const picked = has.map((item, j) => new Set(needs.map((need, i) => [i, scores[i][j]]).filter(([, score]) => score !== null)
    .sort((a, b) => b[1] - a[1] || needs[a[0]].id.localeCompare(needs[b[0]].id)).slice(0, mutualK).map(([i]) => i)));
  const strong = [], weak = [], strongBy = needs.map(() => []);
  const dropped = {};
  // The closest used/tested code on the whole map to part n, from anyone but the need's own person.
  const tops = new Map();
  const onMap = n => {
    if (!tops.has(n)) {
      const row = partRow(n), person = needs[partList[n].i].person;
      let top = null;
      for (const k of lead) if (!samePerson(has[k].person, person) && !isAbout(has[k], person) && (!top || row[k] > top.score)) top = { k, score: row[k] };
      tops.set(n, top);
    }
    return tops.get(n);
  };
  /** Which parts of need i the offer j (or another used/tested capability of the same person) already covers. */
  const coverage = (i, j) => {
    if (partsOf[i].length < 2) return null;
    const parts = partsOf[i].map(n => {
      const row = partRow(n), top = onMap(n);
      const pick = !top || row[j] >= top.score ? { k: j, score: row[j] } : samePerson(has[top.k].person, has[j].person) ? top : null;
      const best = pick && pick.score >= opts.partMin ? pick : null;
      const offer = best && has[best.k];
      return { text: partList[n].text, covered: !!best, score: round(best ? best.score : row[j]),
        bestOfferLabel: offer?.name ?? null, bestOfferUrl: offer?.url ?? null, bestOfferId: offer?.id ?? null };
    });
    return { covered: parts.filter(p => p.covered).length, total: parts.length, done: needs[i].partsDone || 0, parts };
  };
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
    strongBy[i] = scored.strong;
    weak.push(...scored.weak.sort(byStrength).slice(0, 1));
  });
  // Partial solves: the offer's closest few parts (across everyone else's needs) may introduce a need the whole text missed.
  for (const j of lead) {
    const row = partList.map((p, n) => [n, samePerson(needs[p.i].person, has[j].person) || isAbout(has[j], needs[p.i].person) ? -1 : partRow(n)[j]])
      .filter(([, score]) => score >= 0).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, opts.partMutualK);
    for (const [n, partScore] of row) {
      const i = partList[n].i, score = scores[i][j];
      if (partScore < opts.partQualify || score === null || score >= minScore || score < opts.partFloor || onMap(n)?.k !== j) continue;
      if (strongBy[i].some(p => p.has === has[j])) continue;
      strongBy[i].push({ need: needs[i], has: has[j], score, partScore: round(partScore), part: partList[n].text, qualifiedBy: 'part',
        strength: round(strength(partScore, has[j], needs[i]) * opts.partDiscount) });
    }
  }
  strongBy.forEach(list => strong.push(...list.sort(byStrength).slice(0, perNeed)));
  const index = new Map(has.map((h, j) => [h, j]));
  for (const pair of [...strong, ...weak]) pair.coverage = coverage(needs.indexOf(pair.need), index.get(pair.has));
  const faint = [], taken = new Set([...strong, ...weak].map(p => `${p.need.id}~${p.has.id}`));
  needs.forEach((need, i) => {
    let best = null;
    for (const j of lead) {
      const score = scores[i][j];
      if (score === null || score >= minScore || score < opts.faintFloor || !picked[j].has(i) || genericHelper(has[j])) continue;
      if (!best || score > best.score) best = { j, score };
    }
    for (const n of partsOf[i]) {
      const top = onMap(n);
      if (!top || top.score < opts.faintPart || scores[i][top.k] === null || genericHelper(has[top.k])) continue;
      if (!best || top.score > (best.partScore ?? best.score)) best = { j: top.k, score: scores[i][top.k], partScore: round(top.score), part: partList[n].text };
    }
    if (!best || taken.has(`${need.id}~${has[best.j].id}`)) return;
    faint.push({ need, has: has[best.j], score: best.score, ...(best.part ? { partScore: best.partScore, part: best.part, qualifiedBy: 'part' } : {}),
      strength: strength(best.partScore ?? best.score, has[best.j], need), coverage: coverage(i, best.j) });
  });
  // Your own code that is not on the map yet may already solve a need in another of your repos (same threshold, mutual top few).
  const self = [];
  for (const j of lead.filter(j => offMap(has[j]))) {
    const mine = needs.map((need, i) => [i, need]).filter(([, need]) => samePerson(need.person, has[j].person) && need.repo && need.repo !== has[j].repo)
      .map(([i]) => [i, round(dot(needVecs[i], hasVecs[j]))]).sort((a, b) => b[1] - a[1] || needs[a[0]].id.localeCompare(needs[b[0]].id)).slice(0, mutualK);
    for (const [i, score] of mine) if (score >= minScore) self.push({ need: needs[i], has: has[j], score, strength: strength(score, has[j], needs[i]), coverage: coverage(i, j) });
  }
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
  return { pairs: [...strong, ...weak].sort(byStrength), introductions: group(strong, perDirection), maybe: weak.sort(byStrength), dropped, promises,
    // A broad "hub" offer can be the closest code to many parts; it keeps only its faintPerOffer strongest faint threads.
    faint: faint.sort(byStrength).filter((p, n, list) => list.slice(0, n).filter(q => q.has === p.has).length < opts.faintPerOffer), self: self.sort(byStrength), parts: partList.length, vectors: { needs: needVecs } };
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
