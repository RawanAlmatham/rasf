// The XML module, without a browser: regions on the XML fixtures,
// sentences with tags inside them, Arabic names, and tags that are still
// being typed.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findRegions, xml, type DirectionMode, type Region } from '../src/index.ts';

const fixturesDir = join(import.meta.dirname, '..', '..', '..', 'fixtures');
const fixture = (path: string) => readFileSync(join(fixturesDir, path), 'utf8');
const regionsOf = (source: string, mode?: DirectionMode) =>
  findRegions(xml, xml.parser?.parse(source), source, 0, source.length, mode);

/** Regions as readable strings: "rtl:النص" for content, "  ltr:<b>" for a unit. */
const show = (source: string, regions: readonly Region[]) =>
  regions
    .filter((r) => r.kind !== 'part')
    .map((r) => `${r.kind === 'unit' ? '  ' : ''}${r.direction}:${source.slice(r.from, r.to)}`);
const lines = (source: string) => show(source, regionsOf(source));

describe('XML fixtures', () => {
  it.each(['xml/content.xml', 'extra/incomplete.xml'])('%s: regions are well formed', (path) => {
    const source = fixture(path);
    const regions = regionsOf(source);
    expect(regions.length).toBeGreaterThan(0);
    let content: Region | undefined;
    for (const region of regions) {
      const body = source.slice(region.from, region.to);
      expect(region.from).toBeLessThan(region.to);
      expect(body, 'a region never crosses a line break').not.toContain('\n');
      if (region.kind === 'content') {
        if (content) expect(region.from, 'no overlap').toBeGreaterThanOrEqual(content.to);
        expect(body.trim().length).toBeGreaterThan(0);
        content = region;
      } else {
        expect(region.from).toBeGreaterThanOrEqual(content?.from ?? Infinity);
        expect(region.to).toBeLessThanOrEqual(content?.to ?? -1);
      }
    }
  });

  it('xml/content.xml: what is content and what is structure', () => {
    const source = fixture('xml/content.xml');
    const content = regionsOf(source)
      .filter((r) => r.kind === 'content')
      .map((r) => source.slice(r.from, r.to));
    // Text, attribute values, comments and CDATA are content.
    expect(content).toContain('تم تطوير النظام باستخدام Python بنجاح');
    expect(content).toContain('نظام إدارة المشاريع Project Management');
    expect(content).toContain('المملكة العربية السعودية');
    expect(content.some((c) => c.startsWith('استخدم `print("مرحبا")`'))).toBe(true);
    // Tags and Latin names are never content on their own.
    for (const piece of content) {
      expect(piece).not.toMatch(/^<\/?[A-Za-z]+[^<]*>$/);
      expect(['document', 'item', 'title', 'lang', 'id', 'label']).not.toContain(piece);
    }
  });

  it('a file with no Arabic gets no island for any name', () => {
    const source = '<root kind="a"><item id="1">text</item><empty/></root>';
    expect(lines(source)).toEqual(['ltr:a', 'ltr:1', 'ltr:text']);
  });
});

