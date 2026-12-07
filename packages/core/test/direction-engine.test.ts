import { describe, expect, it } from 'vitest';
import {
  DIRECTION_MODES,
  baseDirection,
  contentRegions,
  rtlIslands,
  findSignedNumbers,
  findTokens,
  findUnits,
  hasRtl,
  mergeSpans,
  findRanges,
  isSignedNumber,
  readingOrder,
  sideOf,
  startSide,
  technicalSpans,
} from '../src/index.ts';

const AR = 'النص';

/** The tokens of a text, as strings. */
const tokens = (text: string, always = false) =>
  findTokens(text, always).map((t) => text.slice(t.from, t.to));

/** The units of a piece of content, as strings. */
/** The left-to-right units of a piece of text that is shown right to left, or left to right. */
const units = (text: string, rtl = true) =>
  findUnits(text, 0, [], rtl)
    .filter((r) => r.kind === 'unit' && r.direction === 'ltr')
    .map((r) => text.slice(r.from, r.to));

/** The right-to-left names inside the units of a piece of text. */
const names = (text: string, rtl = true) =>
  findUnits(text, 0, [], rtl)
    .filter((r) => r.kind === 'unit' && r.direction === 'rtl')
    .map((r) => text.slice(r.from, r.to));

describe('direction modes', () => {
  it('lists the modes with Left on the left and Right on the right', () => {
    expect(DIRECTION_MODES).toEqual(['left', 'auto', 'right']);
  });

  it('only Right starts lines from the right', () => {
    expect(baseDirection('auto')).toBe('ltr');
    expect(baseDirection('left')).toBe('ltr');
    expect(baseDirection('right')).toBe('rtl');
  });
});

