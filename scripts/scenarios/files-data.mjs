// Scenario files: data and translation files in JSON, XML and YAML.
// Text is written with String.raw, so a backslash here is a backslash in the file.

import { NBSP, PDF, RLM, RLO, ZWSP } from './chars.mjs';

const raw = String.raw;

// ---------------------------------------------------------------------------
// JSON

const storeCatalogue = raw`{
  "store": "متجر الواحة للإلكترونيات",
  "updated": "2026-12-05",
  "currency": "SAR",
  "contact": {
    "phone": "+966 11 234 5678",
    "email": "sales@alwaha.example",
    "website": "https://alwaha.example/عروض/الشتاء?page=2",
    "address": "شارع الملك فهد، مبنى 12، الدور 3، الرياض 11564",
    "hours": "من 9:00 AM إلى 10:30 PM",
    "invoices": "C:\\Users\\Sara\\Documents\\فواتير\\2026"
  },
  "products": [
    {
      "sku": "LAP-2026-015",
      "name": "حاسب محمول Lenovo ThinkPad X1",
      "description": "شاشة 14 بوصة، معالج Intel Core i7، ذاكرة 16GB، وزن 1.12 كجم.",
      "price": 6499.5,
      "offer": "خصم 15% حتى 2026-12-31",
      "tags": ["حاسب", "أعمال", "Lenovo", "جديد"],
      "inStock": true
    },
    {
      "sku": "PHN-2026-002",
      "name": "iPhone 17 Pro الجديد",
      "description": "يدعم شبكات 5G وتقنية Wi-Fi 7.",
      "price": 5199,
      "offer": null,
      "tags": ["هاتف", "Apple"],
      "inStock": false
    },
    {
      "sku": "ACC-2025-310",
      "name": "سماعة لاسلكية (ضمان سنتين)",
      "description": "تعمل من 10-20 ساعة، وتتحمل الحرارة من -15 إلى +45 درجة.",
      "price": 349.99,
      "offer": "اشترِ 2 واحصل على 1 مجاناً (2 + 1 = 3)",
      "tags": [],
      "inStock": true
    },
    {
      "sku": "SW-2026-044",
      "name": "دورة البرمجة بلغة C++ و C# و .NET",
      "description": "الإصدار v2.5.1 [جديد]، يُرسل الرابط إلى {userEmail} خلال 24 ساعة.",
      "price": 1250.5,
      "offer": "السعر 1,250.50 SAR أو 100 $ شهرياً",
      "tags": ["تعليم", "C++", "برمجة"],
      "inStock": true
    },
    {
      "sku": "BK-2024-007",
      "name": "كتاب «فن الخط العربي»",
      "description": "السعر ٤٩٫٥٠ ريالاً، عدد الصفحات ٣٢٠، الطبعة ٣.",
      "price": 49.5,
      "offer": "",
      "tags": ["كتب", "خط"],
      "inStock": true
    }
  ],
  "الفروع": [
    { "المدينة": "الرياض", "الهاتف": "011-234-5678", "مفتوح": true, "عدد الموظفين": 24 },
    { "المدينة": "جدة", "الهاتف": "012-345-6789", "مفتوح": true, "عدد الموظفين": 17 },
    { "المدينة": "الدمام", "الهاتف": "013-456-7890", "مفتوح": false, "عدد الموظفين": 0 }
  ],
  "shipping": {
    "freeAbove": 500,
    "rate": 1.5e1,
    "balance": -120.75,
    "note": "التوصيل خلال 3-5 أيام عمل. للاستفسار: support@alwaha.example أو @alwaha_store #عروض_الشتاء"
  }
}
`;

