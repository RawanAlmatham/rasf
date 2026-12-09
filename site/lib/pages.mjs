// The pages of the site as HTML: the landing page, the user guide and the code signing policy,
// each in Arabic and English.
import { markdown } from './markdown.mjs';
import {
  AUTHOR_SITE,
  FORMATS,
  LINE,
  MARKS,
  REPO,
  SLOGAN,
  STRINGS,
  THEME_DOTS,
} from './strings.mjs';

// The page of the releases, newest first: where a download leads until the script has the file itself.
const RELEASES = `${REPO}/releases`;
/**
 * A visit counter that sets no cookies and respects Do Not Track (Umami), loaded only
 * when the build is given its website id (RASF_ANALYTICS, docs/site.md, D-086).
 */
const COUNTER = 'https://cloud.umami.is/script.js';
const counter = () => {
  const id = globalThis.process?.env?.RASF_ANALYTICS ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return '';
  return `
<script defer src="${COUNTER}" data-website-id="${id}" data-do-not-track="true"></script>`;
};
const escape = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Where each page lives under the root of the site. */
export const PATHS = {
  ar: { home: '', guide: 'guide/', signing: 'code-signing/' },
  en: { home: 'en/', guide: 'en/guide/', signing: 'en/code-signing/' },
};

/** The window pictures the pages use, by language. They are in site/img (see docs/site.md). */
export const PICTURES = {
  ar: {
    window: 'theme-rasf-light',
    side: { x: 524, y: 4, w: 194, h: 40 },
    fields: ['fields-ar', { x: 84, y: 130, w: 640, h: 300 }],
    digits: { x: 164, y: 5, w: 174, h: 38 },
    keyboard: { x: 348, y: 5, w: 172, h: 38 },
    switch: { x: 530, y: 5, w: 180, h: 38 },
  },
  en: {
    window: 'xml-en',
    side: { x: 852, y: 4, w: 196, h: 40 },
    fields: ['fields-yaml-en', { x: 60, y: 125, w: 640, h: 300 }],
    digits: { x: 1236, y: 5, w: 172, h: 38 },
    keyboard: { x: 1055, y: 5, w: 170, h: 38 },
    switch: { x: 856, y: 5, w: 190, h: 38 },
  },
  marks: ['marks-ar', { x: 1228, y: 97, w: 333, h: 112 }],
  themes: ['paper', 'khuzama', 'sadu'],
};
/** The whole window, without the dark edge the capture leaves around it. */
const WHOLE = { x: 8, y: 1, w: 1555, h: 1037 };

/** A piece of a window picture, kept in proportion at any width. */
const crop = (src, alt, { x, y, w, h }, eager = false) =>
  `<span class="crop" style="--x:${x};--y:${y};--w:${w};--h:${h}"><img src="${src}" alt="${escape(alt)}" width="1571" height="1046"${eager ? '' : ' loading="lazy"'}></span>`;

// Before the first paint: which system the visitor is on, so that its download stands out.
const DETECT = `(function(){var n=navigator,u=n.userAgent||'',p=(n.userAgentData&&n.userAgentData.platform)||n.platform||'',o='none';if(!/Android|iPhone|iPad|iPod|Mobile/i.test(u)){if(/Win/i.test(p))o='windows';else if(/Mac/i.test(p))o=n.maxTouchPoints>1?'none':'mac';else if(/Linux|X11|CrOS/i.test(p))o='linux'}document.documentElement.setAttribute('data-os',o)})()`;

const head = (s, root, title, here, there) => `<!doctype html>
<html lang="${s.lang}" dir="${s.dir}" data-os="none">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<meta name="description" content="${escape(s.description)}">
<meta name="theme-color" content="#06161b">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(s.description)}">
<meta property="og:type" content="website">
<link rel="icon" href="${root}img/rasf-icon.svg" type="image/svg+xml">
<link rel="alternate" hreflang="${s.lang}" href="${root}${here}">
<link rel="alternate" hreflang="${s.other.lang}" href="${root}${there}">
<link rel="preload" href="${root}assets/fonts/readex-pro-${s.lang === 'ar' ? 'arabic' : 'latin'}-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${root}assets/style.css">
<script>${DETECT}</script>${counter()}
</head>`;

