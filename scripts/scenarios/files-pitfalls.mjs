// Scenario files: the traps of each format that Arabic text walks into, one
// trap per line or per block, each named in a comment. Most of these files
// are wrong on purpose; the guide says what an editor should make of them.

import {
  BOM,
  FATHA,
  HAMZA_ABOVE,
  LS,
  MADDAH_ABOVE,
  NBSP,
  NNBSP,
  RLM,
  SHADDA,
  TATWEEL,
  ZWNJ,
  ZWSP,
  cp,
} from './chars.mjs';

const raw = String.raw;
const lines = (...all) => all.join('\n') + '\n';

// ---------------------------------------------------------------------------
// JSON

// Everything written as escapes, as Python and other tools write it.
const escapedJson = raw`{
  "\u062a\u062d\u064a\u0629": "\u0627\u0644\u0633\u0644\u0627\u0645 \u0639\u0644\u064a\u0643\u0645",
  "upper": "\u062A\u062D\u064A\u0629",
  "slash": "https:\/\/example.org\/\u0645\u0633\u0627\u0631",
  "emoji": "\ud83d\ude00 \ud83c\uddf8\ud83c\udde6",
  "mark": "\u200f\u0646\u0635\u200f",
  "mixed": "نص عادي ثم \u0646\u0635 مكتوب بالرموز",
  "control": "tab\there, newline\nhere, quote \" and backslash \\"
}
`;

// Keys that are equal, and keys that only look equal.
const duplicateKeysJson = `{
  "الاسم": "القيمة الأولى",
  "الاسم": "القيمة الثانية: المفتاح نفسه مكرر",
  "العنوان": "بلا حرف خفي",
  "العنوان${RLM}": "في آخر المفتاح علامة اتجاه",
  "آخر": "ألف ممدودة حرف واحد",
  "ا${MADDAH_ABOVE}خر": "ألف وعلامة مد: حرفان",
  "علي": "ياء عربية",
  "عل${cp(0x06cc)}": "ياء فارسية",
  "scope": "Latin letters",
  "s${cp(0x0441)}ope": "the second letter is Cyrillic"
}
`;

// The dialect of editor settings files: comments and trailing commas.
const commentsJson = raw`{
  // إعدادات المحرر: هذا تعليق من سطر واحد
  "editor.fontFamily": "Noto Naskh Arabic, Consolas",
  /* تعليق
     من عدة أسطر */
  "editor.fontSize": 16,
  "files.encoding": "utf8", // تعليق في آخر السطر
  "search.exclude": {
    "**/node_modules": true,
  },
}
`;

const invisibleSyntaxJson = `{
  "سليم": 1,
${NBSP}${NBSP}"مسافة غير منقسمة قبل المفتاح": 2,
  "مسافة بلا عرض بعد النقطتين":${ZWSP} 3,
  "علامة ترتيب البايتات قبل القيمة": ${BOM}4
}
`;

// One object per line: a file that must never be reformatted.
const eventsJsonl = lines(
  '{"time":"2026-12-05T10:30:01+03:00","level":"info","message":"تم تشغيل الخادم","port":8080}',
  '{"time":"2026-12-05T10:31:15+03:00","level":"warn","message":"المستخدم \\"sara\\" حاول الدخول 3 مرات"}',
  `{"time":"2026-12-05T10:32:40+03:00","level":"info","message":"قبل الفاصل${LS}بعد الفاصل"}`,
  '{"time":"2026-12-05T10:33:00+03:00","level":"error","message":"فشل الحفظ: القرص ممتلئ (95%)"}',
);

// ---------------------------------------------------------------------------
// XML

