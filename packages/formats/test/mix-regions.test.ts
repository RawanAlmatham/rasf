// The expected regions of all 100 MIX lines, with no browser.
//
// mix-regions.txt is the reference. Each line reads
//   MIX-044 rtl | التاريخ ⟦2026-12-01⟧
// the id, the direction of the line, then the text with every left-to-right
// unit between ⟦ and ⟧, and every right-to-left name inside a unit between
// ⟨ and ⟩. It was read line by line when it was written; a change
// in the engine that changes any line must be a decision, not an accident.
//
// To write the file again after a deliberate change:
//   RASF_UPDATE_REFERENCE=1 npx vitest run packages/formats/test/mix-regions.test.ts

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findRegions, json, text as plainText, type Region } from '../src/index.ts';

const fixturesDir = join(import.meta.dirname, '..', '..', '..', 'fixtures');
const referencePath = join(import.meta.dirname, 'mix-regions.txt');

const mixLines = readFileSync(join(fixturesDir, 'mixed', 'mix.txt'), 'utf8')
  .split('\n')
  .filter((line) => line.startsWith('MIX-'))
  .map((line) => {
    const bar = line.indexOf(' | ');
    return { id: line.slice(0, bar), body: line.slice(bar + 3) };
  });

/** The text with its units marked. */
function marked(source: string, regions: readonly Region[]): string {
  const before = new Map<number, string>();
  const put = (at: number, mark: string, first: boolean): void => {
    const now = before.get(at) ?? '';
    before.set(at, first ? mark + now : now + mark);
  };
  for (const region of regions) {
    if (region.kind !== 'unit') continue;
    const [open, close] = region.direction === 'ltr' ? ['⟦', '⟧'] : ['⟨', '⟩'];
    // Regions are listed outermost first: an opening mark goes after the
    // ones already at its place, a closing mark before them.
    put(region.from, open, false);
    put(region.to, close, true);
  }
  let out = '';
  for (let i = 0; i <= source.length; i++) out += (before.get(i) ?? '') + source.charAt(i);
  return out;
}

const actual = mixLines.map(({ id, body }) => {
  const regions = findRegions(plainText, undefined, body);
  const content = regions.find((r) => r.kind === 'content');
  return `${id} ${content?.direction ?? 'ltr'} | ${marked(body, regions)}`;
});

describe('the 100 MIX lines', () => {
  it('there are 100 of them', () => {
    expect(mixLines).toHaveLength(100);
  });

  it('each has the regions recorded in mix-regions.txt', () => {
    if (process.env['RASF_UPDATE_REFERENCE'])
      writeFileSync(referencePath, actual.join('\n') + '\n');
    const expected = readFileSync(referencePath, 'utf8').trimEnd().split('\n');
    expect(actual).toEqual(expected);
  });

  it('a unit never starts or ends with a space, and its right-to-left letters are in names', () => {
    for (const { body } of mixLines) {
      const regions = findRegions(plainText, undefined, body);
      const names = regions.filter((r) => r.kind === 'unit' && r.direction === 'rtl');
      for (const region of regions) {
        if (region.kind !== 'unit') continue;
        const unit = body.slice(region.from, region.to);
        expect(unit, body).toBe(unit.trim());
        if (region.direction === 'rtl') continue;
        // Every right-to-left character of a left-to-right unit lies in a name inside it.
        for (let i = region.from; i < region.to; i++) {
          if (!/[\u0590-\u08ff]/.test(body.charAt(i))) continue;
          expect(
            names.some((name) => name.from <= i && i < name.to),
            body,
          ).toBe(true);
        }
      }
    }
  });

  it('the same lines inside JSON strings give the same units', () => {
    // Lines with a quote or a backslash are written differently in JSON
    // (escaped), so they are compared in the escapes tests instead.
    for (const { body } of mixLines) {
      if (/["\\]/.test(body)) continue;
      const source = JSON.stringify([body]);
      const tree = json.parser?.parse(source);
      const inJson = findRegions(json, tree, source)
        .filter((r) => r.kind === 'unit')
        .map((r) => source.slice(r.from, r.to));
      const inText = findRegions(plainText, undefined, body)
        .filter((r) => r.kind === 'unit')
        .map((r) => body.slice(r.from, r.to));
      expect(inJson, body).toEqual(inText);
    }
  });
});
