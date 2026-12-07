// Generates every file under fixtures/ and the manifest that describes them.
//
//   node scripts/fixtures/generate.mjs           write the fixtures
//   node scripts/fixtures/generate.mjs --check   fail if any file on disk differs
//
// Byte-exact files are built from explicit code points and explicit byte
// sequences, never typed by hand. Format fixtures take their Arabic text from
// the mixed-content catalogue by ID, so no Arabic is retyped here either.

import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mixCatalogue } from './mix-catalogue.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const fixturesDir = join(root, 'fixtures');

// ---------------------------------------------------------------------------
// Helpers

/** Text from code points. */
const cp = (...points) => String.fromCodePoint(...points);

const mixById = new Map(mixCatalogue.map((line) => [line.id, line.text]));

/** Catalogue line by number, e.g. mix(89) -> text of MIX-089. */
function mix(n) {
  const id = `MIX-${String(n).padStart(3, '0')}`;
  const text = mixById.get(id);
  if (text === undefined) throw new Error(`Unknown catalogue line ${id}`);
  return text;
}

const mixId = (n) => `MIX-${String(n).padStart(3, '0')}`;

function utf8(text) {
  return new Uint8Array(Buffer.from(text, 'utf8'));
}

/** UTF-16 code units written one by one, so lone surrogates are kept. */
function utf16(text, littleEndian) {
  const out = new Uint8Array(text.length * 2);
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    const hi = unit >> 8;
    const lo = unit & 0xff;
    out[i * 2] = littleEndian ? lo : hi;
    out[i * 2 + 1] = littleEndian ? hi : lo;
  }
  return out;
}

/** Windows-1256 from an explicit table of the characters this generator uses. */
const windows1256 = new Map([
  // Arabic letters
  [0x0621, 0xc1], [0x0622, 0xc2], [0x0623, 0xc3], [0x0624, 0xc4], [0x0625, 0xc5],
  [0x0626, 0xc6], [0x0627, 0xc7], [0x0628, 0xc8], [0x0629, 0xc9], [0x062a, 0xca],
  [0x062b, 0xcb], [0x062c, 0xcc], [0x062d, 0xcd], [0x062e, 0xce], [0x062f, 0xcf],
  [0x0630, 0xd0], [0x0631, 0xd1], [0x0632, 0xd2], [0x0633, 0xd3], [0x0634, 0xd4],
  [0x0635, 0xd5], [0x0636, 0xd6], [0x0637, 0xd8], [0x0638, 0xd9], [0x0639, 0xda],
  [0x063a, 0xdb], [0x0640, 0xdc], [0x0641, 0xdd], [0x0642, 0xde], [0x0643, 0xdf],
  [0x0644, 0xe1], [0x0645, 0xe3], [0x0646, 0xe4], [0x0647, 0xe5], [0x0648, 0xe6],
  [0x0649, 0xec], [0x064a, 0xed],
  // Diacritics
  [0x064b, 0xf0], [0x064c, 0xf1], [0x064d, 0xf2], [0x064e, 0xf3], [0x064f, 0xf5],
  [0x0650, 0xf6], [0x0651, 0xf8], [0x0652, 0xfa],
  // Punctuation and controls
  [0x060c, 0xa1], [0x061b, 0xba], [0x061f, 0xbf], [0x200c, 0x9d], [0x200d, 0x9e],
  [0x200e, 0xfd], [0x200f, 0xfe],
]);

function cp1256(text) {
  const out = [];
  for (const ch of text) {
    const point = ch.codePointAt(0);
    if (point < 0x80) out.push(point);
    else if (windows1256.has(point)) out.push(windows1256.get(point));
    else throw new Error(`U+${point.toString(16)} is not in the Windows-1256 table`);
  }
  return new Uint8Array(out);
}

const BOM_UTF8 = [0xef, 0xbb, 0xbf];
const BOM_UTF16LE = [0xff, 0xfe];
const BOM_UTF16BE = [0xfe, 0xff];