describe('readingOrder', () => {
  it('a text that starts with a right-to-left letter reads right to left', () => {
    expect(readingOrder('مرحبا')).toBe('rtl');
    expect(readingOrder('نفّذ npm install --save')).toBe('rtl');
    expect(readingOrder('مرحبا is the first word of this English sentence.')).toBe('rtl');
    expect(readingOrder('2026 كان عاماً جيداً.')).toBe('rtl');
    expect(readingOrder('(ملاحظة) في أول السطر')).toBe('rtl');
  });

  it('a text that starts with a Latin letter reads right to left when most words are Arabic', () => {
    expect(readingOrder('Windows هو النظام الأكثر استخداماً.')).toBe('rtl');
    expect(readingOrder('PDF و Word و Excel كلها مدعومة.')).toBe('rtl');
    expect(readingOrder('Project Management نظام إدارة المشاريع')).toBe('rtl');
    expect(readingOrder('The word مرحبا means hello.')).toBe('ltr');
    expect(readingOrder('Hello')).toBe('ltr');
    // As many of each: the first letter.
    expect(readingOrder('pdf ملف')).toBe('ltr');
    expect(readingOrder('apple, تفاح, banana, موز')).toBe('ltr');
  });

  it('a Latin name is not counted as an English word (decision D-061)', () => {
    // A name is a Latin word that holds a capital letter or a digit.
    expect(readingOrder('iPhone 17 Pro الجديد')).toBe('rtl');
    expect(readingOrder('Samsung Galaxy S25 Ultra باللون الأسود')).toBe('rtl');
    expect(readingOrder('Microsoft Office 365 مجاناً')).toBe('rtl');
    expect(readingOrder('PDF ملف')).toBe('rtl');
    expect(readingOrder('C++ و C# و F# و .NET و Node.js')).toBe('rtl');
    expect(readingOrder('Google Chrome و Firefox أفضل من edge')).toBe('rtl');
    // Written in small letters it is a word like any other.
    expect(readingOrder('iphone 17 pro الجديد')).toBe('ltr');
    expect(readingOrder('npm install الحزمة')).toBe('ltr');
    // No Arabic word at all: nothing to turn it.
    expect(readingOrder('Samsung Galaxy S25 Ultra')).toBe('ltr');
  });

  it('a capitalised word right before an English word belongs to an English phrase', () => {
    expect(readingOrder('The word مرحبا means hello.')).toBe('ltr');
    expect(readingOrder('Click حفظ to save your work.')).toBe('ltr');
    expect(readingOrder('Welcome to رصف, the editor for Arabic content')).toBe('ltr');
    // "Welcome to" and "today" against the three words of the Arabic name.
    expect(readingOrder('Welcome to المملكة العربية السعودية today')).toBe('ltr');
    expect(readingOrder('English first ثم العربية')).toBe('ltr');
    // A number between the two does not part them.
    expect(readingOrder('Python 3 is ممتاز جداً')).toBe('ltr');
  });

  it('a word is what stands between two spaces, of the script of its first letter', () => {
    expect(readingOrder('t("مرحبا", "عالم")')).toBe('ltr');
    expect(readingOrder('if (x == "نعم") { return "لا"; }')).toBe('ltr');
  });

  it('placeholders, tags and addresses are not words', () => {
    expect(readingOrder('{{count}} عناصر')).toBe('rtl');
    expect(readingOrder('{name} مرحباً')).toBe('rtl');
    expect(readingOrder('%d ملفات')).toBe('rtl');
    expect(readingOrder('%1$s أرسل لك رسالة')).toBe('rtl');
    expect(readingOrder('<b>تنبيه:</b> لا يمكن التراجع')).toBe('rtl');
    expect(readingOrder('https://example.com/a هو الرابط')).toBe('rtl');
    expect(readingOrder('user@example.com بريد')).toBe('rtl');
    expect(readingOrder('{{count}} items')).toBe('ltr');
    expect(
      technicalSpans('{{count}} و %d و <b> و https://a.b/c').map((s) => s.to - s.from),
    ).toEqual([9, 2, 3, 13]);
  });

  it('numbers and signs are not words; a text with no letter has no order', () => {
    expect(readingOrder('123 - 456')).toBeUndefined();
    expect(readingOrder('')).toBeUndefined();
    expect(readingOrder('100% Windows نظام جيد')).toBe('rtl');
  });

  it('a direction mark before every letter decides', () => {
    expect(readingOrder('\u200fHello world')).toBe('rtl');
    expect(readingOrder('\u200eمرحبا بكم')).toBe('ltr');
    expect(readingOrder('Hello \u200f world')).toBe('ltr');
  });

  it('what the format says to skip is not read', () => {
    expect(readingOrder('Hello مرحبا بكم', [{ from: 0, to: 5 }])).toBe('rtl');
  });

  it('reads no further than the scan limit', () => {
    expect(readingOrder(`${'1 '.repeat(3000)}مرحبا`)).toBeUndefined();
  });

  it('the side of an order', () => {
    expect(sideOf('rtl')).toBe('right');
    expect(sideOf('ltr')).toBe('left');
  });

  it('the side by the first character alone (the other rule, a setting)', () => {
    // Right: an Arabic letter first, or a number that an Arabic letter follows.
    expect(startSide('أستخدم برنامج Photoshop')).toBe('right');
    expect(startSide('  مزاح بمسافتين')).toBe('right');
    expect(startSide('2026 كان عاماً جيداً.')).toBe('right');
    expect(startSide('100% من الطلاب')).toBe('right');
    expect(startSide('١٢ كتاباً')).toBe('right');
    // Left: everything else, whatever order the text reads in.
    expect(startSide('Windows هو النظام')).toBe('left');
    expect(startSide('- بند يبدأ بشرطة')).toBe('left');
    expect(startSide('(ملاحظة) في أول السطر')).toBe('left');
    expect(startSide('"نص" ثم كلام')).toBe('left');
    expect(startSide('123')).toBe('left');
    expect(startSide('١٢٣')).toBe('left');
    expect(startSide('')).toBe('left');
  });
});

