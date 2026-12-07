// The three direction modes (decisions D-022 and D-051), tokens inside content
// (decision D-027) and plain-text lines, on real formats.

import { describe, expect, it } from 'vitest';
import {
  findBlocks,
  findRegions,
  json,
  markdown,
  text as plainText,
  xml,
  yaml,
  type DirectionMode,
  type FormatModule,
  type Region,
} from '../src/index.ts';

const regionsOf = (format: FormatModule, source: string, mode?: DirectionMode) =>
  findRegions(format, format.parser?.parse(source), source, 0, source.length, mode);
const blocksOf = (format: FormatModule, source: string, mode?: DirectionMode) =>
  findBlocks(format, format.parser?.parse(source), source, 0, source.length, mode);

/** Regions as readable strings: "rtl:النص" for content, "  ltr:..." for a unit. */
const show = (source: string, regions: readonly Region[]) =>
  regions
    .filter((r) => r.kind !== 'part')
    .map((r) => `${r.kind === 'unit' ? '  ' : ''}${r.direction}:${source.slice(r.from, r.to)}`);

const SOURCE = '{"title": "مرحبا", "name": "Hello", "n": -15}';

describe('modes on JSON', () => {
  it('Auto: each content reads in its own order', () => {
    expect(show(SOURCE, regionsOf(json, SOURCE))).toEqual([
      'ltr:title',
      'rtl:مرحبا',
      'ltr:name',
      'ltr:Hello',
      'ltr:n',
    ]);
    expect(blocksOf(json, SOURCE)).toEqual([]);
  });

  it('Left: as Auto, because the lines of JSON already start from the left', () => {
    expect(regionsOf(json, SOURCE, 'left')).toEqual(regionsOf(json, SOURCE));
    expect(blocksOf(json, SOURCE, 'left')).toEqual([]);
  });

  it('Right: every line is mirrored, each content keeps its order, and a signed number in the structure is a unit', () => {
    expect(show(SOURCE, regionsOf(json, SOURCE, 'right'))).toEqual([
      'ltr:title',
      'rtl:مرحبا',
      'ltr:name',
      'ltr:Hello',
      'ltr:n',
      '  ltr:-15',
    ]);
    expect(blocksOf(json, SOURCE, 'right')).toEqual([
      { from: 0, to: SOURCE.length, direction: 'rtl', side: 'right' },
    ]);
  });

  it('the mode changes nothing but directions and structure units', () => {
    for (const mode of ['left', 'right'] as const) {
      const auto = regionsOf(json, SOURCE).map((r) => [r.from, r.to, r.kind]);
      const other = regionsOf(json, SOURCE, mode)
        .filter((r) => r.kind === 'content')
        .map((r) => [r.from, r.to, r.kind]);
      expect(other).toEqual(auto);
    }
  });
});

describe('modes on the other formats', () => {
  it('XML text and attributes', () => {
    const source = '<a title="مرحبا">Hello</a>';
    expect(show(source, regionsOf(xml, source))).toEqual(['rtl:مرحبا', 'ltr:Hello']);
    expect(show(source, regionsOf(xml, source, 'right'))).toEqual(['rtl:مرحبا', 'ltr:Hello']);
    expect(show(source, regionsOf(xml, source, 'left'))).toEqual(['rtl:مرحبا', 'ltr:Hello']);
  });

  it('YAML: a number that is a value is content, and reads as typed in Right mode', () => {
    const source = 'name: مرحبا\nn: -15\n';
    expect(show(source, regionsOf(yaml, source, 'right'))).toEqual([
      'ltr:name',
      'rtl:مرحبا',
      'ltr:n',
      'ltr:-15',
    ]);
  });

  it('Markdown blocks keep their order in every mode; the mode gives their side', () => {
    const source = '# مرحبا\n\nHello\n';
    const sides = (mode?: DirectionMode) =>
      blocksOf(markdown, source, mode).map((b) => `${b.order ?? b.direction} ${b.side}`);
    expect(sides()).toEqual(['rtl right', 'ltr left']);
    expect(sides('left')).toEqual(['rtl left', 'ltr left']);
    expect(sides('right')).toEqual(['rtl right', 'ltr right']);
    // The lines themselves run in the direction of the side, so that a
    // marker is the first thing on that side (decision D-064).
    const lines = (mode?: DirectionMode) =>
      blocksOf(markdown, source, mode).map((b) => b.direction);
    expect(lines('left')).toEqual(['ltr', 'ltr']);
    expect(lines('right')).toEqual(['rtl', 'rtl']);
    for (const mode of ['left', 'right'] as const) {
      expect(show(source, regionsOf(markdown, source, mode))).toEqual(['rtl:مرحبا', 'ltr:Hello']);
    }
  });
});