function concat(...parts) {
  const arrays = parts.map((p) => (p instanceof Uint8Array ? p : new Uint8Array(p)));
  const out = new Uint8Array(arrays.reduce((n, a) => n + a.length, 0));
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

/** Join lines with the given endings; endings[i] follows lines[i]. */
function joinLines(lines, endings) {
  if (endings.length !== lines.length) throw new Error('One ending per line, use "" for none');
  return lines.map((line, i) => line + endings[i]).join('');
}

const LF = '\n';
const CRLF = '\r\n';
const CR = '\r';

// ---------------------------------------------------------------------------
// Sample lines from explicit code points

// مرحبا بالعالم
const helloWorld = cp(
  0x0645, 0x0631, 0x062d, 0x0628, 0x0627, 0x20, 0x0628, 0x0627, 0x0644, 0x0639, 0x0627, 0x0644,
  0x0645,
);
// الإصدار 2.5
const version = cp(0x0627, 0x0644, 0x0625, 0x0635, 0x062f, 0x0627, 0x0631) + ' 2.5';
// هل النظام جاهز؟
const question = cp(
  0x0647, 0x0644, 0x20, 0x0627, 0x0644, 0x0646, 0x0638, 0x0627, 0x0645, 0x20, 0x062c, 0x0627,
  0x0647, 0x0632, 0x061f,
);
// عدد ١٢٣ (Arabic-Indic digits)
const arabicDigits = cp(0x0639, 0x062f, 0x062f, 0x20, 0x0661, 0x0662, 0x0663);
// مُحَمَّد
const muhammad = cp(0x0645, 0x064f, 0x062d, 0x064e, 0x0645, 0x0651, 0x064e, 0x062f);
// الرياض، جدة؛ الدمام
const cities = cp(
  0x0627, 0x0644, 0x0631, 0x064a, 0x0627, 0x0636, 0x060c, 0x20, 0x062c, 0x062f, 0x0629, 0x061b,
  0x20, 0x0627, 0x0644, 0x062f, 0x0645, 0x0627, 0x0645,
);

const sampleLines = [helloWorld, 'Rasf editor', version, question];

// ---------------------------------------------------------------------------
// Fixture list

/** @type {Array<{ path: string, category: string, description: string, bytes: Uint8Array, encoding?: string, bom?: boolean, lineEndings?: string, trailingNewline?: boolean, mixIds?: string[] }>} */
const fixtures = [];

function add(entry) {
  fixtures.push(entry);
}

// --- mixed: the catalogue itself -------------------------------------------

add({
  path: 'mixed/mix.txt',
  category: 'mixed',
  description: 'The 100 mixed-content lines, one per line as "MIX-nnn | text".',
  bytes: utf8(mixCatalogue.map((l) => `${l.id} | ${l.text}\n`).join('')),
  encoding: 'utf-8',
  bom: false,
  lineEndings: 'lf',
  trailingNewline: true,
  mixIds: mixCatalogue.map((l) => l.id),
});

add({
  path: 'mixed/mix.json',
  category: 'mixed',
  description: 'The 100 mixed-content lines as a JSON array of { id, text }.',
  bytes: utf8(JSON.stringify(mixCatalogue, null, 2) + '\n'),
  encoding: 'utf-8',
  bom: false,
  lineEndings: 'lf',
  trailingNewline: true,
  mixIds: mixCatalogue.map((l) => l.id),
});

// --- formats: catalogue lines in real content positions ---------------------

/** Collects the MIX numbers a format fixture uses, for the manifest. */
function tracker() {
  const used = new Set();
  const m = (n) => {
    used.add(mixId(n));
    return mix(n);
  };
  return { m, ids: () => [...used].sort() };
}

function formatFixture(path, description, build) {
  const t = tracker();
  const text = build(t.m);
  add({
    path,
    category: 'format',
    description,
    bytes: utf8(text),
    encoding: 'utf-8',
    bom: false,
    lineEndings: 'lf',
    trailingNewline: true,
    mixIds: t.ids(),
  });
}

const json = (s) => JSON.stringify(s);

/** JSON string with every non-ASCII character written as a \uXXXX escape. */
function jsonAsciiEscaped(s) {
  return json(s).replace(
    /[\u0080-￿]/g,
    (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

formatFixture(
  'json/content.json',
  'JSON: Arabic and mixed text in keys and string values, nested objects and arrays.',
  (m) => `{
  "title": ${json(m(1))},
  "subtitle": ${json(m(3))},
  "description": ${json(m(5))},
  "status": ${json(m(97))},
  "${m(8)}": ${json(m(2))},
  "release": {
    "version": "2.15.3",
    "note": ${json(m(89))},
    "price": ${json(m(92))},
    "date": ${json(m(44))},
    "users": [${json(m(28))}, ${json(m(29))}, ${json(m(30))}],
    "nested": {
      "brackets": ${json(m(22))},
      "mixed": ${json(m(94))},
      "list": [
        { "city": ${json(m(50))}, "count": 3 },
        { "city": ${json(m(51))}, "count": 0 }
      ]
    }
  },
  "messages": [
    ${json(m(13))},
    ${json(m(15))},
    ${json(m(26))},
    ${json(m(33))},
    ${json(m(35))},
    ${json(m(39))},
    ${json(m(43))},
    ${json(m(52))},
    ${json(m(60))},
    ${json(m(68))},
    ${json(m(71))},
    ${json(m(88))},
    ${json(m(98))},
    ${json(m(100))}
  ],
  "empty": "",
  "flag": true,
  "nothing": null,
  "number": 123.45
}
`,
);

formatFixture(
  'json/escapes.json',
  'JSON: escapes inside Arabic strings: quotes, backslashes, \\n, and \\u escapes for Arabic letters.',
  (m) => `{
  "quote": ${json(m(57))},
  "single": ${json(m(58))},
  "newline-text": ${json(m(81))},
  "windows-path": ${json(m(72))},
  "path-with-arabic": ${json(m(96))},
  "real-newline": ${json(m(1) + '\n' + m(2))},
  "tab": ${json(m(55) + '\t' + m(54))},
  "unicode-escaped": ${jsonAsciiEscaped(m(1))},
  "half-escaped": ${json(m(3)).slice(0, -1)}\\u0020\\u0645\\u0631\\u062d\\u0628\\u0627",
  "template": ${json(m(79))},
  "html": ${json(m(83))},
  "regex": ${json(m(82))},
  "code": ${json(m(85))}
}
`,
);

const xmlText = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const xmlAttr = (s) => xmlText(s).replace(/"/g, '&quot;');

formatFixture(
  'xml/content.xml',
  'XML: Arabic in text nodes, attribute values, comments, CDATA and mixed content.',
  (m) => `<?xml version="1.0" encoding="UTF-8"?>
<!-- ${m(1)} -->
<document lang="ar" title="${xmlAttr(m(3))}">
  <title>${xmlText(m(5))}</title>
  <item id="1" label="${xmlAttr(m(13))}">${xmlText(m(89))}</item>
  <item id="2" label="${xmlAttr(m(59))}">${xmlText(m(92))}</item>
  <item id="3">${xmlText(m(20))}</item>
  <item id="4">${xmlText(m(83))}</item>
  <item id="5">${xmlText(m(64))}</item>
  <item id="6">${xmlText(m(65))}</item>
  <!-- ${m(97)} -->
  <code><![CDATA[${m(85)} <${m(1)}> & ${m(83)}]]></code>
  <paragraph>${xmlText(m(12))} <b>${xmlText(m(7))}</b> ${xmlText(m(54))} <link href="https://example.com">${xmlText(m(84))}</link>.</paragraph>
  <list>
    <entry>${xmlText(m(50))}</entry>
    <entry>${xmlText(m(29))}</entry>
    <entry>${xmlText(m(44))}</entry>
    <entry>${xmlText(m(99))}</entry>
  </list>
  <empty/>
</document>
`,
);

formatFixture(
  'yaml/content.yaml',
  'YAML: plain, single-quoted, double-quoted, literal and folded scalars, comments, Arabic keys.',
  (m) => `# ${m(1)}
title: ${m(5)}
plain-mixed: ${m(3)}
plain-digits: ${m(29)}
single-quoted: '${m(57)}'
double-quoted: "${m(55)}"
double-escaped: "${m(1)}\\n${m(2)}"
${m(8)}: ${m(2)}
${m(50)}: ${m(28)}
release:
  version: "2.15.3"
  note: '${m(89)}'
  price: '${m(92)}'
  # ${m(97)}
  date: '${m(44)}'
items:
  - ${m(13)}
  - '${m(16)}'
  - '${m(90)}'
  - nested:
      - ${m(33)}
      - ${m(39)}
literal: |
  ${m(89)}
  ${m(93)}
  ${m(98)}
folded: >
  ${m(5)}
  ${m(7)}
  ${m(100)}
empty: ''
flag: true
`,
);

formatFixture(
  'markdown/content.md',
  'Markdown: headings, paragraphs, emphasis, nested lists, tables, links, inline and fenced code.',
  (m) => `# ${m(1)}

## ${m(3)}

${m(89)} ${m(5)}

${m(13)} **${m(7)}** *${m(54)}*

- ${m(50)}
- ${m(17)}
  - ${m(29)}
  - ${m(44)}
    - ${m(93)}
- ${m(70)}

1. ${m(26)}
2. ${m(92)}
3. ${m(97)}

| ${m(55)} | Status | ${m(28)} |
| --- | --- | --- |
| ${m(1)} | Ready | ${m(39)} |
| ${m(2)} | ${m(54)} | 95% |

${m(84)}

${m(85)}

> ${m(57)}

\`\`\`json
{ "title": ${json(m(1))} }
\`\`\`

${m(100)}
`,
);

// --- bytes: encodings, byte-order marks and line endings -------------------

function bytesFixture(path, description, bytes, profile) {
  add({ path: `bytes/${path}`, category: 'bytes', description, bytes, ...profile });
}

const fourLF = joinLines(sampleLines, [LF, LF, LF, LF]);

bytesFixture('utf8-lf.txt', 'UTF-8, no byte-order mark, LF.', utf8(fourLF), {
  encoding: 'utf-8',
  bom: false,
  lineEndings: 'lf',
  trailingNewline: true,
});

bytesFixture(
  'utf8-bom-lf.txt',
  'UTF-8 with byte-order mark, LF.',
  concat(BOM_UTF8, utf8(fourLF)),
  { encoding: 'utf-8', bom: true, lineEndings: 'lf', trailingNewline: true },
);

bytesFixture(
  'utf8-crlf.txt',
  'UTF-8, CRLF (Windows).',
  utf8(joinLines(sampleLines, [CRLF, CRLF, CRLF, CRLF])),
  { encoding: 'utf-8', bom: false, lineEndings: 'crlf', trailingNewline: true },
);

bytesFixture(
  'utf8-bom-crlf.txt',
  'UTF-8 with byte-order mark, CRLF.',
  concat(BOM_UTF8, utf8(joinLines(sampleLines, [CRLF, CRLF, CRLF, CRLF]))),
  { encoding: 'utf-8', bom: true, lineEndings: 'crlf', trailingNewline: true },
);

bytesFixture(
  'utf8-cr.txt',
  'UTF-8, lone CR line endings (classic Mac).',
  utf8(joinLines(sampleLines, [CR, CR, CR, CR])),
  { encoding: 'utf-8', bom: false, lineEndings: 'cr', trailingNewline: true },
);

bytesFixture(
  'utf8-mixed-endings.txt',
  'UTF-8, mixed line endings: LF, CRLF, CR, CRLF, LF, none.',
  utf8(joinLines([...sampleLines, muhammad, cities], [LF, CRLF, CR, CRLF, LF, ''])),
  { encoding: 'utf-8', bom: false, lineEndings: 'mixed', trailingNewline: false },
);

bytesFixture(
  'utf8-blank-lines-mixed.txt',
  'UTF-8, empty lines with tricky ending sequences: CRLF CRLF, CR CR, LF then CR, CR then LF across lines.',
  utf8(
    joinLines(
      [helloWorld, '', version, '', '', question, '', arabicDigits],
      [CRLF, CRLF, CR, CR, LF, CR, LF, LF],
    ),
  ),
  { encoding: 'utf-8', bom: false, lineEndings: 'mixed', trailingNewline: true },
);

bytesFixture(
  'utf8-no-trailing-newline.txt',
  'UTF-8, LF, last line has no line ending.',
  utf8(joinLines(sampleLines, [LF, LF, LF, ''])),
  { encoding: 'utf-8', bom: false, lineEndings: 'lf', trailingNewline: false },
);

bytesFixture(
  'utf8-crlf-no-trailing-newline.txt',
  'UTF-8, CRLF, last line has no line ending.',
  utf8(joinLines(sampleLines, [CRLF, CRLF, CRLF, ''])),
  { encoding: 'utf-8', bom: false, lineEndings: 'crlf', trailingNewline: false },
);

bytesFixture(
  'utf16le-bom-crlf.txt',
  'UTF-16 little-endian with byte-order mark, CRLF.',
  concat(BOM_UTF16LE, utf16(joinLines(sampleLines, [CRLF, CRLF, CRLF, CRLF]), true)),
  { encoding: 'utf-16le', bom: true, lineEndings: 'crlf', trailingNewline: true },
);

bytesFixture(
  'utf16be-bom-lf.txt',
  'UTF-16 big-endian with byte-order mark, LF.',
  concat(BOM_UTF16BE, utf16(fourLF, false)),
  { encoding: 'utf-16be', bom: true, lineEndings: 'lf', trailingNewline: true },
);

// ✅ U+2705, 👍🏽 U+1F44D U+1F3FD (surrogate pairs in UTF-16)
const emojiLine = helloWorld + ' ' + cp(0x2705) + ' ' + cp(0x1f44d, 0x1f3fd);
bytesFixture(
  'utf16le-bom-supplementary.txt',
  'UTF-16 little-endian with byte-order mark: emoji outside the Basic Multilingual Plane (surrogate pairs).',
  concat(BOM_UTF16LE, utf16(joinLines([emojiLine, version], [LF, LF]), true)),
  { encoding: 'utf-16le', bom: true, lineEndings: 'lf', trailingNewline: true },
);

bytesFixture(
  'utf16le-bom-lone-surrogate.txt',
  'UTF-16 little-endian with byte-order mark: an unpaired surrogate (U+D800) that must survive unchanged.',
  concat(BOM_UTF16LE, utf16(helloWorld + '\ud800' + version + LF, true)),
  { encoding: 'utf-16le', bom: true, lineEndings: 'lf', trailingNewline: true },
);

bytesFixture(
  'windows-1256-crlf.txt',
  'Windows-1256 (legacy Arabic), CRLF, with diacritics, Arabic punctuation, LRM and RLM.',
  cp1256(
    joinLines(
      [helloWorld, version, question, muhammad, cities, cp(0x200f) + 'Rasf' + cp(0x200e)],
      [CRLF, CRLF, CRLF, CRLF, CRLF, CRLF],
    ),
  ),
  { encoding: 'windows-1256', bom: false, lineEndings: 'crlf', trailingNewline: true },
);

bytesFixture(
  'invalid-utf8.txt',
  'Mostly UTF-8 Arabic with one stray 0xFF byte: not valid UTF-8, so it is read as Windows-1256 and must still round-trip exactly.',
  concat(utf8(helloWorld), [0xff], utf8(LF)),
  { encoding: 'windows-1256', bom: false, lineEndings: 'lf', trailingNewline: true },
);

// Existing invisible direction characters, each named on its own line.
const controls = [
  ['LRM', 0x200e],
  ['RLM', 0x200f],
  ['ALM', 0x061c],
  ['LRE', 0x202a],
  ['RLE', 0x202b],
  ['PDF', 0x202c],
  ['LRO', 0x202d],
  ['RLO', 0x202e],
  ['LRI', 0x2066],
  ['RLI', 0x2067],
  ['FSI', 0x2068],
  ['PDI', 0x2069],
  ['ZWJ', 0x200d],
  ['ZWNJ', 0x200c],
  ['ZWNBSP', 0xfeff],
];
bytesFixture(
  'utf8-direction-controls.txt',
  'UTF-8 with existing invisible direction and joining characters (LRM, RLM, ALM, embeddings, overrides, isolates, ZWJ, ZWNJ, U+FEFF mid-file). They must be kept, never removed or added.',
  utf8(
    controls.map(([name, point]) => `${name}: ${helloWorld}${cp(point)}${version}\n`).join('') +
      `isolated: ${cp(0x2067)}${helloWorld}${cp(0x2069)} Rasf\n` +
      `override: ${cp(0x202e)}abc${cp(0x202c)}\n`,
  ),
  { encoding: 'utf-8', bom: false, lineEndings: 'lf', trailingNewline: true },
);

bytesFixture(
  'utf8-whitespace.txt',
  'UTF-8: leading and trailing spaces, tabs and no-break spaces that must be kept.',
  utf8(
    joinLines(
      [`  ${helloWorld}  `, `\t${version}\t`, `${cp(0xa0)}${question}${cp(0xa0)}`, '   '],
      [LF, LF, LF, LF],
    ),
  ),
  { encoding: 'utf-8', bom: false, lineEndings: 'lf', trailingNewline: true },
);

bytesFixture('empty.txt', 'Empty file (0 bytes).', new Uint8Array(0), {
  encoding: 'utf-8',
  bom: false,
  lineEndings: 'none',
  trailingNewline: false,
});

bytesFixture('utf8-bom-only.txt', 'Only a UTF-8 byte-order mark.', new Uint8Array(BOM_UTF8), {
  encoding: 'utf-8',
  bom: true,
  lineEndings: 'none',
  trailingNewline: false,
});

bytesFixture('newline-only.txt', 'A single LF.', utf8(LF), {
  encoding: 'utf-8',
  bom: false,
  lineEndings: 'lf',
  trailingNewline: true,
});

bytesFixture('crlf-only.txt', 'A single CRLF.', utf8(CRLF), {
  encoding: 'utf-8',
  bom: false,
  lineEndings: 'crlf',
  trailingNewline: true,
});

// --- extra: Arabic script cases ---------------------------------------------

function extraFixture(path, description, text, mixIds) {
  add({
    path: `extra/${path}`,
    category: 'extra',
    description,
    bytes: utf8(text),
    encoding: 'utf-8',
    bom: false,
    lineEndings: text.includes('\n') ? 'lf' : 'none',
    trailingNewline: text.endsWith('\n'),
    ...(mixIds ? { mixIds } : {}),
  });
}

const lines = (...ls) => ls.map((l) => l + '\n').join('');

// الْعَرَبِيَّة
const alArabiyya = cp(
  0x0627, 0x0644, 0x0652, 0x0639, 0x064e, 0x0631, 0x064e, 0x0628, 0x0650, 0x064a, 0x0651, 0x064e,
  0x0629,
);
extraFixture(
  'diacritics.txt',
  'Diacritics (harakat): fully vowelled words, every mark U+064B-U+0652 on one letter, shadda with vowels, superscript alef.',
  lines(
    muhammad,
    alArabiyya,
    [0x064b, 0x064c, 0x064d, 0x064e, 0x064f, 0x0650, 0x0651, 0x0652]
      .map((mark) => cp(0x0628, mark))
      .join(' '),
    cp(0x0628, 0x0651, 0x064e) + ' ' + cp(0x0628, 0x064e, 0x0651),
    // هٰذا with superscript alef U+0670
    cp(0x0647, 0x0670, 0x0630, 0x0627),
    muhammad + ' Python ' + alArabiyya,
  ),
);

extraFixture(
  'letters.txt',
  'Hamza forms (أ إ آ ؤ ئ ء) and easily confused letters (ي ى ة ه), alone and inside words.',
  lines(
    [0x0623, 0x0625, 0x0622, 0x0624, 0x0626, 0x0621].map((p) => cp(p)).join(' '),
    [0x064a, 0x0649, 0x0629, 0x0647].map((p) => cp(p)).join(' '),
    // مسؤول، سائل، مستشفى، مدرسة
    cp(0x0645, 0x0633, 0x0624, 0x0648, 0x0644) +
      ' ' +
      cp(0x0633, 0x0627, 0x0626, 0x0644) +
      ' ' +
      cp(0x0645, 0x0633, 0x062a, 0x0634, 0x0641, 0x0649) +
      ' ' +
      cp(0x0645, 0x062f, 0x0631, 0x0633, 0x0629),
  ),
);

extraFixture(
  'lam-alef.txt',
  'Lam-Alef ligatures (لا لأ لإ لآ), with diacritics, split by tatweel, and split by a colour-boundary-like ZWNJ.',
  lines(
    [0x0627, 0x0623, 0x0625, 0x0622].map((alef) => cp(0x0644, alef)).join(' '),
    cp(0x0644, 0x064e, 0x0627) + ' ' + cp(0x0644, 0x0651, 0x064e, 0x0627),
    cp(0x0644, 0x0640, 0x0627) + ' ' + cp(0x0644, 0x0640, 0x0640, 0x0640, 0x0623),
    cp(0x0644, 0x200c, 0x0627),
    // السلام عليكم
    cp(0x0627, 0x0644, 0x0633, 0x0644, 0x0627, 0x0645) +
      ' ' +
      cp(0x0639, 0x0644, 0x064a, 0x0643, 0x0645),
  ),
);

extraFixture(
  'tatweel.txt',
  'Tatweel (kashida, U+0640) used for stretching words.',
  lines(
    // العــــربية
    cp(0x0627, 0x0644, 0x0639, 0x0640, 0x0640, 0x0640, 0x0640, 0x0631, 0x0628, 0x064a, 0x0629),
    cp(0x0628, 0x0640, 0x0640, 0x0633, 0x0640, 0x0645),
    cp(0x0640, 0x0640, 0x0640),
  ),
);

extraFixture(
  'zwj-zwnj.txt',
  'Zero-width joiner and non-joiner inside Arabic and Persian words.',
  lines(
    // می‌خواهم (Persian, ZWNJ)
    cp(0x0645, 0x06cc, 0x200c, 0x062e, 0x0648, 0x0627, 0x0647, 0x0645),
    // ب‍ (ZWJ forces joining form at the end)
    cp(0x0628, 0x200d) + ' ' + cp(0x200d, 0x0628, 0x200d) + ' ' + cp(0x200d, 0x0628),
    cp(0x0628, 0x200c, 0x0628, 0x200c, 0x0628),
  ),
);

extraFixture(
  'emoji.txt',
  'Emoji next to Arabic: single, skin tone, ZWJ family, flag, keycap.',
  lines(
    mix(88),
    helloWorld + ' ' + cp(0x1f44d, 0x1f3fd),
    cp(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467) + ' ' + helloWorld,
    cp(0x1f1f8, 0x1f1e6) + ' ' + version,
    cp(0x31, 0xfe0f, 0x20e3) + ' ' + question,
    mix(99),
  ),
  [mixId(88), mixId(99)],
);

extraFixture(
  'presentation-forms.txt',
  'Legacy Arabic presentation forms (U+FB50-U+FEFF range) that must not be normalized to base letters.',
  lines(
    cp(0xfefb) + ' ' + cp(0xfef5) + ' ' + cp(0xfef7),
    cp(0xfe8d, 0xfedf, 0xfecc, 0xfeae, 0xfe91, 0xfef4, 0xfe94),
    cp(0xfdf2),
  ),
);

extraFixture(
  'decomposed.txt',
  'Composed and decomposed forms of the same letters: U+0622 vs U+0627 U+0653, U+0623 vs U+0627 U+0654, U+0625 vs U+0627 U+0655. Neither may be normalized.',
  lines(
    cp(0x0622) + ' ' + cp(0x0627, 0x0653),
    cp(0x0623) + ' ' + cp(0x0627, 0x0654),
    cp(0x0625) + ' ' + cp(0x0627, 0x0655),
  ),
);

extraFixture(
  'other-scripts.txt',
  'Persian and Urdu letters and digits, Hebrew, and extended Arabic-Indic digits.',
  lines(
    [0x067e, 0x0686, 0x0698, 0x06af, 0x06a9, 0x06cc].map((p) => cp(p)).join(' '),
    cp(0x06f1, 0x06f2, 0x06f3, 0x06f4, 0x06f5, 0x06f6, 0x06f7, 0x06f8, 0x06f9, 0x06f0),
    cp(0x06d2, 0x06c1, 0x06ba),
    cp(0x05e9, 0x05dc, 0x05d5, 0x05dd) + ' ' + helloWorld,
  ),
);

extraFixture(
  'punctuation.txt',
  'Repeated Arabic and Latin punctuation.',
  lines(
    question + cp(0x061f, 0x061f),
    helloWorld + '!!!',
    helloWorld + '...',
    cities + cp(0x060c, 0x060c),
    cp(0xab) + helloWorld + cp(0xbb) + ' ' + cp(0x2014) + ' ' + version,
  ),
);

// One very long line: catalogue lines joined by spaces, then a long unbroken run.
const longParts = [];
while (longParts.join(' ').length < 60000) longParts.push(...mixCatalogue.map((l) => l.text));
const unbroken = cp(0x0627, 0x0644, 0x0639, 0x0631, 0x0628, 0x064a, 0x0629).repeat(2000);
extraFixture(
  'long-line.txt',
  'One very long line (about 75,000 characters): catalogue lines joined by spaces, then a long string without spaces.',
  longParts.join(' ') + ' ' + unbroken + '\n',
  mixCatalogue.map((l) => l.id),
);

extraFixture(
  'multiline.txt',
  'Catalogue lines over several lines with empty lines between paragraphs.',
  lines(mix(89), mix(90), '', mix(91), mix(92), '', '', mix(93)),
  [mixId(89), mixId(90), mixId(91), mixId(92), mixId(93)],
);

// Incomplete syntax: the state a file is in while someone is typing.
add({
  path: 'extra/incomplete.json',
  category: 'extra',
  description: 'Incomplete JSON: unterminated Arabic string and missing closing braces.',
  bytes: utf8(`{\n  "title": ${json(mix(1))},\n  "note": "${mix(25)}\n  "list": [${json(mix(28))},\n`),
  encoding: 'utf-8',
  bom: false,
  lineEndings: 'lf',
  trailingNewline: true,
  mixIds: [mixId(1), mixId(25), mixId(28)],
});

add({
  path: 'extra/incomplete.xml',
  category: 'extra',
  description: 'Incomplete XML: unclosed element, unterminated attribute and comment.',
  bytes: utf8(
    `<document>\n  <title>${xmlText(mix(1))}\n  <item label="${xmlText(mix(5))}>${xmlText(mix(25))}\n  <!-- ${mix(13)}\n`,
  ),
  encoding: 'utf-8',
  bom: false,
  lineEndings: 'lf',
  trailingNewline: true,
  mixIds: [mixId(1), mixId(5), mixId(13), mixId(25)],
});

add({
  path: 'extra/incomplete.yaml',
  category: 'extra',
  description: 'Incomplete YAML: unterminated quotes and a key with no value.',
  bytes: utf8(`title: "${mix(1)}\nnote: '${mix(25)}\n${mix(8)}:\n  - ${mix(28)}\n`),
  encoding: 'utf-8',
  bom: false,
  lineEndings: 'lf',
  trailingNewline: true,
  mixIds: [mixId(1), mixId(8), mixId(25), mixId(28)],
});

add({
  path: 'extra/incomplete.md',
  category: 'extra',
  description: 'Incomplete Markdown: unclosed fenced code, emphasis, link and table row.',
  bytes: utf8(
    `# ${mix(1)}\n\n**${mix(25)}\n\n[${mix(5)}](https://example.com\n\n| ${mix(55)} | ${mix(28)}\n\n\`\`\`js\n${mix(85)}\n`,
  ),
  encoding: 'utf-8',
  bom: false,
  lineEndings: 'lf',
  trailingNewline: true,
  mixIds: [mixId(1), mixId(5), mixId(25), mixId(28), mixId(55), mixId(85)],
});

// ---------------------------------------------------------------------------
// Manifest, write and check

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

const manifest = {
  description:
    'Every fixture under fixtures/, generated by scripts/fixtures/generate.mjs. Do not edit fixtures by hand: change the script and run "npm run fixtures".',
  fixtures: fixtures.map(({ bytes, ...entry }) => ({
    ...entry,
    size: bytes.length,
    sha256: sha256(bytes),
  })),
};

const files = new Map(fixtures.map((f) => [f.path, f.bytes]));
files.set('manifest.json', utf8(JSON.stringify(manifest, null, 2) + '\n'));

if (files.size !== fixtures.length + 1) throw new Error('Duplicate fixture path');

/** Files under fixtures/ that the generator does not own. */
const handWritten = new Set(['README.md']);

function listDisk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listDisk(full));
    else out.push(relative(fixturesDir, full).split(sep).join('/'));
  }
  return out;
}

if (process.argv.includes('--check')) {
  const problems = [];
  for (const [path, bytes] of files) {
    let disk;
    try {
      disk = readFileSync(join(fixturesDir, path));
    } catch {
      problems.push(`missing: ${path}`);
      continue;
    }
    if (!Buffer.from(bytes).equals(disk)) problems.push(`differs: ${path}`);
  }
  for (const path of listDisk(fixturesDir)) {
    if (!files.has(path) && !handWritten.has(path)) problems.push(`not generated: ${path}`);
  }
  if (problems.length > 0) {
    console.error(`Fixtures are out of date. Run "npm run fixtures".\n${problems.join('\n')}`);
    process.exit(1);
  }
  console.log(`Fixtures up to date (${files.size} files).`);
} else {
  for (const [path, bytes] of files) {
    const full = join(fixturesDir, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, bytes);
  }
  console.log(`Wrote ${files.size} files to fixtures/.`);
}