describe('findTokens', () => {
  it('finds nothing in text with no right-to-left character', () => {
    expect(tokens('Released 2026-12-01 at -15 degrees')).toEqual([]);
    expect(hasRtl('abc 123')).toBe(false);
    expect(hasRtl(`abc ${AR}`)).toBe(true);
  });

  it('finds them anyway when asked to', () => {
    expect(tokens('Released 2026-12-01 at -15', true)).toEqual(['2026-12-01', '-15']);
  });

  it.each([
    ['a date', `${AR} 2026-12-01`, ['2026-12-01']],
    ['a date and time', `${AR} 2026-12-01T10:30:00Z`, ['2026-12-01T10:30:00Z']],
    ['a range', `${AR} 10-20 ${AR}`, ['10-20']],
    ['signed numbers', `${AR} -15 ${AR} +12`, ['-15', '+12']],
    ['a percentage', `${AR} 95%`, ['95%']],
    ['an amount with its sign', `${AR} $1,250.50 ${AR} 100€`, ['$1,250.50', '100€']],
    ['the start of a phone number', `${AR} +966 50 123 4567`, ['+966']],
    ['a time with AM or PM', `${AR} 10:30 AM ${AR} 9:05pm`, ['10:30 AM', '9:05pm']],
    [
      'a symbol in front of a word',
      `${AR} .yaml ${AR} $HOME ${AR} @user ${AR} #1`,
      ['.yaml', '$HOME', '@user', '#1'],
    ],
    ['an option', `${AR} --save`, ['--save']],
    ['a path from the root', `${AR} /home/user/report.md`, ['/home/user/report.md']],
    ['an escape written in plain text', `${AR} \\n ${AR}`, ['\\n']],
    ['a pattern', `${AR} [0-9]+`, ['[0-9]+']],
    ['a call', `${AR} getUser(id) ${AR} users[0]`, ['getUser(id)', 'users[0]']],
    ['a number with an exponent', `${AR} 1e-5`, ['1e-5']],
    ['a word that ends with a symbol', `${AR} C++ ${AR}`, ['C++']],
  ])('%s is a token', (_name, text, expected) => {
    expect(tokens(text)).toEqual(expected);
  });

  it.each([
    ['a whole number', `${AR} 123 ${AR}`],
    ['a decimal', `${AR} 123.45`],
    ['thousands', `${AR} 1,250,000`],
    ['a version', `${AR} 2.15.3`],
    ['an address', `${AR} 192.168.1.100`],
    ['a fraction', `${AR} 3/4`],
    ['a time without AM or PM', `${AR} 10:30`],
    ['a Latin word', `${AR} Python`],
    ['a name with symbols inside', `${AR} user_name ${AR} v2.5.json ${AR} ORD-2026-123`],
    ['an email address and a link', `${AR} user@example.com ${AR} https://example.com/page?id=10`],
    ['a Windows path', `${AR} C:\\Users\\Admin\\report.md`],
    ['a number and a separate sign', `${AR} 100 $`],
    ['a sum with spaces', `${AR} 5 + 3 = 8`],
    ['Arabic-Indic digits', `${AR} ٩٥٪ ${AR} ٠١/١٢/٢٠٢٦ ${AR} ٢٠٢٦-١٢-٠١`],
    ['an emoji', `${AR} ✅ Success`],
  ])('%s is not a token', (_name, text) => {
    expect(tokens(text)).toEqual([]);
  });

  it('leaves brackets and quotes around a run to the sentence', () => {
    expect(tokens(`${AR} (95%) ${AR}`)).toEqual(['95%']);
    expect(tokens(`${AR} (2.5.1) ${AR}`)).toEqual([]);
    expect(tokens(`${AR} {userName} ${AR} <div> ${AR} [Settings]`)).toEqual([]);
    expect(tokens(`${AR} {{user.name}}`)).toEqual([]);
    expect(tokens(`${AR} "-15" ${AR} '95%'`)).toEqual(['-15', '95%']);
    expect(tokens(`${AR} (Python 3.12) ${AR}`)).toEqual([]);
    expect(tokens(`${AR} (-15`)).toEqual(['-15']);
  });

  it('keeps brackets whose partner is inside the run', () => {
    expect(tokens(`${AR} (2026).md`)).toEqual(['(2026).md']);
    expect(tokens(`${AR} f(x)`)).toEqual(['f(x)']);
  });

  it('leaves the punctuation that ends a sentence outside', () => {
    expect(tokens(`${AR} 2026-12-01.`)).toEqual(['2026-12-01']);
    expect(tokens(`${AR} 95%, ${AR} -15; ${AR} +12!`)).toEqual(['95%', '-15', '+12']);
  });

  it('gives a symbol glued to a right-to-left letter back to the sentence', () => {
    expect(tokens(`التقرير.json`)).toEqual([]);
    expect(tokens(`التقرير_v2.5.json`)).toEqual([]);
    expect(tokens(`#التقنية`)).toEqual([]);
    expect(tokens(`C:\\Reports\\التقرير`)).toEqual([]);
    expect(tokens(`print("مرحبا")`)).toEqual([]);
  });
});