const header = (s, root, page) => {
  const home = `${root}${PATHS[s.lang].home}`;
  const to = (id) => (page === 'home' ? `#${id}` : `${home}#${id}`);
  const guide = `${root}${PATHS[s.lang].guide}`;
  return `<a class="skip" href="#main">${s.skip}</a>
<header class="top">
  <a class="logo" href="${page === 'home' ? '#top' : home || './'}"><img src="${root}img/rasf-symbol.svg" alt="" width="30" height="30">${s.name}</a>
  <nav id="menu" aria-label="${s.name}">
    <a href="${to('why')}">${s.nav.why}</a>
    <a href="${to('features')}">${s.nav.features}</a>
    <a href="${to('download')}">${s.nav.download}</a>
    <a href="${guide}"${page === 'guide' ? ' aria-current="page"' : ''}>${s.nav.guide}</a>
    <a href="${to('source')}">${s.nav.source}</a>
    <a href="${to('about')}">${s.nav.about}</a>
  </nav>
  <a class="lang" data-umami-event="language" lang="${s.other.lang}" hreflang="${s.other.lang}" href="${root}${PATHS[s.other.lang][page]}">${s.other.label}</a>
  <a class="get" href="${to('download')}">${s.nav.download}</a>
  <button class="burger" type="button" aria-controls="menu" aria-expanded="false" aria-label="${s.menu.open}" data-open="${s.menu.open}" data-close="${s.menu.close}"><i></i><i></i><i></i></button>
  <div class="scrim" aria-hidden="true"></div>
</header>`;
};

const footer = (s, root) =>
  `<footer class="foot"><span>${s.name}</span><b lang="ar" dir="rtl">${SLOGAN}</b><span>${s.footer} · 2026</span><a href="${root}${PATHS[s.lang].signing}">${s.signing.title}</a></footer>`;

const line = (isolated) =>
  isolated
    ? `<span dir="ltr"><span class="k">${LINE.key}</span>: "<bdi dir="rtl" class="rr">${LINE.before}<bdi dir="ltr" class="rl">${LINE.inner}</bdi>${LINE.after}</bdi>",</span>`
    : `<span dir="ltr" class="flat">${LINE.key}: "${LINE.before}${LINE.inner}${LINE.after}",</span>`;

const marks = (s) =>
  `<div class="marks"><span class="zero">${s.features.same.zero}</span>${MARKS.map((mark) => `<abbr class="mark" dir="ltr" lang="en" title="${escape(s.features.same.names[mark])}">${mark}</abbr>`).join('')}</div>`;

/** The features of the landing page: the comparison first, then a tile for each feature. */
function features(s, p, img) {
  const f = s.features;
  const [selection, keyboard, search, digits, side, warnings] = f.list;
  // A small picture for a tile: a piece of the real window, or the feature drawn in a line of text.
  const bar = (piece, alt = '') => `<div class="show bar">${crop(img(p.window), alt, piece)}</div>`;
  const picture = ([name, piece], alt) =>
    `<div class="show pic">${crop(img(name), alt, piece)}</div>`;
  const city = (name) => `"<bdi dir="rtl">${name}</bdi>"`;
  const show = {
    selection: `<div class="show"><code dir="ltr">"<bdi dir="rtl">نظام <mark>إدارة <bdi dir="ltr">Projects</bdi> الجديد</mark></bdi>"</code></div>`,
    search: `<div class="show find" lang="ar" dir="rtl"><span class="box">مدرسه</span><span>في <mark>مَدْرَسَةٍ</mark> قريبة</span></div>`,
    warnings: `<div class="show warn"><code dir="ltr">[${city('الرياض')}<u>،</u> ${city('جدة')}]</code><span class="tip"><span>${f.warn.message}</span><b>${f.warn.fix}</b></span></div>`,
    same: `<div class="show">${marks(s)}</div>`,
  };
  const tile = (size, art, item) =>
    `<li class="glass tile${size}">${art}<div class="say"><h3>${item.title}</h3><p>${item.text}</p></div></li>`;
  const names = Object.entries(THEME_DOTS)
    .map(([id, colour]) => `<li><i style="background:${colour}"></i>${f.themes.names[id]}</li>`)
    .join('');
  const fan = PICTURES.themes
    .map(
      (id) =>
        `<div class="win">${crop(img(`theme-${id}-light`), `${f.themes.alt} ${f.themes.names[id]}`, WHOLE)}</div>`,
    )
    .join('');

  return `<ul class="bento">
    <li class="glass tile wide first" id="why">
      <div class="head"><div><i class="dash"></i><h3>${s.why.title[0]} <span class="grad">${s.why.title[1]}</span></h3></div><p>${s.why.lead}</p></div>
      <div class="twice">
        <div class="row"><div class="who">${s.why.ordinary}<small>${s.why.ordinaryNote}</small></div><div class="code">${line(false)}</div></div>
        <div class="row ok"><div class="who">${s.why.rasf}<small>${s.why.rasfNote}</small></div><div class="code">${line(true)}</div></div>
        <p class="legend"><span><i></i>${s.why.fromRight}</span><span><i></i>${s.why.fromLeft}</span></p>
      </div>
    </li>
    ${tile(' half tall', show.selection, selection)}
    ${tile(' half tall', bar(p.keyboard), keyboard)}
    ${tile('', show.search, search)}
    ${tile('', bar(p.digits), digits)}
    ${tile('', bar(p.switch, s.float.sideAlt), side)}
    ${tile('', show.warnings, warnings)}
    ${tile(' two across', picture(p.fields, f.fields.alt), f.fields)}
    ${tile(' half across', show.same, f.same)}
    ${tile(' half across', picture(PICTURES.marks, f.marks.alt), f.marks)}
    <li class="glass tile wide across fans"><div class="say"><i class="dash"></i><h3>${f.themes.title}</h3><p>${f.themes.text}</p><ul class="names">${names}</ul></div><div class="fan">${fan}</div></li>
  </ul>`;
}