const pitfallsXml = raw`<?xml version="1.0" encoding="UTF-8"?>
<أخطاء>
  <!-- 1. علامة & بلا ترميز داخل النص -->
  <شركة>أحمد & علي للتجارة</شركة>
  <!-- 2. علامة أصغر من بلا ترميز داخل النص -->
  <شرط>القيمة < 10</شرط>
  <!-- 3. كيان معرّف في HTML وغير معرّف في XML -->
  <نص>كلمة&nbsp;كلمة</نص>
  <!-- 4. الكيانات الخمسة المعرّفة سليمة -->
  <نص>&amp; &lt; &gt; &apos; &quot; &#xA0; &#x200F;</نص>
  <!-- 5. سطر جديد داخل قيمة خاصية -->
  <بند وصف="السطر الأول
السطر الثاني">نص</بند>
  <!-- 6. وسم إغلاق لا يطابق وسم الفتح في حرف واحد -->
  <عنوان>نص</عنوانـ>
</أخطاء>
`;

const doubleDashCommentXml = raw`<?xml version="1.0" encoding="UTF-8"?>
<ملف>
  <!-- ملاحظة -- مهمة: شرطتان متتاليتان داخل تعليق -->
  <نص>سليم</نص>
</ملف>
`;

// ---------------------------------------------------------------------------
// YAML

const pitfallsYaml = [
  '# 1. نقطتان ثم مسافة داخل القيمة',
  'الوقت: الساعة: 10',
  '# 2. بلا مسافة بعد النقطتين: ليس مفتاحاً وقيمة',
  'العنوان:مرحبا',
  '# 3. مسافة ثم # تبدأ تعليقاً، فيضيع الوسم',
  'ملاحظة: نص #وسم',
  'وسم: #عاجل',
  '# 4. قيم تبدأ برمز له معنى في YAML',
  'نجمة: *مهم*',
  'نائب: {اسم}',
  'عدد: %s عناصر',
  'حساب: @مستخدم',
  'تنبيه: ! انتبه',
  'اقتباس: "نعم" قالها ثم مضى',
  '# 5. قيم تتغير عند القراءة',
  'بلد: NO',
  'نسخة: 1.10',
  'مدة: 12:30:00',
  'رقم: 0123',
  'تاريخ: 2024-01-05',
  'لا شيء: ~',
  '# 6. أرقام هندية: نص وليست عدداً',
  'عمر: ٢٥',
  '# 7. فاصلة عربية داخل قائمة: بند واحد لا بندان',
  'أسماء: [أحمد، سارة]',
  '# 8. مسافة غير منقسمة بعد النقطتين',
  `مفتاح:${NBSP}قيمة`,
  '# 9. إزاحة بمسافتين غير منقسمتين',
  'أب:',
  `${NBSP}${NBSP}ابن: 1`,
  '# 10. شرطة طويلة بدل شرطة القائمة',
  'قائمة:',
  '  – بند أول',
  '  - بند ثانٍ',
  '# 11. مسار بين علامتي تنصيص مزدوجتين',
  'مسار: "C:\\مجلد\\ملف"',
  "مسار سليم: 'C:\\مجلد\\ملف'",
  '# 12. مفتاح مكرر',
  'لون: أحمر',
  'لون: أزرق',
  '# 13. مرجع باسم عربي',
  'أصل: &مرجع قيمة',
  'نسخة منه: *مرجع',
  '',
].join('\n');

// ---------------------------------------------------------------------------
// Markdown

