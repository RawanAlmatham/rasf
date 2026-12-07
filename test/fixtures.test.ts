// Guards the shared fixture set: any accidental change to a fixture file
// (an editor, Git line-ending conversion, a sync tool) fails here.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const fixturesDir = join(root, 'fixtures');

interface ManifestEntry {
  path: string;
  category: string;
  description: string;
  size: number;
  sha256: string;
  mixIds?: string[];
}

const manifest = JSON.parse(readFileSync(join(fixturesDir, 'manifest.json'), 'utf8')) as {
  fixtures: ManifestEntry[];
};

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory()
      ? listFiles(full)
      : [relative(fixturesDir, full).split(sep).join('/')];
  });
}

describe('fixture manifest', () => {
  it.each(manifest.fixtures.map((f) => [f.path, f] as const))(
    '%s matches its checksum',
    (path, entry) => {
      const bytes = readFileSync(join(fixturesDir, path));
      expect(bytes.length).toBe(entry.size);
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(entry.sha256);
    },
  );

  it('lists every file in fixtures/', () => {
    const listed = new Set(manifest.fixtures.map((f) => f.path));
    const unlisted = listFiles(fixturesDir).filter(
      (p) => !listed.has(p) && p !== 'manifest.json' && p !== 'README.md',
    );
    expect(unlisted).toEqual([]);
  });

  it('covers every category the issue asks for', () => {
    const categories = new Set(manifest.fixtures.map((f) => f.category));
    expect([...categories].sort()).toEqual(['bytes', 'extra', 'format', 'mixed']);
  });
});

describe('mixed-content catalogue', () => {
  const lines = JSON.parse(readFileSync(join(fixturesDir, 'mixed/mix.json'), 'utf8')) as {
    id: string;
    text: string;
  }[];

  it('holds MIX-001 to MIX-100 in order with stable IDs', () => {
    expect(lines.map((l) => l.id)).toEqual(
      Array.from({ length: 100 }, (_, i) => `MIX-${String(i + 1).padStart(3, '0')}`),
    );
  });

  it('matches the plain-text copy', () => {
    const text = readFileSync(join(fixturesDir, 'mixed/mix.txt'), 'utf8');
    expect(text).toBe(lines.map((l) => `${l.id} | ${l.text}\n`).join(''));
  });

  it('format fixtures only reference known lines', () => {
    const known = new Set(lines.map((l) => l.id));
    const used = manifest.fixtures.flatMap((f) => f.mixIds ?? []);
    expect(used.filter((id) => !known.has(id))).toEqual([]);
  });
});

describe('fixture generator', () => {
  it('reproduces every fixture byte for byte', () => {
    const result = spawnSync(process.execPath, ['scripts/fixtures/generate.mjs', '--check'], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });
});
