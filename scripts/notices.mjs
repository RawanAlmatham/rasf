// Writes the third-party notices that travel with the desktop app:
// the fonts (SIL Open Font License 1.1, which asks for its text and the
// copyright lines to go with the fonts), the libraries bundled into the page,
// and the Rust crates compiled into the program. Every licence text found in a
// package is kept; packages with the same text share it.
//
//   npm run notices    write apps/desktop/src-tauri/notices/THIRD-PARTY-NOTICES.txt
//
// The installers' build runs it (beforeBuildCommand in release.conf.json), for
// the system it builds for: Tauri gives that as TAURI_ENV_TARGET_TRIPLE, and
// only the crates of that system are listed. The file is not kept in git.

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'apps/desktop/src-tauri/notices/THIRD-PARTY-NOTICES.txt');
const LICENCE_FILE = /^(licen[cs]e|copying|notice|ofl)([-._].*)?$/i;

const readLicences = (dir) =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((name) => LICENCE_FILE.test(name))
        .sort()
        .map((name) => readFileSync(join(dir, name), 'utf8').replace(/\r\n/g, '\n').trim())
    : [];

// --- npm packages bundled into the page and the desktop host script ---
function npmPackages() {
  const found = new Map();
  for (const workspace of ['@rasf/web', '@rasf/desktop']) {
    const tree = JSON.parse(
      execFileSync('npm', ['ls', '-w', workspace, '--omit=dev', '--all', '--json', '--long'], {
        cwd: root,
        shell: true,
        maxBuffer: 1 << 28,
      }).toString(),
    );
    const walk = (deps) => {
      for (const [name, info] of Object.entries(deps ?? {})) {
        if (name.startsWith('@rasf/') || !info.path) {
          walk(info.dependencies);
          continue;
        }
        if (!found.has(name)) {
          found.set(name, {
            name,
            version: info.version,
            licence: typeof info.license === 'string' ? info.license : 'see text',
            texts: readLicences(info.path),
          });
        }
        walk(info.dependencies);
      }
    };
    walk(tree.dependencies);
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// --- Rust crates compiled into the program ---
const target = process.env['TAURI_ENV_TARGET_TRIPLE'] ?? process.argv[2];
const platform = target ? ['--filter-platform', target] : [];
function crates() {
  const meta = JSON.parse(
    execFileSync('cargo', ['metadata', '--format-version', '1', '--locked', ...platform], {
      cwd: join(root, 'apps/desktop/src-tauri'),
      maxBuffer: 1 << 28,
    }).toString(),
  );
  const self = meta.resolve.root;
  // Only what the program links: normal dependencies, followed from the root.
  const nodes = new Map(meta.resolve.nodes.map((node) => [node.id, node]));
  const keep = new Set();
  const visit = (id) => {
    if (keep.has(id)) return;
    keep.add(id);
    for (const dep of nodes.get(id)?.deps ?? []) {
      if (dep.dep_kinds.some((kind) => kind.kind === null)) visit(dep.pkg);
    }
  };
  visit(self);
  keep.delete(self);
  return meta.packages
    .filter((pkg) => keep.has(pkg.id))
    .map((pkg) => ({
      name: pkg.name,
      version: pkg.version,
      licence: pkg.license ?? 'see text',
      texts: readLicences(dirname(pkg.manifest_path)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
}

function section(title, packages) {
  // Packages with the same licence texts are listed together, under one copy.
  const groups = new Map();
  for (const pkg of packages) {
    const key = pkg.texts.length ? pkg.texts.join('\n\n----\n\n') : `(${pkg.licence})`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(pkg);
  }
  const rule = '='.repeat(78);
  let text = `${rule}\n${title}\n${rule}\n`;
  for (const [key, members] of groups) {
    text += `\n${members.map((p) => `${p.name} ${p.version} (${p.licence})`).join('\n')}\n\n`;
    text += key.startsWith('(')
      ? `No licence file is shipped with ${members.length > 1 ? 'these packages' : 'this package'}; ` +
        `the licence named above applies. The standard texts of MIT and Apache-2.0 are at the end of this file.\n`
      : `${key}\n`;
    text += `\n${'-'.repeat(78)}\n`;
  }
  return text;
}

const npm = npmPackages();
const fonts = npm.filter((p) => p.name.startsWith('@fontsource/'));
const libraries = npm.filter((p) => !p.name.startsWith('@fontsource/'));
const rust = crates();

// The standard texts, for packages that name a licence but ship no file.
const standard = (id) =>
  rust.concat(npm).find((p) => p.licence === id && p.texts.length === 1)?.texts[0] ?? '';
const mitText = standard('MIT');
const apacheText =
  rust
    .find((p) =>
      p.texts.some((t) => t.startsWith('Apache License') || t.includes('Apache License\n')),
    )
    ?.texts.find((t) => t.includes('Apache License')) ?? '';

const text =
  `Rasf: third-party notices\n\n` +
  `Rasf is released under the MIT licence (the file LICENSE). It includes the\n` +
  `fonts, libraries and crates listed below, each under its own licence.\n\n` +
  section('Fonts', fonts) +
  '\n' +
  section('Libraries in the page', libraries) +
  '\n' +
  section('Libraries in the program (Rust crates)', rust) +
  '\n' +
  `${'='.repeat(78)}\nStandard licence texts\n${'='.repeat(78)}\n\nMIT:\n\n${mitText}\n\n${'-'.repeat(78)}\n\nApache-2.0:\n\n${apacheText}\n`;

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, text);
console.log(
  `${fonts.length} fonts, ${libraries.length} libraries, ${rust.length} crates -> ${out}`,
);