const appTranslations = raw`{
  "app": {
    "title": "رصف",
    "tagline": "محرر يجعل المحتوى العربي سهل القراءة والتحرير"
  },
  "greeting": "مرحباً {{name}}، لديك {{count}} رسالة جديدة.",
  "welcome_html": "اضغط <b>حفظ</b> ثم افتح <a href=\"/help\">المساعدة</a>.",
  "file_saved": "تم حفظ الملف {fileName} في {path}.",
  "copied": "تم نسخ %1$d من %2$d ملف إلى %3$s",
  "progress": "اكتمل {percent}% من التحميل",
  "price": "السعر: {price} ر.س",
  "error": {
    "network": "تعذّر الاتصال بالخادم (الرمز: {code}). حاول مرة أخرى بعد {seconds} ثانية.",
    "not_found": "الملف «{name}» غير موجود.",
    "permission": "ليس لديك صلاحية الكتابة في C:\\Program Files\\Rasf"
  },
  "items_zero": "لا توجد عناصر",
  "items_one": "عنصر واحد",
  "items_two": "عنصران",
  "items_few": "{{count}} عناصر",
  "items_many": "{{count}} عنصراً",
  "items_other": "{{count}} عنصر",
  "sender_first": "{name} أرسل لك رسالة جديدة",
  "number_first": "%d ملفات تم نسخها إلى المجلد",
  "tag_first": "<b>تنبيه:</b> لا يمكن التراجع عن هذا الإجراء.",
  "messages": "{count, plural, zero {لا رسائل} one {رسالة واحدة} two {رسالتان} few {# رسائل} many {# رسالة} other {# رسالة}}",
  "updated": "آخر تحديث: {date, date, medium} الساعة {time}",
  "two_lines": "السطر الأول\nالسطر الثاني\n\tسطر مزاح",
  "quote": "قال: \"أهلاً وسهلاً\" ثم غادر.",
  "escaped": "\u0645\u0631\u062d\u0628\u0627\u064b \u0628\u0643",
  "shortcut": "اضغط Ctrl+S للحفظ أو Ctrl+Shift+P لكل الأوامر",
  "starts_latin": "PDF هو التنسيق المطلوب للتقرير",
  "english_with_arabic": "Welcome to رصف, the editor for Arabic content",
  "english_only": "Settings",
  "emoji": "تم الحفظ بنجاح ✅ شكراً لك 🌙"
}
`;

// What a file looks like when it was typed with the keyboard left in Arabic,
// or pasted from a word processor: Arabic commas, Arabic-Indic digits and
// typographic quotes where JSON wants its own.
const typedOnArabicKeyboardJson = raw`{
  "الاسم": "سارة العتيبي"،
  "العمر": ٣٤,
  "الراتب": ١٢٬٥٠٠٫٧٥,
  “المدينة”: “الرياض”,
  "الهوايات": ["القراءة"، "السباحة"، "الرسم"],
  «القسم»: «المبيعات»,
  "ملاحظة": "الفاصلة ، والأرقام ٣٤ وعلامات «التنصيص» داخل النص سليمة"
}
`;

const brokenJson = raw`{
  "العنوان": "ملف فيه أخطاء في الصياغة",
  "الأول": "ينقص هذا السطر فاصلة في آخره"
  "الثاني": "هذا النص لم تُغلق علامة تنصيصه,
  "الثالث": [1, 2, 3,],
  "الرابع": { "مفتاح": "قيمة" ,
  "الخامس": صحيح
}
`;

// Two keys that look the same, a value that reads differently from how it is
// stored, and a name that hides its real ending. The file is valid JSON.
const hiddenCharactersJson = `{
  "user": "admin",
  "user${ZWSP}": "guest",
  "role": "${RLM}مدير${RLM}",
  "access": "level: ${RLO}nimda${PDF} only",
  "attachment": "invoice${RLO}fdp.exe",
  "fullName": "علي${NBSP}حسن",
  "clean": "هذا السطر ليس فيه أي حرف خفي"
}
`;

function minifiedJson() {
  const cities = ['الرياض', 'جدة', 'الدمام', 'مكة المكرمة', 'المدينة المنورة', 'أبها', 'تبوك'];
  const goods = ['حاسب محمول', 'هاتف ذكي', 'سماعة لاسلكية', 'شاشة 27 بوصة', 'لوحة مفاتيح عربية'];
  const orders = [];
  for (let i = 1; i <= 1200; i++) {
    orders.push({
      id: `ORD-2026-${String(i).padStart(5, '0')}`,
      customer: `عميل رقم ${i}`,
      city: cities[i % cities.length],
      item: `${goods[i % goods.length]} (${(i % 4) + 1} قطعة)`,
      total: Math.round((199 + ((i * 37) % 4800)) * 100) / 100,
      note: i % 3 === 0 ? `يُسلَّم قبل 2026-12-${String((i % 28) + 1).padStart(2, '0')}` : '',
      paid: i % 2 === 0,
    });
  }
  return JSON.stringify({ exported: '2026-12-05T10:30:00+03:00', orders });
}

const salesReport = raw`{
  "التقرير": "مبيعات الربع الرابع",
  "السنة": 2026,
  "الأشهر": {
    "أكتوبر": 184500.25,
    "نوفمبر": 201330,
    "ديسمبر": 96210.5
  },
  "أعلى منتج": "حاسب محمول Lenovo ThinkPad X1",
  "ملاحظات": ["زادت المبيعات 12% عن الربع الثالث", "أُغلق فرع الدمام مؤقتاً"]
}
`;