describe('tokens inside content', () => {
  it('a date and a percentage in a JSON string are units', () => {
    const source = '["تم بنسبة 95% بتاريخ 2026-12-01."]';
    expect(show(source, regionsOf(json, source))).toEqual([
      'rtl:تم بنسبة 95% بتاريخ 2026-12-01.',
      '  ltr:95%',
      '  ltr:2026-12-01',
    ]);
  });

  it('a token next to an escape joins its unit', () => {
    const source = '["افتح C:\\\\temp\\\\-15 الآن"]';
    expect(show(source, regionsOf(json, source))).toEqual([
      'rtl:افتح C:\\\\temp\\\\-15 الآن',
      '  ltr:C:\\\\temp\\\\-15',
    ]);
  });

  it('content with no right-to-left character gets no token units', () => {
    const source = '["Released 2026-12-01 at -15"]';
    expect(show(source, regionsOf(json, source))).toEqual(['ltr:Released 2026-12-01 at -15']);
  });

  it('left-to-right content that holds Arabic gets them too', () => {
    const source = '["Status: مكتمل (95%) ok"]';
    expect(show(source, regionsOf(json, source))).toEqual([
      'ltr:Status: مكتمل (95%) ok',
      '  ltr:95%',
    ]);
  });

  it('a Markdown paragraph', () => {
    const source = 'اتصل على +966 50 123 4567 الآن\n';
    expect(show(source, regionsOf(markdown, source))).toEqual([
      'rtl:اتصل على +966 50 123 4567 الآن',
      '  ltr:+966 50 123 4567',
    ]);
  });
});

describe('plain text', () => {
  const source = '  مرحبا -15\nHello\n\n123\nالتاريخ 2026-12-01';

  it('every line with text is one content region; indentation stays outside', () => {
    expect(show(source, regionsOf(plainText, source))).toEqual([
      'rtl:مرحبا -15',
      'ltr:Hello',
      'ltr:123',
      'rtl:التاريخ 2026-12-01',
      '  ltr:2026-12-01',
    ]);
  });

  it('a mode moves the lines to a side and leaves their order alone', () => {
    const lines = (mode?: DirectionMode) =>
      blocksOf(plainText, source, mode)
        .filter((b) => b.to > b.from)
        .map((b) => `${b.direction} ${b.side}:${source.slice(b.from, b.to).trim()}`);
    expect(lines()).toEqual([
      'rtl right:مرحبا -15',
      'ltr left:Hello',
      'ltr left:123',
      'rtl right:التاريخ 2026-12-01',
    ]);
    expect(lines('left')).toEqual([
      'rtl left:مرحبا -15',
      'ltr left:Hello',
      'ltr left:123',
      'rtl left:التاريخ 2026-12-01',
    ]);
    expect(lines('right')).toEqual([
      'rtl right:مرحبا -15',
      'ltr right:Hello',
      'ltr right:123',
      'rtl right:التاريخ 2026-12-01',
    ]);
    for (const mode of ['left', 'right'] as const) {
      expect(regionsOf(plainText, source, mode)).toEqual(regionsOf(plainText, source));
    }
  });

  it('the other rule for the side in Auto goes by the first character; the order is not touched', () => {
    const text = 'أستخدم Photoshop\nWindows هو النظام\n- بند بشرطة\n2026 كان عاماً\nHello';
    const lines = (rule: 'order' | 'start', mode: DirectionMode = 'auto') =>
      findBlocks(plainText, undefined, text, 0, text.length, mode, rule).map(
        (b) => `${b.direction} ${b.side}`,
      );
    expect(lines('order')).toEqual([
      'rtl right',
      'rtl right',
      'rtl right',
      'rtl right',
      'ltr left',
    ]);
    expect(lines('start')).toEqual(['rtl right', 'rtl left', 'rtl left', 'rtl right', 'ltr left']);
    // Left and Right decide the side themselves.
    expect(lines('start', 'left')).toEqual(lines('order', 'left'));
    expect(lines('start', 'right')).toEqual(lines('order', 'right'));
    // Markdown: by the first character of the text of a block, after its marker.
    const md = '# عنوان\n\nWindows هو النظام\n\n- بند\n';
    const blocks = (rule: 'order' | 'start') =>
      findBlocks(markdown, markdown.parser?.parse(md), md, 0, md.length, 'auto', rule).map(
        (b) => `${b.order ?? b.direction} ${b.side}`,
      );
    expect(blocks('order')).toEqual(['rtl right', 'rtl right', 'rtl right']);
    expect(blocks('start')).toEqual(['rtl right', 'rtl left', 'rtl right']);
  });

  it('a range in the middle of the text gives only the lines it touches', () => {
    const from = source.indexOf('Hello');
    expect(show(source, findRegions(plainText, undefined, source, from, from + 2))).toEqual([
      'ltr:He',
    ]);
  });

  it('uses the line index of the text when it has one', () => {
    const calls: number[] = [];
    const indexed = {
      length: source.length,
      slice: (a: number, b: number) => source.slice(a, b),
      lineAt(position: number) {
        calls.push(position);
        const from = source.lastIndexOf('\n', position - 1) + 1;
        const end = source.indexOf('\n', position);
        return { from, to: end === -1 ? source.length : end };
      },
    };
    expect(findBlocks(plainText, undefined, indexed).map((b) => b.direction)).toEqual([
      'rtl',
      'ltr',
      'ltr',
      'ltr',
      'rtl',
    ]);
    expect(calls.length).toBeGreaterThan(0);
  });
});
