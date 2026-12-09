// Helpers of the Release workflow (.github/workflows/release.yml).
// The steps are described in docs/releasing.md.
//
//   node scripts/release.mjs collect <target-triple> <platform> <out-dir>
//     After `tauri build` for one system: copies the installers into
//     <out-dir> under clear names, makes the portable zip on Windows, and
//     writes updater-<platform>.json, the part of latest.json for that system.
//
//   node scripts/release.mjs updater-config <out-file> [endpoint]
//     Writes the Tauri config merged into a release build: updater files on,
//     and the public key from RASF_UPDATER_PUBKEY (the bundler checks the
//     signatures against it). An endpoint is given only for local tests.
//
//   node scripts/release.mjs finish <assets-dir> <tag>
//     After every system: joins the parts into latest.json, the file the
//     app's updater reads, and writes SHA256SUMS.txt for every file.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const REPOSITORY = 'qunaieer/rasf';

const [command, ...args] = process.argv.slice(2);

function only(dir, test) {
  const found = existsSync(dir) ? readdirSync(dir).filter(test) : [];
  if (found.length !== 1)
    throw new Error(`Expected one file in ${dir}, found: ${found.join(', ') || 'none'}`);
  return join(dir, found[0]);
}

function collect(target, platform, out) {
  const release = join(root, 'apps/desktop/src-tauri/target', target, 'release');
  const bundle = join(release, 'bundle');
  mkdirSync(out, { recursive: true });
  const put = (from, name) => {
    copyFileSync(from, join(out, name));
    return name;
  };
  // The file the updater installs, and its signature.
  let updaterFile;
  // Linux: a deb or rpm install updates from its own kind of package; the
  // updater looks for linux-x86_64-deb and -rpm first, then for the AppImage.
  const packages = [];
  if (platform.startsWith('windows')) {
    const setup = only(join(bundle, 'nsis'), (n) => n.endsWith('-setup.exe'));
    updaterFile = put(setup, `Rasf_${version}_x64-setup.exe`);
    // Portable: the program, the marker that turns portable mode on (an empty
    // settings file, D-024), and the licence texts.
    const portable = join(out, 'portable');
    rmSync(portable, { recursive: true, force: true });
    mkdirSync(portable);
    copyFileSync(join(release, 'rasf-desktop.exe'), join(portable, 'Rasf.exe'));
    writeFileSync(join(portable, 'rasf-settings.json'), '');
    copyFileSync(join(root, 'LICENSE'), join(portable, 'LICENSE.txt'));
    copyFileSync(
      join(root, 'apps/desktop/src-tauri/notices/THIRD-PARTY-NOTICES.txt'),
      join(portable, 'THIRD-PARTY-NOTICES.txt'),
    );
    const zip = join(out, `Rasf_${version}_x64_portable.zip`);
    execFileSync('powershell', [
      '-NoProfile',
      '-Command',
      `Compress-Archive -Path '${portable}\\*' -DestinationPath '${zip}' -Force`,
    ]);
    rmSync(portable, { recursive: true });
  } else if (platform.startsWith('darwin')) {
    const arch = platform.endsWith('aarch64') ? 'aarch64' : 'x64';
    put(
      only(join(bundle, 'dmg'), (n) => n.endsWith('.dmg')),
      `Rasf_${version}_${arch}.dmg`,
    );
    // The archive the updater installs exists only when the update key was given.
    const archive = readdirSync(join(bundle, 'macos')).some((n) => n.endsWith('.app.tar.gz'));
    if (archive) {
      updaterFile = put(
        only(join(bundle, 'macos'), (n) => n.endsWith('.app.tar.gz')),
        `Rasf_${version}_${arch}.app.tar.gz`,
      );
    }
  } else {
    packages.push([
      'deb',
      put(
        only(join(bundle, 'deb'), (n) => n.endsWith('.deb')),
        `Rasf_${version}_amd64.deb`,
      ),
    ]);
    packages.push([
      'rpm',
      put(
        only(join(bundle, 'rpm'), (n) => n.endsWith('.rpm')),
        `Rasf_${version}_x86_64.rpm`,
      ),
    ]);
    updaterFile = put(
      only(join(bundle, 'appimage'), (n) => n.endsWith('.AppImage')),
      `Rasf_${version}_amd64.AppImage`,
    );
  }
  const signatureOf = {
    windows: () => only(join(bundle, 'nsis'), (n) => n.endsWith('-setup.exe.sig')),
    darwin: () => only(join(bundle, 'macos'), (n) => n.endsWith('.app.tar.gz.sig')),
    linux: () => only(join(bundle, 'appimage'), (n) => n.endsWith('.AppImage.sig')),
  }[platform.split('-')[0]];
  // A build without the update key (a dry run) has no signature: no part
  // then, and finish refuses to make a release without every part.
  let signature;
  try {
    signature = readFileSync(signatureOf(), 'utf8').trim();
  } catch {
    console.log('No update signature: a dry run.');
  }
  if (signature) {
    const also = packages.map(([kind, file]) => ({
      platform: `${platform}-${kind}`,
      file,
      signature: readFileSync(
        only(join(bundle, kind), (n) => n.endsWith(`.${kind}.sig`)),
        'utf8',
      ).trim(),
    }));
    const part = { platform, file: updaterFile, signature, also };
    writeFileSync(join(out, `updater-${platform}.json`), JSON.stringify(part, null, 2));
  }
  console.log(readdirSync(out).join('\n'));
}

