import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CR,
  CRLF,
  DecodeError,
  LF,
  checkXmlEncoding,
  compressLineEndings,
  convertEncoding,
  convertLineEndings,
  decodeFile,
  encodeFile,
  encodeText,
  expandLineEndings,
  findUnencodable,
  firstInvalidUtf8,
  joinLineEndings,
  lineEndingKind,
  newFileProfile,
  sameProfile,
  spliceLineEndings,
  type Encoding,
  type FileProfile,
} from '../src/index.ts';

const fixturesDir = join(import.meta.dirname, '..', '..', '..', 'fixtures');
const manifest = JSON.parse(readFileSync(join(fixturesDir, 'manifest.json'), 'utf8')) as {
  fixtures: { path: string; encoding: Encoding }[];
};
const read = (path: string) => new Uint8Array(readFileSync(join(fixturesDir, path)));
const bytesOf = (...values: number[]) => new Uint8Array(values);

describe('firstInvalidUtf8', () => {
  it('agrees with a strict decoder on edge cases', () => {
    const cases = [
      [],
      [0x41],
      [0xc3, 0xa9],
      [0xc0, 0x80], // overlong
      [0xe0, 0x80, 0x80], // overlong
      [0xed, 0xa0, 0x80], // surrogate
      [0xf4, 0x90, 0x80, 0x80], // past U+10FFFF
      [0xf0, 0x9f, 0x98], // cut off
      [0x41, 0xd8, 0xa7, 0xff],
      [0x80],
    ];
    const strict = new TextDecoder('utf-8', { fatal: true });
    for (const values of cases) {
      const bytes = bytesOf(...values);
      let valid = true;
      try {
        strict.decode(bytes);
      } catch {
        valid = false;
      }
      expect(firstInvalidUtf8(bytes) === undefined, values.join(',')).toBe(valid);
    }
  });

  it('gives the offset of the first bad byte', () => {
    expect(firstInvalidUtf8(bytesOf(0x41, 0xd8, 0xa7, 0xff, 0x41))).toBe(3);
    expect(firstInvalidUtf8(bytesOf(0x41, 0xe2, 0x82))).toBe(1);
  });

  it('agrees with a strict decoder on random bytes', () => {
    const strict = new TextDecoder('utf-8', { fatal: true });
    let seed = 7;
    const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) % 256;
    for (let n = 0; n < 2000; n++) {
      const bytes = new Uint8Array(1 + (n % 6)).map(() => next());
      let valid = true;
      try {
        strict.decode(bytes);
      } catch {
        valid = false;
      }
      expect(firstInvalidUtf8(bytes) === undefined).toBe(valid);
    }
  });
});

describe('opening bytes that are not valid UTF-8', () => {
  it('opens them as Windows-1256, says so, and saves them back unchanged', () => {
    const bytes = bytesOf(0x61, 0x3a, 0x20, 0xc7, 0xe1, 0xd3, 0xe1, 0xc7, 0xe3);
    const decoded = decodeFile(bytes);
    expect(decoded.profile.encoding).toBe('windows-1256');
    expect(decoded.fallback).toEqual({ invalidUtf8At: 3 });
    expect(encodeFile(decoded.text, decoded.profile)).toEqual(bytes);
  });

  it('reports a byte-order mark that does not match the rest', () => {
    const bytes = bytesOf(0xff, 0xfe, 0x41); // UTF-16 mark, odd length
    const decoded = decodeFile(bytes);
    expect(decoded.fallback).toEqual({ invalidUtf8At: 0, ignoredBom: 'utf-16le' });
    expect(encodeFile(decoded.text, decoded.profile)).toEqual(bytes);
  });

  it('has no fallback note for valid files', () => {
    for (const { path } of manifest.fixtures) {
      const decoded = decodeFile(read(path));
      if (decoded.profile.encoding !== 'windows-1256')
        expect(decoded.fallback, path).toBeUndefined();
    }
  });

  it('gives the position when a chosen encoding does not fit', () => {
    try {
      decodeFile(bytesOf(0x41, 0x42, 0xc7), { encoding: 'utf-8' });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(DecodeError);
      expect((error as DecodeError).byteOffset).toBe(2);
    }
    try {
      decodeFile(bytesOf(0x41, 0x00, 0x42), { encoding: 'utf-16le' });
      expect.unreachable();
    } catch (error) {
      expect((error as DecodeError).byteOffset).toBe(2);
    }
  });

  it('can open any file as Windows-1256 when the user chooses it', () => {
    for (const { path } of manifest.fixtures) {
      const bytes = read(path);
      const decoded = decodeFile(bytes, { encoding: 'windows-1256' });
      expect(encodeFile(decoded.text, decoded.profile), path).toEqual(bytes);
    }
  });
});