describe('a sentence with tags inside it', () => {
  it('is one region; an element in it is one left-to-right unit, its text an island', () => {
    const source = '<p>هذا نص <b>مهم</b> جدا</p>';
    expect(lines(source)).toEqual(['rtl:هذا نص <b>مهم</b> جدا', '  ltr:<b>مهم</b>', '  rtl:مهم']);
  });

  it('the text of an element is one island, with its own units', () => {
    const source = '<p>أنت توافق على <i>سياسة يوم 2026-12-05</i> كلها</p>';
    expect(lines(source)).toEqual([
      'rtl:أنت توافق على <i>سياسة يوم 2026-12-05</i> كلها',
      '  ltr:<i>سياسة يوم 2026-12-05</i>',
      '  rtl:سياسة يوم 2026-12-05',
      '  ltr:2026-12-05',
    ]);
  });

  it('an element with Latin text or none needs no island', () => {
    const source = '<p>الملف بصيغة <u>JSON</u> و<b></b> و<xliff:g id="n">%1$s</xliff:g></p>';
    expect(lines(source)).toEqual([
      'rtl:الملف بصيغة <u>JSON</u> و<b></b> و<xliff:g id="n">%1$s</xliff:g>',
      '  ltr:<u>JSON</u>',
      '  ltr:<b></b>',
      '  ltr:<xliff:g id="n">%1$s</xliff:g>',
    ]);
  });

  it('an element inside an element: each text is an island of its element', () => {
    const source = '<p>هذا <b>نص <i>مهم</i> جدا</b> هنا</p>';
    expect(lines(source)).toEqual([
      'rtl:هذا <b>نص <i>مهم</i> جدا</b> هنا',
      '  ltr:<b>نص <i>مهم</i> جدا</b>',
      '  rtl:نص <i>مهم</i> جدا',
      '  ltr:<i>مهم</i>',
      '  rtl:مهم',
    ]);
  });

  it('an element that goes over a line break is not part of the sentence, as before', () => {
    const source = '<p>أول <b>مهم\n  جدا</b> آخر</p>';
    expect(lines(source)).toEqual(['rtl:أول ', 'rtl:مهم', 'rtl:جدا', 'rtl: آخر']);
  });

  it('elements with only spaces between them are not a sentence, whatever follows them', () => {
    const row = '<b>أ</b> <i>ب</i>';
    expect(lines(`<r>\n  ${row}\n</r>`)).toEqual(['rtl:أ', 'rtl:ب']);
    // Text on a later line of the same parent must not change that (the walk
    // that looks for text in the row once went on past the end of the row).
    expect(lines(`<r>\n  ${row}\n  نص\n</r>`)).toEqual(['rtl:أ', 'rtl:ب', 'rtl:نص']);
    expect(lines(`<r>\n  <b>one</b> <i>ب</i>\n  نص\n</r>`)).toEqual(['ltr:one', 'rtl:ب', 'rtl:نص']);
  });

  it('takes the direction of its first letter, wherever that letter is', () => {
    expect(lines('<p><b>مهم</b> text</p>')[0]).toBe('rtl:<b>مهم</b> text');
    expect(lines('<p>Read <b>هذا</b> now</p>')[0]).toBe('ltr:Read <b>هذا</b> now');
  });

  it('goes through nested tags, self-closing tags and entities', () => {
    const source = '<p>نص <b><i>مائل</i></b> ثم <br/> &amp; نهاية</p>';
    expect(lines(source)).toEqual([
      'rtl:نص <b><i>مائل</i></b> ثم <br/> &amp; نهاية',
      // Two elements, one in the other, are one unit; the text is its island.
      '  ltr:<b><i>مائل</i></b>',
      '  rtl:مائل',
      '  ltr:<br/>',
      '  ltr:&amp;',
    ]);
  });

  it('keeps a whole tag with its attributes as one unit', () => {
    const source = '<p>اضغط <a href="https://example.com" title="رابط">هنا</a> للمتابعة</p>';
    expect(lines(source)).toEqual([
      'rtl:اضغط <a href="https://example.com" title="رابط">هنا</a> للمتابعة',
      '  ltr:<a href="https://example.com" title="رابط">هنا</a>',
      // The Arabic value is an island inside the tag, so what follows it in
      // the tag is not pulled into its right-to-left run.
      '  rtl:رابط',
      '  rtl:هنا',
    ]);
  });

  it('elements laid out one per line stay separate', () => {
    const source = '<list>\n  <entry>الرياض</entry>\n  <entry>Jeddah</entry>\n</list>';
    expect(lines(source)).toEqual(['rtl:الرياض', 'ltr:Jeddah']);
  });

  it('elements side by side with only a space between them stay separate', () => {
    expect(lines('<row><c>أ</c> <c>ب</c></row>')).toEqual(['rtl:أ', 'rtl:ب']);
  });

  it('a sentence is the text and the tags on one line: the next line starts again', () => {
    const source = '<p>السطر الأول <b>مهم</b>\n  second <i>line</i> here\n</p>';
    expect(lines(source)).toEqual([
      'rtl:السطر الأول <b>مهم</b>',
      '  ltr:<b>مهم</b>',
      '  rtl:مهم',
      // Left-to-right text needs no island around its tags.
      'ltr:second <i>line</i> here',
    ]);
  });

  it('one text node over several lines keeps one direction', () => {
    const source = '<p>\n  السطر الأول\n  second line <b>x</b>\n</p>';
    expect(lines(source)).toEqual([
      'rtl:السطر الأول',
      'rtl:second line <b>x</b>',
      '  ltr:<b>x</b>',
    ]);
  });

  it('a comment or a CDATA section is not part of the sentence', () => {
    const source = '<p>مرحبا <b>بكم</b> here<!-- c -->نص</p>';
    expect(lines(source)).toEqual([
      'rtl:مرحبا <b>بكم</b> here',
      '  ltr:<b>بكم</b>',
      '  rtl:بكم',
      'ltr:c',
      'rtl:نص',
    ]);
  });

  it('keeps its order in every mode', () => {
    const source = '<p>هذا <b>مهم</b></p>';
    expect(show(source, regionsOf(source, 'left'))[0]).toBe('rtl:هذا <b>مهم</b>');
    expect(show(source, regionsOf(source, 'right'))[0]).toBe('rtl:هذا <b>مهم</b>');
  });
});

