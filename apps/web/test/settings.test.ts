// The settings text (decision D-024): defaults, damaged input,
// unknown keys, and telling the listeners.

import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  RANGES,
  SettingsStore,
  readSettings,
  type SettingsBackend,
} from '../src/app/settings.ts';
import { dueForCheck } from '../src/app/updates.ts';

function memory(start?: string): SettingsBackend & { text: string | undefined; saves: number } {
  const backend = {
    text: start,
    saves: 0,
    load: () => Promise.resolve(backend.text),
    save: (text: string) => {
      backend.text = text;
      backend.saves++;
      return Promise.resolve();
    },
  };
  return backend;
}

describe('reading settings', () => {
  it('nothing stored gives the defaults of the design guide', () => {
    expect(readSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS).toMatchObject({
      themeFamily: 'rasf',
      themeScheme: 'system',
      arabicFont: 'IBM Plex Sans Arabic',
      arabicSize: 16,
      latinFont: 'Geist Mono',
      latinSize: 15,
      lineHeight: 1.85,
      directionMode: 'auto',
      showInvisibles: false,
      language: 'system',
    });
  });

  it('a theme family of an earlier version gives the default family', () => {
    expect(readSettings({ themeFamily: 'horizon', themeScheme: 'dark' })).toMatchObject({
      themeFamily: 'rasf',
      themeScheme: 'dark',
    });
  });

  it('a stored choice of Desert opens as Diriyah, which took its place (D-068)', () => {
    expect(readSettings({ themeFamily: 'desert', themeScheme: 'light' })).toMatchObject({
      themeFamily: 'diriyah',
      themeScheme: 'light',
    });
    // The colours picked for Desert were picked on other backgrounds: they are not carried over.
    expect(
      readSettings({ tokenColours: { 'desert-light': { key: '#aa0000' } } }).tokenColours,
    ).toEqual({});
  });

  it("the user's own colours: only known themes, known kinds and plain colours are kept", () => {
    const settings = readSettings({
      tokenColours: {
        'rasf-light': { key: '#AA0000', string: 'red', nothing: '#000000' },
        'paper-dark': { number: '#12ab34' },
        'horizon-light': { key: '#000000' },
        'sadu-dark': 'red',
        'desert-light': { key: 'url(x)' },
      },
    });
    expect(settings.tokenColours).toEqual({
      'rasf-light': { key: '#aa0000' },
      'paper-dark': { number: '#12ab34' },
    });
    expect(readSettings({ tokenColours: 'none' }).tokenColours).toEqual({});
  });

  it('a value of the wrong kind falls back to its default; the others are kept', () => {
    const settings = readSettings({
      themeFamily: 'neon',
      themeScheme: 'dark',
      arabicSize: 'big',
      wrapLines: 'yes',
      directionMode: 'right',
      language: 'fr',
    });
    expect(settings.themeFamily).toBe('rasf');
    expect(settings.themeScheme).toBe('dark');
    expect(settings.arabicSize).toBe(16);
    expect(settings.wrapLines).toBe(true);
    expect(settings.directionMode).toBe('right');
    expect(settings.language).toBe('system');
  });

  it('sizes stay inside their range', () => {
    expect(readSettings({ arabicSize: 400 }).arabicSize).toBe(RANGES.arabicSize.max);
    expect(readSettings({ latinSize: 1 }).latinSize).toBe(RANGES.latinSize.min);
    expect(readSettings({ lineHeight: Number.NaN }).lineHeight).toBe(1.85);
    expect(readSettings({ lineHeight: 1.9000000001 }).lineHeight).toBe(1.9);
  });

  it('a font name cannot carry characters that would break out of a style sheet', () => {
    expect(readSettings({ arabicFont: 'Amiri"; } body { display: none' }).arabicFont).toBe(
      'Amiri  body  display: none',
    );
    expect(readSettings({ latinFont: '   ' }).latinFont).toBe('Geist Mono');
    expect(readSettings({ latinFont: 'x'.repeat(200) }).latinFont).toBe('Geist Mono');
  });

  it.each([null, 7, 'text', [], true])('%j instead of an object gives the defaults', (raw) => {
    expect(readSettings(raw)).toEqual(DEFAULT_SETTINGS);
  });
});

