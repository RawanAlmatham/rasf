// The wording of the site, in its two languages. The slogan stays Arabic in both (decision D-080).

export const REPO = 'https://github.com/qunaieer/rasf';
export const SLOGAN = 'رصفٌ يليق بالعربية';

/** The sample line of the comparison: the same characters in both rows. */
export const LINE = {
  key: '"note"',
  before: 'تم تحديث النظام (',
  inner: 'Python 3.12',
  after: ') بنسبة 95% بنجاح',
};

/** The marks an editor could add to force a direction. Rasf adds none. */
export const MARKS = ['RLM', 'LRM', 'RLE', 'RLI', 'PDF'];

export const FORMATS = ['JSON', 'XML', 'YAML', 'Markdown', 'TXT'];

/** The five themes, with one colour of each for its dot. */
export const THEME_DOTS = {
  rasf: '#2dd4bf',
  paper: '#e9dfc8',
  khuzama: '#b79ae0',
  sadu: '#c0392b',
  diriyah: '#b5804a',
};

export const STRINGS = {
  ar: {
    lang: 'ar',
    dir: 'rtl',
    name: 'رصف',
    title: 'رصف: رصفٌ يليق بالعربية',
    description:
      'محرر يعرض النص العربي داخل ملفاتك التقنية كما كُتب، ولا يغيّر في الملف حرفاً. مجاني ومفتوح المصدر.',
    other: { label: 'English', lang: 'en' },
    nav: {
      why: 'لماذا رصف',
      features: 'المزايا',
      download: 'التنزيل',
      guide: 'الدليل',
      source: 'مفتوح المصدر',
      about: 'حول',
    },
    skip: 'إلى المحتوى',
    pill: 'الإصدار التجريبي 1.0 · مجاني ومفتوح المصدر',
    headline: ['رصفٌ يليق', 'بالعربية'],
    sub: 'محرر يعرض النص العربي داخل ملفاتك التقنية كما كُتب، ولا يغيّر في الملف حرفاً.',
    get: {
      windows: 'تنزيل لويندوز',
      mac: 'تنزيل لـ macOS',
      linux: 'تنزيل لـ Linux',
      none: 'التنزيل',
    },
    others: 'أنظمة أخرى:',
    window: 'نافذة رصف وفيها ملف JSON: الصيغة من اليسار، وكل نص عربي من اليمين',
    float: {
      side: 'اتجاه كل سطر: يسار، تلقائي، يمين',
      sideAlt: 'مفاتيح الاتجاه في شريط رصف: يمين، تلقائي، يسار',
      same: 'الملف لم يتغيّر',
      zero: 'صفر محارف مضافة',
    },
    formats: 'الصيغ التي يفتحها رصف',
    why: {
      eyebrow: 'لماذا رصف',
      title: ['الجملة التي كتبتها،', 'بالترتيب الذي كتبتها به'],
      lead: 'حين تجتمع العربية والإنجليزية في سطر، تبدّل المحررات مواضع الكلمات. رصف يعرض كل نص في اتجاهه.',
      ordinary: 'محرر عادي',
      ordinaryNote: 'نصفا الجملة تبادلا المكان',
      rasf: 'رصف',
      rasfNote: 'كما كُتبت',
      fromRight: 'يُقرأ من اليمين',
      fromLeft: 'يُقرأ من اليسار',
    },
    features: {
      eyebrow: 'المزايا',
      title: 'ماذا يفعل رصف بملفك؟',
      same: {
        title: 'لا يغيّر فيه شيئاً',
        text: 'الاتجاه على الشاشة فقط. لا محارف خفية تُضاف، وما تحفظه بلا تعديل يطابق الأصل بايتاً ببايت.',
      },
      fields: {
        title: 'يحوّل القيم إلى حقول',
        text: 'في عرض الحقول تكتب داخل القيمة، والأقواس والفواصل وعلامات الاقتباس خارج يدك.',
        alt: 'عرض الحقول في ملف JSON: كل قيمة في مربع',
      },
      marks: {
        title: 'يكشف المحارف الخفية',
        text: 'علامات الاتجاه والمسافات غير المرئية تظهر بأسمائها، وتزيلها بضغطة.',
        alt: 'ملف فيه علامات اتجاه خفية، وكل علامة ظاهرة باسمها',
      },
      themes: {
        title: 'تصاميم واجهة مستوحاة من ألوان السعودية',
        text: 'خمس سمات، لكل منها وجه فاتح وآخر داكن.',
        names: { rasf: 'رصف', paper: 'ورق', khuzama: 'الخزامى', sadu: 'السدو', diriyah: 'الدرعية' },
        alt: 'نافذة رصف بسمة',
      },
    },
    download: {
      eyebrow: 'التنزيل',
      title: 'جرّبه على ملف من ملفاتك.',
      yours: 'نظامك',
      windows: {
        note: '10 و 11 · بلا صلاحيات مدير',
        main: 'تنزيل المثبّت',
        more: [['النسخة المحمولة (zip)', 'portable']],
      },
      mac: {
        note: 'Apple silicon و Intel',
        main: 'تنزيل لمعالجات Apple',
        more: [['لمعالجات Intel', 'macIntel']],
      },
      linux: {
        note: 'Ubuntu و Debian و Fedora وغيرها',
        main: 'تنزيل deb',
        more: [
          ['rpm', 'rpm'],
          ['AppImage', 'appimage'],
        ],
      },
      note: 'مجاني · رخصة MIT · بلا حساب · الأزرار تشير دائماً إلى أحدث إصدار',
      version: 'أحدث إصدار:',
      all: 'كل الملفات وبصماتها',
    },
    cards: {
      guide: {
        label: 'الدليل',
        title: 'من التثبيت إلى آخر اختصار، في عشر دقائق.',
        text: 'لكل ميزة: المشكلة ثم الحل، بصور من التطبيق.',
        link: 'اقرأ الدليل',
      },
      source: {
        label: 'مفتوح المصدر',
        title: 'الشيفرة كلها على GitHub.',
        text: 'رخصة MIT. يعمل بلا إنترنت، وملفاتك لا تغادر حاسوبك.',
        link: 'افتح المستودع',
      },
      about: {
        label: 'حول',
        title: 'لماذا «رصف»؟',
        text: 'الرَّصْف ضمُّ الحجارة حتى تستوي طريقاً. ورصف يفعل ذلك بالسطور.',
        by: 'طوّره فارس القنيعير',
      },
    },
    footer: 'رخصة MIT',
    guide: {
      title: 'دليل رصف',
      contents: 'المحتويات',
      back: 'الصفحة الرئيسية',
      skipHeading: 'المحتويات',
    },
  },

  en: {
    lang: 'en',
    dir: 'ltr',
    name: 'Rasf',
    title: 'Rasf: an editor worthy of Arabic',
    description:
      'Rasf shows the Arabic text inside your technical files the way it was written, and never changes a byte of the file. Free and open source.',
    other: { label: 'العربية', lang: 'ar' },
    nav: {
      why: 'Why Rasf',
      features: 'Features',
      download: 'Download',
      guide: 'Guide',
      source: 'Open source',
      about: 'About',
    },
    skip: 'Skip to the content',
    pill: 'Version 1.0 beta · free and open source',
    headline: ['An editor worthy', 'of Arabic'],
    sub: 'Rasf shows the Arabic text inside your technical files the way it was written, and never changes a byte of the file.',
    get: {
      windows: 'Download for Windows',
      mac: 'Download for macOS',
      linux: 'Download for Linux',
      none: 'Download',
    },
    others: 'Other systems:',
    window:
      'The Rasf window with an XML file: the syntax reads from the left, each Arabic text from the right',
    float: {
      side: 'The side of every line: Left, Auto, Right',
      sideAlt: 'The direction switch in the Rasf strip: Left, Auto, Right',
      same: 'The file has not changed',
      zero: 'Zero characters added',
    },
    formats: 'The formats Rasf opens',
    why: {
      eyebrow: 'Why Rasf',
      title: ['The sentence you wrote,', 'in the order you wrote it'],
      lead: 'When Arabic and English meet on one line, editors move the words around. Rasf shows each text in its own direction.',
      ordinary: 'An ordinary editor',
      ordinaryNote: 'the two halves of the sentence changed places',
      rasf: 'Rasf',
      rasfNote: 'as it was written',
      fromRight: 'read from the right',
      fromLeft: 'read from the left',
    },
    features: {
      eyebrow: 'Features',
      title: 'What does Rasf do to your file?',
      same: {
        title: 'It changes nothing in it',
        text: 'Direction is on the screen only. No hidden characters are added, and a file saved without edits is the original, byte for byte.',
      },
      fields: {
        title: 'It turns values into fields',
        text: 'In the Fields view you type inside the value. Brackets, commas and quotes stay out of your way.',
        alt: 'The Fields view in a YAML file: every value in a box',
      },
      marks: {
        title: 'It shows the hidden characters',
        text: 'Direction marks and invisible spaces appear by name, and one press removes them.',
        alt: 'A file with hidden direction marks, each one shown by its name',
      },
      themes: {
        title: 'Interface themes inspired by the colours of Saudi Arabia',
        text: 'Five themes, each with a light face and a dark one.',
        names: {
          rasf: 'Rasf',
          paper: 'Paper',
          khuzama: 'Khuzama',
          sadu: 'Sadu',
          diriyah: 'Diriyah',
        },
        alt: 'The Rasf window in the theme',
      },
    },
    download: {
      eyebrow: 'Download',
      title: 'Try it on one of your own files.',
      yours: 'Your system',
      windows: {
        note: '10 and 11 · no administrator rights',
        main: 'Download the installer',
        more: [['Portable version (zip)', 'portable']],
      },
      mac: {
        note: 'Apple silicon and Intel',
        main: 'Download for Apple silicon',
        more: [['For Intel Macs', 'macIntel']],
      },
      linux: {
        note: 'Ubuntu, Debian, Fedora and others',
        main: 'Download deb',
        more: [
          ['rpm', 'rpm'],
          ['AppImage', 'appimage'],
        ],
      },
      note: 'Free · MIT licence · no account · the buttons always point at the newest release',
      version: 'Newest release:',
      all: 'All files and their checksums',
    },
    cards: {
      guide: {
        label: 'Guide',
        title: 'From installing to the last shortcut, in ten minutes.',
        text: 'For every feature: the problem, then the answer, with pictures of the app.',
        link: 'Read the guide',
      },
      source: {
        label: 'Open source',
        title: 'All of the code is on GitHub.',
        text: 'MIT licence. It works offline, and your files never leave your computer.',
        link: 'Open the repository',
      },
      about: {
        label: 'About',
        title: 'Why “Rasf”?',
        text: 'In Arabic, rasf is laying stones side by side until they make a road. Rasf does that with lines of text.',
        by: 'Made by Fares Al-Qunaieer',
      },
    },
    footer: 'MIT licence',
    guide: {
      title: 'Rasf user guide',
      contents: 'Contents',
      back: 'Home page',
      skipHeading: 'Contents',
    },
  },
};
