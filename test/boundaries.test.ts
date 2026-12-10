import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  checkPinnedVersions,
  checkRepository,
  checkSpecifier,
  findSpecifiers,
} from '../scripts/check-boundaries.mjs';

describe('one-way dependencies', () => {
  it('allows lower layers', () => {
    expect(checkSpecifier('packages/formats', '@rasf/core')).toEqual([]);
    expect(checkSpecifier('packages/editor', '@rasf/formats')).toEqual([]);
    expect(checkSpecifier('apps/web', '@rasf/editor')).toEqual([]);
  });

  it('rejects imports that point the wrong way', () => {
    expect(checkSpecifier('packages/core', '@rasf/formats')).toHaveLength(1);
    expect(checkSpecifier('packages/formats', '@rasf/editor')).toHaveLength(1);
    expect(checkSpecifier('packages/editor', '@rasf/web')).toHaveLength(1);
    expect(checkSpecifier('apps/web', '@rasf/desktop')).toHaveLength(1);
  });

  it('rejects relative imports into another package', () => {
    const rootDir = '/repo';
    const fromFile = '/repo/packages/core/src/index.ts';
    expect(
      checkSpecifier('packages/core', '../../formats/src/index.ts', { fromFile, rootDir }),
    ).toHaveLength(1);
    expect(checkSpecifier('packages/core', './file/file.ts', { fromFile, rootDir })).toEqual([]);
  });
});

describe('restricted libraries', () => {
  it('allows CodeMirror only in packages/editor', () => {
    expect(checkSpecifier('packages/editor', '@codemirror/view')).toEqual([]);
    expect(checkSpecifier('packages/core', '@codemirror/state')).toHaveLength(1);
    expect(checkSpecifier('packages/formats', 'codemirror')).toHaveLength(1);
    expect(checkSpecifier('apps/web', '@codemirror/view')).toHaveLength(1);
  });

  it('allows Tauri only in apps/desktop', () => {
    expect(checkSpecifier('apps/desktop', '@tauri-apps/api/core')).toEqual([]);
    expect(checkSpecifier('apps/web', '@tauri-apps/api')).toHaveLength(1);
    expect(checkSpecifier('packages/editor', '@tauri-apps/api')).toHaveLength(1);
  });

  it('allows the VS Code API only in apps/vscode', () => {
    expect(checkSpecifier('apps/vscode', 'vscode')).toEqual([]);
    expect(checkSpecifier('apps/web', 'vscode')).toHaveLength(1);
    expect(checkSpecifier('packages/editor', 'vscode')).toHaveLength(1);
  });

  it('keeps Node built-ins out of core and formats source', () => {
    expect(checkSpecifier('packages/core', 'node:fs')).toHaveLength(1);
    expect(checkSpecifier('packages/formats', 'path')).toHaveLength(1);
    expect(checkSpecifier('packages/core', 'node:fs', { isSource: false })).toEqual([]);
  });
});

describe('import detection', () => {
  it('finds static, type, re-export, dynamic and require imports', () => {
    const source = `
      import { a } from '@rasf/core';
      import type { B } from "@codemirror/state";
      import '@tauri-apps/api';
      export * from './x.ts';
      export { c } from '../y.ts';
      const d = await import('node:fs');
      const e = require('path');
    `;
    expect(findSpecifiers(source)).toEqual([
      '@rasf/core',
      '@codemirror/state',
      '@tauri-apps/api',
      './x.ts',
      '../y.ts',
      'node:fs',
      'path',
    ]);
  });
});

describe('pinned versions', () => {
  it('accepts exact versions only', () => {
    expect(
      checkPinnedVersions('p', { devDependencies: { a: '1.2.3', b: '1.0.0-beta.1' } }),
    ).toEqual([]);
    expect(
      checkPinnedVersions('p', { dependencies: { a: '^1.2.3', b: '~1.0.0', c: '*', d: 'latest' } }),
    ).toHaveLength(4);
  });
});

describe('repository check', () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  function write(path: string, content: string) {
    const full = join(dir as string, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }

  it('passes on this repository', () => {
    expect(checkRepository(join(import.meta.dirname, '..'))).toEqual([]);
  });

  it('reports a CodeMirror import in core and a wrong-way dependency', () => {
    dir = mkdtempSync(join(tmpdir(), 'boundaries-'));
    write(
      'package.json',
      JSON.stringify({ workspaces: ['packages/core', 'packages/formats'], devDependencies: {} }),
    );
    write(
      'packages/core/package.json',
      JSON.stringify({ name: '@rasf/core', dependencies: { '@rasf/formats': '0.0.0' } }),
    );
    write('packages/core/src/index.ts', "import { EditorState } from '@codemirror/state';\n");
    write('packages/formats/package.json', JSON.stringify({ name: '@rasf/formats' }));
    write('packages/formats/src/index.ts', "export * from '../../core/src/index.ts';\n");

    const problems = checkRepository(dir);
    expect(problems).toHaveLength(3);
    expect(problems.join('\n')).toMatch(/core\/package.json dependencies.*@rasf\/formats/);
    expect(problems.join('\n')).toMatch(/core\/src\/index.ts.*CodeMirror/);
    expect(problems.join('\n')).toMatch(/formats\/src\/index.ts.*relative import/);
  });
});
