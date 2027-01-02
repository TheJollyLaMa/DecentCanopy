// Small translation layer for Decent dapps. Each module registers its own dictionaries, so modules never share a file.
// A value is a string with {name} slots, a { one, other } plural picked by vars.n, or a function of vars.
export const LANGS = [
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'fr', label: 'Français', short: 'FR' },
  { code: 'es', label: 'Español', short: 'ES' },
  { code: 'pt', label: 'Português', short: 'PT' }
];
const CODES = new Set(LANGS.map(l => l.code));
const STORE = 'decent.lang';
const dictionaries = Object.fromEntries(LANGS.map(l => [l.code, {}]));
const listeners = new Set();
let current = '';

const quiet = fn => { try { return fn(); } catch { return undefined; } };
const codeOf = value => String(value || '').slice(0, 2).toLowerCase();

export function register(dicts) {
  for (const [code, entries] of Object.entries(dicts)) if (CODES.has(code)) Object.assign(dictionaries[code], entries);
}

/** ?lang= first (and remembered), then the saved choice, then the browser's languages, then English. */
export function detect(win = globalThis.window) {
  const asked = codeOf(quiet(() => new URLSearchParams(win?.location?.search || '').get('lang')));
  if (CODES.has(asked)) { quiet(() => win.localStorage.setItem(STORE, asked)); return asked; }
  const saved = codeOf(quiet(() => win?.localStorage?.getItem(STORE)));
  if (CODES.has(saved)) return saved;
  const browser = win?.navigator?.languages?.length ? win.navigator.languages : [win?.navigator?.language];
  return browser.map(codeOf).find(code => CODES.has(code)) || 'en';
}

export const lang = () => current ||= detect();

export function setLang(code, win = globalThis.window) {
  code = codeOf(code);
  if (!CODES.has(code) || code === lang()) return;
  current = code;
  quiet(() => win.localStorage.setItem(STORE, code));
  for (const fn of listeners) quiet(() => fn(code));
}

export function onLang(fn) { listeners.add(fn); return () => listeners.delete(fn); }

const fill = (text, vars) => String(text).replace(/\{(\w+)\}/g, (slot, name) => vars[name] ?? slot);

/** Looks the key up in the current language, then English, then the fallback (or the key itself). */
export function t(key, vars = {}, fallback) {
  const code = lang();
  const value = dictionaries[code][key] ?? dictionaries.en[key] ?? fallback ?? key;
  if (typeof value === 'function') return value(vars);
  if (value && typeof value === 'object') {
    const form = quiet(() => new Intl.PluralRules(code).select(Number(vars.n))) || 'other';
    return fill(value[form] ?? value.other, vars);
  }
  return fill(value, vars);
}

/** Resets the cached language; tests use it between cases. */
export function resetLang(code = '') { current = CODES.has(codeOf(code)) ? codeOf(code) : ''; }