// ---------------------------------------------------------------------------
// XML

const androidStrings = raw`<?xml version="1.0" encoding="utf-8"?>
<resources xmlns:xliff="urn:oasis:names:tc:xliff:document:1.2">
    <!-- شاشة الدخول: النصوص التي يراها المستخدم أول مرة -->
    <string name="app_name">رصف</string>
    <string name="welcome">مرحباً <xliff:g id="name" example="سارة">%1$s</xliff:g>، لديك <xliff:g id="count">%2$d</xliff:g> رسالة جديدة.</string>
    <string name="terms">بالمتابعة أنت توافق على <b>الشروط</b> و<i>سياسة الخصوصية</i>.</string>
    <string name="search_replace">البحث &amp; الاستبدال</string>
    <string name="range">القيمة &lt; 10 أو &gt; 20</string>
    <string name="dont_show">لا تُظهر \'هذا\' مرة أخرى</string>
    <string name="english_term">الملف بصيغة <u>JSON</u> غير صالح.</string>
    <string name="version">الإصدار 2.5.1 (بناء 2026-12-05)</string>
    <string name="support">راسلنا على support@rasf.example أو اتصل بالرقم +966 11 234 5678</string>
    <string name="char_refs">&#1605;&#1585;&#1581;&#1576;&#1575;&#1611; &#x0628;&#x0643;</string>
    <string name="rich"><![CDATA[<p>نص <b>غامق</b> داخل قسم CDATA، و 3 < 5 هنا بلا ترميز.</p>]]></string>
    <string name="untranslated">Sign in with your account</string>
    <string name="empty"></string>

    <!-- صيغ الجمع الست في العربية -->
    <plurals name="files_count">
        <item quantity="zero">لا ملفات</item>
        <item quantity="one">ملف واحد</item>
        <item quantity="two">ملفان</item>
        <item quantity="few">%d ملفات</item>
        <item quantity="many">%d ملفاً</item>
        <item quantity="other">%d ملف</item>
    </plurals>

    <string-array name="week_days">
        <item>السبت</item>
        <item>الأحد</item>
        <item>الاثنين</item>
        <item>Tuesday</item>
        <item>الأربعاء</item>
    </string-array>
</resources>
`;

const articleXml = raw`<?xml version="1.0" encoding="UTF-8"?>
<?xml-stylesheet type="text/xsl" href="مقالة.xsl"?>
<مقالة xml:lang="ar" dir="rtl" رقم="42" حالة="مسودة">
  <عنوان>الكتابة من اليمين إلى اليسار في المحررات</عنوان>
  <مؤلف بريد="sara@example.org" دولة="السعودية">سارة العتيبي</مؤلف>
  <تاريخ>2026-12-05</تاريخ>
  <!-- الفقرات: جمل عربية بداخلها وسوم -->
  <فقرة>هذا نص <b>مهم</b> جداً، وفيه كلمة <code>JSON</code> في وسطه.</فقرة>
  <فقرة>يبدأ العمل الساعة 9:00 AM<br/>وينتهي الساعة 5:30 PM.</فقرة>
  <فقرة>اقرأ <رابط عنوان="https://example.org/دليل">الدليل الكامل</رابط> قبل البدء (نحو <b><i>10</i></b> دقائق).</فقرة>
  <p xml:lang="en">The word <em>مرحبا</em> means hello, and <em>شكراً</em> means thanks.</p>
  <فقرة>
    نص طويل يمتد على أكثر من سطر،
    سطره الثاني يبدأ بالعربية أيضاً،
    and its third line starts in English.
  </فقرة>
  <بيانات>
    <عنصر معرف="1" نوع="كتاب">فن الخط العربي</عنصر>
    <عنصر معرف="2" نوع="software">Rasf 1.0</عنصر>
    <عنصر معرف="3" نوع="خليط">نسخة 2.5.1 من Rasf</عنصر>
    <فارغ/>
  </بيانات>
  <ملاحظة><![CDATA[الشرط if (a < b && c > d) يُكتب هنا كما هو.]]></ملاحظة>
</مقالة>
`;

