// Guards the scenario pack (scenarios/files): its files depend on
// exact bytes, so any change by an editor, by Git or by a sync tool fails here.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const scenariosDir = join(root, 'scenarios');

describe('scenario pack', () => {
  it('matches what the generator writes', () => {
    const result = spawnSync(process.execPath, ['scripts/scenarios/generate.mjs', '--check'], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('has every file the guide names', () => {
    const manifest = JSON.parse(
      readFileSync(join(scenariosDir, 'files', 'manifest.json'), 'utf8'),
    ) as { files: { path: string }[] };
    const names = new Set(manifest.files.map((file) => file.path));
    const missing: string[] = [];
    for (const part of ['1-القراءة.md', '2-الكتابة.md', '3-الملفات.md', '4-الأدوات.md']) {
      const text = readFileSync(join(scenariosDir, part), 'utf8');
      // A file of the pack is written in the guide as `folder/name.ext`.
      for (const [, path] of text.matchAll(
        /`((?:text|json|xml|yaml|markdown|encodings)\/[^`]+)`/g,
      )) {
        if (path && !names.has(path)) missing.push(`${part}: ${path}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