describe('findSignedNumbers', () => {
  const found = (text: string) => findSignedNumbers(text).map((s) => text.slice(s.from, s.to));

  it('finds numbers with a sign or a signed exponent', () => {
    expect(found('[-15, +3.5, 1e-5, 2.5E+10, -1e3]')).toEqual([
      '-15',
      '+3.5',
      '1e-5',
      '2.5E+10',
      '-1e3',
    ]);
  });

  it('leaves plain numbers and names alone', () => {
    expect(found('[15, 3.5, 1e5, a-1, v-2, 10-20]')).toEqual([]);
  });
});

describe('findUnits', () => {
  it('a token is a unit', () => {
    expect(units(`${AR} 2026-12-01 ${AR}`)).toEqual(['2026-12-01']);
  });

  it('a phone number is one unit: the token goes on through the numbers after it', () => {
    expect(units(`${AR} +966 50 123 4567`)).toEqual(['+966 50 123 4567']);
  });

  it('a unit takes the Latin words after it and before it', () => {
    expect(units(`${AR} npm install --save ${AR}`)).toEqual(['npm install --save']);
    expect(units(`${AR} 2026-12-01 Ready ${AR}`)).toEqual(['2026-12-01 Ready']);
  });

  it('numbers before a unit are taken only when a Latin word is behind them', () => {
    expect(units(`${AR} 123 95%`)).toEqual(['95%']);
    expect(units(`${AR} Python 3.12 -beta`)).toEqual(['Python 3.12 -beta']);
  });

  it('two tokens with a space between them stay two units, in sentence order', () => {
    expect(units(`${AR} 95% 80%`)).toEqual(['95%', '80%']);
    expect(units(`${AR} 95% ${AR} 2026-12-01.`)).toEqual(['95%', '2026-12-01']);
  });

  it('a unit stops at Arabic-Indic digits', () => {
    expect(units(`${AR} 95% ١٢٣`)).toEqual(['95%']);
  });

  it('inline syntax grows into a unit and is listed after it as a part', () => {
    const text = 'قال \\"Hello\\".';
    const regions = findUnits(
      text,
      100,
      [
        { from: 104, to: 106 },
        { from: 111, to: 113 },
      ],
      true,
    );
    expect(regions.map((r) => [r.kind, text.slice(r.from - 100, r.to - 100)])).toEqual([
      ['unit', '\\"Hello\\"'],
      ['part', '\\"'],
      ['part', '\\"'],
    ]);
  });

  it('text shown right to left gets its tokens even with no Arabic in it', () => {
    expect(units('value: 2026-12-01', false)).toEqual([]);
    expect(units('value: 2026-12-01', true)).toEqual(['2026-12-01']);
  });

  it('in text shown left to right, a unit that starts with a Latin letter is not an island', () => {
    // As islands these would stop being letters for the text around them, and
    // the Arabic words on their two sides would join and change places.
    expect(units('C++ و C# و F# و .NET و Node.js', false)).toEqual([]);
    expect(units(`The word ${AR} --save ${AR} is here`, false)).toEqual([]);
    // A unit that starts with a digit or a sign and a digit still needs its island:
    // after an Arabic word its digits would be laid out with that word.
    expect(units(`See ${AR} 2026-12-01 ${AR} again`, false)).toEqual(['2026-12-01']);
    expect(units(`Step ${AR} 1e-5, ${AR} -15`, false)).toEqual(['1e-5', '-15']);
    // Its parts are still listed, for their colour.
    const text = 'He said \\"مرحبا\\" twice';
    const at = text.indexOf('\\"');
    const regions = findUnits(text, 0, [{ from: at, to: at + 2 }], false);
    expect(regions.map((r) => r.kind)).toEqual(['part']);
  });

  it('an element written inside text is one unit, from its opening tag to its closing tag', () => {
    expect(units('اضغط <b>حفظ</b> ثم افتح <br/> هنا')).toEqual(['<b>حفظ</b>', '<br/>']);
    expect(units('افتح <a href="/help" class="x">المساعدة</a> الآن')).toEqual([
      '<a href="/help" class="x">المساعدة</a>',
    ]);
    // What the element holds is one island, spaces included.
    expect(names('افتح <a href="/help" class="x">المساعدة الكاملة</a> الآن')).toEqual([
      'المساعدة الكاملة',
    ]);
    // The whole text is one element.
    expect(units('<b>السلام عليكم</b>')).toEqual(['<b>السلام عليكم</b>']);
    expect(names('<b>السلام عليكم</b>')).toEqual(['السلام عليكم']);
    // A date inside an element is a unit of the island.
    expect(units('صدر <b>يوم 2026-12-05</b> هنا')).toEqual(['<b>يوم 2026-12-05</b>', '2026-12-05']);
    // Latin text inside an element needs no island.
    expect(names('الملف بصيغة <u>JSON</u> هنا')).toEqual([]);
    // A tag with no partner is a unit by itself.
    expect(units('اضغط <b>حفظ ثم </i> افتح')).toEqual(['<b>', '</i>']);
    // A tag is a unit by itself: the Latin text touching it does not join it,
    // so typing a space between the two moves nothing.
    expect(units('الساعة 9:00 AM<br/>وينتهي')).toEqual(['9:00 AM', '<br/>']);
    expect(units('الساعة 9:00 AM <br/>وينتهي')).toEqual(['9:00 AM', '<br/>']);
    expect(units('مرحبا <b>بكم</b> here')).toEqual(['<b>بكم</b>']);
    // Two elements side by side stay two, in sentence order.
    expect(units('مرحبا <b>بكم</b><i>جميعاً</i> هنا')).toEqual(['<b>بكم</b>', '<i>جميعاً</i>']);
    // The closing tag ends the nearest opening tag of its name.
    expect(units('هذا <b>نص <b>مهم</b> جدا')).toEqual(['<b>', '<b>مهم</b>']);
    // Not tags: a comparison, a lone bracket, a tag with nothing Latin in it.
    expect(units('إذا كان 5 < 3 أو 3 > 5 فلا')).toEqual([]);
  });

  it('a path or an address with Arabic names is one unit, and each name an island in it', () => {
    const windows = 'المسار: C:\\Users\\سارة\\Documents\\تقرير.docx.';
    expect(units(windows)).toEqual(['C:\\Users\\سارة\\Documents\\تقرير.docx']);
    expect(names(windows)).toEqual(['سارة', 'تقرير']);
    const unix = 'انظر (/home/sara/مستندات/تقرير نهائي.pdf) هنا';
    expect(units(unix)).toEqual(['/home/sara/مستندات/تقرير نهائي.pdf']);
    // In a path a name may hold spaces: it is one island, read from the right.
    expect(names(unix)).toEqual(['مستندات', 'تقرير نهائي']);
    const spaced = 'المسار: C:\\Users\\سارة\\Documents\\تقرير نهائي.docx';
    expect(units(spaced)).toEqual(['C:\\Users\\سارة\\Documents\\تقرير نهائي.docx']);
    expect(names(spaced)).toEqual(['سارة', 'تقرير نهائي']);
    // A name that already has its extension ends the path.
    expect(units('انسخ C:\\مجلد\\أ.txt إلى ملف.doc')).toEqual(['C:\\مجلد\\أ.txt']);
    // No extension within a few words: the path ends at the space.
    expect(units('افتح C:\\مجلد ثم اكتب الاسم')).toEqual(['C:\\مجلد']);
    const address = 'الموسوعة: https://ar.wikipedia.org/wiki/اللغة_العربية?القسم=تاريخ#أول';
    expect(units(address)).toEqual([address.slice(address.indexOf('https'))]);
    expect(names(address)).toEqual(['اللغة_العربية', 'القسم', 'تاريخ', 'أول']);
    // Shown left to right, the path is not an island, but its names still are.
    const value = 'https://example.org/عروض/الشتاء?page=2';
    expect(units(value, false)).toEqual([]);
    expect(names(value, false)).toEqual(['عروض', 'الشتاء']);
    // Not paths: a slash between two words, a fraction, a relative path that starts in Arabic.
    expect(units('و/أو 3/4 صور/شعار.png')).toEqual([]);
  });
});