const pitfallsMd = lines(
  '# ما يُفاجئ في Markdown مع العربية',
  '',
  '## علامات التأكيد بعد علامة ترقيم عربية',
  '',
  'قال **مرحبا،**ثم ذهب.',
  '',
  'قال **مرحبا،** ثم ذهب.',
  '',
  '**مهم؟**نعم.',
  '',
  '**نص:**التالي.',
  '',
  '## عناوين وبنود ليست كذلك',
  '',
  '#عنوان بلا مسافة بعد العلامة',
  '',
  `#${NBSP}عنوان بعد علامته مسافة غير منقسمة`,
  '',
  `${RLM}# عنوان قبله علامة اتجاه خفية`,
  '',
  `-${NBSP}بند بعد شرطته مسافة غير منقسمة`,
  '',
  '١. بند رقمه هندي',
  '٢. بند رقمه هندي',
  '',
  '1) بند بقوس',
  '2) بند بقوس',
  '',
  '## سطر جديد داخل الفقرة',
  '',
  'سطر ينتهي بمسافتين  ',
  'فينكسر السطر هنا.',
  '',
  `سطر ينتهي بمسافتين غير منقسمتين${NBSP}${NBSP}`,
  'فلا ينكسر السطر هنا.',
  '',
  'سطر ينتهي بشرطة مائلة عكسية\\',
  'فينكسر السطر هنا أيضاً.',
  '',
  '## روابط',
  '',
  '[رابط سليم](https://example.org/مرحبا_بالعالم)',
  '',
  '[رابط فيه مسافة](https://example.org/مرحبا بالعالم)',
  '',
  '[رابط بين زاويتين](<https://example.org/مرحبا بالعالم>)',
  '',
  '[رابط فيه قوسان](https://ar.wikipedia.org/wiki/لغة_(توضيح))',
  '',
  '[رابط مرمّز](https://example.org/%D9%85%D8%B1%D8%AD%D8%A8%D8%A7)',
  '',
  '![صورة بجوار الملف](صور/شعار.png)',
  '',
  '## جداول',
  '',
  '| الاسم | Name | العمر |',
  '|:------|-----:|:-----:|',
  '| أحمد | Ahmed | 30 |',
  '| Sara | سارة | ٢٥ |',
  '',
  'جدول سطره الفاصل بشرطات طويلة، فلا يُعدّ جدولاً:',
  '',
  '| الاسم | العمر |',
  '|—|—|',
  '| أحمد | 30 |',
  '',
  '## HTML لتحديد الاتجاه',
  '',
  '<div dir="rtl">',
  '**بلا سطر فارغ بعد الوسم: يبقى النص كما هو**',
  '</div>',
  '',
  '<div dir="rtl">',
  '',
  '**بسطر فارغ: يُقرأ Markdown داخله**',
  '',
  '</div>',
  '',
  '<div dir="ltr">',
  '',
  'فقرة عربية داخل div اتجاهه من اليسار.',
  '',
  '</div>',
  '',
  '## رموز الحروف',
  '',
  '&#x0627;&#1604;&#x0633;&#x0644;&#x0627;&#x0645; &amp; &nbsp; &copy;',
  '',
  '## خارج لهجة النسخة الأولى',
  '',
  'نص له حاشية[^1] ومعادلة $x^2$.',
  '',
  '[^1]: نص الحاشية.',
);

// ---------------------------------------------------------------------------
// Words: what a double click, Ctrl+arrow and Ctrl+Backspace take as one word.

const words = lines(
  'كتاب كِتَابٌ جمـــيل',
  `م${cp(0x06cc)}${ZWNJ}خواهم`,
  `ال${TATWEEL}API ب${TATWEEL}5 iPhoneات PDFملف`,
  'word عربي word',
  '(عربي) [عربي] "عربي" «عربي»',
  'انتهى.ثم بدأ',
  'ملاحظة:مهم',
  '١٢،٣٤ ثم ١٢، ٣٤',
  '١٬٢٣٤٫٥٦ و 1,234.56',
  `كلمة${NBSP}أخرى وكلمة${NNBSP}ثالثة`,
  'user_name file-name v2.5.1 3.14',
  'والكتاب وبالكتاب فسيكتبونها',
  `م${FATHA}د${SHADDA}${FATHA} ${cp(0x0627)}${HAMZA_ABOVE}حمد`,
  'البريد sara@example.org والموقع example.org/صفحة',
);

// ---------------------------------------------------------------------------
// Everyday files that open as plain text.