/** The landing page. `root` is the way from the page back to the root of the site. */
export function landing(lang, root) {
  const s = STRINGS[lang];
  const p = PICTURES[lang];
  const img = (name) => `${root}img/${name}.png`;
  const f = s.features;
  const d = s.download;
  const system = (os, asset) => `
    <div class="os" data-os="${os}" data-yours="${d.yours}">
      <b>${s.systems[os]}</b><span>${d[os].note}</span>
      <a class="go" data-asset="${asset}" data-umami-event="download" data-umami-event-file="${asset}" href="${RELEASES}">${d[os].main}</a>
      ${d[os].more.length ? `<p class="more">${d[os].more.map(([label, key]) => `<a data-asset="${key}" data-umami-event="download" data-umami-event-file="${key}" href="${RELEASES}">${label}</a>`).join('')}</p>` : ''}
    </div>`;
  // The systems the big button is not for, as a phrase: "macOS and Linux".
  const others = (mine) =>
    s.and(
      ['windows', 'mac', 'linux']
        .filter((os) => os !== mine)
        .map((os) => `<a href="#download">${s.systems[os]}</a>`),
    );

  return `${head(s, root, s.title, PATHS[lang].home, PATHS[s.other.lang].home)}
<body class="home">
<div class="page" id="top">
<div class="glow g1"></div><div class="glow g2"></div>
${header(s, root, 'home')}
<main id="main">
<section class="hero">
  <div class="text">
    <span class="pill"><i></i>${s.pill}</span>
    <h1>${s.headline[0]} <span class="grad">${s.headline[1]}</span></h1>
    ${lang === 'ar' ? '' : `<p class="slogan" lang="ar" dir="rtl">${SLOGAN}</p>`}
    <p class="sub">${s.sub}</p>
    <div class="cta">
      <a class="btn" href="#download" data-hero>${['windows', 'mac', 'linux', 'none'].map((os) => `<span data-os-is="${os}">${s.get[os]}</span>`).join('')}</a>
      <span class="other">${['windows', 'mac', 'linux', 'none'].map((os) => `<span data-os-is="${os}">${os === 'none' ? '' : `${s.others} `}${others(os)}</span>`).join('')}</span>
    </div>
  </div>
  <div class="scene">
    <div class="tilt"><div class="win">${crop(img(p.window), s.window, WHOLE, true)}</div></div>
    <div class="float f1"><small>${s.float.side}</small>${crop(img(p.window), s.float.sideAlt, p.side, true)}</div>
  </div>
</section>

<ul class="band" dir="ltr" aria-label="${s.formats}">${FORMATS.map((format) => `<li lang="en">${format}</li>`).join('')}<li class="etc" lang="${s.lang}" dir="${s.dir}">${s.moreFormats}</li></ul>

<section class="part" id="features">
  <div class="center"><span class="eyebrow">${f.eyebrow}</span><h2>${f.title}</h2></div>
  ${features(s, p, img)}
</section>

<section class="part" id="download">
  <div class="center"><span class="eyebrow">${d.eyebrow}</span><h2>${d.title}</h2></div>
  <div class="systems">${system('windows', 'setup')}${system('mac', 'macArm')}${system('linux', 'deb')}
  </div>
  <p class="dlnote">${d.note}</p>
  <p class="dlnote signing">${s.signing.download} <a href="${root}${PATHS[lang].signing}">${s.signing.title}</a></p>
  <p class="release"><span data-release hidden>${d.version} <b data-version dir="ltr"></b> · </span><a href="${RELEASES}">${d.all}</a></p>
  <div class="trio">
    <article class="glass" id="guide"><small>${s.cards.guide.label}</small><h3>${s.cards.guide.title}</h3><p>${s.cards.guide.text}</p><a data-umami-event="guide" href="${root}${PATHS[lang].guide}">${s.cards.guide.link}</a></article>
    <article class="glass" id="source"><small>${s.cards.source.label}</small><h3>${s.cards.source.title}</h3><p>${s.cards.source.text}</p><a data-umami-event="repository" href="${REPO}" rel="noopener">${s.cards.source.link}</a></article>
    <article class="glass" id="about"><small>${s.cards.about.label}</small><h3>${s.cards.about.title}</h3><p>${s.cards.about.text}</p><span class="by">${s.cards.about.by} <a data-umami-event="author" href="${AUTHOR_SITE}" rel="noopener">${s.cards.about.author}</a></span></article>
  </div>
</section>
</main>
${footer(s, root)}
</div>
<script src="${root}assets/site.js" defer></script>
</body>
</html>
`;
}