describe('ranges and signed numbers (decision D-052)', () => {
  it('a range in text read from the right: two units, the hyphen stays with the sentence', () => {
    expect(units('الصفحات 10-20 من الفصل 3.')).toEqual(['10', '20']);
    expect(units('الدوام 8:00-16:00 يومياً.')).toEqual(['8:00', '16:00']);
    expect(units('موسم 2024-2025 (3-1)')).toEqual(['2024', '2025', '3', '1']);
    expect(units('خصم 10%-20% اليوم')).toEqual(['10%', '20%']);
  });

  it('a date, a phone number, a code and a sum are not ranges', () => {
    expect(units('التاريخ 2026-12-05 هنا')).toEqual(['2026-12-05']);
    expect(units('ردمك 978-0-1234-5678-7')).toEqual(['978-0-1234-5678-7']);
    expect(units('اليوم 05-12 والهاتف 011-4567890')).toEqual(['05-12', '011-4567890']);
    expect(units('الناتج 5-3=2 هنا')).toEqual(['5-3=2']);
    expect(units('استخدم [0-9]+ هنا')).toEqual(['[0-9]+']);
    expect(findRanges('10-20').map((r) => r.parts.length)).toEqual([2]);
  });

  it('in text read from the left a range is not split: it reads as typed with the words around it', () => {
    expect(units('Pages 10-20 of الفصل', false)).toEqual([]);
    expect(units('10-20 الفصل', false)).toEqual(['10-20']);
  });

  it('in text read from the right a number with its sign is not a unit: the sign is drawn on its right', () => {
    // Decision D-057: left to the Unicode rules, the
    // sign comes first for a reader from the right.
    expect(units('درجة الحرارة من -5 إلى +40.')).toEqual([]);
    // The percent sign stays after the digits, as in 95%: only the minus is the sentence's.
    expect(units('النسبة 95% والخصم -15%.')).toEqual(['95%', '15%']);
    expect(units('الرصيد -1,250.50 ريال.')).toEqual([]);
    expect(units('درجة الحرارة من -٥ إلى +٤٠.')).toEqual([]);
    expect(isSignedNumber('من -5 إلى', { from: 3, to: 5 })).toBe(true);
    // Not a number with its sign: a phone number, a date, an option, an amount.
    expect(units('الهاتف +966 50 123 4567.')).toEqual(['+966 50 123 4567']);
    expect(units('التاريخ 2026-12-05 والخيار --save والمبلغ $50')).toEqual([
      '2026-12-05',
      '--save',
      '$50',
    ]);
  });

  it('in text read from the left a number keeps its sign in front, as typed', () => {
    expect(units('Value مكتمل -15 ok', false)).toEqual(['-15 ok']);
  });
});

