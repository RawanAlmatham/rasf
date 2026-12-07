// Validation, without a browser: syntax errors from the parser,
// Arabic-specific warnings with their fixes, and the rule that keeps the
// list short. A fix is applied here the way the editor applies it.

import { describe, expect, it } from 'vitest';
import { json, markdown, xml, yaml, type Flag, type FormatModule } from '../src/index.ts';

const flagsOf = (format: FormatModule, source: string): Flag[] =>
  format.check?.(format.parser?.parse(source), source) ?? [];
const show = (source: string, flags: readonly Flag[]) =>
  flags.map((f) => `${f.severity}:${f.code}:${source.slice(f.from, f.to)}`);

/** The text after a flag's fix. */
function fixed(source: string, flag: Flag): string {
  let out = source;
  for (const edit of [...(flag.fix ?? [])].sort((a, b) => b.from - a.from)) {
    out = out.slice(0, edit.from) + edit.insert + out.slice(edit.to);
  }
  return out;
}

describe('syntax errors', () => {
  it('JSON: a missing comma and a missing bracket are errors', () => {
    const missingComma = '{"a": 1 "b": 2}';
    // The place where the comma is missing: the start of the next key.
    expect(show(missingComma, flagsOf(json, missingComma))).toEqual(['error:missing-comma:"']);
    expect(flagsOf(json, '[\n  {"a": 1}\n  {"b": 2}\n]').map((f) => f.code)).toEqual([
      'missing-comma',
    ]);
    const open = '{"a": [1, 2}';
    expect(flagsOf(json, open).map((f) => f.code)).toEqual(['syntax-missing']);
    expect(flagsOf(json, '{"a": [1, 2]}')).toEqual([]);
  });

  it('JSON: a second value at the top says that a file holds one value', () => {
    // A file from testing: a line that is fine by itself, after another value.
    const source = '{"a": 1}\n\n{"اسم": "Hello"}\n';
    const flags = flagsOf(json, source);
    expect(flags.map((f) => f.code)).toEqual(['extra-value']);
    // Marked where the second value starts.
    expect(flags[0]?.from).toBe(source.indexOf('{"اسم"'));
    expect(flagsOf(json, '{"اسم": "Hello"}')).toEqual([]);
    expect(flagsOf(json, '[1]\n[2]\n[3]').map((f) => f.code)).toEqual([
      'extra-value',
      'extra-value',
    ]);
  });

  it('text the parser did not expect is named in the error', () => {
    const source = '{"a": 1,\n  oops\n}';
    const flags = flagsOf(json, source);
    expect(flags.some((f) => f.code === 'syntax-error' && f.detail === 'oops')).toBe(true);
    expect(flags.every((f) => f.severity === 'error' && f.fix === undefined)).toBe(true);
  });

  it('one error per line: its echoes are left out', () => {
    const source = '{"a": 1 "b" 2 "c" 3}';
    expect(flagsOf(json, source).filter((f) => f.severity === 'error')).toHaveLength(1);
  });

  it('on a line with a warning, the warning says what is wrong', () => {
    const source = '{"a": ٣، "b": 2}';
    expect(show(source, flagsOf(json, source))).toEqual([
      'warning:arabic-digits:٣',
      'warning:arabic-comma:،',
    ]);
  });

  it('what follows an Arabic comma on the next line is still checked', () => {
    // The key after the comma is a closed string in a place the parser did
    // not expect: it is text up to its closing quote, not to the end of the line.
    const source = '{\n  "الاسم": "سارة"،\n  "العمر": ٣٤,\n  "ok": true\n}\n';
    expect(show(source, flagsOf(json, source))).toEqual([
      'warning:arabic-comma:،',
      'warning:arabic-digits:٣٤',
    ]);
    // A string that really is not closed is still text to the end of its line.
    const open = '{\n  "a": 1،\n  "نص، لم يُغلق ٣٤\n}\n';
    expect(show(open, flagsOf(json, open)).filter((f) => f.startsWith('warning'))).toEqual([
      'warning:arabic-comma:،',
    ]);
  });

  it('JSON: an invisible character between the tokens is named, with a fix', () => {
    // A no-break space, a zero-width space and a byte-order mark where JSON allows only spaces.
    const source = '{\n  "a": 1,\n  "b":​ 2,\n  "c": ﻿3,\n  "d": "x​y"\n}\n';
    const flags = flagsOf(json, source);
    expect(flags.map((f) => `${f.severity}:${f.code}:${f.detail}`)).toEqual([
      'warning:invisible-character:NBSP',
      'warning:invisible-character:NBSP',
      'warning:invisible-character:ZWSP',
      'warning:invisible-character:BOM',
    ]);
    // A space that is not the space becomes one; the others are taken away.
    expect(flags.map((f) => f.fix?.[0]?.insert)).toEqual([' ', ' ', '', '']);
    // With every fix applied the file is valid, and the one inside the string is untouched.
    let text = source;
    for (const flag of [...flags].reverse()) text = fixed(text, flag);
    expect(text).toBe('{\n  "a": 1,\n  "b": 2,\n  "c": 3,\n  "d": "x​y"\n}\n');
    expect(flagsOf(json, text)).toEqual([]);
  });

  it('errors that a warning causes on later lines are left out; others stay', () => {
    // The Arabic comma makes the parser stumble over the next key, a line down.
    const echo = '{\n  "a": ٣،\n  "ok": true\n}\n';
    expect(flagsOf(json, echo).map((f) => `${f.severity}:${f.code}`)).toEqual([
      'warning:arabic-digits',
      'warning:arabic-comma',
    ]);
    // A real mistake elsewhere is still reported, at its place in the real text.
    const both = '{\n  "a": ٣،\n  "ok": true\n  "b": 2\n}\n';
    const error = flagsOf(json, both).find((f) => f.severity === 'error');
    expect(error && both.slice(error.from, error.to)).toBe('"');
    expect(error?.from).toBe(both.indexOf('"b"'));
  });

  it('XML: a missing close tag and a typographic quote', () => {
    const missing = '<a><b>نص</a>';
    expect(flagsOf(xml, missing).map((f) => `${f.severity}:${f.code}`)).toEqual([
      'error:syntax-missing',
    ]);
    const quotes = '<a x=«y»>t</a>';
    expect(show(quotes, flagsOf(xml, quotes)).filter((s) => s.startsWith('warning'))).toEqual([
      'warning:typographic-quote:«',
      'warning:typographic-quote:»',
    ]);
    // Inside text, quotes are text.
    expect(flagsOf(xml, '<a t="«نعم»">«نص»</a>')).toEqual([]);
  });

  it('YAML: an unclosed flow list', () => {
    expect(flagsOf(yaml, 'a: [1, 2\nb: 3').map((f) => f.code)).toEqual(['syntax-missing']);
  });

  it('Markdown has no syntax errors', () => {
    expect(markdown.check).toBeUndefined();
  });
});