/** The guide as it is shown on the site: without its own list of contents and link to the other language. */
function guideSource(source, s) {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let skipping = false;
  for (const text of lines) {
    if (/^##\s/.test(text)) skipping = text.replace(/^##\s+/, '').trim() === s.guide.skipHeading;
    if (skipping) continue;
    if (/^\[[^\]]+\]\((ar|en)\.md\)\s*$/.test(text)) continue;
    out.push(text);
  }
  return out.join('\n');
}

/** The user guide, from its Markdown source in docs/guide. */
export function guide(lang, root, source) {
  const s = STRINGS[lang];
  const made = markdown(guideSource(source, s), {
    image: (src) => `${root}img/guide/${src.replace(/^images\//, '')}`,
    link: (href) => (/^(ar|en)\.md$/.test(href) ? `${root}${PATHS[href.slice(0, 2)].guide}` : href),
  });
  const contents = made.headings
    .filter((heading) => heading.level === 2)
    .map((heading) => `<li><a href="#${escape(heading.id)}">${escape(heading.text)}</a></li>`)
    .join('');
  return `${head(s, root, s.guide.title, PATHS[lang].guide, PATHS[s.other.lang].guide)}
<body class="guide">
<div class="page" id="top">
<div class="glow g1"></div>
${header(s, root, 'guide')}
<main id="main" class="reader">
  <nav class="contents" aria-label="${s.guide.contents}"><b>${s.guide.contents}</b><ol>${contents}</ol></nav>
  <article class="sheet">
${made.html}
  </article>
</main>
${footer(s, root)}
</div>
<script src="${root}assets/site.js" defer></script>
</body>
</html>
`;
}

/** The code signing policy, from its Markdown source in docs/code-signing. */
export function policy(lang, root, source) {
  const s = STRINGS[lang];
  const made = markdown(source, {
    link: (href) => {
      const page = /^\.\.\/guide\/(ar|en)\.md$/.exec(href);
      return page ? `${root}${PATHS[page[1]].guide}` : href;
    },
  });
  return `${head(s, root, s.signing.title, PATHS[lang].signing, PATHS[s.other.lang].signing)}
<body class="guide">
<div class="page" id="top">
<div class="glow g1"></div>
${header(s, root, 'signing')}
<main id="main" class="reader single">
  <article class="sheet">
${made.html}
  </article>
</main>
${footer(s, root)}
</div>
<script src="${root}assets/site.js" defer></script>
</body>
</html>
`;
}
