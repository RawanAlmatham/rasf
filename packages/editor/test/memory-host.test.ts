import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HostFileError, MemoryHost, type Host, type OutsideChange } from '../src/index.ts';

const bytes = (...values: number[]) => new Uint8Array(values);

describe('MemoryHost files', () => {
  it('reads back exactly the bytes that were added', async () => {
    const host = new MemoryHost();
    const file = host.addFile('a.json', bytes(0xef, 0xbb, 0xbf, 0x7b, 0x7d, 0x0d, 0x0a));
    expect(file.name).toBe('a.json');
    expect(await host.readFile(file)).toEqual(bytes(0xef, 0xbb, 0xbf, 0x7b, 0x7d, 0x0d, 0x0a));
  });

  it('writes replace the content and do not share memory with the caller', async () => {
    const host = new MemoryHost();
    const file = host.addFile('a.txt', bytes(1, 2, 3));
    const next = bytes(9, 8);
    await host.writeFile(file, next);
    next[0] = 0;
    expect(await host.readFile(file)).toEqual(bytes(9, 8));
    const read = await host.readFile(file);
    read[0] = 0;
    expect(host.bytesOf(file)).toEqual(bytes(9, 8));
  });

  it('rejects with HostFileError for a file that does not exist', async () => {
    const host = new MemoryHost();
    const ghost = { id: 'memory:404', name: 'ghost.txt' };
    await expect(host.readFile(ghost)).rejects.toBeInstanceOf(HostFileError);
    await expect(host.writeFile(ghost, bytes(1))).rejects.toMatchObject({ reason: 'not-found' });
    expect(host.canWrite(ghost)).toBe(false);
  });

  it('pickFile returns queued files, then undefined (cancel)', async () => {
    const host = new MemoryHost();
    const file = host.addFile('a.md', bytes());
    host.queuePick(file);
    expect(await host.pickFile()).toEqual(file);
    expect(await host.pickFile()).toBeUndefined();
  });

  it('saveFileAs creates a writable file, or nothing when the user cancels', async () => {
    const host = new MemoryHost();
    const saved = await host.saveFileAs('new.yaml', bytes(0x61));
    expect(saved?.name).toBe('new.yaml');
    expect(saved && host.canWrite(saved)).toBe(true);
    expect(saved && host.bytesOf(saved)).toEqual(bytes(0x61));

    host.queueSaveAs('renamed.yaml');
    expect((await host.saveFileAs('new.yaml', bytes()))?.name).toBe('renamed.yaml');

    host.queueSaveAs(undefined);
    expect(await host.saveFileAs('new.yaml', bytes())).toBeUndefined();
  });

  it('keeps every fixture byte-exact through read and write', async () => {
    const fixturesDir = join(import.meta.dirname, '..', '..', '..', 'fixtures');
    const manifest = JSON.parse(readFileSync(join(fixturesDir, 'manifest.json'), 'utf8')) as {
      fixtures: { path: string }[];
    };
    const host = new MemoryHost();
    for (const { path } of manifest.fixtures) {
      const original = new Uint8Array(readFileSync(join(fixturesDir, path)));
      const file = host.addFile(path, original);
      await host.writeFile(file, await host.readFile(file));
      expect(host.bytesOf(file), path).toEqual(original);
    }
  });
});

describe('MemoryHost outside changes', () => {
  it('tells listeners about changes to watched files only', () => {
    const host = new MemoryHost();
    const watched = host.addFile('watched.txt', bytes(1));
    const other = host.addFile('other.txt', bytes(1));
    const seen: OutsideChange[] = [];
    host.onOutsideChange((change) => seen.push(change));
    const stop = host.watchFile(watched);

    host.changeOutside(other, bytes(2));
    host.changeOutside(watched, bytes(2));
    expect(seen).toEqual([{ file: watched, kind: 'modified' }]);

    host.deleteOutside(watched);
    expect(seen[1]).toEqual({ file: watched, kind: 'deleted' });

    stop();
    stop();
    const again = host.addFile('again.txt', bytes(1));
    host.changeOutside(again, bytes(2));
    expect(seen).toHaveLength(2);
  });

  it('does not report its own writes as outside changes', async () => {
    const host = new MemoryHost();
    const file = host.addFile('a.txt', bytes(1));
    const seen: OutsideChange[] = [];
    host.onOutsideChange((change) => seen.push(change));
    host.watchFile(file);
    await host.writeFile(file, bytes(2));
    expect(seen).toEqual([]);
  });

  it('keeps watching until every watcher has stopped', () => {
    const host = new MemoryHost();
    const file = host.addFile('a.txt', bytes(1));
    const seen: OutsideChange[] = [];
    host.onOutsideChange((change) => seen.push(change));
    const stopA = host.watchFile(file);
    const stopB = host.watchFile(file);
    stopA();
    host.changeOutside(file, bytes(2));
    expect(seen).toHaveLength(1);
    stopB();
    host.changeOutside(file, bytes(3));
    expect(seen).toHaveLength(1);
  });
});

describe('MemoryHost state', () => {
  it('records the unsaved state the editor reports', () => {
    const host = new MemoryHost();
    expect(host.unsaved).toBe(false);
    host.setUnsaved(true);
    expect(host.unsaved).toBe(true);
  });

  it('reports theme and language and announces changes once', () => {
    const host = new MemoryHost({ theme: 'dark', language: 'ar' });
    expect(host.getTheme()).toBe('dark');
    expect(host.getLanguage()).toBe('ar');

    const themes: string[] = [];
    const languages: string[] = [];
    const stopTheme = host.onThemeChange((theme) => themes.push(theme));
    host.onLanguageChange((language) => languages.push(language));

    host.setTheme('dark');
    host.setTheme('light');
    host.setLanguage('en');
    expect(themes).toEqual(['light']);
    expect(languages).toEqual(['en']);

    stopTheme();
    host.setTheme('dark');
    expect(themes).toEqual(['light']);
    expect(host.getTheme()).toBe('dark');
  });

  it('is usable through the Host interface alone', async () => {
    const memory = new MemoryHost();
    const host: Host = memory;
    const file = await host.saveFileAs('x.json', bytes(0x7b, 0x7d));
    expect(file).toBeDefined();
    if (!file) return;
    await host.writeFile(file, bytes(0x5b, 0x5d));
    expect(await host.readFile(file)).toEqual(bytes(0x5b, 0x5d));
  });
});
