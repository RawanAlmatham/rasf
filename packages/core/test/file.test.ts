import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CR,
  CRLF,
  DecodeError,
  EncodeError,
  LF,
  compressLineEndings,
  decodeFile,
  encodeFile,
  expandLineEndings,
  lineEndingAt,
  newFileProfile,
  spliceLineEndings,
  type Encoding,
  type FileProfile,
  type LineEnding,
} from '../src/index.ts';
import { windows1256HighHalf } from '../src/file/windows-1256.ts';

const fixturesDir = join(import.meta.dirname, '..', '..', '..', 'fixtures');

interface ManifestEntry {
  path: string;
  category: string;
  encoding: Encoding;
  bom: boolean;
  lineEndings: 'lf' | 'crlf' | 'cr' | 'mixed' | 'none';
  trailingNewline: boolean;
}

const manifest = JSON.parse(readFileSync(join(fixturesDir, 'manifest.json'), 'utf8')) as {
  fixtures: ManifestEntry[];
};

const read = (path: string) => new Uint8Array(readFileSync(join(fixturesDir, path)));
const bytesOf = (...values: number[]) => new Uint8Array(values);

function endingKind(profile: FileProfile): ManifestEntry['lineEndings'] {
  const kinds = new Set(profile.lineEndings.map((run) => run.ending));
  if (kinds.size === 0) return 'none';
  if (kinds.size > 1) return 'mixed';
  return ({ '\n': 'lf', '\r\n': 'crlf', '\r': 'cr' } as const)[[...kinds][0] as LineEnding];
}

describe('decode then encode gives identical bytes', () => {
  const bytesFixtures = manifest.fixtures.filter((f) => f.category === 'bytes');

  it('has the byte-exact fixtures to test', () => {
    expect(bytesFixtures.length).toBeGreaterThanOrEqual(20);
  });

  it.each(manifest.fixtures.map((f) => [f.path, f] as const))('%s', (path, entry) => {
    const original = read(path);
    const { text, profile } = decodeFile(original);

    expect(text).not.toContain('\r');
    expect(profile.encoding).toBe(entry.encoding);
    expect(profile.bom).toBe(entry.bom);
    expect(endingKind(profile)).toBe(entry.lineEndings);
    expect(profile.trailingNewline).toBe(entry.trailingNewline);

    expect(encodeFile(text, profile)).toEqual(original);
  });
});

describe('decodeFile', () => {
  it('records the ending of every line in a mixed file', () => {
    const { text, profile } = decodeFile(read('bytes/utf8-mixed-endings.txt'));
    expect(expandLineEndings(profile.lineEndings)).toEqual([LF, CRLF, CR, CRLF, LF]);
    expect(text.split('\n')).toHaveLength(6);
  });

  it('treats LF followed by CR as two line breaks, not CRLF', () => {
    const { text, profile } = decodeFile(bytesOf(0x61, 0x0a, 0x0d, 0x62));
    expect(text).toBe('a\n\nb');
    expect(expandLineEndings(profile.lineEndings)).toEqual([LF, CR]);
  });

  it('keeps direction controls, ZWJ, ZWNJ and U+FEFF inside the text', () => {
    const { text } = decodeFile(read('bytes/utf8-direction-controls.txt'));
    for (const ch of ['‎', '‏', '؜', '‮', '⁧', '⁩', '‍', '‌', '﻿']) {
      expect(text).toContain(ch);
    }
  });

  it('keeps an unpaired surrogate from UTF-16', () => {
    const { text } = decodeFile(read('bytes/utf16le-bom-lone-surrogate.txt'));
    expect(text).toContain('\ud800');
  });

  it('does not treat U+2028, U+2029 or U+0085 as line breaks', () => {
    const { text, profile } = decodeFile(new TextEncoder().encode('a b c\u0085d'));
    expect(profile.lineEndings).toEqual([]);
    expect(text).toBe('a b c\u0085d');
  });

  it('reads a UTF-16 byte-order mark with an odd byte count as Windows-1256', () => {
    const original = bytesOf(0xff, 0xfe, 0x41, 0x00, 0x42);
    const { text, profile } = decodeFile(original);
    expect(profile.encoding).toBe('windows-1256');
    expect(profile.bom).toBe(false);
    expect(encodeFile(text, profile)).toEqual(original);
  });

  it('reads a UTF-8 byte-order mark followed by invalid UTF-8 as Windows-1256', () => {
    const original = bytesOf(0xef, 0xbb, 0xbf, 0xc7, 0xe1);
    const { text, profile } = decodeFile(original);
    expect(profile).toMatchObject({ encoding: 'windows-1256', bom: false });
    expect(encodeFile(text, profile)).toEqual(original);
  });

  it('can be forced to an encoding', () => {
    const original = read('bytes/utf8-lf.txt');
    const forced = decodeFile(original, { encoding: 'windows-1256' });
    expect(forced.profile.encoding).toBe('windows-1256');
    expect(encodeFile(forced.text, forced.profile)).toEqual(original);
  });

  it('detects the byte-order mark of a forced encoding', () => {
    const { profile } = decodeFile(read('bytes/utf16be-bom-lf.txt'), { encoding: 'utf-16be' });
    expect(profile.bom).toBe(true);
  });

  it('throws DecodeError when forced bytes are invalid', () => {
    expect(() => decodeFile(read('bytes/invalid-utf8.txt'), { encoding: 'utf-8' })).toThrow(
      DecodeError,
    );
    expect(() => decodeFile(bytesOf(0x41), { encoding: 'utf-16le' })).toThrow(DecodeError);
  });
});

