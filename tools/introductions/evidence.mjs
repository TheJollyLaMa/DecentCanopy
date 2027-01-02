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

// Generic helpers (layout, styles, formatting, config…) look similar to many needs without solving any: never a faint thread.
const HELPER_WORDS = new Set(['layout', 'layouts', 'style', 'styles', 'styling', 'format', 'formats', 'formatter', 'formatters', 'formatting',
  'normalize', 'normalise', 'normalizer', 'normalization', 'util', 'utils', 'utility', 'utilities', 'helper', 'helpers', 'config', 'configs',
  'configuration', 'configure', 'constant', 'constants', 'const', 'consts', 'i18n', 'locale', 'locales', 'language', 'languages', 'lang',
  'translation', 'translations', 'translate', 'rpc', 'deploy', 'deployment']);
const tokens = text => String(text || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
export const HELPER_MIN_LINES = 15;
export function genericHelper(has) {
  if (has?.kind !== 'code') return false;
  const lines = has.savings?.lines ?? has.lines;
  if (Number.isFinite(lines) && lines < HELPER_MIN_LINES) return true;
  const parts = String(has.entry || '').split('/'), base = (parts.at(-1) || '').replace(/\.[^.]+$/, '');
  const words = [...tokens(base), ...tokens(has.name), ...(/^(index|main|mod|__init__)$/i.test(base) ? tokens(parts.at(-2)) : [])];
  // One-off scripts and scaffold templates (scaffold-eth's YourContract) are tooling, not something to reuse.
  return words.some(w => HELPER_WORDS.has(w)) || /^scripts?\//i.test(has.entry || '') || /^your ?contract\b/i.test(has.name || '');
}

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
