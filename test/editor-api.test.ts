// The public interface of @rasf/editor exposes no CodeMirror type
// (decision D-003): apps talk to RasfEditor and never to the
// library behind it, so the library can be patched, upgraded or replaced.
//
// The check is made on what TypeScript would publish: the declaration files
// that can be reached from the package's entry points.

import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '..');
const packageDir = join(root, 'packages', 'editor');
const entries = ['src/index.ts', 'src/host/host.ts'].map((p) => join(packageDir, p));

const norm = (path: string): string => resolve(path).replace(/\\/g, '/').toLowerCase();

function declarations(): Map<string, string> {
  const configPath = join(packageDir, 'tsconfig.json');
  const config = ts.parseJsonConfigFileContent(
    ts.readConfigFile(configPath, (path) => ts.sys.readFile(path)).config,
    ts.sys,
    packageDir,
  );
  const program = ts.createProgram(entries, {
    ...config.options,
    noEmit: false,
    declaration: true,
    emitDeclarationOnly: true,
    outDir: join(packageDir, '.declarations'),
    rootDir: root,
    incremental: false,
    composite: false,
  });
  const out = new Map<string, string>();
  program.emit(undefined, (fileName, text) => out.set(norm(fileName), text), undefined, true);
  return out;
}

describe('the public interface of @rasf/editor', () => {
  it('reaches no CodeMirror type', { timeout: 60_000 }, () => {
    const files = declarations();
    const outDir = join(packageDir, '.declarations');
    const start = entries.map((entry) =>
      norm(join(outDir, entry.slice(root.length + 1)).replace(/\.ts$/, '.d.ts')),
    );
    for (const entry of start) expect(files.has(entry), entry).toBe(true);

    const seen = new Set<string>();
    const outside = new Set<string>();
    const queue = [...start];
    while (queue.length > 0) {
      const file = queue.pop() as string;
      if (seen.has(file)) continue;
      seen.add(file);
      const text = files.get(file) ?? '';
      for (const match of text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
        const spec = match[1] as string;
        if (spec.startsWith('.')) {
          queue.push(norm(join(dirname(file), spec.replace(/\.(ts|js)$/, '') + '.d.ts')));
        } else {
          outside.add(spec);
        }
      }
    }

    expect(seen.size).toBeGreaterThan(4);
    const codemirror = [...outside].filter((spec) => spec.startsWith('@codemirror/'));
    expect(codemirror).toEqual([]);
    // What it may lean on: our own two packages.
    expect([...outside].sort()).toEqual(['@rasf/core', '@rasf/formats']);
  });
});