const newsFeed = raw`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>أخبار التقنية</title>
    <link>https://news.example/تقنية</link>
    <description>آخر أخبار البرمجة والمصادر المفتوحة باللغة العربية</description>
    <language>ar</language>
    <lastBuildDate>Sat, 05 Dec 2026 10:30:00 +0300</lastBuildDate>
    <atom:link href="https://news.example/feed.xml" rel="self" type="application/rss+xml"/>
    <item>
      <title>صدور النسخة 2.0 من محرر النصوص</title>
      <link>https://news.example/2026/12/%D9%85%D8%AD%D8%B1%D8%B1</link>
      <pubDate>Sat, 05 Dec 2026 09:15:00 +0300</pubDate>
      <category>برامج</category>
      <description>أعلن الفريق عن النسخة 2.0، وفيها دعم &quot;كامل&quot; للغة العربية &amp; الفارسية.</description>
    </item>
    <item>
      <title>Unicode 18: ما الجديد للخط العربي؟</title>
      <link>https://news.example/2026/11/unicode-18</link>
      <pubDate>Mon, 23 Nov 2026 18:00:00 +0300</pubDate>
      <category>معايير</category>
      <description>أضيف 12 حرفاً جديداً، منها 3 للغات تُكتب بالحرف العربي.</description>
    </item>
  </channel>
</rss>
`;

const legacyXml = raw`<?xml version="1.0" encoding="windows-1256"?>
<عملاء>
  <عميل رقم="1001">
    <الاسم>محمد بن عبدالله القحطاني</الاسم>
    <المدينة>الرياض</المدينة>
    <الرصيد>12500.75</الرصيد>
    <ملاحظة>عميل منذ 1998، يدفع بالتقسيط.</ملاحظة>
  </عميل>
  <عميل رقم="1002">
    <الاسم>فاطمة الزهراني</الاسم>
    <المدينة>جدة</المدينة>
    <الرصيد>-300</الرصيد>
    <ملاحظة>آخر طلب بتاريخ 2003/07/15.</ملاحظة>
  </عميل>
</عملاء>
`;

const wrongDeclarationXml = raw`<?xml version="1.0" encoding="windows-1256"?>
<رسالة>
  <من>قسم المحاسبة</من>
  <إلى>جميع الموظفين</إلى>
  <نص>هذا الملف محفوظ بترميز UTF-8، لكن سطره الأول يقول غير ذلك.</نص>
</رسالة>
`;

const typographicQuotesXml = raw`<?xml version="1.0" encoding="UTF-8"?>
<كتب>
  <كتاب عنوان=“فن الخط العربي” سنة="2024">منسوخ من برنامج كتابة غيّر علامتي التنصيص.</كتاب>
  <كتاب عنوان="تاريخ «الأندلس»" سنة="2021">علامات التنصيص داخل القيمة سليمة.</كتاب>
</كتب>
`;

const brokenXml = raw`<?xml version="1.0" encoding="UTF-8"?>
<قائمة>
  <بند>هذا البند سليم</بند>
  <بند>هذا البند لم يُغلق
  <بند>وهذا أُغلق بوسم آخر</عنصر>
  <بند خاصية=بلا_تنصيص>قيمة الخاصية بلا علامتي تنصيص</بند>
</قائمة>
`;

// ---------------------------------------------------------------------------
// YAML

const siteConfig = raw`# إعدادات الموقع، آخر تعديل 2026-12-05
site:
  title: مدونة الواحة
  description: "تقنية وبرمجة: مقالات ودروس"   # فيها نقطتان، لذلك هي بين علامتي تنصيص
  url: https://alwaha.example/مقالات
  language: ar
  direction: rtl
  founded: 2019-03-21
  version: 2.5.1

المؤلف:
  الاسم: سارة العتيبي
  البريد: sara@example.org
  الهاتف: "+966 50 123 4567"
  نبذة: 'مطوّرة واجهات، تكتب عن "تعريب" البرامج'

القائمة:
  - الرئيسية
  - من نحن
  - Blog
  - اتصل بنا   # آخر بند
  - عنوان: الأرشيف
    رابط: /archive/2026
    جديد: true

tags: [تقنية, برمجة, "YAML", تعريب, C++]
limits: { posts_per_page: 10, أقصى طول: 5000, ratio: -0.75 }

about: |
  فقرة أولى بالعربية على عدة أسطر.
  السطر الثاني فيه كلمة English في وسطه.
  The third line starts in English وينتهي بالعربية.

summary: >
  ملخص طويل يُطوى في سطر واحد عند القراءة،
  ويُكتب هنا على سطرين.

defaults: &defaults
  theme: light
  الخط: Noto Naskh Arabic
  comments: false

production:
  <<: *defaults
  comments: true
  cache: 3600

empty:
nothing: null
answer: "نعم"
time: 10:30
---
# مستند ثانٍ في الملف نفسه
title: ملحق
items: 3
`;

