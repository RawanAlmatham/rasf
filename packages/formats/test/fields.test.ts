// The values a person edits (decision D-069), without a browser:
// which parts of a JSON, YAML and XML file are fields, and which are not.

import { describe, expect, it } from 'vitest';
import {
  findFields,
  findRegions,
  json,
  markdown,
  text as plainText,
  xml,
  yaml,
  type Field,
  type FormatModule,
} from '../src/index.ts';

const fieldsOf = (format: FormatModule, source: string, from?: number, to?: number): Field[] =>
  findFields(format, format.parser?.parse(source), source, from, to);
/** The text of every field, in order. */
const texts = (format: FormatModule, source: string): string[] =>
  fieldsOf(format, source).map((field) => source.slice(field.from, field.to));
const lines = (...parts: string[]): string => parts.join('\n');

describe('JSON', () => {
  const source = lines(
    '{',
    '  "name": "أحمد بن محمد",',
    '  "empty": "",',
    '  "id": 1024,',
    '  "on": true,',
    '  "none": null,',
    '  "address": { "city": "الرياض" },',
    '  "skills": ["تحليل", "Python", "", -1.5e3, false]',
    '}',
  );

  it('every value is a field: text, numbers, true, false and null; a key is not', () => {
    expect(texts(json, source)).toEqual([
      'أحمد بن محمد',
      '',
      '1024',
      'true',
      'null',
      'الرياض',
      'تحليل',
      'Python',
      '',
      '-1.5e3',
      'false',
    ]);
  });

  it('a field is the text between the quotes; its outer range holds the quotes', () => {
    const [first] = fieldsOf(json, source);
    if (!first) throw new Error('no field');
    expect(source.slice(first.outer.from, first.outer.to)).toBe('"أحمد بن محمد"');
    expect(first.outer.from).toBe(first.from - 1);
    expect(first.outer.to).toBe(first.to + 1);
    // A number has no quotes: the field is all of it.
    const number = fieldsOf(json, source).find((f) => source.slice(f.from, f.to) === '1024');
    expect(number?.outer).toEqual({ from: number?.from, to: number?.to });
  });

  it('an empty value is a field with nothing in it, between its two quotes', () => {
    const empty = fieldsOf(json, source)[1];
    if (!empty) throw new Error('no field');
    expect(empty.from).toBe(empty.to);
    expect(source.slice(empty.from - 1, empty.to + 1)).toBe('""');
  });

  it('a key with nothing after its colon has an empty field where its value will be', () => {
    const emptied = '{"id": ,"b": 1}';
    const fields = fieldsOf(json, emptied);
    expect(fields.map((f) => [f.from, f.to])).toEqual([
      [7, 7],
      [13, 14],
    ]);
    expect(fields[0]?.lead).toBeUndefined();
    // On a line of its own, before the line ends.
    const broken = lines('{', '  "id": ', '}');
    expect(fieldsOf(json, broken).map((f) => [f.from, f.to])).toEqual([[10, 10]]);
  });

  it('inside a text value, a quote, a backslash and a line break are written as escapes', () => {
    const [first] = fieldsOf(json, source);
    expect(first?.write).toEqual({ '"': '\\"', '\\': '\\\\', '\n': '\\n', '\r': '', '\t': '\\t' });
  });

  it('a string that is not closed yet is not a field', () => {
    expect(texts(json, '{"a": "نص')).toEqual([]);
    // What follows it in a broken file is read as the parser can; the open text is never a field.
    const after = texts(json, lines('{', '  "a": "نص', '  "b": "تم"', '}'));
    expect(after.some((text) => text.includes('نص'))).toBe(false);
  });

  it('only the fields that touch the asked range are returned', () => {
    const at = source.indexOf('الرياض');
    expect(fieldsOf(json, source, at, at + 1).map((f) => source.slice(f.from, f.to))).toEqual([
      'الرياض',
    ]);
  });

  it('a value of only spaces is still a field: it is in quotes', () => {
    expect(texts(json, '{"a": "  "}')).toEqual(['  ']);
  });
});

describe('YAML', () => {
  const source = lines(
    'name: أحمد',
    'age: 30',
    'on: true',
    'none: ~',
    'quoted: "نص"',
    "single: 'x'",
    'empty: ""',
    'list:',
    '  - واحد',
    '  - 2',
    'flow: [a, "b", 3]',
    'block: |',
    '  سطر',
    '  ثان',
    'bare:',
  );

  it('every value is a field, a number and a truth value too; a key is not', () => {
    expect(texts(yaml, source)).toEqual([
      'أحمد',
      '30',
      'true',
      '~',
      'نص',
      'x',
      '',
      'واحد',
      '2',
      'a',
      'b',
      '3',
      '  سطر\n  ثان',
      '',
    ]);
  });

  it('a key with nothing after its colon has an empty field, written after a space', () => {
    const bare = fieldsOf(yaml, source).at(-1);
    expect(bare).toMatchObject({ from: source.length, to: source.length, lead: ' ' });
    // With a space already there, the field is after it and needs none.
    const spaced = lines('a: ', 'b: x');
    expect(fieldsOf(yaml, spaced)[0]).toMatchObject({ from: 3, to: 3 });
    expect(fieldsOf(yaml, spaced)[0]?.lead).toBeUndefined();
    // A key whose value is on the lines under it has no such field.
    expect(texts(yaml, lines('list:', '  - x'))).toEqual(['x']);
    // Nor a key with a comment after it: text typed there would join the comment.
    expect(texts(yaml, lines('a: # note', 'b: x'))).toEqual(['x']);
  });

  it('white space after a value without quotes, up to the end of its line, is inside it', () => {
    const spaced = lines('name: أحمد  ', 'next: x');
    const [first] = fieldsOf(yaml, spaced);
    if (!first) throw new Error('no field');
    expect(spaced.slice(first.from, first.to)).toBe('أحمد  ');
    // The regions end at the same place, so a box never cuts its text.
    const region = findRegions(yaml, yaml.parser?.parse(spaced), spaced).find(
      (r) => r.kind === 'content' && r.from === first.from,
    );
    expect(region?.to).toBe(first.to);
  });

  it('each kind of quote has its own way of writing a quote', () => {
    const fields = fieldsOf(yaml, source);
    const by = (text: string): Field | undefined =>
      fields.find((f) => source.slice(f.from, f.to) === text);
    expect(by('نص')?.write?.['"']).toBe('\\"');
    expect(by('x')?.write?.["'"]).toBe("''");
    // A line break typed in a value on one line would start a new entry.
    expect(by('أحمد')?.write?.['\n']).toBe(' ');
    expect(by('  سطر\n  ثان')?.write).toBeUndefined();
  });
});

