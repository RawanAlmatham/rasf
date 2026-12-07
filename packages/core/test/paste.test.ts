import { describe, expect, it } from 'vitest';
import {
  cleanPasted,
  escapeJsonString,
  escapeXml,
  findPasteIssues,
  fitPasted,
  tickedByDefault,
  type PasteIssue,
} from '../src/index.ts';

const c = (...codes: number[]) => String.fromCharCode(...codes);
const RLM = c(0x200f);
const LRE = c(0x202a);
const PDF = c(0x202c);
const NBSP = c(0x00a0);
const ZWSP = c(0x200b);
const ZWNJ = c(0x200c);
const LINE_SEP = c(0x2028);
// ﻻ (lam-alef ligature) and ﺏ (beh, isolated form)
const LAM_ALEF = c(0xfefb);
const BEH_FORM = c(0xfe8f);

describe('finding what a paste brought', () => {
  it('lists each kind once, with a count, in a fixed order', () => {
    const text = `${RLM}قال${NBSP}“نعم”${NBSP}${LRE}x${PDF}${LINE_SEP}${LAM_ALEF}`;
    expect(findPasteIssues(text)).toEqual([
      { issue: 'direction-marks', count: 3 },
      { issue: 'nbsp', count: 2 },
      { issue: 'curly-quotes', count: 2 },
      { issue: 'presentation-forms', count: 1 },
      { issue: 'line-breaks', count: 1 },
    ]);
  });

  it('finds nothing in ordinary text, Arabic « » and the zero-width non-joiner included', () => {
    expect(findPasteIssues(`قال «نعم» ${ZWNJ} 2026-12-04\nok`)).toEqual([]);
  });

  it('ticks everything but curly quotes when the offer opens', () => {
    expect(tickedByDefault('curly-quotes')).toBe(false);
    expect(tickedByDefault('direction-marks')).toBe(true);
    expect(tickedByDefault('nbsp')).toBe(true);
  });
});

describe('cleaning only what was chosen', () => {
  const text = `${RLM}قال${NBSP}“نعم”${ZWSP} ${BEH_FORM}${LAM_ALEF}${LINE_SEP}end`;
  const all = new Set<PasteIssue>([
    'direction-marks',
    'invisible',
    'nbsp',
    'curly-quotes',
    'presentation-forms',
    'line-breaks',
  ]);

  it('cleans every chosen kind', () => {
    expect(cleanPasted(text, all)).toBe('قال "نعم" بلا\nend');
  });

  it('leaves what was not chosen exactly as it was', () => {
    expect(cleanPasted(text, new Set(['nbsp']))).toBe(
      `${RLM}قال “نعم”${ZWSP} ${BEH_FORM}${LAM_ALEF}${LINE_SEP}end`,
    );
    expect(cleanPasted(text, new Set())).toBe(text);
  });

  it('never touches Arabic « », diacritics or the zero-width non-joiner', () => {
    const keep = `«مُحَمَّد» ${ZWNJ}`;
    expect(cleanPasted(keep, all)).toBe(keep);
  });

  it('single curly quotes become apostrophes', () => {
    expect(cleanPasted('‘ok’ it’s', new Set(['curly-quotes']))).toBe("'ok' it's");
  });
});

describe('fitting to where the paste landed', () => {
  it('JSON string: quotes, backslashes and line breaks escaped', () => {
    const path = 'C:\\Users\\أحمد\\"ملف".json';
    expect(escapeJsonString(path)).toBe('C:\\\\Users\\\\أحمد\\\\\\"ملف\\".json');
    expect(escapeJsonString('a\nb\tc')).toBe('a\\nb\\tc');
    expect(JSON.parse(`"${escapeJsonString(path)}"`)).toBe(path);
    expect(fitPasted('نص عادي', 'json-string')).toBeUndefined();
    expect(fitPasted('say "hi"', 'json-string')).toBe('say \\"hi\\"');
  });

  it('XML text and attributes: & < > escaped, entities kept', () => {
    expect(escapeXml('a < b & c > d')).toBe('a &lt; b &amp; c &gt; d');
    expect(escapeXml('&amp; &#1575; &#x627;')).toBe('&amp; &#1575; &#x627;');
    expect(escapeXml('قال "نعم"', true)).toBe('قال &quot;نعم&quot;');
    expect(fitPasted('نص', 'xml-text')).toBeUndefined();
    expect(fitPasted('"x"', 'xml-text')).toBeUndefined();
    expect(fitPasted('"x"', 'xml-attribute')).toBe('&quot;x&quot;');
  });
});