describe('Windows-1256 table', () => {
  it('matches the WHATWG table for every byte', () => {
    const decoder = new TextDecoder('windows-1256');
    for (let byte = 0; byte < 256; byte++) {
      const { text } = decodeFile(bytesOf(byte === 0x0d || byte === 0x0a ? 0x20 : byte), {
        encoding: 'windows-1256',
      });
      const expected = decoder.decode(bytesOf(byte === 0x0d || byte === 0x0a ? 0x20 : byte));
      expect(text).toBe(expected);
    }
  });

  it('maps every high byte to a different character', () => {
    expect(new Set(windows1256HighHalf).size).toBe(128);
  });

  it('round-trips all 256 byte values', () => {
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    const { text, profile } = decodeFile(all, { encoding: 'windows-1256' });
    expect(encodeFile(text, profile)).toEqual(all);
  });
});

describe('encodeFile', () => {
  it('writes a new file as UTF-8 without byte-order mark', () => {
    expect(encodeFile('', newFileProfile())).toEqual(new Uint8Array(0));
  });

  it('throws EncodeError for a character Windows-1256 cannot hold', () => {
    const { profile } = decodeFile(read('bytes/windows-1256-crlf.txt'));
    const text = '١\n'.repeat(6);
    expect(() => encodeFile(text, profile)).toThrow(EncodeError);
  });

  it('throws EncodeError for an unpaired surrogate in UTF-8', () => {
    expect(() => encodeFile('a\ud800b', newFileProfile())).toThrow(EncodeError);
  });

  it('refuses text with a carriage return', () => {
    expect(() => encodeFile('a\r', newFileProfile())).toThrow(RangeError);
  });

  it('refuses text whose line count does not match the profile', () => {
    expect(() => encodeFile('a\nb', newFileProfile())).toThrow(/spliceLineEndings/);
  });
});

describe('line endings after an edit (decision D-012)', () => {
  const runs = (...list: LineEnding[]) => compressLineEndings(list);

  it('gives a new line break the ending of the line where Enter was pressed', () => {
    // Lines: 0 LF, 1 CRLF, 2 LF. Enter inside line 1.
    const result = spliceLineEndings(runs(LF, CRLF, LF), 1, 0, 1);
    expect(expandLineEndings(result)).toEqual([LF, CRLF, CRLF, LF]);
  });

  it('uses the nearest line above when Enter is pressed on the last line', () => {
    // Lines: 0 CRLF, 1 CR, 2 has no ending.
    const result = spliceLineEndings(runs(CRLF, CR), 2, 0, 1);
    expect(expandLineEndings(result)).toEqual([CRLF, CR, CR]);
  });

  it('uses LF when there is nothing to copy', () => {
    expect(expandLineEndings(spliceLineEndings([], 0, 0, 2))).toEqual([LF, LF]);
  });

  it('keeps the tail ending when two lines are joined', () => {
    // Backspace at the start of line 1 removes the CRLF that ends line 0.
    const result = spliceLineEndings(runs(CRLF, LF, CR), 0, 1, 0);
    expect(expandLineEndings(result)).toEqual([LF, CR]);
  });

  it('gives pasted line breaks the ending of the line where the edit starts', () => {
    // Replace from line 0 to line 2 with text holding 3 breaks.
    const result = spliceLineEndings(runs(CRLF, LF, CR, LF), 0, 2, 3);
    expect(expandLineEndings(result)).toEqual([CRLF, CRLF, CRLF, CR, LF]);
  });

  it('merges runs', () => {
    expect(spliceLineEndings(runs(LF, LF), 1, 0, 3)).toEqual([{ ending: LF, count: 5 }]);
  });

  it('rejects an edit that does not fit', () => {
    expect(() => spliceLineEndings(runs(LF), 1, 1, 0)).toThrow(RangeError);
  });

  it('finds the ending of a given line', () => {
    const r = runs(LF, LF, CRLF);
    expect([0, 1, 2, 3].map((i) => lineEndingAt(r, i))).toEqual([LF, LF, CRLF, undefined]);
  });

  it('changes only the edited span when saving after an edit', () => {
    const original = read('bytes/utf8-mixed-endings.txt');
    const { text, profile } = decodeFile(original);
    // Press Enter at the end of line 1 (which ends in CRLF) and type "x".
    const lines = text.split('\n');
    lines.splice(2, 0, 'x');
    const edited = encodeFile(lines.join('\n'), {
      ...profile,
      lineEndings: spliceLineEndings(profile.lineEndings, 1, 0, 1),
    });
    const before = new TextDecoder().decode(original);
    const after = new TextDecoder().decode(edited);
    const cut = before.indexOf('\r\n') + 2;
    expect(after).toBe(before.slice(0, cut) + 'x\r\n' + before.slice(cut));
  });
});

describe('large files', () => {
  it('round-trips about 1 MB of mixed Arabic text with mixed line endings', () => {
    const mix = JSON.parse(readFileSync(join(fixturesDir, 'mixed/mix.json'), 'utf8')) as {
      text: string;
    }[];
    const endings = ['\n', '\r\n', '\r'];
    let raw = '';
    for (let i = 0; raw.length < 700_000; i++) {
      raw +=
        (mix[i % mix.length] as { text: string }).text +
        (endings[i % 7 === 0 ? i % 3 : 1] as string);
    }
    const original = new TextEncoder().encode(raw);
    expect(original.length).toBeGreaterThan(1_000_000);
    const { text, profile } = decodeFile(original);
    expect(encodeFile(text, profile)).toEqual(original);
  });
});