describe('the settings store', () => {
  it('a damaged text never stops it: the defaults are used', async () => {
    for (const text of ['{ not json', '[1, 2]', '"text"', '']) {
      const store = new SettingsStore(memory(text));
      expect(await store.load()).toEqual(DEFAULT_SETTINGS);
    }
    const failing: SettingsBackend = {
      load: () => Promise.reject(new Error('disk gone')),
      save: () => Promise.reject(new Error('disk gone')),
    };
    const store = new SettingsStore(failing);
    expect(await store.load()).toEqual(DEFAULT_SETTINGS);
    // A failed write does not throw either.
    expect(() => store.set({ wrapLines: false })).not.toThrow();
    expect(store.value.wrapLines).toBe(false);
  });

  it('a change is stored, as plain JSON, and announced with what was there before', async () => {
    const backend = memory();
    const store = new SettingsStore(backend);
    await store.load();
    const seen: [boolean, boolean][] = [];
    const stop = store.onChange((now, before) => seen.push([now.wrapLines, before.wrapLines]));
    store.set({ wrapLines: false });
    expect(seen).toEqual([[false, true]]);
    expect(JSON.parse(backend.text ?? '')).toMatchObject({
      wrapLines: false,
      themeFamily: 'rasf',
    });
    // The same value again changes nothing and writes nothing.
    store.set({ wrapLines: false });
    expect(backend.saves).toBe(1);
    stop();
    store.set({ wrapLines: true });
    expect(seen).toHaveLength(1);
  });

  it('keys this version does not know are kept when saving', async () => {
    const backend = memory(
      '{"recentFiles": ["a.json"], "themeScheme": "dark", "future": {"x": 1}}',
    );
    const store = new SettingsStore(backend);
    expect((await store.load()).themeScheme).toBe('dark');
    store.set({ themeFamily: 'sadu' });
    const stored = JSON.parse(backend.text ?? '') as Record<string, unknown>;
    expect(stored['recentFiles']).toEqual(['a.json']);
    expect(stored['future']).toEqual({ x: 1 });
    expect(stored['themeFamily']).toBe('sadu');
    expect(stored['themeScheme']).toBe('dark');
  });

  it('reset goes back to the defaults, keeps the language of the window, and leaves other keys alone', async () => {
    const backend = memory('{"recentFiles": ["a.json"], "latinSize": 20, "language": "ar"}');
    const store = new SettingsStore(backend);
    await store.load();
    store.reset();
    // The one who presses the button reads it in that language, and chose it (D-073).
    expect(store.value).toEqual({ ...DEFAULT_SETTINGS, language: 'ar' });
    expect((JSON.parse(backend.text ?? '') as Record<string, unknown>)['recentFiles']).toEqual([
      'a.json',
    ]);
  });

  it('knows the first start: nothing was stored before it', async () => {
    const first = new SettingsStore(memory());
    await first.load();
    expect(first.fresh).toBe(true);
    const later = new SettingsStore(memory('{"language": "ar"}'));
    await later.load();
    expect(later.fresh).toBe(false);
  });

  it('a wrong value given by the program is refused like one read from the text', async () => {
    const store = new SettingsStore(memory());
    await store.load();
    store.set({ arabicSize: 1000, directionMode: 'sideways' as never });
    expect(store.value.arabicSize).toBe(RANGES.arabicSize.max);
    expect(store.value.directionMode).toBe('auto');
  });
});

describe('new versions', () => {
  it('asks until answered, and reads a damaged time as never', () => {
    expect(DEFAULT_SETTINGS.checkUpdates).toBe('ask');
    expect(readSettings({ checkUpdates: 'maybe', updatesCheckedAt: -5 })).toMatchObject({
      checkUpdates: 'ask',
      updatesCheckedAt: 0,
    });
    expect(readSettings({ checkUpdates: 'no', updatesCheckedAt: 1234 })).toMatchObject({
      checkUpdates: 'no',
      updatesCheckedAt: 1234,
    });
  });

  it('restoring the defaults keeps the answer and the last look', async () => {
    const store = new SettingsStore(memory());
    await store.load();
    store.set({ checkUpdates: 'yes', updatesCheckedAt: 99, wrapLines: false });
    store.reset();
    expect(store.value).toMatchObject({
      checkUpdates: 'yes',
      updatesCheckedAt: 99,
      wrapLines: true,
    });
  });

  it('looks again after three days, and when the clock went back', () => {
    const day = 24 * 60 * 60 * 1000;
    expect(dueForCheck(0, 5 * day)).toBe(true);
    expect(dueForCheck(10 * day, 12 * day)).toBe(false);
    expect(dueForCheck(10 * day, 13 * day)).toBe(true);
    expect(dueForCheck(10 * day, 9 * day)).toBe(true);
  });
});
