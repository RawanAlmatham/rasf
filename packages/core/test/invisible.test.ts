// The table of invisible characters and what the text alone says about them
// (decision D-043). No browser.

import { describe, expect, it } from 'vitest';
import {
  INVISIBLE_CHARACTERS,
  countInvisible,
  findMisleading,
  invisibleById,
  invisibleOf,
  invisiblePattern,
  joinerInPlace,
  type InvisibleId,
} from '../src/invisible.ts';
import { pasteIssueOf } from '../src/paste.ts';

const c = (...codes: number[]): string => String.fromCodePoint(...codes);
const RLM = c(0x200f);
const LRM = c(0x200e);
const RLE = c(0x202b);
const PDF = c(0x202c);
const RLO = c(0x202e);
const RLI = c(0x2067);
const LRI = c(0x2066);
const PDI = c(0x2069);
const ZWJ = c(0x200d);
const ZWNJ = c(0x200c);
const NBSP = c(0xa0);

describe('the table', () => {
  it('holds every kind the inspector promises', () => {
    const ids = INVISIBLE_CHARACTERS.map((character) => character.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(INVISIBLE_CHARACTERS.map((character) => character.code)).size).toBe(ids.length);
    // Direction marks, embeddings, overrides and isolates; joiners; the
    // zero-width space; non-breaking spaces; the byte-order mark; the soft hyphen.
    for (const id of [
      'LRM',
      'RLM',
      'ALM',
      'LRE',
      'RLE',
      'PDF',
      'LRO',
      'RLO',
      'LRI',
      'RLI',
      'FSI',
      'PDI',
      'ZWJ',
      'ZWNJ',
      'ZWSP',
      'NBSP',
      'NNBSP',
      'BOM',
      'SHY',
    ] as InvisibleId[]) {
      expect(ids, id).toContain(id);
    }
  });

  it('finds a character by its code and by its short name', () => {
    expect(invisibleOf(0x200f)).toMatchObject({ id: 'RLM', kind: 'mark', direction: true });
    expect(invisibleOf(0x202e)).toMatchObject({ id: 'RLO', kind: 'override', direction: true });
    expect(invisibleOf(0x200c)).toMatchObject({ id: 'ZWNJ', kind: 'joiner', direction: false });
    expect(invisibleOf(0xfeff)).toMatchObject({ id: 'BOM', kind: 'bom' });
    expect(invisibleById('NBSP').code).toBe(0xa0);
    for (const code of [0x20, 0x41, 0x0627, 0x0660, 0x2028, 0x3000, 0x1f600]) {
      expect(invisibleOf(code), code.toString(16)).toBeUndefined();
    }
  });

  it('knows which ones take no room', () => {
    const wide = INVISIBLE_CHARACTERS.filter((character) => !character.zeroWidth).map(
      (character) => character.id,
    );
    expect(wide.sort()).toEqual(['FIGSP', 'NBSP', 'NNBSP']);
  });

  it('gives a pattern that matches each of them and nothing else', () => {
    const all = new RegExp(invisiblePattern(), 'gu');
    const every = INVISIBLE_CHARACTERS.map((character) => c(character.code)).join('');
    expect(every.match(all)).toHaveLength(INVISIBLE_CHARACTERS.length);
    expect('abc عربي 123 \t\n'.match(all)).toBeNull();
    const direction = new RegExp(
      invisiblePattern((character) => character.direction),
      'gu',
    );
    expect(`${RLM}a${ZWNJ}b${NBSP}${RLO}`.match(direction)).toEqual([RLM, RLO]);
    expect(
      'anything'.match(
        new RegExp(
          invisiblePattern(() => false),
          'u',
        ),
      ),
    ).toBeNull();
  });

  it('agrees with the paste cleaning about what each one is', () => {
    for (const character of INVISIBLE_CHARACTERS) {
      const issue = pasteIssueOf(character.code);
      if (character.direction) expect(issue, character.id).toBe('direction-marks');
      else if (character.kind === 'no-break') expect(issue, character.id).toBe('nbsp');
      else if (character.kind === 'joiner') expect(issue, character.id).toBeUndefined();
      else expect(issue, character.id).toBe('invisible');
    }
  });
});

