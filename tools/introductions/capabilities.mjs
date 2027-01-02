// 🏛️ Capabilities: a capability is one entry file plus the local helper files that only it imports.
// Pages (HTML) are always their own entry; a file imported by two or more files stays its own capability,
// because it is already shared. Simple to explain, deterministic, and no graph library needed.
import path from 'node:path';
import { codeEvidence } from './evidence.mjs';

const posix = path.posix;
const JS_EXT = ['', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '/index.js', '/index.mjs', '/index.ts'];
const GENERIC = new Set(['index', 'main', 'app', '__init__', 'mod', 'lib', 'src', 'script', 'scripts', 'js', 'web', 'public', 'docs', 'utils', 'util', 'contracts', 'server']);

export const words = name => String(name || '').replace(/\.[a-z0-9]+$/i, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2')
  .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/[_\-.$/]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

export function permalink(fullName, sha, file, line) {
  const encoded = file.split('/').map(encodeURIComponent).join('/');
  return `https://github.com/${fullName}/blob/${sha}/${encoded}${line ? `#L${line}` : ''}`;
}

/** Local file an import points at, or '' for packages and URLs. */
export function resolveImport(from, spec, files, runtime) {
  spec = String(spec || '').split(/[?#]/)[0];
  if (!spec || /^(https?:)?\/\//.test(spec) || spec.startsWith('data:')) return '';
  const dir = posix.dirname(from);
  if (runtime === 'python') {
    const level = spec.match(/^\.*/)[0].length, parts = spec.slice(level).split('.').filter(Boolean);
    const bases = level ? [posix.join(dir, ...Array(Math.max(0, level - 1)).fill('..'))] : ['', 'src', dir.split('/')[0]];
    for (const base of bases) for (const tail of [`${parts.join('/')}.py`, `${parts.join('/')}/__init__.py`, `${parts.slice(0, -1).join('/')}.py`]) {
      const file = posix.normalize(posix.join(base, tail));
      if (tail !== '.py' && files.has(file)) return file;
    }
    return '';
  }
  if (!spec.startsWith('.') && !spec.startsWith('/')) return '';
  const base = spec.startsWith('/') ? spec.slice(1) : posix.join(dir, spec);
  for (const ext of runtime === 'solidity' ? [''] : JS_EXT) {
    const file = posix.normalize(base + ext);
    if (files.has(file)) return file;
  }
  return '';
}

/** README sections as { heading, text, line }. */
export function readmeSections(markdown = '') {
  const sections = [];
  let current = { heading: '', text: '', line: 1 };
  markdown.split('\n').forEach((line, index) => {
    const heading = line.match(/^#{1,6}\s+(.+?)\s*#*\s*$/);
    if (heading) { if (current.text.trim() || current.heading) sections.push(current); current = { heading: heading[1], text: '', line: index + 1 }; }
    else current.text += `${line}\n`;
  });
  if (current.text.trim() || current.heading) sections.push(current);
  return sections;
}

export const plain = text => String(text || '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/```[\s\S]*?```/g, ' ')
  .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, ' ')
  .replace(/[*_`>#|]/g, ' ').replace(/\s+/g, ' ').trim();

function nameFor(entry, reading, repoName) {
  const base = posix.basename(entry).replace(/\.[^.]+$/, '');
  const parent = posix.basename(posix.dirname(entry));
  if (reading.runtime === 'solidity') {
    const main = reading.symbols.find(s => s.kind === 'contract') || reading.symbols.find(s => s.kind === 'library' || s.kind === 'interface');
    if (main) return `${main.name} ${main.kind}`;
  }
  if (reading.title && reading.title.length <= 60) return reading.title;
  if (GENERIC.has(base.toLowerCase())) {
    const where = parent && parent !== '.' && !GENERIC.has(parent.toLowerCase()) ? words(parent) : words(repoName);
    return `${where} ${reading.runtime === 'browser' && entry.match(/\.html?$/i) ? 'page' : 'entry'}`;
  }
  return parent && parent !== '.' && !GENERIC.has(parent.toLowerCase()) ? `${words(base)} (${words(parent)})` : words(base);
}

const IDENT = /[A-Za-z_$][\w$]{4,}/g;
const FILEISH = /[\w.-]+\.(?:[cm]?js|jsx|tsx?|html?|py|sol)\b/g;
// Names so common that a mention elsewhere proves nothing.
const COMMON = new Set(['render', 'update', 'create', 'remove', 'delete', 'escape', 'escapeHtml', 'format', 'handle', 'handler', 'toggle', 'reset',
  'start', 'close', 'parse', 'fetch', 'value', 'state', 'config', 'options', 'helper', 'helpers', 'utils', 'setup', 'ready', 'onLoad', 'loadData',
  'default', 'module', 'exports', 'window', 'document', 'console', 'constructor', 'toString', 'initialize', 'refresh', 'submit', 'connect',
  'getData', 'fetchData', 'sleep', 'debounce', 'throttle', 'clamp', 'shorten', 'formatDate', 'normalize', 'validate', 'request', 'response']);
const stem = file => posix.basename(file).replace(/\.[^.]+$/, '').toLowerCase();

/** Inverted indexes: which files mention an identifier (without defining it) or a file name. */
function mentionIndex(readings, refs) {
  const idents = new Map(), fileNames = new Map();
  const add = (map, key, file) => map.set(key, (map.get(key) || new Set()).add(file));
  for (const r of [...readings, ...refs.tests.map(t => ({ ...t, test: true })), ...refs.others.map(o => ({ ...o, other: true }))]) {
    const text = r.source ?? r.text ?? '', defines = new Set((r.symbols || []).map(sym => sym.name));
    if (!r.other) for (const id of new Set(text.match(IDENT) || [])) if (!defines.has(id)) add(idents, id, r.path);
    for (const name of new Set(text.match(FILEISH) || [])) add(fileNames, posix.basename(name).toLowerCase(), r.path);
  }
  return { idents, fileNames, tests: new Set(refs.tests.map(t => t.path)), testText: new Map(refs.tests.map(t => [t.path, t.text])) };
}

const TEST_START = /^[ \t]*(?:(?:test|it)(?:\.(?:only|skip|todo))?\s*\(\s*['"`]|(?:async\s+)?def\s+test_?\w*\s*\(|function\s+test\w*\s*\()/gm;
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Test cases (`test(`/`it(`, `def test_`, Solidity `function test…`) in one test file that mention any of `names`; at least 1 for a file that mentions the code. */
export function countTestCases(text, names) {
  const starts = [...String(text || '').matchAll(TEST_START)].map(m => m.index);
  if (!starts.length || !names.length) return 1;
  const mention = new RegExp(`(^|[^\\w$])(${names.slice(0, 80).map(escapeRe).join('|')})(?![\\w$])`);
  let n = 0;
  starts.forEach((start, i) => { if (mention.test(text.slice(start, starts[i + 1] ?? text.length))) n++; });
  return n || 1;
}

/** Non-blank lines that are not only a comment: what someone would not have to write again. */
export function codeLines(source = '') {
  let n = 0, block = false;
  for (const raw of String(source).split('\n')) {
    const line = raw.trim();
    if (block) { if (line.includes('*/')) block = false; continue; }
    if (!line || line.startsWith('//') || line.startsWith('#') || line.startsWith('<!--') || line === '*/' || line.startsWith('* ')) continue;
    if (line.startsWith('/*')) { block = !line.includes('*/'); continue; }
    n++;
  }
  return n;
}

/**
 * Cheap evidence for one capability: who else mentions it (imports, <script src>, file names, distinctive multi-word names such as
 * `readRepo` or `NameNFT`; one-word names like `decode` prove nothing) and which tests do.
 */
function evidenceFor({ files, symbols, exported, documented, refBy, index }) {
  const inside = new Set(files), by = new Set();
  for (const f of files) for (const r of refBy.get(f) || []) by.add(r);
  for (const f of files) if (!GENERIC.has(stem(f))) for (const r of index.fileNames.get(posix.basename(f).toLowerCase()) || []) by.add(r);
  const names = new Set([...exported].map(e => e.replace(/^(window|globalThis|self|module\.exports|exports)\./, ''))
    .concat(symbols.map(sym => sym.name)).filter(n => n.length >= 6 && !COMMON.has(n) && words(n).split(' ').length >= 2));
  for (const n of names) for (const r of index.idents.get(n) || []) by.add(r);
  const others = [...by].filter(r => !inside.has(r));
  const spans = symbols.map(sym => sym.span);
  const stub = symbols.length > 0 && !files.some(f => /\.html?$/i.test(f)) && spans.every(Number.isFinite) && spans.reduce((a, b) => a + b, 0) <= 6;
  // Only distinctive names count a test case as this code's: one-word names such as `register` would count other code's tests too.
  const caseNames = [...new Set([...names, ...files.map(stem).filter(s => s.length >= 4 && !GENERIC.has(s))])];
  const testCases = others.filter(r => index.tests.has(r)).reduce((n, r) => n + countTestCases(index.testText.get(r), caseNames), 0);
  return { testCases, ...codeEvidence({
    testedIn: others.filter(r => index.tests.has(r)).length, usedBy: others.filter(r => !index.tests.has(r)).length,
    front: files.some(f => /^((public|docs|src|app|www|site|web)\/)?index\.html?$/i.test(f)), stub, documented, symbols: symbols.length,
  }) };
}

const rank = (symbol, exported) => (exported.has(symbol.name) ? 4 : 0) + (symbol.doc ? 2 : 0) + (symbol.kind === 'function' ? 0 : 1);

/**
 * Groups one repo's readings into capabilities.
 * `repo`: { repo, fullName, sha, license, description, readme, person }
 */
export function capabilities(repo, readings, refs = { tests: [], others: [] }) {
  const files = new Set(readings.map(r => r.path));
  const byPath = new Map(readings.map(r => [r.path, r]));
  const importers = new Map(), refBy = new Map();
  const index = mentionIndex(readings, refs);
  for (const r of readings) {
    for (const spec of [...(r.imports || []), ...(r.loads || []).map(l => /^(\.|\/|[a-z]+:)/i.test(l) ? l : `./${l}`)]) {
      const target = resolveImport(r.path, spec, files, r.runtime === 'python' ? 'python' : 'js');
      if (target && target !== r.path) refBy.set(target, (refBy.get(target) || new Set()).add(r.path));
    }
    // A page's <script src> list shows what it loads but doesn't make those scripts its private helpers: only imports do.
    for (const spec of r.imports || []) {
      const target = resolveImport(r.path, spec, files, r.runtime);
      if (target && target !== r.path) importers.set(target, new Set([...(importers.get(target) || []), r.path]));
    }
  }
  const entryOf = new Map();
  const findEntry = (file, seen = new Set()) => {
    if (entryOf.has(file)) return entryOf.get(file);
    const from = [...(importers.get(file) || [])];
    let entry = file;
    if (from.length === 1 && !/\.html?$/i.test(file) && !seen.has(from[0])) entry = findEntry(from[0], new Set([...seen, file]));
    entryOf.set(file, entry);
    return entry;
  };
  const groups = new Map();
  for (const r of readings) {
    const entry = findEntry(r.path);
    groups.set(entry, [...(groups.get(entry) || []), r.path]);
  }
  const sections = readmeSections(repo.readme);
  const repoName = repo.fullName.split('/')[1];
  const out = [];
  for (const [entry, members] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
    const main = byPath.get(entry), all = members.map(f => byPath.get(f));
    const exported = new Set(all.flatMap(r => r.exports || []));
    const symbols = all.flatMap(r => r.symbols.map(s => ({ ...s, path: r.path })));
    const docs = [...new Set([main.doc, main.title, ...all.filter(r => r !== main).map(r => r.doc)].filter(Boolean))];
    if (!symbols.length && !docs.length) continue;
    if (symbols.length < 2 && !docs.length && !exported.size) continue;
    const base = posix.basename(entry).replace(/\.[^.]+$/, '');
    const section = !GENERIC.has(base.toLowerCase()) && sections.find(s => s.text.includes(posix.basename(entry)) || s.text.includes(entry) ||
      (base.length > 5 && new RegExp(`\\b${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(s.heading)));
    const entrySymbols = [...symbols].sort((a, b) => rank(b, exported) - rank(a, exported) || (a.path === entry ? -1 : 0) - (b.path === entry ? -1 : 0) || a.line - b.line)
      .slice(0, 5).map(s => ({ name: s.name, kind: s.kind, path: s.path, line: s.line, extends: s.extends, doc: s.doc,
        url: permalink(repo.fullName, repo.sha, s.path, s.line) }));
    const runtimes = [...new Set(all.map(r => r.runtime))];
    const name = nameFor(entry, main, repoName);
    const readme = section ? plain(`${section.heading}: ${section.text}`).slice(0, 300) : '';
    const symbolText = [...new Set(symbols.map(s => words(s.name)))].slice(0, 40).join(', ');
    const symbolDocs = [...new Set(symbols.map(s => s.doc).filter(Boolean))].slice(0, 6).join(' ');
    const extendsText = symbols.filter(s => s.extends).map(s => `${s.name} extends ${s.extends}`).slice(0, 4).join('; ');
    const evidence = evidenceFor({ files: members, symbols, exported, documented: !!(section || docs.length || symbolDocs), refBy, index });
    const lines = symbols.reduce((n, sym) => n + (Number.isFinite(sym.span) ? sym.span : 0), 0);
    const { testCases, ...tierFacts } = evidence;
    // Savings: what already exists in these files, so a reuser would not write it again (no money estimate).
    const savings = { lines: all.reduce((n, r) => n + codeLines(r.source), 0), functions: symbols.filter(sym => sym.kind !== 'event').length,
      tests: tierFacts.tier === 'name-only' ? 0 : testCases };
    out.push({
      id: `${repo.repo}:${entry}`, kind: 'code', repo: repo.repo, fullName: repo.fullName, sha: repo.sha, license: repo.license,
      person: repo.person?.key ?? repo.person, entry, files: members.sort(), runtime: runtimes.length === 1 ? runtimes[0] : runtimes.join('+'), name,
      url: permalink(repo.fullName, repo.sha, entry), symbols: entrySymbols, symbolCount: symbols.length, lines, savings, evidence: tierFacts,
      summary: (docs[0] || (readme && readme.split(': ').slice(1).join(': ')) || symbolDocs || '').slice(0, 200),
      readmeUrl: section ? permalink(repo.fullName, repo.sha, repo.readmePath || 'README.md', section.line) : '',
      text: [`${words(repoName)}: ${name}.`, docs.join(' '), readme, extendsText, symbolDocs, `Code: ${symbolText}.`]
        .filter(Boolean).join(' ').replace(/\s+/g, ' ').slice(0, 1200),
    });
  }
  return out;
}