describe('XML', () => {
  const source = lines(
    '<resources>',
    '  <string name="app_name">رصف</string>',
    '  <string name="terms">أنت توافق على <b class="x">الشروط</b> و<i>الخصوصية</i>.</string>',
    '  <img src="logo.png" alt="شعار"/>',
    '  <empty name=""></empty>',
    '  <!-- تعليق -->',
    '  <c><![CDATA[خام]]></c>',
    '</resources>',
  );

  it('attribute values and every piece of text are fields; blank layout and comments are not', () => {
    expect(texts(xml, source)).toEqual([
      'app_name',
      'رصف',
      'terms',
      'أنت توافق على ',
      'x',
      'الشروط',
      ' و',
      'الخصوصية',
      '.',
      'logo.png',
      'شعار',
      '',
      '',
      'خام',
    ]);
  });

  it('in a sentence with tags, each piece of text and each attribute is a field of its own', () => {
    const sentence =
      '<s>مرحباً <g id="name" example="سارة">%1$s</g>، لديك <g id="count">%2$d</g> رسالة</s>';
    expect(texts(xml, sentence)).toEqual([
      'مرحباً ',
      'name',
      'سارة',
      '%1$s',
      '، لديك ',
      'count',
      '%2$d',
      ' رسالة',
    ]);
    // No field holds a tag, and no two fields overlap.
    const fields = fieldsOf(xml, sentence);
    for (const [i, field] of fields.entries()) {
      expect(sentence.slice(field.from, field.to)).not.toMatch(/[<>]/);
      const next = fields[i + 1];
      if (next) expect(field.to).toBeLessThanOrEqual(next.from);
    }
  });

  it('text and the entities inside it are one field', () => {
    expect(texts(xml, '<a>البحث &amp; الاستبدال</a>')).toEqual(['البحث &amp; الاستبدال']);
    expect(texts(xml, '<a>&lt;x&gt; نص</a>')).toEqual(['&lt;x&gt; نص']);
  });

  it('an element with nothing between its tags is an empty field there', () => {
    const fields = fieldsOf(xml, source);
    const place = source.indexOf('></empty>') + 1;
    const empty = fields.find((f) => f.from === place);
    expect(empty).toEqual({ from: place, to: place, outer: { from: place, to: place } });
    // Inside a sentence too.
    expect(texts(xml, '<p>نص <b></b> هنا</p>')).toEqual(['نص ', '', ' هنا']);
  });

  it('in the value of an attribute its own quote and "<" are written as entities', () => {
    const quoted = `<a title="x" lang='y'>z</a>`;
    const [double, single, body] = fieldsOf(xml, quoted);
    expect(double?.write).toMatchObject({ '"': '&quot;', '<': '&lt;' });
    expect(single?.write).toMatchObject({ "'": '&apos;', '<': '&lt;' });
    expect(double?.write?.["'"]).toBeUndefined();
    // In text only "<" is: it would start a tag.
    expect(body?.write).toEqual({ '<': '&lt;' });
  });

  it('text over several lines is one field', () => {
    const para = lines('<p>', '  سطر أول', '  سطر ثان', '</p>');
    expect(texts(xml, para)).toEqual(['\n  سطر أول\n  سطر ثان\n']);
  });

  it('a piece of text is found from any place inside it', () => {
    const sentence = '<a>أول &amp; ثان</a>';
    const at = sentence.indexOf('ثان') + 1;
    expect(fieldsOf(xml, sentence, at, at).map((f) => sentence.slice(f.from, f.to))).toEqual([
      'أول &amp; ثان',
    ]);
  });
});

describe('formats with no Fields view', () => {
  it('Markdown and plain text have no fields', () => {
    expect(fieldsOf(markdown, '# عنوان\n\nنص')).toEqual([]);
    expect(findFields(plainText, undefined, 'نص')).toEqual([]);
  });

  it('YAML front matter inside Markdown is not looked at', () => {
    expect(fieldsOf(markdown, lines('---', 'title: عنوان', '---', '', 'نص'))).toEqual([]);
  });
});
