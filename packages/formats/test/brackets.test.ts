// Brackets and quotes inside mixed-direction text, without a
// browser: on the fixtures MIX-012 to MIX-027, a bracket that is typed,
// missing, nested or left open never changes the direction of anything.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findRegions, json, text as plainText } from '../src/index.ts';

const fixturesDir = join(import.meta.dirname, '..', '..', '..', 'fixtures');
const bracketLines = readFileSync(join(fixturesDir, 'mixed', 'mix.txt'), 'utf8')
  .split('\n')
  .filter((line) => /^MIX-0(1[2-9]|2[0-7]) /.test(line))
  .map((line) => ({ id: line.slice(0, 7), body: line.slice(line.indexOf(' | ') + 3) }));

/** Direction of a text as plain-text content. */
const directionOf = (body: string) =>
  findRegions(plainText, undefined, body).find((r) => r.kind === 'content')?.direction;

/** The content regions of a JSON document whose only string is `body`, closed or still open. */
const inJson = (body: string, closed: boolean) => {
  const source = closed ? JSON.stringify([body]) : JSON.stringify([body]).slice(0, -2);
  return findRegions(json, json.parser?.parse(source), source)
    .filter((r) => r.kind === 'content')
    .map((r) => `${r.direction}:${source.slice(r.from, r.to)}`);
};

describe('MIX-012 to MIX-027', () => {
  it('are the sixteen bracket fixtures', () => {
    expect(bracketLines.map((l) => l.id)).toEqual(
      Array.from({ length: 16 }, (_, i) => `MIX-0${12 + i}`),
    );
  });

  it.each(bracketLines)('$id: typing it never flips a text that starts in Arabic', ({ body }) => {
    // A text that starts with an Arabic letter has its order from the first
    // letter on. One that starts with a Latin letter can change while it is
    // typed, as its Arabic words become the greater number or stop being it
    // (decision D-051): "System (النظام الجديد) is ready" turns twice.
    const firstLetter = body.search(/\p{L}/u);
    const steps: string[] = [];
    for (let i = firstLetter + 1; i <= body.length; i++) {
      const direction = directionOf(body.slice(0, i)) ?? 'ltr';
      if (steps.at(-1) !== direction) steps.push(direction);
    }
    if (steps[0] === 'rtl') expect(steps).toEqual(['rtl']);
    expect(steps.length, steps.join(' ')).toBeLessThanOrEqual(3);
    expect(steps[steps.length - 1]).toBe(directionOf(body));
  });

  it.each(bracketLines)('$id: removing any one bracket never flips the text', ({ body }) => {
    const final = directionOf(body);
    for (let i = 0; i < body.length; i++) {
      if (!'()[]{}<>'.includes(body.charAt(i))) continue;
      const without = body.slice(0, i) + body.slice(i + 1);
      expect(directionOf(without), JSON.stringify(without)).toBe(final);
    }
  });

  it.each(bracketLines)('$id: brackets are never islands of their own', ({ body }) => {
    // A bracket belongs to the sentence around it: no unit starts or ends
    // with a bracket whose partner is outside the unit.
    for (const region of findRegions(plainText, undefined, body)) {
      if (region.kind !== 'unit') continue;
      const unit = body.slice(region.from, region.to);
      let depth = 0;
      for (const ch of unit) {
        if ('([{'.includes(ch)) depth++;
        if (')]}'.includes(ch)) depth--;
        expect(depth, `${body} / ${unit}`).toBeGreaterThanOrEqual(0);
      }
      expect(depth, `${body} / ${unit}`).toBe(0);
    }
  });

  it.each(bracketLines)('$id: as a JSON string, open or closed, it is one region', ({ body }) => {
    const final = directionOf(body);
    expect(inJson(body, true)).toEqual([`${final}:${body}`]);
    // Before the closing quote is typed: the same region, the same direction.
    expect(inJson(body, false)).toEqual([`${final}:${body}`]);
  });
});

describe('a JSON string that is still being typed', () => {
  it('is one region from its first letter, with brackets, spaces and Latin words in it', () => {
    const full = 'النظام (الإصدار الجديد (Beta)) متاح';
    const source = (typed: string) => `{\n  "a": "${typed}\n  "b": "ثابت"\n}`;
    for (let i = 1; i <= full.length; i++) {
      const typed = full.slice(0, i);
      const text = source(typed);
      const regions = findRegions(json, json.parser?.parse(text), text)
        .filter((r) => r.kind === 'content')
        .map((r) => `${r.direction}:${text.slice(r.from, r.to)}`);
      // Trailing spaces are part of the string being typed.
      expect(regions, JSON.stringify(typed)).toEqual([
        'ltr:a',
        `rtl:${typed}`,
        'ltr:b',
        'rtl:ثابت',
      ]);
    }
  });
});
