// The JSON module, without a browser: regions on every JSON
// fixture, typing in progress, and the flags for Arabic punctuation and
// digits outside strings.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findBlocks, findRegions, json, type Flag } from '../src/index.ts';

const fixturesDir = join(import.meta.dirname, '..', '..', '..', 'fixtures');
const fixture = (path: string) => readFileSync(join(fixturesDir, path), 'utf8');
const parse = (source: string) => json.parser?.parse(source);
const regionsOf = (source: string) => findRegions(json, parse(source), source);
const flagsOf = (source: string) => json.check?.(parse(source), source) ?? [];
const showFlags = (source: string, flags: readonly Flag[]) =>
  flags.map((f) => `${f.code}:${source.slice(f.from, f.to)}`);

const fixtures = ['json/content.json', 'json/escapes.json', 'mixed/mix.json'];

/** Every string of a JSON value, keys included. */
function stringsOf(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const item of value) stringsOf(item, out);
  else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      out.push(key);
      stringsOf(item, out);
    }
  }
  return out;
}

describe('JSON fixtures', () => {
  it.each(fixtures)('%s: every key and string value is one content region', (path) => {
    const source = fixture(path);
    const content = regionsOf(source).filter((r) => r.kind === 'content');
    // Each region is exactly the inside of a string: the quotes are around it.
    for (const region of content) {
      expect(source[region.from - 1], path).toBe('"');
      expect(source[region.to], path).toBe('"');
    }
    // Read back as JSON, the regions are the file's strings, in order
    // (strings of spaces only have no direction and no region).
    const fromRegions = content.map((r) => JSON.parse(`"${source.slice(r.from, r.to)}"`) as string);
    const expected = stringsOf(JSON.parse(source)).filter((s) => s.trim() !== '');
    expect(fromRegions).toEqual(expected);
  });

  it.each(fixtures)(
    '%s: braces, brackets, colons, commas, numbers and literals stay syntax',
    (path) => {
      const source = fixture(path);
      const covered = new Uint8Array(source.length);
      for (const r of regionsOf(source)) covered.fill(1, r.from, r.to);
      // Outside strings, nothing is covered by a region.
      let inString = false;
      for (let i = 0; i < source.length; i++) {
        const ch = source[i];
        if (inString) {
          if (ch === '\\') i++;
          else if (ch === '"') inString = false;
          continue;
        }
        if (ch === '"') inString = true;
        else expect(covered[i], `${path} at ${i}: ${ch}`).toBe(0);
      }
    },
  );

  it.each(fixtures)('%s: every escape stays inside its string region', (path) => {
    const source = fixture(path);
    const regions = regionsOf(source);
    const content = regions.filter((r) => r.kind === 'content');
    for (const match of source.matchAll(/\\(?:u[0-9a-fA-F]{4}|.)/g)) {
      const at = match.index;
      const owner = content.find((r) => r.from <= at && at + match[0].length <= r.to);
      expect(owner, `${path}: ${match[0]} at ${at}`).toBeDefined();
    }
  });

  it.each(fixtures)('%s: lines are left to right and nothing is flagged', (path) => {
    const source = fixture(path);
    const blocks = findBlocks(json, parse(source), source);
    expect(blocks.every((b) => b.direction === 'ltr')).toBe(true);
    // Arabic commas and digits are in the strings only.
    expect(flagsOf(source)).toEqual([]);
  });
});

describe('typing in progress', () => {
  const lines = [
    '{',
    '  "title": "المملكة العربية',
    '  "next": "Next value",',
    '  "count": 12,',
    '  "list": ["أ", "b"]',
    '}',
  ].join('\n');

  it('an open string does not change the regions after its line', () => {
    const closed = lines.replace('العربية', 'العربية",');
    const after = (source: string) => {
      const start = source.indexOf('"next"');
      return regionsOf(source)
        .filter((r) => r.from >= start)
        .map((r) => `${r.kind}:${r.direction}:${source.slice(r.from, r.to)}`);
    };
    // The same regions after the open string as when it is closed.
    expect(after(lines)).toEqual(after(closed));
    // The open string itself is right-to-left content up to the end of its
    // line, although the parser makes one error node per word of it.
    const open = regionsOf(lines).find((r) => source(lines, r).startsWith('المملكة'));
    expect(open && source(lines, open)).toBe('المملكة العربية');
    expect(open?.direction).toBe('rtl');
  });

  it('an open bracket does not change the direction of any line', () => {
    const open = '{\n  "a": ["عربي",\n  "b": {"c": "English"\n';
    expect(findBlocks(json, parse(open), open).every((b) => b.direction === 'ltr')).toBe(true);
    const shown = regionsOf(open).map((r) => `${r.direction}:${source(open, r)}`);
    expect(shown).toEqual(['ltr:a', 'rtl:عربي', 'ltr:b', 'ltr:c', 'ltr:English']);
  });

  function source(text: string, r: { from: number; to: number }) {
    return text.slice(r.from, r.to);
  }
});

describe('flags', () => {
  it('flags an Arabic comma and Arabic-Indic digits outside strings', () => {
    const source = '{"a": ١٢٣، "b": [1, 2]، "c": "الرياض، جدة ١٢"}';
    expect(showFlags(source, flagsOf(source))).toEqual([
      'arabic-digits:١٢٣',
      'arabic-comma:،',
      'arabic-comma:،',
    ]);
  });

  it('flags the Arabic decimal sign, Persian digits, punctuation and typographic quotes', () => {
    const source = '[١٫٥, ۱۲, «نص», “x”, 2؛ 3؟]';
    expect(showFlags(source, flagsOf(source))).toEqual([
      'arabic-digits:١٫٥',
      'arabic-digits:۱۲',
      'typographic-quote:«',
      'typographic-quote:»',
      'typographic-quote:“',
      'typographic-quote:”',
      'arabic-punctuation:؛',
      'arabic-punctuation:؟',
    ]);
    expect(flagsOf(source).find((f) => f.code === 'arabic-digits')?.detail).toBe('١٫٥');
  });

  it('does not flag anything inside a key, a value or a string still being typed', () => {
    expect(flagsOf('{"مفتاح، ١": "قيمة؟ «نعم» ٩٥٪"}')).toEqual([]);
    // Still being typed: the open string is a syntax error, but nothing in it is a warning.
    const typing = flagsOf('{"t": "نص لم يكتمل، ١٢');
    expect(typing.filter((flag) => flag.severity === 'warning')).toEqual([]);
  });

  it('never changes the text', () => {
    const source = '{"a": ١٢٣،}';
    const copy = `${source}`;
    flagsOf(source);
    expect(source).toBe(copy);
  });
});
