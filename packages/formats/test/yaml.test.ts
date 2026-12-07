// The YAML module, without a browser: regions on the YAML
// fixtures, indentation kept outside, anchors, aliases and tags, and the
// flags for tab indentation and the Arabic comma in flow collections.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findBlocks, findRegions, yaml, type Flag, type Region } from '../src/index.ts';

const fixturesDir = join(import.meta.dirname, '..', '..', '..', 'fixtures');
const fixture = (path: string) => readFileSync(join(fixturesDir, path), 'utf8');
const parse = (source: string) => yaml.parser?.parse(source);
const regionsOf = (source: string) => findRegions(yaml, parse(source), source);
const contentOf = (source: string) => regionsOf(source).filter((r) => r.kind === 'content');
const show = (source: string, regions: readonly Region[]) =>
  regions.map((r) => `${r.direction}:${source.slice(r.from, r.to)}`);
const flagsOf = (source: string) => yaml.check?.(parse(source), source) ?? [];
const showFlags = (source: string, flags: readonly Flag[]) =>
  flags.map((f) => `${f.code}:${JSON.stringify(source.slice(f.from, f.to))}`);

const fixtures = ['yaml/content.yaml', 'extra/incomplete.yaml'];

describe('YAML fixtures', () => {
  // (extra/incomplete.yaml is left out here: its first value opens a quote
  // that is never closed, and in YAML such a string runs on over the next lines.)
  it.each(['yaml/content.yaml'])(
    '%s: indentation and list markers are never inside a region',
    (path) => {
      const source = fixture(path);
      const covered = new Uint8Array(source.length);
      for (const r of regionsOf(source)) covered.fill(1, r.from, r.to);
      let lineStart = 0;
      for (const line of source.split('\n')) {
        const indent = /^[ \t]*(?:- +)*/.exec(line)?.[0].length ?? 0;
        for (let i = 0; i < indent; i++) {
          expect(covered[lineStart + i], `${path}: ${JSON.stringify(line)}`).toBe(0);
        }
        lineStart += line.length + 1;
      }
    },
  );

  it.each(fixtures)('%s: every line is left to right and nothing is flagged', (path) => {
    const source = fixture(path);
    expect(findBlocks(yaml, parse(source), source).every((b) => b.direction === 'ltr')).toBe(true);
    expect(flagsOf(source)).toEqual([]);
  });

  it('yaml/content.yaml: keys, values, comments and block lines are content', () => {
    const source = fixture('yaml/content.yaml');
    const shown = show(source, contentOf(source));
    for (const expected of [
      'rtl:المملكة العربية السعودية', // comment, without "# "
      'ltr:title',
      'rtl:تم تطوير النظام باستخدام Python بنجاح',
      'rtl:نظام إدارة الموارد ERP', // an Arabic key
      'rtl:الرياض، جدة، الدمام', // a key with Arabic commas: text, not syntax
      'rtl:قال المستخدم "النظام ممتاز"', // single-quoted, without its quotes
      'rtl:النتيجة: مكتمل', // double-quoted
      'rtl:النظام الجديد (New System) متاح الآن', // a list item, without "- "
      'rtl:تم تحديث النظام (Python 3.12) بنسبة 95% بتاريخ 2026-12-01.', // a literal block line
      'rtl:النظام [الإصدار (Beta 2.5)] يدعم ١٠٠ مستخدم.', // a folded block line
    ]) {
      expect(shown, expected).toContain(expected);
    }
    // Punctuation of the structure is never content.
    for (const r of contentOf(source)) {
      const text = source.slice(r.from, r.to);
      expect(text.startsWith(' ') || text.endsWith(':'), text).toBe(false);
    }
  });
});

describe('structure stays stable', () => {
  it('anchors, aliases and tags are syntax, even with Arabic names', () => {
    const source = 'base: &أساس\n  الاسم: !!str أحمد\nنسخة: *أساس\n';
    expect(show(source, contentOf(source))).toEqual([
      'ltr:base',
      'rtl:الاسم',
      'rtl:أحمد',
      'rtl:نسخة',
    ]);
    const covered = (needle: string) =>
      regionsOf(source).some(
        (r) => r.from <= source.indexOf(needle) && source.indexOf(needle) < r.to,
      );
    expect(covered('&أساس')).toBe(false);
    expect(covered('*أساس')).toBe(false);
    expect(covered('!!str')).toBe(false);
  });

  it('an Arabic key ends before its colon, and its value is a region of its own', () => {
    const source = 'المدينة: Riyadh\n- العنصر: قيمة\n';
    expect(show(source, contentOf(source))).toEqual([
      'rtl:المدينة',
      'ltr:Riyadh',
      'rtl:العنصر',
      'rtl:قيمة',
    ]);
  });

  it('a block scalar keeps every line its own region, without the indentation', () => {
    const source = 'نص: |\n  سطر أول\n    مزاح أكثر\n  last line\n';
    expect(show(source, contentOf(source)).slice(1)).toEqual([
      'rtl:سطر أول',
      'rtl:مزاح أكثر',
      'rtl:last line',
    ]);
  });
});

describe('flags', () => {
  it('flags tabs used for indentation', () => {
    const source = 'a:\n\tb: 1\n  \tc: 2\nd: [1, 2]\n';
    expect(showFlags(source, flagsOf(source))).toEqual([
      'tab-indentation:"\\t"',
      'tab-indentation:"  \\t"',
    ]);
  });

  it('leaves tabs alone where YAML allows them', () => {
    // Inside a block scalar after its indentation, on a comment line, on a
    // blank line, and between a key and its value.
    const source = 'a: |\n  \tcode\n\t# comment\n\t\nb:\tvalue\n';
    expect(flagsOf(source)).toEqual([]);
    // A tab at the very start of a block scalar line is indentation.
    expect(showFlags('a: |\n  x\n\ty\n', flagsOf('a: |\n  x\n\ty\n'))).toEqual([
      'tab-indentation:"\\t"',
    ]);
  });

  it('flags an Arabic comma between the items of a flow collection', () => {
    const source = 'مدن: [الرياض، جدة, "أبها، تبوك"]\nعدد: {أ: 1، ب: 2}\n';
    expect(showFlags(source, flagsOf(source))).toEqual(['arabic-comma:"،"', 'arabic-comma:"،"']);
    const first = flagsOf(source)[0] as Flag;
    expect(first.from).toBe(source.indexOf('،'));
  });

  it('does not flag Arabic commas in ordinary text, keys or comments', () => {
    const source = 'الرياض، جدة: نعم، لا\nقائمة:\n  - أحمد، علي\n# تعليق، ثانٍ\nq: "أ، ب"\n';
    expect(flagsOf(source)).toEqual([]);
  });

  it('never changes the text', () => {
    const source = 'a:\n\tb: [1، 2]\n';
    const copy = `${source}`;
    flagsOf(source);
    expect(source).toBe(copy);
  });
});
