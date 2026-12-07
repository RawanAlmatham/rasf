import { describe, expect, it } from 'vitest';
import {
  foldText,
  replacementFor,
  search,
  type SearchOptions,
  type SearchResult,
} from '../src/index.ts';

const c = (...codes: number[]) => String.fromCharCode(...codes);
const FATHA = c(0x064e);
const DAMMA = c(0x064f);
const SHADDA = c(0x0651);
const SUKUN = c(0x0652);
const TANWEEN = c(0x064c);
const TATWEEL = c(0x0640);

/** The matched texts, in order. */
function found(text: string, query: string, options: SearchOptions = {}): string[] {
  const result = search(text, query, options);
  if ('error' in result) throw new Error(result.error);
  return result.matches.map((m) => text.slice(m.from, m.to));
}

describe('exact search by default', () => {
  it('finds the text as typed; Arabic forms are different', () => {
    const text = 'أحمد و احمد وإحمد';
    expect(found(text, 'أحمد')).toEqual(['أحمد']);
    expect(found(text, 'احمد')).toEqual(['احمد']);
  });

  it('Latin letters ignore case unless asked', () => {
    expect(found('Rasf rasf RASF', 'rasf')).toEqual(['Rasf', 'rasf', 'RASF']);
    expect(found('Rasf rasf RASF', 'rasf', { matchCase: true })).toEqual(['rasf']);
  });

  it('never changes the text', () => {
    const text = `مُحَمَّد`;
    const copy = `${text}`;
    search(text, 'محمد', { ignoreDiacritics: true, alefForms: true });
    expect(text).toBe(copy);
  });

  it('an empty query finds nothing', () => {
    expect(search('abc', '')).toEqual({ matches: [], complete: true });
  });
});

describe('Arabic options', () => {
  const name = `م${DAMMA}ح${FATHA}م${SHADDA}${FATHA}د${TANWEEN}`;

  it('ignore diacritics: the match covers the letters and their marks', () => {
    const text = `قال ${name} نعم`;
    expect(found(text, 'محمد')).toEqual([]);
    expect(found(text, 'محمد', { ignoreDiacritics: true })).toEqual([name]);
    // Diacritics in the query are ignored too.
    expect(found(text, `مح${SUKUN}مد`, { ignoreDiacritics: true })).toEqual([name]);
  });

  it('ignore tatweel', () => {
    const text = `مـ${TATWEEL}حمد`;
    expect(found(text, 'محمد', { ignoreTatweel: true })).toEqual([text]);
    expect(found(text, 'محمد')).toEqual([]);
  });

  it('Alef forms as equal', () => {
    const text = 'أحمد احمد إحمد آحمد ٱحمد';
    expect(found(text, 'احمد', { alefForms: true })).toHaveLength(5);
    expect(found(text, 'إحمد', { alefForms: true })).toHaveLength(5);
  });

  it('Hamza forms as equal', () => {
    expect(found('مسؤول مسوول', 'مسوول', { hamzaForms: true })).toEqual(['مسؤول', 'مسوول']);
    expect(found('رئيس رييس', 'رييس', { hamzaForms: true })).toEqual(['رئيس', 'رييس']);
    expect(found('مسؤول', 'مسوول')).toEqual([]);
  });

  it('Teh Marbuta and Heh, Yeh and Alef Maksura as equal', () => {
    expect(found('مدرسة مدرسه', 'مدرسه', { tehYeh: true })).toEqual(['مدرسة', 'مدرسه']);
    expect(found('على علي', 'علي', { tehYeh: true })).toEqual(['على', 'علي']);
    expect(found('مدرسة', 'مدرسه')).toEqual([]);
  });

  it('options combine', () => {
    const text = `إلى المدرسـ${TATWEEL}ةِ`;
    const all: SearchOptions = {
      ignoreDiacritics: true,
      ignoreTatweel: true,
      alefForms: true,
      tehYeh: true,
    };
    expect(found(text, 'الي المدرسه', all)).toEqual([text]);
  });
});

describe('whole words', () => {
  it('knows Arabic word boundaries', () => {
    const text = 'كتاب الكتاب كتابة كتاب، كتاب.';
    expect(found(text, 'كتاب', { wholeWord: true })).toEqual(['كتاب', 'كتاب', 'كتاب']);
    expect(found(text, 'كتاب')).toHaveLength(5);
  });

  it('a word with diacritics is not split by them', () => {
    const text = `كَتَبَ كتب`;
    expect(found(text, 'كتب', { wholeWord: true })).toEqual(['كتب']);
    expect(found(text, 'كتب', { wholeWord: true, ignoreDiacritics: true })).toEqual(['كَتَبَ', 'كتب']);
  });

  it('attached prefixes, as an option: the match is the word itself', () => {
    const text = 'كتاب الكتاب والكتاب بالكتاب للكتاب فكتاب وبكتاب كتابة';
    const words = found(text, 'كتاب', { wholeWord: true, prefixes: true });
    expect(words).toEqual(['كتاب', 'كتاب', 'كتاب', 'كتاب', 'كتاب', 'كتاب', 'كتاب']);
    const result = search(text, 'كتاب', { wholeWord: true, prefixes: true }) as Extract<
      SearchResult,
      { matches: unknown }
    >;
    // In "والكتاب" the match starts after the prefix.
    expect(result.matches[2]?.from).toBe(text.indexOf('والكتاب') + 3);
    expect(found(text, 'كتاب', { wholeWord: true })).toEqual(['كتاب']);
  });

  it('Latin whole words', () => {
    expect(found('cat concat cat_x cat.', 'cat', { wholeWord: true })).toEqual(['cat', 'cat']);
  });
});