describe('fixes, applied only to their place', () => {
  it('JSON: the Arabic comma, digits and quotes become JSON again', () => {
    let source = '{"a": ١٢٫٥، "b": «نص»، "c": ١٬٢٥٠}';
    // Apply the fixes one at a time, as a user would, until none is left.
    for (let round = 0; round < 10; round++) {
      const next = flagsOf(json, source).find((f) => f.fix);
      if (!next) break;
      source = fixed(source, next);
    }
    expect(source).toBe('{"a": 12.5, "b": "نص", "c": 1250}');
    expect(flagsOf(json, source)).toEqual([]);
    expect(JSON.parse(source)).toEqual({ a: 12.5, b: 'نص', c: 1250 });
  });

  it('a fix changes only its own place', () => {
    const source = '[1، 2، "١، ٢"]';
    const first = flagsOf(json, source)[0];
    if (!first) throw new Error('no flag');
    expect(fixed(source, first)).toBe('[1, 2، "١، ٢"]');
  });

  it('YAML: a tab in the indentation becomes two spaces; an Arabic comma a comma', () => {
    const source = 'a:\n\tb: [1، 2]\n';
    const flags = flagsOf(yaml, source);
    const tab = flags.find((f) => f.code === 'tab-indentation');
    const comma = flags.find((f) => f.code === 'arabic-comma');
    if (!tab || !comma) throw new Error('missing flags');
    expect(fixed(source, tab)).toBe('a:\n  b: [1، 2]\n');
    expect(fixed(source, comma)).toBe('a:\n\tb: [1, 2]\n');
  });

  it('an Arabic question mark is flagged without a fix', () => {
    const flag = flagsOf(json, '[1؟]').find((f) => f.code === 'arabic-punctuation');
    expect(flag?.fix).toBeUndefined();
  });
});
