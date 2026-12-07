// Measures how long the desktop app takes to start: from launching the
// program until the page reports it is ready (editor created, samples
// listed). Also records the installer and program sizes.
//
//   npm run desktop:build                       first
//   node apps/desktop/scripts/measure-start.mjs [runs] [output.json]
//
// Without an output file the result is printed.
//
// The first run after a build or a restart is the coldest; later runs find
// the program and the web engine already in the system's file cache.

import { spawn } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const tauriDir = resolve(import.meta.dirname, '..', 'src-tauri');
const release = join(tauriDir, 'target', 'release');
const exeName = process.platform === 'win32' ? 'rasf-desktop.exe' : 'rasf-desktop';
const exe = join(release, exeName);
if (!existsSync(exe)) {
  console.error(`Build the app first (npm run desktop:build): ${exe} is missing`);
  process.exit(1);
}

const runs = Number(process.argv[2] ?? 6);
const scratch = mkdtempSync(join(tmpdir(), 'rasf-start-'));

function startOnce(index) {
  const readyFile = join(scratch, `ready-${index}.json`);
  return new Promise((resolvePromise, reject) => {
    const started = performance.now();
    const child = spawn(exe, [], {
      env: { ...process.env, RASF_READY_FILE: readyFile, RASF_EXIT_WHEN_READY: '1' },
      stdio: 'ignore',
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('The app did not report ready within 60 seconds'));
    }, 60_000);
    child.on('exit', () => {
      clearTimeout(timer);
      const wallMs = performance.now() - started;
      if (!existsSync(readyFile))
        return reject(new Error('The app exited without reporting ready'));
      const { readyMs } = JSON.parse(readFileSync(readyFile, 'utf8'));
      resolvePromise({ wallMs: Math.round(wallMs), readyMs: Math.round(readyMs) });
    });
  });
}

const results = [];
for (let i = 0; i < runs; i++) results.push(await startOnce(i));
rmSync(scratch, { recursive: true, force: true });

const bundles = join(release, 'bundle');
const installers = existsSync(bundles)
  ? readdirSync(bundles).flatMap((kind) =>
      readdirSync(join(bundles, kind))
        .filter((name) => /\.(exe|msi|dmg|deb|rpm|AppImage)$/.test(name))
        .map((name) => ({
          file: `${kind}/${name}`,
          bytes: statSync(join(bundles, kind, name)).size,
        })),
    )
  : [];

const later = results
  .slice(1)
  .map((r) => r.wallMs)
  .sort((a, b) => a - b);
const report = JSON.stringify(
  {
    platform: process.platform,
    programBytes: statSync(exe).size,
    installers,
    firstRun: results[0],
    laterRunsMedianWallMs: later[Math.floor((later.length - 1) / 2)] ?? null,
    runs: results,
  },
  null,
  2,
);
const outFile = process.argv[3];
if (outFile) writeFileSync(outFile, `${report}\n`);
else console.log(report);
