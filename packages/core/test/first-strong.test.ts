import { describe, expect, it } from 'vitest';
import { directionOf, firstStrongDirection } from '../src/index.ts';

describe('firstStrongDirection', () => {
  it('follows the first letter', () => {
    expect(firstStrongDirection('المملكة العربية السعودية')).toBe('rtl');
    expect(firstStrongDirection('Project Management')).toBe('ltr');
    expect(firstStrongDirection('نظام إدارة المشاريع Project Management')).toBe('rtl');
    expect(firstStrongDirection('System status: مكتمل (95%) — Ready')).toBe('ltr');
    expect(firstStrongDirection('שלום')).toBe('rtl');
  });

  it('skips digits, punctuation, spaces and symbols', () => {
    expect(firstStrongDirection('123 (٪) — مكتمل')).toBe('rtl');
    expect(firstStrongDirection('١٢٣ ٪ ok')).toBe('ltr');
    expect(firstStrongDirection('✅ تم التنفيذ')).toBe('rtl');
    expect(firstStrongDirection('«إدارة»')).toBe('rtl');
    expect(firstStrongDirection('، مرحبا')).toBe('rtl');
  });

  it('returns undefined when nothing has a direction', () => {
    expect(firstStrongDirection('')).toBeUndefined();
    expect(firstStrongDirection('2026-12-01')).toBeUndefined();
    expect(firstStrongDirection('١٢٣٫٤٥ ٪')).toBeUndefined();
    expect(firstStrongDirection('  ( ) [ ] … ')).toBeUndefined();
    expect(directionOf('2026-12-01')).toBe('ltr');
    expect(directionOf('2026-12-01', [], 'rtl')).toBe('rtl');
  });

  it('counts diacritics and Tatweel as part of the Arabic text', () => {
    expect(firstStrongDirection('ًمحمد')).toBe('rtl'); // a mark first, then letters
    expect(firstStrongDirection('ـــ')).toBe('rtl'); // Tatweel is a letter
    expect(firstStrongDirection('ﻻ')).toBe('rtl'); // presentation form
  });

  it('obeys direction marks already in the text', () => {
    expect(firstStrongDirection('‎مرحبا')).toBe('ltr');
    expect(firstStrongDirection('‏Hello')).toBe('rtl');
    expect(firstStrongDirection('؜Hello')).toBe('rtl');
  });

  it('ignores text inside isolate controls', () => {
    expect(firstStrongDirection('⁧مرحبا⁩ Hello')).toBe('ltr');
    expect(firstStrongDirection('⁦Hello⁩ مرحبا')).toBe('rtl');
    expect(firstStrongDirection('⁨a⁦b⁩c⁩ مرحبا')).toBe('rtl');
    expect(firstStrongDirection('⁨never closed مرحبا')).toBeUndefined();
    expect(firstStrongDirection('⁩ مرحبا')).toBe('rtl');
  });

  it('ignores the skipped ranges', () => {
    const text = '\\n مرحبا';
    expect(firstStrongDirection(text)).toBe('ltr');
    expect(firstStrongDirection(text, [{ from: 0, to: 2 }])).toBe('rtl');
    const code = '`npm install` لتثبيت الحزمة';
    expect(firstStrongDirection(code, [{ from: 0, to: 13 }])).toBe('rtl');
    expect(firstStrongDirection('abc', [{ from: 0, to: 3 }])).toBeUndefined();
    expect(
      firstStrongDirection('ab مرحبا cd', [
        { from: 0, to: 2 },
        { from: 3, to: 8 },
      ]),
    ).toBe('ltr');
  });

  it('handles characters outside the basic plane', () => {
    expect(firstStrongDirection('😀 مرحبا')).toBe('rtl');
    expect(firstStrongDirection('𐤀')).toBe('rtl'); // Phoenician, U+10900
    expect(firstStrongDirection('𝒜')).toBe('ltr'); // mathematical script A, U+1D49C
  });
});
