// The interface text: every key in both languages, the same
// places for values, Arabic that is Arabic, and one word per thing.

import { describe, expect, it } from 'vitest';
import { ar } from '../src/locales/ar.ts';
import { en } from '../src/locales/en.ts';

type Tree = { readonly [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ''): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [[`${prefix}${key}`, value]] : flatten(value, `${prefix}${key}.`),
  );
}

const english = new Map(flatten(en));
const arabic = new Map(flatten(ar));
const ARABIC_LETTER = /\p{Script=Arabic}/u;
const placeholders = (text: string): string[] =>
  [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[0]).sort();

/** Texts that are a name or a sign, the same in every language. */
const SAME_EVERYWHERE = [
  'invisible.countOf',
  'tabSaved',
  'formats.json',
  'formats.xml',
  'formats.yaml',
  'formats.markdown',
  'keyboardSignArabic',
  'keyboardSignEnglish',
  'languages.en',
  'languages.ar',
  // The names of the kinds of file in the live example of Settings.
  'samples.json',
  'samples.xml',
  'samples.markdown',
  // The slogan is Arabic in every language.
  'about.slogan',
];

describe('the locale files', () => {
  it('have exactly the same keys', () => {
    expect([...arabic.keys()].sort()).toEqual([...english.keys()].sort());
    expect(english.size).toBeGreaterThan(150);
  });

  it('have a text for every key', () => {
    for (const [key, text] of [...english, ...arabic]) expect(text.trim(), key).not.toBe('');
  });

  it('put values in the same places', () => {
    for (const [key, text] of english) {
      expect(placeholders(arabic.get(key) ?? ''), key).toEqual(placeholders(text));
    }
  });

  it('Arabic texts are Arabic, and English texts are not', () => {
    for (const [key, text] of arabic) {
      if (SAME_EVERYWHERE.includes(key)) {
        expect(text, key).toBe(english.get(key));
      } else {
        expect(ARABIC_LETTER.test(text), `${key}: ${text}`).toBe(true);
      }
    }
    // English may quote an Arabic character it is talking about, nothing more.
    const quotesArabic = [
      'flags.arabic-comma',
      'keyboardSignArabic',
      'languages.ar',
      'digitsHint.arabic',
      'commands.digitsArabic',
      'about.slogan',
    ];
    for (const [key, text] of english) {
      if (!quotesArabic.includes(key)) expect(ARABIC_LETTER.test(text), key).toBe(false);
    }
  });

  it('Arabic follows the rules of the design guide', () => {
    for (const [key, text] of arabic) {
      // No stretching of letters, and numbers are written 123.
      expect(text.includes('ـ'), `${key}: tatweel`).toBe(false);
      // (A text about the digits themselves may show them.)
      const about = key.startsWith('flags.') || /digits/i.test(key);
      expect(/[٠-٩۰-۹]/.test(text) && !about, `${key}: digits`).toBe(false);
      // The Arabic comma and question mark, not the Latin ones, between Arabic words.
      expect(/\p{Script=Arabic}[,?;]/u.test(text), `${key}: Latin punctuation`).toBe(false);
    }
  });

  // The agreed words: one word per thing.
  it.each([
    [/\bsave\b/i, 'حفظ'],
    [/\bsettings\b/i, 'الإعدادات'],
    [/\bfind\b/i, 'بحث'],
    [/\bencoding\b/i, 'ترميز'],
    // With or without "the": «نهايات الأسطر», «نهايات أسطر مختلطة».
    [/\bline endings\b/i, 'نهايات'],
    [/\bdirection marks\b/i, 'علامات الاتجاه'],
    [/\bkeyboard shortcuts\b/i, 'اختصارات لوحة المفاتيح'],
    [/\bline height\b/i, 'ارتفاع السطر'],
    [/\breload\b/i, 'إعادة التحميل'],
    [/\bflags\b/i, 'تنبيهات'],
    [/\bunsaved\b/i, 'غير محفوظ'],
    [/\bnew file\b/i, 'ملف جديد'],
    [/\bon screen only\b/i, 'على الشاشة فقط'],
  ])('where English says %s, Arabic says %s', (term, word) => {
    // A word inside {braces} is the name of a value, not a word of the text.
    const used = [...english].filter(([, text]) => term.test(text.replace(/\{\w+\}/g, '')));
    expect(used.length).toBeGreaterThan(0);
    for (const [key] of used) expect(arabic.get(key), key).toContain(word);
  });

  it('the three modes have the same names everywhere', () => {
    for (const [key, text] of english) {
      const said = arabic.get(key) ?? '';
      if (/\bAuto\b/.test(text)) expect(said, key).toContain('تلقائي');
      if (/: Left\b|^Left$/.test(text)) expect(said, key).toContain('يسار');
      if (/: Right\b|^Right$/.test(text)) expect(said, key).toContain('يمين');
    }
  });
});
