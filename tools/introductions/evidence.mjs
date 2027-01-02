// 🔎 Evidence tiers: how sure the reader is that a "Has" really exists and that a need is real.
// Vocabulary follows data/agency-map.json (code-observed, documented, issue-reported) where it fits.
// Strength of an introduction = similarity × the weaker side's evidence.

/** Offers ("Has"), strongest first. */
export const HAS_TIERS = { tested: 1, used: 0.9, 'code-observed': 0.75, documented: 0.6, 'name-only': 0.35 };
/** Needs, strongest first. */
export const NEED_TIERS = { 'issue-reported': 1, roadmap: 0.9, documented: 0.8 };
/** Only offers backed by code that is used or tested can reach a report's headline. */
export const HEADLINE_TIERS = new Set(['tested', 'used']);

const round = x => Math.round(x * 1e4) / 1e4;
const weight = (tiers, evidence) => tiers[evidence?.tier] ?? Math.min(...Object.values(tiers));

export const headline = has => HEADLINE_TIERS.has(has?.evidence?.tier);
export const strength = (score, has, need) => round(score * Math.min(weight(HAS_TIERS, has?.evidence), weight(NEED_TIERS, need?.evidence)));

/**
 * Tier for one code capability from cheap facts of the parse:
 * testedIn/usedBy = how many test files / other files mention it, stub = only trivial bodies, documented = README or doc comments.
 */
export function codeEvidence({ testedIn = 0, usedBy = 0, front = false, stub = false, documented = false, symbols = 0 } = {}) {
  const tier = stub ? 'name-only' : testedIn ? 'tested' : usedBy || front ? 'used' : documented ? 'documented' : 'name-only';
  return { tier, testedIn, usedBy, front, stub, symbols };
}

const files = n => `${n} file${n === 1 ? '' : 's'}`;

/** The tier in plain words, e.g. "tested in 3 files" or "open issue". */
export function evidenceWords(evidence = {}) {
  switch (evidence.tier) {
    case 'tested': return `tested in ${files(evidence.testedIn)}${evidence.usedBy ? `, used by ${evidence.usedBy} more` : ''}`;
    case 'used': return evidence.front && !evidence.usedBy ? "the site's front page" : `used by ${evidence.usedBy} other ${evidence.usedBy === 1 ? 'file' : 'files'}`;
    case 'code-observed': return 'code seen by the Canopy map';
    case 'documented': return evidence.source === 'readme' ? 'described in the README' : evidence.source === 'map' ? 'listed on the Canopy map'
      : evidence.source === 'description' ? 'repo description only' : evidence.source === 'profile' ? 'written on the Canopy' : 'documented, not used elsewhere yet';
    case 'name-only': return evidence.stub ? 'names only: tiny or stub bodies' : 'names only: not used or documented elsewhere';
    case 'issue-reported': return 'open issue';
    case 'roadmap': return 'README roadmap';
    default: return 'unknown';
  }
}