describe('rtlIslands', () => {
  const islands = (text: string) => rtlIslands(text).map((s) => text.slice(s.from, s.to));

  it('one island per name: the names of a tag keep their order', () => {
    expect(islands('<رابط عنوان="https://example.org/دليل">')).toEqual(['رابط', 'عنوان', 'دليل']);
  });

  it('a name goes from its first right-to-left character to its last', () => {
    expect(islands('رقم-الطلب=12')).toEqual(['رقم-الطلب']);
    expect(islands('/a/تقرير_نهائي.pdf')).toEqual(['تقرير_نهائي']);
  });

  it('what is between two quotes is one name, spaces included', () => {
    expect(islands('<a title="عنوان الصفحة" x=\'قيمة أخرى\'>')).toEqual([
      'عنوان الصفحة',
      'قيمة أخرى',
    ]);
  });

  it('text with nothing right to left has none', () => {
    expect(islands('<a href="/help">')).toEqual([]);
  });
});

describe('contentRegions', () => {
  it('gives the content region first, then its units, at document positions', () => {
    const text = `${AR} 95%`;
    expect(contentRegions(text, 10, 'rtl')).toEqual([
      { from: 10, to: 10 + text.length, kind: 'content', direction: 'rtl' },
      { from: 15, to: 18, kind: 'unit', direction: 'ltr' },
    ]);
  });
});

