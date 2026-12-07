// The reference cases for caret movement. docs/caret.md explains each one;
// the ids match. Offsets are positions in `text` (0 = before the
// first character).
//
// `forward` is the list of caret positions when the arrow key that moves
// forward along the line is held from the line's start to its end:
// ArrowRight on a left-to-right line, ArrowLeft on a right-to-left line.
// `backward` is the way back with the other arrow key.

export interface CaretCase {
  readonly id: string;
  readonly what: string;
  /** The file name decides the format. */
  readonly file: string;
  readonly text: string;
  readonly forward: readonly number[];
  readonly backward: readonly number[];
  /** Caret positions when moving forward word by word from the start. */
  readonly words?: readonly number[];
}

export const caretCases: readonly CaretCase[] = [
  {
    id: 'CB-01',
    what: 'plain text: an Arabic word inside an English line',
    file: 'a.txt',
    text: 'abc عرب def',
    forward: [0, 1, 2, 3, 4, 6, 5, 7, 8, 9, 10, 11],
    backward: [11, 10, 9, 8, 7, 5, 6, 7, 3, 2, 1, 0],
    words: [3, 7, 11],
  },
  {
    id: 'CB-02',
    what: 'plain text: an English word at the end of an Arabic line',
    file: 'a.txt',
    text: 'مرحبا abc',
    forward: [0, 1, 2, 3, 4, 5, 6, 8, 7, 9],
    backward: [9, 7, 8, 9, 5, 4, 3, 2, 1, 0],
  },
  {
    id: 'CB-03',
    what: 'JSON: an Arabic string',
    file: 'a.json',
    text: '["عرب"]',
    forward: [0, 1, 5, 4, 3, 2, 6, 7],
    backward: [7, 6, 2, 3, 4, 5, 1, 0],
    words: [5, 2, 7],
  },
  {
    id: 'CB-04',
    what: 'JSON: an Arabic string with an English word in the middle',
    file: 'a.json',
    text: '["عرب abc عرب"]',
    forward: [0, 1, 13, 12, 11, 10, 9, 7, 8, 6, 5, 4, 3, 2, 14, 15],
    backward: [15, 14, 2, 3, 4, 5, 6, 8, 7, 6, 10, 11, 12, 13, 1, 0],
  },
  {
    id: 'CB-05',
    what: 'JSON: an English string with an Arabic word in the middle',
    file: 'a.json',
    text: '["abc عرب abc"]',
    forward: [0, 1, 2, 3, 4, 5, 6, 8, 7, 9, 10, 11, 12, 13, 14, 15],
    backward: [15, 14, 13, 12, 11, 10, 9, 7, 8, 9, 5, 4, 3, 2, 1, 0],
    words: [2, 5, 9, 13, 15],
  },
  {
    id: 'CB-06',
    what: 'JSON: an Arabic key and an Arabic value',
    file: 'a.json',
    text: '{"مفتاح": "قيمة"}',
    forward: [0, 1, 7, 6, 5, 4, 3, 2, 8, 9, 10, 15, 14, 13, 12, 11, 16, 17],
    backward: [17, 16, 11, 12, 13, 14, 15, 10, 9, 8, 2, 3, 4, 5, 6, 7, 1, 0],
  },
  {
    id: 'CB-07',
    what: 'JSON: three strings side by side, the middle one Arabic',
    file: 'a.json',
    text: '["abc", "عرب", "def"]',
    forward: [0, 1, 2, 3, 4, 5, 6, 7, 8, 12, 11, 10, 9, 13, 14, 15, 16, 17, 18, 19, 20, 21],
    backward: [21, 20, 19, 18, 17, 16, 15, 14, 13, 9, 10, 11, 12, 8, 7, 6, 5, 4, 3, 2, 1, 0],
  },
  {
    id: 'CB-08',
    what: 'JSON: escape sequences inside an Arabic string',
    file: 'a.json',
    text: '["قال \\"نعم\\""]',
    forward: [0, 1, 11, 12, 13, 10, 9, 8, 7, 6, 5, 4, 3, 2, 14, 15],
    backward: [15, 14, 2, 3, 4, 5, 6, 7, 6, 9, 10, 13, 12, 11, 1, 0],
  },
  {
    id: 'CB-09',
    what: 'JSON: Western and Arabic-Indic digits inside an Arabic string',
    file: 'a.json',
    text: '["عدد 123 و ١٢٣"]',
    forward: [0, 1, 12, 13, 14, 15, 11, 10, 9, 7, 8, 6, 5, 4, 3, 2, 16, 17],
    backward: [17, 16, 2, 3, 4, 5, 6, 8, 7, 6, 10, 11, 15, 14, 13, 12, 1, 0],
  },
  {
    id: 'CB-10',
    what: 'JSON: letters with diacritics move as one unit',
    file: 'a.json',
    text: '["مُحَمَّد"]',
    forward: [0, 1, 10, 9, 6, 4, 2, 11, 12],
    backward: [12, 11, 2, 4, 6, 9, 10, 1, 0],
  },
  {
    id: 'CB-11',
    what: 'XML: an Arabic attribute, and Arabic text with an entity',
    file: 'a.xml',
    text: '<a t="عرب">نص &amp; نص</a>',
    forward: [
      0, 1, 2, 3, 4, 5, 9, 8, 7, 6, 10, 22, 21, 20, 19, 15, 16, 17, 18, 14, 13, 12, 11, 23, 24, 25,
      26,
    ],
    backward: [
      26, 25, 24, 23, 11, 12, 13, 14, 18, 17, 16, 15, 14, 20, 21, 22, 10, 6, 7, 8, 9, 5, 4, 3, 2, 1,
      0,
    ],
  },
  {
    id: 'CB-12',
    what: 'YAML: an Arabic key, an Arabic value and an Arabic comment',
    file: 'a.yaml',
    text: 'مفتاح: قيمة # تعليق',
    forward: [5, 4, 3, 2, 1, 0, 6, 11, 10, 9, 8, 7, 12, 13, 19, 18, 17, 16, 15, 14],
    backward: [14, 15, 16, 17, 18, 19, 13, 12, 7, 8, 9, 10, 11, 6, 0, 1, 2, 3, 4, 5],
  },
  {
    id: 'CB-13',
    what: 'Markdown: an Arabic list item with a link (right-to-left line)',
    file: 'a.md',
    text: '- بند [رابط](https://x.y) نهاية',
    forward: [
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 23, 22, 21, 20, 19, 18, 17, 16, 15, 14, 24, 25,
      26, 27, 28, 29, 30, 31,
    ],
    backward: [
      31, 30, 29, 28, 27, 26, 25, 24, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 12, 11, 10, 9, 8,
      7, 6, 5, 4, 3, 2, 1, 0,
    ],
  },
  // An element on one line is one left-to-right unit, and what it holds is
  // an island inside it (decision D-062). On screen, from the left:
  // <p>, جدا, <b>, مهم, </b>, نص, </p>.
  {
    id: 'CB-14',
    what: 'XML: an element inside an Arabic sentence',
    file: 'a.xml',
    text: '<p>نص <b>مهم</b> جدا</p>',
    forward: [
      0, 1, 2, 20, 19, 18, 17, 16, 7, 8, 12, 11, 10, 9, 13, 14, 15, 6, 5, 4, 3, 21, 22, 23, 24,
    ],
    backward: [
      24, 23, 22, 21, 3, 4, 5, 6, 15, 14, 13, 9, 10, 11, 12, 8, 7, 6, 17, 18, 19, 20, 2, 1, 0,
    ],
  },
  {
    id: 'CB-15',
    what: 'JSON: an element written inside an Arabic value',
    file: 'a.json',
    text: '["اضغط <b>حفظ</b> ثم"]',
    forward: [0, 1, 20, 19, 18, 17, 8, 9, 13, 12, 11, 10, 14, 15, 16, 7, 6, 5, 4, 3, 2, 21, 22],
    backward: [22, 21, 2, 3, 4, 5, 6, 7, 16, 15, 14, 10, 11, 12, 13, 9, 8, 7, 18, 19, 20, 1, 0],
  },
  {
    id: 'CB-16',
    what: 'plain text: an element inside an Arabic line (right-to-left line)',
    file: 'a.txt',
    text: 'اضغط <b>حفظ</b> ثم',
    forward: [0, 1, 2, 3, 4, 5, 14, 13, 12, 8, 9, 10, 11, 7, 6, 15, 16, 17, 18],
    backward: [18, 17, 16, 15, 6, 7, 11, 10, 9, 8, 12, 13, 14, 15, 4, 3, 2, 1, 0],
  },
  {
    id: 'CB-17',
    what: 'JSON: a value that is one element',
    file: 'a.json',
    text: '["<b>السلام عليكم</b>"]',
    forward: [0, 1, 2, 3, 4, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 18, 19, 20, 21, 22, 23],
    backward: [
      23, 22, 21, 20, 19, 18, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 4, 3, 2, 1, 0,
    ],
  },
  {
    id: 'CB-18',
    what: 'XML: an element inside an element inside an Arabic sentence',
    file: 'a.xml',
    text: '<p>نص <b>مهم <i>جدا</i> هنا</b> ثم</p>',
    forward: [
      0, 1, 2, 34, 33, 32, 31, 7, 8, 27, 26, 25, 24, 23, 14, 15, 19, 18, 17, 16, 20, 21, 22, 13, 12,
      11, 10, 9, 28, 29, 30, 6, 5, 4, 3, 35, 36, 37, 38,
    ],
    backward: [
      38, 37, 36, 35, 3, 4, 5, 6, 30, 29, 28, 9, 10, 11, 12, 13, 22, 21, 20, 16, 17, 18, 19, 15, 14,
      13, 24, 25, 26, 27, 8, 7, 6, 32, 33, 34, 2, 1, 0,
    ],
  },
];