describe('findUnencodable', () => {
  it('finds characters Windows-1256 cannot hold', () => {
    const text = 'نص é ✓ 😀 ،؛؟';
    const found = findUnencodable(text, 'windows-1256');
    expect(found.map((i) => String.fromCodePoint(text.codePointAt(i) as number))).toEqual([
      '✓',
      '😀',
    ]);
  });

  it('finds unpaired surrogates for UTF-8 only', () => {
    const text = 'a\uD83D b 😀 \uDE00';
    expect(findUnencodable(text, 'utf-8')).toEqual([1, 8]);
    expect(findUnencodable(text, 'utf-16le')).toEqual([]);
  });

  it('agrees with the encoder', () => {
    for (const text of ['abc', 'سلام', 'a😀', '€‰ک']) {
      const found = findUnencodable(text, 'windows-1256');
      if (found.length === 0) expect(() => encodeText(text, 'windows-1256')).not.toThrow();
      else expect(() => encodeText(text, 'windows-1256')).toThrow();
    }
  });

  it('stops at the limit', () => {
    expect(findUnencodable('😀'.repeat(500), 'windows-1256', 10)).toHaveLength(10);
  });
});

describe('explicit conversion', () => {
  const profile: FileProfile = {
    encoding: 'windows-1256',
    bom: false,
    lineEndings: compressLineEndings([CRLF, LF, CR]),
    trailingNewline: true,
  };

  it('converts the encoding and keeps the line endings', () => {
    const utf8 = convertEncoding(profile, 'utf-8', true);
    expect(utf8).toMatchObject({ encoding: 'utf-8', bom: true });
    expect(utf8.lineEndings).toBe(profile.lineEndings);
    expect(encodeFile('أ\nب\nج\n', utf8)).toEqual(
      new Uint8Array([
        0xef, 0xbb, 0xbf, 0xd8, 0xa3, 0x0d, 0x0a, 0xd8, 0xa8, 0x0a, 0xd8, 0xac, 0x0d,
      ]),
    );
    expect(() => convertEncoding(profile, 'windows-1256', true)).toThrow(RangeError);
    expect(convertEncoding(profile, 'windows-1256', false)).toBe(profile);
  });

  it('converts every line ending', () => {
    const lf = convertLineEndings(profile, LF);
    expect(expandLineEndings(lf.lineEndings)).toEqual([LF, LF, LF]);
    expect(lineEndingKind(profile.lineEndings)).toBe('mixed');
    expect(lineEndingKind(lf.lineEndings)).toBe(LF);
    expect(lineEndingKind([])).toBeUndefined();
    expect(convertLineEndings(lf, LF)).toBe(lf);
    expect(convertLineEndings(newFileProfile(), CRLF).lineEndings).toEqual([]);
    expect(convertLineEndings(newFileProfile(), CRLF).newLineEnding).toBe(CRLF);
  });

  it('compares profiles by what they write', () => {
    expect(sameProfile(profile, { ...profile })).toBe(true);
    expect(
      sameProfile(profile, { ...profile, lineEndings: compressLineEndings([CRLF, LF, CR]) }),
    ).toBe(true);
    expect(sameProfile(profile, convertLineEndings(profile, LF))).toBe(false);
    expect(sameProfile(profile, { ...profile, bom: true })).toBe(false);
  });
});

describe('new files', () => {
  it('are UTF-8 without a byte-order mark, with LF line breaks', () => {
    const profile = newFileProfile();
    expect(profile).toMatchObject({ encoding: 'utf-8', bom: false });
    const endings = spliceLineEndings(profile.lineEndings, 0, 0, 2);
    expect(encodeFile('أ\nب\n', { ...profile, lineEndings: endings })).toEqual(
      new Uint8Array([0xd8, 0xa3, 0x0a, 0xd8, 0xa8, 0x0a]),
    );
  });
});

