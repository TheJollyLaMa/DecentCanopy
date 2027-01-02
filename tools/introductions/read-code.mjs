// 🧬 Code reader: functions, classes (+extends), exports, doc comments and imports for each file.
// JS/TS/JSX and inline HTML <script> use @babel/parser (MIT); Python uses python3's own `ast`; Solidity uses signatures.
import { parse } from '@babel/parser';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

const PYTHON = new URL('./python-symbols.py', import.meta.url);
const NODE_BUILTINS = /^(node:|fs$|fs\/|path$|os$|child_process$|http$|https$|net$|url$|util$|stream$|worker_threads$|readline$|zlib$|events$|process$|assert$)/;
const NOISE = /^(eslint|@ts-|prettier|istanbul|jshint|global |SPDX|Copyright|@license|#region|#endregion)/i;
export const MAX_FILE_BYTES = 400_000;

export function runtimeOf(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.sol') return 'solidity';
  if (ext === '.py') return 'python';
  if (ext === '.html' || ext === '.htm') return 'browser';
  return 'js';
}

export const cleanComment = text => String(text || '')
  .split('\n').map(line => line.replace(/^\s*(\/\/\/?|\/?\*+\/?|#)\s?/, '').replace(/\*\/\s*$/, '').trim()
    .replace(/^@(notice|dev|title|description|summary|fileoverview)\s+/i, ''))
  .filter(line => /[\p{L}\p{N}]/u.test(line) && !line.startsWith('@') && !NOISE.test(line)).join(' ').replace(/\s+/g, ' ').trim().slice(0, 240);

const docOf = node => {
  const comments = node?.leadingComments || [];
  const last = comments[comments.length - 1];
  return last ? cleanComment(last.value) : '';
};

function walk(node, visit, state = { depth: 0 }) {
  if (!node || typeof node.type !== 'string') return;
  const next = visit(node, state) || state;
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'leadingComments' || key === 'trailingComments' || key === 'innerComments' || key === 'extra') continue;
    const value = node[key];
    if (Array.isArray(value)) for (const child of value) walk(child, visit, next);
    else if (value && typeof value.type === 'string') walk(value, visit, next);
  }
}

const functionInit = init => init && /^(ArrowFunctionExpression|FunctionExpression|ClassExpression)$/.test(init.type);
const calleeName = node => node?.type === 'Identifier' ? node.name
  : node?.type === 'MemberExpression' ? `${calleeName(node.object)}.${node.property?.name || ''}` : '';

/** Symbols from one JavaScript or TypeScript source. `line` offsets HTML script blocks to their line in the page. */
export function readJs(source, { file = 'file.js', line = 0 } = {}) {
  const ext = path.extname(file).toLowerCase();
  const plugins = ext === '.ts' ? ['typescript'] : ext === '.tsx' ? ['typescript', 'jsx'] : ['jsx'];
  const out = { symbols: [], imports: [], exports: [], doc: '', browser: false, node: false, error: '' };
  let ast;
  try {
    ast = parse(source, { sourceType: 'unambiguous', errorRecovery: true, allowReturnOutsideFunction: true,
      allowAwaitOutsideFunction: true, allowImportExportEverywhere: true, allowUndeclaredExports: true, plugins });
  } catch (error) {
    out.error = error.message.slice(0, 160);
    for (const match of source.matchAll(/^\s*(?:export\s+)?(?:async\s+)?(function\*?|class)\s+([A-Za-z_$][\w$]*)/gm)) {
      out.symbols.push({ name: match[2], kind: match[1].startsWith('class') ? 'class' : 'function',
        line: line + source.slice(0, match.index).split('\n').length, doc: '' });
    }
    return out;
  }
  const first = ast.comments?.[0];
  if (first && first.loc.start.line <= 3) out.doc = cleanComment(first.value);
  const add = (name, kind, node, extra = {}) => {
    if (!name || out.symbols.some(s => s.name === name && s.line === line + node.loc.start.line)) return;
    out.symbols.push({ name, kind, line: line + node.loc.start.line, span: node.loc.end.line - node.loc.start.line + 1, doc: extra.doc ?? docOf(node), ...extra });
  };
  walk(ast.program, (node, state) => {
    switch (node.type) {
      case 'ImportDeclaration': out.imports.push(node.source.value); break;
      case 'ExportAllDeclaration': out.imports.push(node.source.value); break;
      case 'ExportDefaultDeclaration': out.exports.push('default');
        if (node.declaration?.id) node.declaration.exportedDoc = docOf(node);
        break;
      case 'ExportNamedDeclaration':
        if (node.source) out.imports.push(node.source.value);
        for (const s of node.specifiers || []) out.exports.push(s.exported?.name || s.exported?.value);
        if (node.declaration) {
          node.declaration.exportedDoc = docOf(node);
          const d = node.declaration;
          if (d.id?.name) out.exports.push(d.id.name);
          for (const v of d.declarations || []) if (v.id?.name) out.exports.push(v.id.name);
        }
        break;
      case 'CallExpression': {
        const arg = node.arguments?.[0];
        if (arg?.type === 'StringLiteral' && (node.callee.type === 'Import' || calleeName(node.callee) === 'require')) {
          out.imports.push(arg.value);
          if (calleeName(node.callee) === 'require') out.node = true;
        }
        if (/^(customElements\.define|document\.|window\.addEventListener)/.test(calleeName(node.callee))) out.browser = true;
        break;
      }
      case 'ImportExpression': if (node.source?.type === 'StringLiteral') out.imports.push(node.source.value); break;
      case 'MemberExpression': {
        const name = calleeName(node);
        if (/^(document|window|localStorage|navigator)\./.test(name)) out.browser = true;
        if (/^process\.(env|argv|exit)/.test(name)) out.node = true;
        break;
      }
      case 'AssignmentExpression': {
        const target = calleeName(node.left);
        if (/^(module\.exports|exports\.\w+)$/.test(target)) {
          out.node = true;
          if (node.right.type === 'ObjectExpression') {
            for (const p of node.right.properties) if (p.key?.name) out.exports.push(p.key.name);
          } else if (target.startsWith('exports.')) out.exports.push(target.slice(8));
        }
        if (/^(window|globalThis|self)\.[A-Z]\w*$/.test(target)) { out.exports.push(target); if (target.startsWith('window')) out.browser = true; }
        break;
      }
    }
    // Only a script's top level is read: inside a named function or class, helpers stay that symbol's detail.
    if (state.depth > 0) return undefined;
    if (node.type === 'FunctionDeclaration' && node.id) {
      add(node.id.name, 'function', node, { doc: node.exportedDoc || docOf(node) });
      return { depth: 1 };
    }
    if ((node.type === 'ClassDeclaration' || node.type === 'ClassExpression') && node.id) {
      const methods = node.body.body.filter(m => m.key?.name && m.key.name !== 'constructor').map(m => m.key.name).slice(0, 12);
      add(node.id.name, 'class', node, { doc: node.exportedDoc || docOf(node), extends: calleeName(node.superClass) || undefined, methods });
      return { depth: 1 };
    }
    if (node.type === 'VariableDeclaration') for (const v of node.declarations) v.parentDoc = node.exportedDoc || docOf(node);
    if (node.type === 'VariableDeclarator' && functionInit(node.init)) {
      const init = node.init, name = node.id?.name, doc = node.parentDoc || docOf(node);
      if (init.type === 'ClassExpression') {
        const methods = init.body.body.filter(m => m.key?.name && m.key.name !== 'constructor').map(m => m.key.name).slice(0, 12);
        add(name, 'class', node, { doc, extends: calleeName(init.superClass) || undefined, methods });
      } else add(name, 'function', node, { doc });
      return { depth: 1 };
    }
    // Anonymous wrappers (IIFEs, DOMContentLoaded callbacks) still hold a script's top-level functions.
    return undefined;
  });
  out.symbols.sort((a, b) => a.line - b.line);
  if (out.imports.some(s => NODE_BUILTINS.test(s))) out.node = true;
  out.imports = [...new Set(out.imports.filter(Boolean))];
  out.exports = [...new Set(out.exports.filter(Boolean))];
  return out;
}

/** Inline <script> blocks (with their starting line), <script src> and <title> from an HTML page. */
export function readHtml(html) {
  const out = { symbols: [], imports: [], loads: [], exports: [], doc: '', title: '', browser: true, node: false, error: '' };
  out.title = (html.match(/<title[^>]*>([^<]{1,160})<\/title>/i)?.[1] || '').trim();
  const description = html.match(/<meta\s+name=["']description["']\s+content=["']([^"']{1,300})["']/i)?.[1];
  out.doc = (description || '').trim();
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = match[1], src = attrs.match(/\bsrc=["']([^"']+)["']/i)?.[1];
    if (src) { out.loads.push(src); continue; }
    if (/type=["'](importmap|application\/(ld\+)?json|text\/template)/i.test(attrs) || !match[2].trim()) continue;
    const line = html.slice(0, match.index + match[0].indexOf('>') + 1).split('\n').length - 1;
    const read = readJs(match[2], { file: 'inline.js', line });
    out.symbols.push(...read.symbols);
    out.imports.push(...read.imports);
    out.exports.push(...read.exports);
    if (read.error && !out.error) out.error = read.error;
  }
  out.imports = [...new Set(out.imports)];
  return out;
}

/** Contracts, interfaces, libraries (+ `is` parents), functions and events, with their /// or /** doc lines. */
export function readSolidity(source) {
  const out = { symbols: [], imports: [], exports: [], doc: '', browser: false, node: false, error: '' };
  let doc = [], block = false, current = null;
  source.split('\n').forEach((text, index) => {
    const line = text.trim();
    if (block) { doc.push(line); if (line.includes('*/')) block = false; return; }
    if (line.startsWith('/**')) { doc = [line]; block = !line.includes('*/'); return; }
    if (line.startsWith('///')) { doc.push(line); return; }
    const imp = line.match(/^import\s+(?:[^'"]*from\s+)?["']([^"']+)["']/);
    if (imp) { out.imports.push(imp[1]); doc = []; return; }
    const head = line.match(/^(?:abstract\s+)?(contract|interface|library)\s+(\w+)(?:\s+is\s+([^{]+))?/);
    const fn = line.match(/^function\s+(\w+)\s*\(/), ev = line.match(/^event\s+(\w+)\s*\(/);
    if (head) {
      current = head[2];
      out.symbols.push({ name: head[2], kind: head[1], line: index + 1, doc: cleanComment(doc.join('\n')),
        extends: head[3] ? head[3].split(',').map(s => s.trim().split(/[\s(]/)[0]).filter(Boolean).join(', ') : undefined });
      out.exports.push(head[2]);
    } else if (fn || ev) {
      out.symbols.push({ name: (fn || ev)[1], kind: fn ? 'function' : 'event', line: index + 1, doc: cleanComment(doc.join('\n')), parent: current || undefined });
    }
    if (line && !line.startsWith('//')) doc = [];
  });
  return out;
}

/** Runs python-symbols.py once for many files. Resolves to a Map path → reading. */
export function readPython(files, { python = 'python3', run = execFile } = {}) {
  if (!files.length) return Promise.resolve(new Map());
  return new Promise(resolve => {
    const child = run(python, [PYTHON.pathname], { maxBuffer: 64 * 1024 * 1024 }, (error, stdout) => {
      const map = new Map();
      if (error) {
        for (const file of files) map.set(file, { symbols: [], imports: [], exports: [], doc: '', error: `python3 unavailable: ${error.message.slice(0, 80)}` });
        return resolve(map);
      }
      for (const [file, reading] of Object.entries(JSON.parse(stdout))) map.set(file, { browser: false, node: false, exports: [], ...reading });
      resolve(map);
    });
    child.stdin.end(JSON.stringify(files));
  });
}

const SKIP_DIR = /(^|\/)(node_modules|vendor|vendors|third_party|dist|build|out|coverage|\.next|\.git|lib\/forge-std|lib\/openzeppelin[^/]*|venv|\.venv|site-packages|__pycache__|test|tests|__tests__|spec|e2e|fixtures|mocks?|artifacts|cache|typechain[^/]*)(\/|$)/i;
const SKIP_FILE = /(\.min\.[cm]?js|\.[st]\.sol|\.bundle\.js|\.d\.ts|\.test\.[cm]?[jt]sx?|\.spec\.[cm]?[jt]sx?|(^|\/)test_[^/]*\.py|_test\.py|(^|\/)conftest\.py|(^|\/)setup\.py|\.config\.[cm]?[jt]s|(^|\/)(eslint|prettier|babel|jest|vite|webpack|rollup|hardhat|foundry|tailwind|postcss)[^/]*\.[cm]?[jt]s)$/i;
export const CODE_FILE = /\.(m?js|cjs|jsx|ts|tsx|py|sol|html?)$/i;
const TEST_PATH = /(^|\/)(test|tests|__tests__|spec|e2e)\/|\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)test_[^/]*\.py$|_test\.py$|\.t\.sol$/i;
const REFERENCE_FILE = /(^|\/)(package\.json|pyproject\.toml)$|^\.github\/workflows\/[^/]+\.ya?ml$/i;
const VENDORED = /(^|\/)(node_modules|vendor|vendors|third_party|dist|build|venv|\.venv|site-packages|lib\/forge-std|lib\/openzeppelin[^/]*)\//i;

/**
 * Text that can mention code without being read as code: test files (for "tested") and package/workflow files (for "used").
 * Resolves to { tests: [{ path, text }], others: [{ path, text }] }.
 */
export async function readReferences(dir, files) {
  const out = { tests: [], others: [] };
  for (const file of [...files].sort()) {
    if (VENDORED.test(file)) continue;
    const list = CODE_FILE.test(file) && TEST_PATH.test(file) ? out.tests : REFERENCE_FILE.test(file) ? out.others : null;
    if (!list) continue;
    const stat = await fs.stat(path.join(dir, file)).catch(() => null);
    if (stat?.isFile() && stat.size <= MAX_FILE_BYTES) list.push({ path: file, text: await fs.readFile(path.join(dir, file), 'utf8') });
  }
  return out;
}

export const wanted = file => CODE_FILE.test(file) && !SKIP_DIR.test(file) && !SKIP_FILE.test(file);

/** Reads every wanted code file under `dir` (paths relative to it, POSIX style). */
export async function readRepo(dir, files, { python } = {}) {
  const chosen = [];
  for (const file of files.filter(wanted).sort()) {
    const stat = await fs.stat(path.join(dir, file)).catch(() => null);
    if (stat?.isFile() && stat.size <= MAX_FILE_BYTES) chosen.push(file);
  }
  const pythonFiles = chosen.filter(f => f.endsWith('.py'));
  const py = await readPython(pythonFiles.map(f => path.join(dir, f)), { python });
  const readings = [];
  for (const file of chosen) {
    const runtime = runtimeOf(file);
    let reading;
    const source = await fs.readFile(path.join(dir, file), 'utf8');
    if (runtime === 'python') reading = py.get(path.join(dir, file)) || { symbols: [], imports: [], exports: [], doc: '', error: 'not read' };
    else {
      // Generated single-line bundles carry no readable intent.
      if (source.length > 20_000 && source.split('\n').length < 20) continue;
      reading = runtime === 'solidity' ? readSolidity(source) : runtime === 'browser' ? readHtml(source) : readJs(source, { file });
    }
    const js = reading.node ? 'node' : reading.browser ? 'browser' : 'js';
    readings.push({ path: file, ...reading, runtime: runtime === 'js' ? js : runtime, source });
  }
  return readings;
}
