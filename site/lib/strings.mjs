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

/** Examples of what Rasf opens: any text file opens, these are the ones it knows best. */
export const FORMATS = ['JSON', 'XML', 'YAML', 'Markdown', 'TXT'];

/** The five themes, with one colour of each for its dot. */
export const THEME_DOTS = {
  rasf: '#2dd4bf',
  paper: '#e9dfc8',
  khuzama: '#b79ae0',
  sadu: '#c0392b',
  diriyah: '#b5804a',
};

/** The site of the author, linked from his name. */
export const AUTHOR_SITE = 'https://www.qunaieer.com';

export const STRINGS = {
  ar: {
    lang: 'ar',
    dir: 'rtl',
    name: 'رصف',
    title: 'رصف: رصفٌ يليق بالعربية',
    description:
      'محرر للملفات النصية يراعي طبيعة العربية، ويتيح التحرير متعدد الاتجاهات دون الإخلال ببنية النصوص. مجاني ومفتوح المصدر.',
    other: { label: 'English', lang: 'en' },
    nav: {
      why: 'لماذا رصف',
      features: 'المزايا',
      download: 'التحميل',
      guide: 'الدليل',
      source: 'مفتوح المصدر',
      about: 'حول',
    },
    skip: 'إلى المحتوى',
    menu: { open: 'افتح القائمة', close: 'أغلق القائمة' },
    pill: 'الإصدار التجريبي 1.0 · مجاني ومفتوح المصدر',
    headline: ['رصفٌ يليق', 'بالعربية'],
    sub: 'محرر للملفات النصية يراعي طبيعة العربية، ويتيح التحرير متعدد الاتجاهات دون الإخلال ببنية النصوص.',
    systems: { windows: 'ويندوز', mac: 'ماك', linux: 'لينكس' },
    get: {
      windows: 'تحميل لويندوز',
      mac: 'تحميل لماك',
      linux: 'تحميل للينكس',
      none: 'التحميل',
    },
    others: 'أنظمة أخرى:',
    and: (names) => names.join(' و'),
    window: 'نافذة رصف وفيها ملف JSON: الصيغة من اليسار، وكل نص عربي من اليمين',
    float: {
      side: 'اتجاه كل سطر: يسار، تلقائي، يمين',
      sideAlt: 'مفاتيح الاتجاه في شريط رصف: يمين، تلقائي، يسار',
    },
    formats: 'أمثلة لما يفتحه رصف',
    moreFormats: 'وغيرها',
    why: {
      eyebrow: 'لماذا رصف؟',
      title: ['نصك كما كتبته،', 'بالترتيب الذي أردته'],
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
      title: 'ما يقدّمه رصف للنص العربي',
      list: [
        {
          title: 'التحديد لا يتقطّع',
          text: 'حدّد نصاً يجمع العربية والإنجليزية فيبقى التحديد قطعة واحدة كما تراه، وتتحرك الأسهم وHome وEnd حيث تتوقع.',
        },
        {
          title: 'لغة الكتابة تتبع المؤشر',
          text: 'ضع المؤشر في كلمة عربية تكتب بالعربية، وفي كلمة إنجليزية تكتب بالإنجليزية، دون تبديل لوحة المفاتيح. وعلَم صغير على المؤشر يدلّك على لغة الحرف التالي.',
        },
        {
          title: 'بحث يفهم العربية',
          text: 'يتجاهل التشكيل وأشكال الألف والهمزة والتطويل، ويعامل التاء المربوطة كالهاء والألف المقصورة كالياء.',
        },
        {
          title: 'الأرقام كما تريد',
          text: 'بضغطة تختار ما تكتبه: 123 أو ١٢٣، أياً كان ما تعطيه لوحة المفاتيح.',
        },
        {
          title: 'جهة لكل سطر',
          text: 'يسار أو تلقائي أو يمين: السطر العربي من اليمين والإنجليزي من اليسار، أو كل الأسطر في جهة واحدة.',
        },
        {
          title: 'تنبيهات تحمي الملف',
          text: 'فاصلة عربية «،» أو أرقام عربية حيث تلزم الصيغة علاماتها: يعلّمها رصف، ويُصلح أغلبها بضغطة.',
        },
      ],
      fields: {
        title: 'يحوّل القيم إلى حقول',
        text: 'في عرض الحقول تصبح كل قيمة مربعاً تكتب فيه، فيسهل تعديل القيم العربية، وتبقى الأقواس والفواصل وعلامات الاقتباس بعيدة عن يدك.',
        alt: 'عرض الحقول في ملف JSON: كل قيمة في مربع',
      },
      // The small picture of a warning: what is there, and what the format expects.
      warn: { message: 'فاصلة عربية «،» والمتوقع «,»', fix: 'إصلاح' },
      same: {
        title: 'لا يغيّر في ملفك شيئاً',
        text: 'بعض المحررات تضيف علامات اتجاه خفية لتجميل العرض، فتتغير القيم ويتعطل ما يقرأ الملف. رصف يضبط الاتجاه على الشاشة فقط، وما تحفظه دون تعديل يطابق الأصل بايتاً ببايت.',
        zero: 'علامات خفية لا يضيفها رصف أبداً',
        names: {
          RLM: 'علامة من اليمين إلى اليسار',
          LRM: 'علامة من اليسار إلى اليمين',
          RLE: 'بداية تضمين من اليمين إلى اليسار',
          RLI: 'بداية عزل من اليمين إلى اليسار',
          PDF: 'نهاية التضمين (ليست صيغة الملفات)',
        },
      },
      marks: {
        title: 'يكشف المحارف الخفية',
        text: 'النص المنسوخ من Word أو الويب أو تطبيقات المراسلة يحمل أحياناً علامات لا تُرى، فيفشل البحث أو المقارنة دون سبب ظاهر. رصف يُظهرها بأسمائها، ويزيلها بضغطة.',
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
      eyebrow: 'التحميل',
      title: 'جرّب رصف الآن',
      yours: 'نظامك',
      windows: {
        note: 'ويندوز 10 و11 · لا يحتاج صلاحيات المدير',
        main: 'تحميل المثبّت',
        more: [['النسخة المحمولة (zip)', 'portable']],
      },
      mac: {
        note: 'معالجات Apple وIntel',
        main: 'تحميل لمعالجات Apple',
        more: [['لمعالجات Intel', 'macIntel']],
      },
      linux: {
        note: 'Ubuntu وDebian وFedora وغيرها',
        main: 'تحميل حزمة deb',
        more: [
          ['حزمة rpm', 'rpm'],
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
        title: 'دليل استخدام رصف',
        text: 'جولة سريعة في التطبيق.',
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
        by: 'طوّره',
        author: 'فارس القنيعير',
      },
    },
    footer: 'رخصة MIT',
    signing: {
      title: 'سياسة توقيع الشيفرة',
      download:
        'توقيع الشيفرة لملفات ويندوز مجاني من SignPath.io، والشهادة من SignPath Foundation.',
    },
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
      'A text editor that respects how Arabic works: edit in both directions without breaking the structure of your text. Free and open source.',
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
    menu: { open: 'Open the menu', close: 'Close the menu' },
    pill: 'Version 1.0 beta · free and open source',
    headline: ['An editor worthy', 'of Arabic'],
    sub: 'A text editor that respects how Arabic works: edit in both directions without breaking the structure of your text.',
    systems: { windows: 'Windows', mac: 'macOS', linux: 'Linux' },
    get: {
      windows: 'Download for Windows',
      mac: 'Download for macOS',
      linux: 'Download for Linux',
      none: 'Download',
    },
    others: 'Other systems:',
    and: (names) => [names.slice(0, -1).join(', '), names.at(-1)].join(' and '),
    window:
      'The Rasf window with an XML file: the syntax reads from the left, each Arabic text from the right',
    float: {
      side: 'The side of every line: Left, Auto, Right',
      sideAlt: 'The direction switch in the Rasf strip: Left, Auto, Right',
    },
    formats: 'Examples of what Rasf opens',
    moreFormats: 'and more',
    why: {
      eyebrow: 'Why Rasf?',
      title: ['Your text as you wrote it,', 'in the order you meant'],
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
      title: 'What Rasf does for Arabic text',
      list: [
        {
          title: 'Selection stays in one piece',
          text: 'Select across Arabic and English and the selection stays one piece, as you see it. The arrows, Home and End go where you expect.',
        },
        {
          title: 'The keyboard follows the caret',
          text: 'Put the caret in an Arabic word and you type Arabic; in an English word, English. No switching the keyboard. A small flag on the caret shows the language of the next letter.',
        },
        {
          title: 'Search that knows Arabic',
          text: 'It can ignore diacritics, the forms of alef and hamza, and tatweel, and treat teh marbuta as heh and alef maksura as yeh.',
        },
        {
          title: 'Your choice of digits',
          text: 'One click chooses what you type: 123 or ١٢٣, whatever the keyboard gives.',
        },
        {
          title: 'A side for every line',
          text: 'Left, Auto or Right: Arabic lines from the right and English lines from the left, or every line on one side.',
        },
        {
          title: 'Warnings that protect the file',
          text: 'An Arabic comma «،» or Arabic digits where the format needs its own are marked, and most are fixed in one click.',
        },
      ],
      fields: {
        title: 'It turns values into fields',
        text: 'In the Fields view every value becomes a box you type in, so Arabic values are easy to edit, and brackets, commas and quotes stay out of your way.',
        alt: 'The Fields view in a YAML file: every value in a box',
      },
      warn: { message: 'Arabic comma “،” where “,” is expected', fix: 'Fix' },
      same: {
        title: 'It changes nothing in your file',
        text: 'Some editors add hidden direction marks to make the display look right, which changes the values and breaks whatever reads the file. Rasf sets direction on the screen only, and a file saved without edits is the original, byte for byte.',
        zero: 'Hidden marks Rasf never adds',
        names: {
          RLM: 'Right-to-left mark',
          LRM: 'Left-to-right mark',
          RLE: 'Right-to-left embedding',
          RLI: 'Right-to-left isolate',
          PDF: 'Pop directional formatting (not the file type)',
        },
      },
      marks: {
        title: 'It shows the hidden characters',
        text: 'Text copied from Word, the web or a messaging app sometimes carries characters you cannot see, and search or comparison fails for no visible reason. Rasf shows them by name and removes them in one click.',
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
      title: 'Try Rasf now',
      yours: 'Your system',
      windows: {
        note: 'Windows 10 and 11 · no administrator rights',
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
        main: 'Download the deb package',
        more: [
          ['rpm package', 'rpm'],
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
        title: 'The Rasf user guide',
        text: 'A quick tour of the app.',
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
        by: 'Developed by',
        author: 'Fares Al-Qunaieer',
      },
    },
    footer: 'MIT licence',
    signing: {
      title: 'Code signing policy',
      download:
        'Free code signing of the Windows files provided by SignPath.io, certificate by SignPath Foundation.',
    },
    guide: {
      title: 'Rasf user guide',
      contents: 'Contents',
      back: 'Home page',
      skipHeading: 'Contents',
    },
  },
};