const po = lines(
  'msgid ""',
  'msgstr ""',
  '"Language: ar\\n"',
  '"Content-Type: text/plain; charset=UTF-8\\n"',
  '"Plural-Forms: nplurals=6; plural=(n==0 ? 0 : n==1 ? 1 : n==2 ? 2 : n%100>=3 && n%100<=10 ? 3 : n%100>=11 ? 4 : 5);\\n"',
  '',
  '#: src/app.c:42',
  '#, c-format',
  'msgid "Hello %s, you have %d new messages"',
  'msgstr "مرحباً %s، لديك %d رسالة جديدة"',
  '',
  '#: src/files.c:17',
  'msgid "%d file"',
  'msgid_plural "%d files"',
  'msgstr[0] "لا ملفات"',
  'msgstr[1] "ملف واحد"',
  'msgstr[2] "ملفان"',
  'msgstr[3] "%d ملفات"',
  'msgstr[4] "%d ملفاً"',
  'msgstr[5] "%d ملف"',
  '',
  'msgid "Press \\"Save\\" to continue"',
  'msgstr "اضغط \\"حفظ\\" للمتابعة"',
);

const sql = lines(
  '/*!40101 SET NAMES utf8mb4 */;',
  '-- جدول العملاء',
  'CREATE TABLE `customers` (',
  '  `id` INT PRIMARY KEY,',
  "  `name` VARCHAR(100) NOT NULL COMMENT 'اسم العميل',",
  '  `city` VARCHAR(50)',
  ') DEFAULT CHARSET=utf8mb4;',
  '',
  "INSERT INTO `customers` VALUES (1,'محمد القحطاني','الرياض'),(2,'Sara Ahmed','جدة'),(3,'فاطمة','الدمام');",
  "SELECT * FROM customers WHERE name LIKE '%أحمد%' AND city = 'جدة'; -- بحث بالاسم",
);

const ini = lines(
  '; إعدادات البرنامج',
  '[عام]',
  'اللغة=ar',
  'الاسم = محرر النصوص',
  'النسخة=2.5.1',
  '',
  '[paths]',
  'data=C:\\ProgramData\\Rasf\\بيانات',
  'backup = D:\\نسخ احتياطية\\2026',
  '',
  '[عرض]',
  'الخط="Noto Naskh Arabic"   ; تعليق في آخر السطر',
  'الحجم=16',
);

export const pitfallFiles = [
  {
    path: 'json/escaped.json',
    about: 'Arabic written as \\u escapes, surrogate pairs, an escaped slash',
    text: escapedJson,
  },
  {
    path: 'json/duplicate-keys.json',
    about: 'A key written twice, and keys that only look the same',
    text: duplicateKeysJson,
  },
  {
    path: 'json/settings-with-comments.json',
    about: 'Comments and trailing commas, as in editor settings files',
    text: commentsJson,
  },
  {
    path: 'json/invisible-syntax.json',
    about: 'Invisible characters between the tokens, where JSON allows none',
    text: invisibleSyntaxJson,
  },
  {
    path: 'json/events.jsonl',
    about: 'JSON Lines: one object per line, one with a line separator inside a string',
    text: eventsJsonl,
  },
  {
    path: 'xml/pitfalls.xml',
    about: 'A raw &, a raw <, an HTML entity, a mismatched name',
    text: pitfallsXml,
  },
  {
    path: 'xml/double-dash-comment.xml',
    about: 'Two dashes inside a comment',
    text: doubleDashCommentXml,
  },
  {
    path: 'yaml/pitfalls.yaml',
    about: 'Thirteen YAML traps for Arabic values, one per comment',
    text: pitfallsYaml,
  },
  {
    path: 'markdown/pitfalls.md',
    about: 'Markdown that does not mean what it seems to with Arabic',
    text: pitfallsMd,
  },
  { path: 'text/words.txt', about: 'Word boundaries: what one double click takes', text: words },
  { path: 'text/ar.po', about: 'A gettext translation file with the six plural forms', text: po },
  { path: 'text/dump.sql', about: 'An SQL dump with Arabic data and comments', text: sql },
  { path: 'text/config.ini', about: 'An INI file with Arabic sections, keys and paths', text: ini },
];