// A line can be very long: a row of dots, a minified file, thousands of
// escapes. The work must grow with the length of the line and not with its
// square: each of these took seconds, and the window stood still that long.
describe('very long lines', () => {
  const LONG = 200_000;
  const MANY = 20_000;

  /** The result of `work`, which must not take longer than a text of this size may. */
  const quickly = <T>(work: () => T): T => {
    const start = performance.now();
    const result = work();
    expect(performance.now() - start).toBeLessThan(2000);
    return result;
  };

  it.each(['.', '!', ')', '(', '"', '<', ']'])(
    'a token before a long row of %s: the row is given back to the sentence',
    (ch) => {
      expect(quickly(() => tokens(`${AR} -15${ch.repeat(LONG)}`))).toEqual(['-15']);
      expect(quickly(() => tokens(`${AR} x${ch.repeat(LONG)}`))).toEqual([]);
    },
  );

  it('a token inside a long row of brackets, with partners and without', () => {
    const half = LONG / 2;
    expect(quickly(() => tokens(`${AR} ${'('.repeat(half)}-15${')'.repeat(half)}`))).toEqual([
      '-15',
    ]);
    expect(quickly(() => tokens(`${AR} ${'(['.repeat(half)}-15${'])'.repeat(half)}`))).toEqual([
      '-15',
    ]);
    // Opening brackets of one kind and closing ones of another: no pair at all.
    expect(quickly(() => tokens(`${AR} ${'('.repeat(half)}-15${']'.repeat(half)}`))).toEqual([
      '-15',
    ]);
    // The pairs inside the run stay in it.
    const calls = 'f(x)'.repeat(MANY);
    expect(quickly(() => tokens(`${AR} ${calls}.`))).toEqual([calls]);
  });

  it('a long word that only looks like the start of an address', () => {
    const spans = (text: string) => technicalSpans(text).map((s) => text.slice(s.from, s.to));
    const dotted = 'a.'.repeat(LONG / 2);
    // No "://" after it and no "@": not an address, however many letters could start one.
    expect(quickly(() => spans(`${AR} ${dotted} / @`))).toEqual([]);
    expect(quickly(() => spans(`${AR} ${'.'.repeat(LONG)} / @`))).toEqual([]);
    expect(quickly(() => spans(`${AR} ${'a@'.repeat(LONG / 2)} www.`))).toEqual([]);
    // With them it is one, from its first letter.
    expect(quickly(() => spans(`${AR} ${dotted}://x`))).toEqual([`${dotted}://x`]);
    expect(quickly(() => spans(`${AR} ${dotted}a@example.com`))).toEqual([
      `${dotted}a@example.com`,
    ]);
    // The punctuation after an address is the sentence's, a long row of it too.
    expect(quickly(() => spans(`${AR} /home/sara${'.'.repeat(LONG)}`))).toEqual(['/home/sara']);
    expect(quickly(() => spans(`${AR} www.example.com${')'.repeat(LONG)}`))).toEqual([
      'www.example.com',
    ]);
  });

  it('a long row after the start of a placeholder, a root or an e-mail address', () => {
    const spans = (text: string) => technicalSpans(text).map((s) => text.slice(s.from, s.to));
    // A placeholder is short: "%" and a long row of digits or flags is not one.
    expect(quickly(() => spans(`${AR} %${'0'.repeat(LONG)}`))).toEqual([]);
    expect(quickly(() => spans(`${AR} %1$${'-'.repeat(LONG)}`))).toEqual([]);
    expect(quickly(() => spans(`${AR} ${'%0'.repeat(LONG / 2)}`))).toEqual([]);
    expect(spans(`${AR} %1$s %-5d %08.3f %ld %@ {{count}}`)).toEqual([
      '%1$s',
      '%-5d',
      '%08.3f',
      '%ld',
      '%@',
      '{{count}}',
    ]);
    // A slash after white space and a long name with no slash after it: not a path.
    expect(quickly(() => spans(`${AR} /${'!'.repeat(LONG)}`))).toEqual([]);
    expect(quickly(() => spans(`${AR} ${' /!!!!'.repeat(MANY)}`))).toEqual([]);
    // An "@" and a long name with no dot in it: not an e-mail address.
    expect(quickly(() => spans(`${AR} a@${'-'.repeat(LONG)}`))).toEqual([]);
    expect(quickly(() => spans(`${AR} ${'a@-'.repeat(MANY)}`))).toEqual([]);
  });

  it('thousands of escapes that touch each other through letters are one unit', () => {
    const piece = `${AR} ${'ab\\n'.repeat(MANY)}`;
    const inline = Array.from({ length: MANY }, (_, i) => ({
      from: AR.length + 1 + i * 4 + 2,
      to: AR.length + 1 + i * 4 + 4,
    }));
    const regions = quickly(() => findUnits(piece, 0, inline, true));
    expect(regions.filter((r) => r.kind === 'unit')).toEqual([
      { from: AR.length + 1, to: piece.length, kind: 'unit', direction: 'ltr' },
    ]);
    expect(regions.filter((r) => r.kind === 'part')).toHaveLength(MANY);
  });

  it('thousands of tokens, ranges and escapes on one line', () => {
    expect(quickly(() => units(`${AR} ${'95% '.repeat(MANY)}`))).toHaveLength(MANY);
    expect(quickly(() => units(`${AR} ${'10-20 '.repeat(MANY)}`))).toHaveLength(2 * MANY);
    // A row of dots before the escapes is read once, not once for each escape.
    const piece = `${AR} ${'.'.repeat(LONG)}${'\\n.'.repeat(MANY)}`;
    const first = AR.length + 1 + LONG;
    const inline = Array.from({ length: MANY }, (_, i) => ({
      from: first + i * 3,
      to: first + i * 3 + 2,
    }));
    expect(
      quickly(() => findUnits(piece, 0, inline, true)).filter((r) => r.kind === 'unit'),
    ).toEqual([{ from: first, to: piece.length - 1, kind: 'unit', direction: 'ltr' }]);
  });

  it('thousands of tags on one line, with partners and without', () => {
    const open = '<a>'.repeat(MANY);
    // No closing tag has a partner: the tags stand as one unit, with no element.
    const loose = `${AR} ${open}${'</b>'.repeat(MANY)}`;
    expect(quickly(() => units(loose))).toEqual([loose.slice(AR.length + 1)]);
    const nested = `${AR} ${open}x${'</a>'.repeat(MANY)}`;
    expect(quickly(() => units(nested))).toEqual([nested.slice(AR.length + 1)]);
    const row = `${AR} ${'<b>x</b> '.repeat(MANY)}`;
    expect(quickly(() => units(row))).toHaveLength(MANY);
  });
});

describe('mergeSpans', () => {
  it('sorts spans and joins those that touch or overlap', () => {
    expect(
      mergeSpans([
        { from: 8, to: 9 },
        { from: 0, to: 3 },
        { from: 3, to: 5 },
        { from: 4, to: 6 },
      ]),
    ).toEqual([
      { from: 0, to: 6 },
      { from: 8, to: 9 },
    ]);
  });
});
