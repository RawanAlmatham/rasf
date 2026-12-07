// Scenario files where the bytes are the point: encodings, byte-order marks,
// line endings, and files that were damaged before they reached the editor.

import { BOM, LS, NBSP, PS, RLM, ZWNJ } from './chars.mjs';

const lines = (...all) => all.join('\n') + '\n';

// Windows-1252 differs from Latin-1 in the bytes 0x80 to 0x9F. Written out
// here because Node's own decoder for it gives Latin-1 for those bytes.
const WINDOWS_1252_HIGH = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008DŽ\u008F' + '\u0090‘’“”•–—˜™š›œ\u009DžŸ';

function decodeByte(byte, label) {
  if (label !== 'windows-1252') return new TextDecoder(label).decode(Uint8Array.of(byte));
  return byte >= 0x80 && byte <= 0x9f ? WINDOWS_1252_HIGH[byte - 0x80] : String.fromCharCode(byte);
}

/** Encodes with the table of the encoding `label`. */
function legacy(text, label) {
  const table = new Map();
  for (let byte = 0; byte < 256; byte++) {
    const char = decodeByte(byte, label);
    if (char !== '�' && !table.has(char)) table.set(char, byte);
  }
  return [...text].map((char) => {
    const byte = table.get(char);
    if (byte === undefined) throw new Error(`"${char}" is not in ${label}`);
    return byte;
  });
}

const utf8 = (text) => [...Buffer.from(text, 'utf8')];

const letter = lines(
  'المملكة العربية السعودية',
  'وزارة التعليم - إدارة تقنية المعلومات',
  '',
  'الرقم: 1425/ت/37',
  'التاريخ: 15/07/2003',
  '',
  'سعادة مدير المدرسة المحترم،',
  'السلام عليكم ورحمة الله وبركاته،',
  '',
  'نفيدكم بأنه تم تحديث نظام "المعارف" إلى الإصدار 3.2، ونأمل منكم:',
  '1. تحميل التحديث من الموقع www.example.gov.sa',
  '2. إرسال تقرير بالأخطاء (إن وُجدت) قبل نهاية الشهر.',
  '',
  'وتقبلوا خالص التحية؛',
  'مدير الإدارة',
);

const note = lines(
  'ملاحظات الاجتماع',
  'الحضور: أحمد، سارة، John',
  'الموعد القادم: 2026-12-12 الساعة 10:30',
);

// A file as some Windows tools write it, then edited on Linux and on an old Mac.
const mixedEndings =
  'السطر الأول ينتهي بـ CRLF\r\n' +
  'السطر الثاني ينتهي بـ CRLF\r\n' +
  'السطر الثالث ينتهي بـ LF\n' +
  'السطر الرابع ينتهي بـ CR\r' +
  'السطر الخامس ينتهي بـ LF\n' +
  'السطر الأخير بلا نهاية';

const noFinalNewline = '{\n  "ملاحظة": "هذا الملف لا ينتهي بسطر جديد"\n}';

// Arabic that went through the wrong encoding before it was saved: UTF-8
// bytes read as Windows-1252 and saved again. The file itself is valid UTF-8.
function damaged(text) {
  return [...Buffer.from(text, 'utf8')].map((byte) => decodeByte(byte, 'windows-1252')).join('');
}

const mojibake = lines(
  'هذا الملف وصل تالفاً: كُتب بترميز وقُرئ بآخر ثم حُفظ.',
  'السطران التاليان هما «السلام عليكم» و«شكراً جزيلاً» بعد التلف:',
  damaged('السلام عليكم'),
  damaged('شكراً جزيلاً'),
);

// Valid UTF-8 Arabic with one byte that cannot be UTF-8 in the third line,
// as after a transfer that cut a character in half.
const invalidUtf8 = [
  ...utf8('السطر الأول سليم.\nالسطر الثاني سليم.\nفي هذا السطر بايت تالف: '),
  0xd8,
  ...utf8('\nالسطر الأخير سليم.\n'),
];

// Two files joined by a tool that kept the second file's byte-order mark.
const bomInside = `الجزء الأول من ملف مدموج.\n${BOM}الجزء الثاني بدأ بعلامة ترتيب البايتات.\n`;

// UTF-16 without its mark: nothing says what the bytes are.
const utf16NoBom = (text) => {
  const out = [];
  for (let i = 0; i < text.length; i++)
    out.push(text.charCodeAt(i) & 0xff, text.charCodeAt(i) >> 8);
  return out;
};

// One line appended by a tool that wrote Windows-1256 into a UTF-8 file.
const mixedEncodings = [
  ...utf8('هذا السطر محفوظ بترميز UTF-8.\n'),
  ...legacy('وهذا السطر أضافه برنامج قديم بترميز Windows-1256.', 'windows-1256'),
  0x0a,
  ...utf8('وهذا السطر بترميز UTF-8 أيضاً.\n'),
];