describe('checkXmlEncoding', () => {
  it('accepts a declaration that matches', () => {
    expect(checkXmlEncoding('<?xml version="1.0" encoding="UTF-8"?><a/>', 'utf-8')).toBeUndefined();
    expect(checkXmlEncoding("<?xml version='1.0' encoding='utf-16'?>", 'utf-16be')).toBeUndefined();
    expect(
      checkXmlEncoding('<?xml version="1.0" encoding="windows-1256"?>', 'windows-1256'),
    ).toBeUndefined();
    expect(checkXmlEncoding('<a/>', 'utf-8')).toBeUndefined();
    expect(checkXmlEncoding('<?xml version="1.0"?>', 'utf-16le')).toBeUndefined();
  });

  it('flags a declaration that names another encoding', () => {
    const text = '<?xml version="1.0" encoding="ISO-8859-6"?>\n<a/>';
    const issue = checkXmlEncoding(text, 'utf-8');
    expect(issue).toMatchObject({ kind: 'mismatch', declared: 'ISO-8859-6' });
    expect(text.slice(issue?.from, issue?.to)).toBe('ISO-8859-6');
    expect(
      checkXmlEncoding('<?xml version="1.0" encoding="UTF-8"?>', 'windows-1256'),
    ).toMatchObject({ kind: 'mismatch', declared: 'UTF-8' });
  });

  it('flags a legacy file with no declared encoding', () => {
    expect(checkXmlEncoding('<a/>', 'windows-1256')).toEqual({
      kind: 'undeclared',
      from: 0,
      to: 0,
    });
    expect(checkXmlEncoding('<?xml version="1.0"?><a/>', 'windows-1256')).toEqual({
      kind: 'undeclared',
      from: 0,
      to: 21,
    });
  });

  it('agrees with every XML fixture', () => {
    for (const { path } of manifest.fixtures.filter((f) => f.path.endsWith('.xml'))) {
      const { text, profile } = decodeFile(read(path));
      expect(checkXmlEncoding(text, profile.encoding), path).toBeUndefined();
    }
  });
});

// D-008: an edit changes only the intended bytes. For every fixture, random
// edits are applied the way the editor applies them (text plus
// spliceLineEndings); the bytes before and after the edited span must be the
// original ones.
describe('an edit changes only the intended bytes', () => {
  function encodedLength(text: string, profile: FileProfile, firstBreak: number, bom: boolean) {
    const breaks = text.split('\n').length - 1;
    const endings = compressLineEndings(
      expandLineEndings(profile.lineEndings).slice(firstBreak, firstBreak + breaks),
    );
    const body = encodeText(joinLineEndings(text, endings), profile.encoding).length;
    return body + (bom && profile.bom ? (profile.encoding === 'utf-8' ? 3 : 2) : 0);
  }

  function commonPrefix(a: Uint8Array, b: Uint8Array): number {
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    return i;
  }
  function commonSuffix(a: Uint8Array, b: Uint8Array): number {
    let i = 0;
    while (i < a.length && i < b.length && a[a.length - 1 - i] === b[b.length - 1 - i]) i++;
    return i;
  }

  const inserts = ['', 'x', 'ع', '\n', 'سطر\nجديد', '\n\n'];

  it.each(manifest.fixtures.map((f) => [f.path] as const))('%s', (path) => {
    const original = read(path);
    const { text, profile } = decodeFile(original);
    let seed = path.length * 31 + 1;
    const next = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return n === 0 ? 0 : seed % n;
    };
    for (let round = 0; round < 25; round++) {
      const from = next(text.length + 1);
      const to = Math.min(text.length, from + next(6));
      let insert = inserts[next(inserts.length)] as string;
      if (findUnencodable(insert, profile.encoding).length > 0) insert = 'x';
      const fromLine = text.slice(0, from).split('\n').length - 1;
      const removed = text.slice(from, to).split('\n').length - 1;
      const added = insert.split('\n').length - 1;
      const edited = text.slice(0, from) + insert + text.slice(to);
      const endings = spliceLineEndings(profile.lineEndings, fromLine, removed, added);
      if (findUnencodable(edited, profile.encoding).length > 0) continue;
      const bytes = encodeFile(edited, { ...profile, lineEndings: endings });

      const before = encodedLength(text.slice(0, from), profile, 0, true);
      const after = encodedLength(text.slice(to), profile, fromLine + removed, false);
      expect(commonPrefix(original, bytes), `${path} prefix`).toBeGreaterThanOrEqual(before);
      expect(commonSuffix(original, bytes), `${path} suffix`).toBeGreaterThanOrEqual(after);
    }
  });
});
