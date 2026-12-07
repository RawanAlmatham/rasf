// Runs the screenshot tests and files the pictures under docs/m0/screenshots,
// so they can be reviewed and committed.
//
//   npm run screenshots                       all engines
//   npm run screenshots -- --project=chromium one engine
//
// The tests write to test-results/ and the pictures are copied afterwards:
// writing many files straight into a folder that a sync client is watching
// makes the tests slow and flaky.

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const staging = join(root, 'test-results', 'screenshots');
const target = join(root, 'docs', 'm0', 'screenshots');

rmSync(staging, { recursive: true, force: true });
const result = spawnSync(
  'npx',
  ['playwright', 'test', 'e2e/screenshots.spec.ts', ...process.argv.slice(2)],
  {
    cwd: root,
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, RASF_SCREENSHOT_DIR: staging },
  },
);
if (existsSync(staging)) {
  cpSync(staging, target, { recursive: true, force: true });
  console.log(`Screenshots copied to ${target}`);
}
process.exit(result.status ?? 1);
