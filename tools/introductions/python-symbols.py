#!/usr/bin/env python3
"""Canopy introductions: module docstrings, top-level functions and classes (+bases) and imports for Python files.
Reads a JSON list of paths on stdin and writes {path: reading} as JSON. Standard library only."""
import ast
import json
import sys


def doc(node):
    text = ast.get_docstring(node) or ''
    return ' '.join(text.strip().split('\n\n')[0].split())[:240]


def span(node):
    return (getattr(node, 'end_lineno', None) or node.lineno) - node.lineno + 1


def read(path):
    out = {'symbols': [], 'imports': [], 'doc': '', 'error': ''}
    try:
        with open(path, encoding='utf-8', errors='replace') as handle:
            tree = ast.parse(handle.read(), filename=path)
    except (SyntaxError, ValueError) as error:
        out['error'] = str(error)[:160]
        return out
    out['doc'] = doc(tree)
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            out['imports'] += [alias.name for alias in node.names]
        elif isinstance(node, ast.ImportFrom):
            base = '.' * node.level + (node.module or '')
            out['imports'] += [base] if node.module else [base + alias.name for alias in node.names]
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            out['symbols'].append({'name': node.name, 'kind': 'function', 'line': node.lineno, 'span': span(node), 'doc': doc(node)})
        elif isinstance(node, ast.ClassDef):
            bases = ', '.join(ast.unparse(base) for base in node.bases) or None
            methods = [n.name for n in node.body if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)) and not n.name.startswith('__')][:12]
            out['symbols'].append({'name': node.name, 'kind': 'class', 'line': node.lineno, 'span': span(node), 'doc': doc(node),
                                   'extends': bases, 'methods': methods})
    out['imports'] = sorted(set(out['imports']))
    return out


if __name__ == '__main__':
    json.dump({path: read(path) for path in json.load(sys.stdin)}, sys.stdout)