function finish(dir, tag) {
  const names = readdirSync(dir);
  const parts = names.filter((n) => /^updater-.*\.json$/.test(n));
  const platforms = {};
  for (const name of parts) {
    const part = JSON.parse(readFileSync(join(dir, name), 'utf8'));
    for (const entry of [part, ...(part.also ?? [])]) {
      platforms[entry.platform] = {
        signature: entry.signature,
        url: `https://github.com/${REPOSITORY}/releases/download/${tag}/${entry.file}`,
      };
    }
    rmSync(join(dir, name));
  }
  const expected = [
    'windows-x86_64',
    'darwin-aarch64',
    'darwin-x86_64',
    'linux-x86_64',
    'linux-x86_64-deb',
    'linux-x86_64-rpm',
  ];
  const missing = expected.filter((p) => !(p in platforms));
  if (missing.length) throw new Error(`No updater part for ${missing.join(', ')}`);
  // The notes themselves (both languages), so the app can show what is new
  // without leaving it (D-093); the link when there are none.
  const notesFile = join(root, 'docs/releases', `${tag.replace(/^v/, '')}.md`);
  const latest = {
    version: tag.replace(/^v/, ''),
    notes: existsSync(notesFile)
      ? readFileSync(notesFile, 'utf8')
      : `https://github.com/${REPOSITORY}/releases/tag/${tag}`,
    pub_date: new Date().toISOString(),
    platforms,
  };
  writeFileSync(join(dir, 'latest.json'), `${JSON.stringify(latest, null, 2)}\n`);
  const sums = readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name !== 'SHA256SUMS.txt')
    .map((entry) => entry.name)
    .sort()
    .map(
      (n) =>
        `${createHash('sha256')
          .update(readFileSync(join(dir, n)))
          .digest('hex')}  ${n}`,
    );
  writeFileSync(join(dir, 'SHA256SUMS.txt'), `${sums.join('\n')}\n`);
  console.log(readFileSync(join(dir, 'SHA256SUMS.txt'), 'utf8'));
}

function updaterConfig(out, endpoint) {
  const pubkey = process.env['RASF_UPDATER_PUBKEY'] ?? '';
  if (!pubkey.trim()) throw new Error('RASF_UPDATER_PUBKEY is not set');
  const updater = endpoint
    ? {
        pubkey,
        endpoints: [endpoint],
        dangerousInsecureTransportProtocol: endpoint.startsWith('http:'),
      }
    : { pubkey };
  const config = { bundle: { createUpdaterArtifacts: true }, plugins: { updater } };
  writeFileSync(out, JSON.stringify(config, null, 2));
}

if (command === 'collect' && args.length === 3) collect(args[0], args[1], args[2]);
else if (command === 'updater-config' && args.length >= 1) updaterConfig(args[0], args[1]);
else if (command === 'finish' && args.length === 2) finish(args[0], args[1]);
else {
  console.error(
    'Usage: release.mjs collect <target> <platform> <out-dir> | updater-config <out-file> [endpoint] | finish <assets-dir> <tag>',
  );
  process.exit(2);
}