describe('counting', () => {
  it('counts each one, piece by piece', () => {
    const counts = new Map<InvisibleId, number>();
    countInvisible(`${RLM}نص${RLM} a${NBSP}b`, counts);
    countInvisible(`می${ZWNJ}خواهم${RLO}`, counts);
    expect(Object.fromEntries(counts)).toEqual({ RLM: 2, NBSP: 1, ZWNJ: 1, RLO: 1 });
  });

  it('a text without any gives nothing', () => {
    const counts = new Map<InvisibleId, number>();
    countInvisible('{"اسم": "أحمد", "n": 1}\n', counts);
    expect(counts.size).toBe(0);
  });
});

describe('characters that can mislead', () => {
  it('every override is reported, with its place', () => {
    const text = `invoice${RLO}fdp.exe`;
    expect(findMisleading(text)).toEqual([{ index: 7, id: 'RLO', reason: 'override' }]);
    // Closed or not, an override forces an order that is not the text's own.
    expect(findMisleading(`a${RLO}bc${PDF}d`)).toEqual([
      { index: 1, id: 'RLO', reason: 'override' },
    ]);
  });

  it('an embedding or an isolate that is never closed on its line is unbalanced', () => {
    expect(findMisleading(`a${RLE}bc`)).toEqual([{ index: 1, id: 'RLE', reason: 'unbalanced' }]);
    expect(findMisleading(`a${RLI}bc\nd${PDI}`)).toEqual([
      { index: 1, id: 'RLI', reason: 'unbalanced' },
      { index: 6, id: 'PDI', reason: 'unbalanced' },
    ]);
  });

  it('a closer with nothing to close is unbalanced', () => {
    expect(findMisleading(`ab${PDF}c${PDI}`)).toEqual([
      { index: 2, id: 'PDF', reason: 'unbalanced' },
      { index: 4, id: 'PDI', reason: 'unbalanced' },
    ]);
  });

  it('balanced pairs and plain marks are not reported', () => {
    expect(findMisleading(`${RLE}نص${PDF} و ${LRI}text${PDI} ${RLM}${LRM}`)).toEqual([]);
    expect(findMisleading(`${RLI}a${LRI}b${PDI}c${PDI}`)).toEqual([]);
    expect(findMisleading('نص عادي\nplain text')).toEqual([]);
  });

  it('an embedding does not close an isolate, nor the other way round', () => {
    expect(findMisleading(`${RLE}a${PDI}`).map((m) => m.id)).toEqual(['RLE', 'PDI']);
  });

  it('an offset moves every place, and the limit is kept', () => {
    expect(findMisleading(`${RLO}`, 100)).toEqual([{ index: 100, id: 'RLO', reason: 'override' }]);
    expect(findMisleading(RLO.repeat(50), 0, 10)).toHaveLength(10);
  });
});

describe('joiners in their place', () => {
  it('a non-joiner between two letters is part of the spelling', () => {
    // Persian: "mi" + non-joiner + "khaham".
    const persian = `می${ZWNJ}خواهم`;
    expect(joinerInPlace(persian, 2)).toBe(true);
  });

  it('a non-joiner beside a space, a digit or the edge does nothing useful', () => {
    expect(joinerInPlace(`كلمة ${ZWNJ}كلمة`, 5)).toBe(false);
    expect(joinerInPlace(`${ZWNJ}كلمة`, 0)).toBe(false);
    expect(joinerInPlace(`كلمة${ZWNJ}`, 4)).toBe(false);
    expect(joinerInPlace(`12${ZWNJ}34`, 2)).toBe(false);
  });

  it('a joiner between letters or inside an emoji is in its place', () => {
    expect(joinerInPlace(`ه${ZWJ}ه`, 1)).toBe(true);
    // Family: man, joiner, woman, joiner, girl.
    const family = `${c(0x1f468)}${ZWJ}${c(0x1f469)}${ZWJ}${c(0x1f467)}`;
    expect(joinerInPlace(family, 2)).toBe(true);
    expect(joinerInPlace(family, 5)).toBe(true);
    // Heart with a variation selector, joiner, fire.
    const heart = `${c(0x2764)}${c(0xfe0f)}${ZWJ}${c(0x1f525)}`;
    expect(joinerInPlace(heart, 2)).toBe(true);
    expect(joinerInPlace(`a ${ZWJ} b`, 2)).toBe(false);
  });

  it('anything else is not a joiner', () => {
    expect(joinerInPlace('abc', 1)).toBe(false);
    expect(joinerInPlace(`a${RLM}b`, 1)).toBe(false);
  });
});