// Windows-1256 has bytes of its own for a direction mark, the two joiners
// and the no-break space.
const legacyHidden = `الاسم:${RLM} أحمد\nمي${ZWNJ}خواهم\nكلمة${NBSP}كلمة\n`;

// Text that was damaged earlier: the replacement character is in the file itself.
const LOST = '�';
const replacementCharacters = lines(
  'هذا الملف سليم الترميز، لكن فيه حروف ضاعت قبل أن يصل:',
  `الاسم: ${LOST.repeat(4)} القحطاني`,
  `المدينة: الريا${LOST}`,
);

// Line breaks that are not LF or CR, as pasted from word processors and the web.
const unusualBreaks =
  `قبل فاصل الأسطر${LS}بعد فاصل الأسطر\n` +
  `قبل فاصل الفقرات${PS}بعد فاصل الفقرات\n` +
  'قبل علامة السطر التالي\u0085بعدها\n' +
  'قبل علامة الجدولة العمودية\u000Bبعدها\n' +
  'قبل علامة الصفحة الجديدة\u000Cبعدها\n';

// The small accented letters of French stand at the same bytes in
// Windows-1256, so they read rightly there; the capital ones do not, and
// show as Arabic letters. The third line is what shows the limit.
const french =
  'Café, déjà vu, résumé, naïve, garçon.\nPrix : 12,50 € … à bientôt !\nÉCOLE FRANÇAISE, À BIENTÔT, ÊTRE.\n';

export const byteFiles = [
  {
    path: 'encodings/letter-windows-1256.txt',
    about: 'An official letter from 2003 in Windows-1256 with CRLF',
    text: letter,
    encoding: 'windows-1256',
    eol: 'crlf',
  },
  {
    path: 'encodings/note-utf8-bom.txt',
    about: 'UTF-8 with a byte-order mark, CRLF, as Windows Notepad once saved',
    text: note,
    bom: true,
    eol: 'crlf',
  },
  {
    path: 'encodings/note-utf16-le.txt',
    about: 'UTF-16 little-endian with its mark, CRLF ("Unicode" in old Windows programs)',
    text: note,
    encoding: 'utf-16le',
    bom: true,
    eol: 'crlf',
  },
  {
    path: 'encodings/note-utf16-be.txt',
    about: 'UTF-16 big-endian with its mark, LF',
    text: note,
    encoding: 'utf-16be',
    bom: true,
  },
  {
    path: 'encodings/mixed-line-endings.txt',
    about: 'CRLF, LF and CR in one file, and no line break at the end',
    text: mixedEndings,
    eol: 'keep',
  },
  {
    path: 'encodings/no-final-newline.json',
    about: 'A JSON file that does not end with a line break',
    text: noFinalNewline,
    eol: 'keep',
  },
  {
    path: 'encodings/already-damaged.txt',
    about: 'Valid UTF-8 that holds Arabic damaged earlier by a wrong encoding',
    text: mojibake,
  },
  {
    path: 'encodings/one-bad-byte.txt',
    about: 'UTF-8 Arabic with a single byte that is not UTF-8',
    bytes: invalidUtf8,
    encoding: 'utf-8, one invalid byte',
  },
  {
    path: 'encodings/bom-inside.txt',
    about: 'A byte-order mark in the middle of the text',
    text: bomInside,
  },
  {
    path: 'encodings/note-utf16-le-no-mark.txt',
    about: 'UTF-16 little-endian without a byte-order mark',
    bytes: utf16NoBom(note),
    encoding: 'utf-16le without mark',
  },
  {
    path: 'encodings/two-encodings.txt',
    about: 'A UTF-8 file with one line in Windows-1256',
    bytes: mixedEncodings,
    encoding: 'utf-8 and windows-1256',
  },
  {
    path: 'encodings/windows-1256-hidden.txt',
    about: 'Windows-1256 holding a direction mark, a non-joiner and a no-break space',
    text: legacyHidden,
    encoding: 'windows-1256',
  },
  {
    path: 'encodings/replacement-characters.txt',
    about: 'Valid UTF-8 that already holds replacement characters',
    text: replacementCharacters,
  },
  {
    path: 'encodings/unusual-line-breaks.txt',
    about: 'Line separator, paragraph separator, next line, vertical tab, form feed',
    text: unusualBreaks,
  },
  {
    path: 'encodings/arabic-iso-8859-6.txt',
    about: 'Arabic in ISO-8859-6, an encoding version 1 does not read',
    bytes: legacy(note, 'iso-8859-6'),
    encoding: 'iso-8859-6',
  },
  {
    path: 'encodings/french-windows-1252.txt',
    about: 'French in Windows-1252, an encoding version 1 does not read',
    bytes: legacy(french, 'windows-1252'),
    encoding: 'windows-1252',
  },
];