describe('regular expressions', () => {
  it('match with groups, and report a broken pattern', () => {
    expect(found('2026-12-04 و 1999-01-31', '\\d{4}-\\d{2}-\\d{2}', { regex: true })).toEqual([
      '2026-12-04',
      '1999-01-31',
    ]);
    expect(search('x', '(', { regex: true })).toHaveProperty('error');
    // Patterns that match nothing but empty strings end.
    expect(found('abc', 'x*', { regex: true })).toEqual([]);
  });

  it('Arabic options apply to the pattern too', () => {
    expect(found('أحمد احمد', '^.حمد', { regex: true })).toEqual(['أحمد']);
    expect(found('أحمد احمد', 'احمد$', { regex: true, alefForms: true })).toEqual(['احمد']);
    expect(found('إحمد', '[ا]حمد', { regex: true, alefForms: true })).toEqual(['إحمد']);
  });
});

describe('replace', () => {
  it('literal by default; groups with a regular expression', () => {
    const text = 'ahmed@example.com';
    const result = search(text, '(\\w+)@(?<site>[\\w.]+)', { regex: true });
    if ('error' in result) throw new Error(result.error);
    const match = result.matches[0];
    if (!match) throw new Error('no match');
    expect(replacementFor(text, match, '$2 / $1 / $<site> / $& / $$', true)).toBe(
      'example.com / ahmed / example.com / ahmed@example.com / $',
    );
    expect(replacementFor(text, match, '$2', false)).toBe('$2');
    // A name that is not a group's stays as typed.
    expect(replacementFor(text, match, '$<nope> $<si<te>', true)).toBe('$<nope> $<si<te>');
  });

  it('a long replacement with many "$<" and no ">" is read once', () => {
    const text = 'ahmed@example.com';
    const result = search(text, '(\\w+)@', { regex: true });
    if ('error' in result) throw new Error(result.error);
    const match = result.matches[0];
    if (!match) throw new Error('no match');
    const replacement = `$<${'$<='.repeat(300_000)}`;
    const start = performance.now();
    expect(replacementFor(text, match, replacement, true)).toBe(replacement);
    // Room for a CI runner; the square of this size takes minutes.
    expect(performance.now() - start).toBeLessThan(2000);
  });

  it('groups map back to the original text, marks included', () => {
    const text = `قال مُحَمَّد`;
    const result = search(text, 'قال (\\S+)', { regex: true, ignoreDiacritics: true });
    if ('error' in result) throw new Error(result.error);
    const match = result.matches[0];
    if (!match) throw new Error('no match');
    expect(replacementFor(text, match, '[$1]', true)).toBe('[مُحَمَّد]');
  });
});

describe('limits and speed', () => {
  it('stops at the limit and says so', () => {
    const result = search('ا'.repeat(100), 'ا', {}, 10);
    expect(result).toMatchObject({ complete: false });
    if ('matches' in result) expect(result.matches).toHaveLength(10);
  });

  it('a folded text can be reused for several searches', () => {
    const options = { ignoreDiacritics: true };
    const folded = foldText(`مُحَمَّد وأحمد`, options);
    const result = search(folded, 'محمد', options);
    expect('matches' in result && result.matches[0]).toEqual({ from: 0, to: 8 });
  });

  it('is fast on 10 MB of Arabic text with every option on', () => {
    const line = `تم تحديث النظام (Python 3.12) بنسبة 95% بتاريخ 2026-12-01 مُحَمَّد يستخدم الكتابة.\n`;
    const text = line.repeat(Math.ceil(10_000_000 / line.length));
    const options: SearchOptions = {
      ignoreDiacritics: true,
      ignoreTatweel: true,
      alefForms: true,
      hamzaForms: true,
      tehYeh: true,
      wholeWord: true,
      prefixes: true,
    };
    const start = performance.now();
    const result = search(text, 'محمد', options);
    const took = performance.now() - start;
    expect('matches' in result && result.matches.length).toBe(5000);
    // Room for a CI runner, which is about five times slower than a developer machine.
    expect(took).toBeLessThan(6000);
  });
});