describe('Arabic names', () => {
  it('an Arabic element or attribute name is an island of its own', () => {
    const source = '<عنصر خاصية="قيمة" id="1">نص</عنصر>';
    expect(lines(source)).toEqual([
      'rtl:عنصر',
      'rtl:خاصية',
      'rtl:قيمة',
      'ltr:1',
      'rtl:نص',
      'rtl:عنصر',
    ]);
  });

  it('inside a sentence the whole tag stays one unit', () => {
    const source = '<p>نص <غامق>مهم</غامق> جدا</p>';
    expect(lines(source)).toEqual([
      'rtl:نص <غامق>مهم</غامق> جدا',
      '  ltr:<غامق>مهم</غامق>',
      '  rtl:غامق',
      '  rtl:مهم',
      '  rtl:غامق',
    ]);
  });
});

describe('tags that are still being typed', () => {
  const before = '<doc>\n  <a>الأول</a>\n  ';
  const after = '\n  <z>الأخير</z>\n</doc>';
  /** The regions of the lines that are not being typed. */
  const others = (typed: string) => {
    const source = before + typed + after;
    return lines(source).filter((l) => l === 'rtl:الأول' || l === 'rtl:الأخير');
  };

  it('do not change the direction of the rest of the file, at any step', () => {
    const full = '<p>هذا نص <b>مهم</b> جدا</p>';
    for (let i = 0; i <= full.length; i++) {
      expect(others(full.slice(0, i)), JSON.stringify(full.slice(0, i))).toEqual([
        'rtl:الأول',
        'rtl:الأخير',
      ]);
    }
  });

  it('the sentence reads right to left before its closing tag is typed, and does not move when it is', () => {
    const open = '<p>هذا نص <b>مهم</b> جدا';
    const closed = open + '</p>';
    const first = (typed: string) => lines(before + typed + after).find((l) => l.includes('هذا'));
    expect(first(open)).toBe('rtl:هذا نص <b>مهم</b> جدا');
    expect(first(closed)).toBe('rtl:هذا نص <b>مهم</b> جدا');
  });

  it('an inline tag that is not closed yet already travels with the sentence on its line', () => {
    const source = before + '<p>هذا نص <b>مهم' + after;
    expect(lines(source)).toContain('rtl:هذا نص <b>مهم');
    expect(lines(source)).toContain('rtl:الأخير');
  });

  it('every character of the file is in at most one content region, at every step', () => {
    const full = '<p t="قيمة">نص <b>مهم</b> &amp; <br/> جدا</p>';
    for (let i = 0; i <= full.length; i++) {
      const source = before + full.slice(0, i) + after;
      const content = regionsOf(source).filter((r) => r.kind === 'content');
      for (let k = 1; k < content.length; k++) {
        expect(
          (content[k] as Region).from,
          JSON.stringify(full.slice(0, i)),
        ).toBeGreaterThanOrEqual((content[k - 1] as Region).to);
      }
    }
  });
});
