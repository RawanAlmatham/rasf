// Fails when a package breaks the architecture rules in docs/decisions.md (D-007):
//
//   - Dependencies point one way: core -> formats -> editor -> apps.
//   - CodeMirror is imported only in packages/editor; Tauri only in apps/desktop.
//   - core and formats do not import Node built-ins (they must also run in a browser).
//   - No relative import reaches into another package.
//   - Every dependency version is pinned exactly.
//
// Checks both package.json dependencies and the import statements in source files.
//
//   node scripts/check-boundaries.mjs

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Workspace folder -> layer. A package may depend only on packages in a lower layer. */
export const LAYERS = {
  'packages/core': 0,
  'packages/formats': 1,
  'packages/editor': 2,
  'apps/web': 3,
  'apps/desktop': 3,
  'apps/vscode': 3,
};

/** Package name of each workspace folder. */
export const PACKAGE_NAMES = {
  'packages/core': '@rasf/core',
  'packages/formats': '@rasf/formats',
  'packages/editor': '@rasf/editor',
  'apps/web': '@rasf/web',
  'apps/desktop': '@rasf/desktop',
  'apps/vscode': 'rasf',
};

const RESTRICTED = [
  {
    test: (s) => s === 'codemirror' || s.startsWith('@codemirror/'),
    only: 'packages/editor',
    what: 'CodeMirror',
  },
  { test: (s) => s.startsWith('@tauri-apps/'), only: 'apps/desktop', what: 'Tauri' },
  { test: (s) => s === 'vscode', only: 'apps/vscode', what: 'The VS Code API' },
];

const NO_NODE_BUILTINS = new Set(['packages/core', 'packages/formats']);
const NODE_BUILTINS = new Set([
  'assert',
  'buffer',
  'child_process',
  'crypto',
  'events',
  'fs',
  'fs/promises',
  'http',
  'https',
  'net',
  'os',
  'path',
  'process',
  'stream',
  'url',
  'util',
  'worker_threads',
  'zlib',
]);

/** Bare package name of an import specifier, e.g. "@codemirror/view/x" -> "@codemirror/view". */
function packageOf(specifier) {
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : (parts[0] ?? specifier);
}

/**
 * Problems with one import (or dependency) in a workspace, as messages.
 * `fromFile` and `rootDir` are only needed for relative specifiers.
 *
 * @param {string} workspace
 * @param {string} specifier
 * @param {{ fromFile?: string, rootDir?: string, isSource?: boolean }} [options]
 * @returns {string[]}
 */
export function checkSpecifier(workspace, specifier, { fromFile, rootDir, isSource = true } = {}) {
  const problems = [];
  const layer = LAYERS[workspace];

  if (specifier.startsWith('.')) {
    if (fromFile && rootDir) {
      const target = relative(join(rootDir, workspace), resolve(dirname(fromFile), specifier));
      if (target.startsWith('..')) {
        problems.push(
          `relative import "${specifier}" leaves ${workspace}; import the package by name`,
        );
      }
    }
    return problems;
  }

  const name = packageOf(specifier);
  const targetWorkspace = Object.keys(PACKAGE_NAMES).find((w) => PACKAGE_NAMES[w] === name);
  if (targetWorkspace) {
    if (targetWorkspace === workspace) {
      problems.push(`imports itself by name ("${specifier}"); use a relative import`);
    } else if (LAYERS[targetWorkspace] >= layer) {
      problems.push(
        `${workspace} may not depend on ${name}: dependencies point core -> formats -> editor -> apps`,
      );
    }
  }

  for (const rule of RESTRICTED) {
    if (rule.test(specifier) && workspace !== rule.only) {
      problems.push(`${rule.what} ("${specifier}") may only be used in ${rule.only}`);
    }
  }

  if (isSource && NO_NODE_BUILTINS.has(workspace)) {
    const bare = specifier.replace(/^node:/, '');
    if (specifier.startsWith('node:') || NODE_BUILTINS.has(bare)) {
      problems.push(
        `Node built-in "${specifier}" is not allowed in ${workspace}: it must also run in a browser`,
      );
    }
  }
  return problems;
}

/** Import and export specifiers in TypeScript or JavaScript source. */
export function findSpecifiers(source) {
  const out = [];
  const patterns = [
    /\b(?:import|export)\s+(?:type\s+)?(?:[\w*{}\s,$]+?\s+from\s+)?['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) out.push(match[1]);
  }
  return out;
}

const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[\w.]+)?$/;

/** Problems with the versions in one package.json. */
export function checkPinnedVersions(label, pkg) {
  const problems = [];
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    for (const [name, version] of Object.entries(pkg[field] ?? {})) {
      if (!EXACT_VERSION.test(version)) {
        problems.push(`${label}: ${name}@"${version}" is not an exact version`);
      }
    }
  }
  return problems;
}

function sourceFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    if (['node_modules', 'dist', 'target', 'gen'].includes(name)) return [];
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(?:[cm]?[jt]sx?)$/.test(name) && !name.endsWith('.d.ts') ? [full] : [];
  });
}

/** All problems in the repository at `rootDir`. */
export function checkRepository(rootDir) {
  const problems = [];
  const rootPkg = JSON.parse(readFileSync(join(rootDir, 'package.json'), 'utf8'));
  problems.push(...checkPinnedVersions('package.json', rootPkg));

  for (const workspace of rootPkg.workspaces) {
    if (!(workspace in LAYERS)) {
      problems.push(`${workspace} has no layer in scripts/check-boundaries.mjs; add it to LAYERS`);
      continue;
    }
    const dir = join(rootDir, workspace);
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    if (pkg.name !== PACKAGE_NAMES[workspace]) {
      problems.push(
        `${workspace}/package.json is named "${pkg.name}", expected "${PACKAGE_NAMES[workspace]}"`,
      );
    }
    problems.push(...checkPinnedVersions(`${workspace}/package.json`, pkg));
    for (const field of [
      'dependencies',
      'devDependencies',
      'peerDependencies',
      'optionalDependencies',
    ]) {
      for (const name of Object.keys(pkg[field] ?? {})) {
        for (const p of checkSpecifier(workspace, name, { isSource: false })) {
          problems.push(`${workspace}/package.json ${field}: ${p}`);
        }
      }
    }
    for (const file of sourceFiles(dir)) {
      const label = relative(rootDir, file).split(sep).join('/');
      for (const specifier of findSpecifiers(readFileSync(file, 'utf8'))) {
        // Test files may use Node built-ins to read fixtures.
        const isSource = !/(^|\/)test\//.test(relative(dir, file).split(sep).join('/'));
        for (const p of checkSpecifier(workspace, specifier, {
          fromFile: file,
          rootDir,
          isSource,
        })) {
          problems.push(`${label}: ${p}`);
        }
      }
    }
  }
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..');
  const problems = checkRepository(rootDir);
  if (problems.length > 0) {
    console.error(`Package boundary check failed:\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  console.log('Package boundaries and pinned versions OK.');
}