const dockerCompose = raw`# ملف تشغيل الخدمات، التعليقات بالعربية والبنية بالإنجليزية
services:
  web:
    image: nginx:1.27-alpine        # خادم الويب
    ports:
      - "8080:80"                   # المنفذ 8080 على الجهاز
    volumes:
      - ./site:/usr/share/nginx/html:ro
    environment:
      SITE_NAME: "مدونة الواحة"
      DEFAULT_LANG: ar              # اللغة الافتراضية
    depends_on: [db]
  db:
    image: postgres:17
    environment:
      POSTGRES_DB: blog
      POSTGRES_PASSWORD: change-me  # غيّر كلمة المرور قبل النشر!
    # القرص التالي يحفظ البيانات بعد إعادة التشغيل
    volumes:
      - db-data:/var/lib/postgresql/data
volumes:
  db-data: {}
`;

// Tabs, Arabic-Indic digits and an Arabic comma where YAML wants its own.
const typedOnArabicKeyboardYaml = [
  '# كُتب هذا الملف ولوحة المفاتيح عربية',
  'المنتج:',
  '\tالاسم: حاسب محمول',
  '\tاللون: فضي',
  'الكمية: ٢٥',
  'السعر: ٦٤٩٩٫٥',
  'الألوان: [أحمر، أخضر، أزرق]',
  'ملاحظة: "الأرقام ٢٥ والفاصلة ، داخل النص سليمة"',
  '',
].join('\n');

// ---------------------------------------------------------------------------

export const dataFiles = [
  {
    path: 'json/store-catalogue.json',
    about: 'A shop catalogue: Arabic values with English names, numbers, dates and addresses',
    text: storeCatalogue,
  },
  {
    path: 'json/app-translations.ar.json',
    about: 'A translation file: placeholders, tags, plural forms and escapes inside Arabic',
    text: appTranslations,
  },
  {
    path: 'json/typed-on-arabic-keyboard.json',
    about: 'Arabic commas, Arabic-Indic digits and typographic quotes used as JSON syntax',
    text: typedOnArabicKeyboardJson,
  },
  {
    path: 'json/broken.json',
    about: 'Syntax errors: a missing comma, an open string',
    text: brokenJson,
  },
  {
    path: 'json/hidden-characters.json',
    about: 'Valid JSON with invisible characters in keys and values',
    text: hiddenCharactersJson,
  },
  {
    path: 'json/orders-minified.json',
    about: 'One very long line: 1200 orders without a line break',
    text: minifiedJson(),
  },
  {
    path: 'json/تقرير المبيعات ٢٠٢٦.json',
    about: 'A file whose name is Arabic, with spaces and Arabic-Indic digits',
    text: salesReport,
  },
  {
    path: 'xml/strings.xml',
    about: 'Android strings: tags and placeholders inside sentences, the six plural forms',
    text: androidStrings,
  },
  {
    path: 'xml/article.xml',
    about: 'A document with Arabic element and attribute names and mixed content',
    text: articleXml,
  },
  {
    path: 'xml/news-feed.xml',
    about: 'An RSS feed with Arabic titles, dates and links',
    text: newsFeed,
  },
  {
    path: 'xml/customers-windows-1256.xml',
    about: 'A legacy file in Windows-1256 with CRLF, declared correctly',
    text: legacyXml,
    encoding: 'windows-1256',
    eol: 'crlf',
  },
  {
    path: 'xml/wrong-declaration.xml',
    about: 'Saved as UTF-8 while its declaration says windows-1256',
    text: wrongDeclarationXml,
  },
  {
    path: 'xml/typographic-quotes.xml',
    about: 'Curly quotes around an attribute value',
    text: typographicQuotesXml,
  },
  {
    path: 'xml/broken.xml',
    about: 'An unclosed tag and a mismatched closing tag',
    text: brokenXml,
  },
  {
    path: 'yaml/site-config.yaml',
    about: 'A site configuration: Arabic keys and values, lists, blocks, anchors, two documents',
    text: siteConfig,
  },
  {
    path: 'yaml/docker-compose.yaml',
    about: 'English structure with Arabic comments after the code',
    text: dockerCompose,
  },
  {
    path: 'yaml/typed-on-arabic-keyboard.yaml',
    about: 'Tab indentation, Arabic-Indic digits and an Arabic comma as YAML syntax',
    text: typedOnArabicKeyboardYaml,
  },
];
