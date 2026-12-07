// The pages of the site as HTML: the landing page and the user guide, each in Arabic and English.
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

const LATEST = `${REPO}/releases/latest`;
const escape = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Where each page lives under the root of the site. */
export const PATHS = {
  ar: { home: '', guide: 'guide/' },
  en: { home: 'en/', guide: 'en/guide/' },
};

/** The window pictures the pages use, by language. They are in site/img (see docs/site.md). */
export const PICTURES = {
  ar: {
    window: 'theme-rasf-light',
    side: { x: 524, y: 4, w: 194, h: 40 },
    fields: ['fields-ar', { x: 84, y: 130, w: 640, h: 420 }],
  },
  en: {
    window: 'xml-en',
    side: { x: 852, y: 4, w: 196, h: 40 },
    fields: ['fields-yaml-en', { x: 60, y: 112, w: 640, h: 420 }],
  },
  marks: ['marks-ar', { x: 1228, y: 97, w: 333, h: 222 }],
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
<script>${DETECT}</script>
</head>`;

const header = (s, root, page) => {
  const home = `${root}${PATHS[s.lang].home}`;
  const to = (id) => (page === 'home' ? `#${id}` : `${home}#${id}`);
  const guide = `${root}${PATHS[s.lang].guide}`;
  return `<a class="skip" href="#main">${s.skip}</a>
<header class="top">
  <a class="logo" href="${page === 'home' ? '#top' : home || './'}"><img src="${root}img/rasf-symbol.svg" alt="" width="30" height="30">${s.name}</a>
  <nav aria-label="${s.name}">
    <a href="${to('why')}">${s.nav.why}</a>
    <a href="${to('features')}">${s.nav.features}</a>
    <a href="${to('download')}">${s.nav.download}</a>
    <a href="${guide}"${page === 'guide' ? ' aria-current="page"' : ''}>${s.nav.guide}</a>
    <a href="${to('source')}">${s.nav.source}</a>
    <a href="${to('about')}">${s.nav.about}</a>
  </nav>
  <a class="lang" lang="${s.other.lang}" hreflang="${s.other.lang}" href="${root}${PATHS[s.other.lang][page]}">${s.other.label}</a>
  <a class="get" href="${to('download')}">${s.nav.download}</a>
</header>`;
};

const footer = (s) =>
  `<footer class="foot"><span>${s.name}</span><b lang="ar" dir="rtl">${SLOGAN}</b><span>${s.footer} · 2026</span></footer>`;

const line = (isolated) =>
  isolated
    ? `<span dir="ltr"><span class="k">${LINE.key}</span>: "<bdi dir="rtl" class="rr">${LINE.before}<bdi dir="ltr" class="rl">${LINE.inner}</bdi>${LINE.after}</bdi>",</span>`
    : `<span dir="ltr" class="flat">${LINE.key}: "${LINE.before}${LINE.inner}${LINE.after}",</span>`;

const marks = (s) =>
  `<div class="marks"><span class="zero">${s.features.same.zero}</span>${MARKS.map((mark) => `<abbr class="mark" dir="ltr" lang="en" title="${escape(s.features.same.names[mark])}">${mark}</abbr>`).join('')}</div>`;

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
      <a class="go" data-asset="${asset}" href="${LATEST}">${d[os].main}</a>
      ${d[os].more.length ? `<p class="more">${d[os].more.map(([label, key]) => `<a data-asset="${key}" href="${LATEST}">${label}</a>`).join('')}</p>` : ''}
    </div>`;
  const row = (flip, title, text, art) => `
  <div class="zig${flip ? ' flip' : ''}">
    <div class="say"><i class="dash"></i><h3>${title}</h3><p>${text}</p></div>
    ${art}
  </div>`;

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
      <span class="other"><span class="label">${s.others}</span>${['windows', 'mac', 'linux']
        .map((os) => `<a href="#download" data-os-not="${os}">${s.systems[os]}</a>`)
        .join('')}</span>
    </div>
  </div>
  <div class="scene">
    <div class="tilt"><div class="win">${crop(img(p.window), s.window, WHOLE, true)}</div></div>
    <div class="float f1"><small>${s.float.side}</small>${crop(img(p.window), s.float.sideAlt, p.side, true)}</div>
  </div>
</section>

<ul class="band" dir="ltr" aria-label="${s.formats}">${FORMATS.map((format) => `<li lang="en">${format}</li>`).join('')}<li class="etc" lang="${s.lang}" dir="${s.dir}">${s.moreFormats}</li></ul>

<section class="part center" id="why">
  <span class="eyebrow">${s.why.eyebrow}</span>
  <h2>${s.why.title[0]} <span class="grad">${s.why.title[1]}</span>.</h2>
  <p class="lead">${s.why.lead}</p>
  <div class="glass twice">
    <div class="row"><div class="who">${s.why.ordinary}<small>${s.why.ordinaryNote}</small></div><div class="code">${line(false)}</div></div>
    <div class="row ok"><div class="who">${s.why.rasf}<small>${s.why.rasfNote}</small></div><div class="code">${line(true)}</div></div>
    <p class="legend"><span><i></i>${s.why.fromRight}</span><span><i></i>${s.why.fromLeft}</span></p>
  </div>
</section>

<section class="part" id="features">
  <div class="center"><span class="eyebrow">${f.eyebrow}</span><h2>${f.title}</h2></div>
  <ul class="grid">${f.list.map((item, i) => `<li class="glass"><span class="num" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span><h3>${item.title}</h3><p>${item.text}</p></li>`).join('')}</ul>
  ${row(false, f.fields.title, f.fields.text, `<div class="frame">${crop(img(p.fields[0]), f.fields.alt, p.fields[1])}</div>`)}
  ${row(true, f.same.title, f.same.text, `<div class="frame"><div class="big">${marks(s)}</div></div>`)}
  ${row(false, f.marks.title, f.marks.text, `<div class="frame">${crop(img(PICTURES.marks[0]), f.marks.alt, PICTURES.marks[1])}</div>`)}
  <div class="zig flip">
    <div class="say"><i class="dash"></i><h3>${f.themes.title}</h3><p>${f.themes.text}</p>
      <ul class="names">${Object.entries(THEME_DOTS)
        .map(([id, colour]) => `<li><i style="background:${colour}"></i>${f.themes.names[id]}</li>`)
        .join('')}</ul></div>
    <div class="fan">${PICTURES.themes.map((id) => `<div class="win">${crop(img(`theme-${id}-light`), `${f.themes.alt} ${f.themes.names[id]}`, WHOLE)}</div>`).join('')}</div>
  </div>
</section>

<section class="part" id="download">
  <div class="center"><span class="eyebrow">${d.eyebrow}</span><h2>${d.title}</h2></div>
  <div class="systems">${system('windows', 'setup')}${system('mac', 'macArm')}${system('linux', 'deb')}
  </div>
  <p class="dlnote">${d.note}</p>
  <p class="release"><span data-release hidden>${d.version} <b data-version dir="ltr"></b> · </span><a href="${LATEST}">${d.all}</a></p>
  <div class="trio">
    <article class="glass" id="guide"><small>${s.cards.guide.label}</small><h3>${s.cards.guide.title}</h3><p>${s.cards.guide.text}</p><a href="${root}${PATHS[lang].guide}">${s.cards.guide.link}</a></article>
    <article class="glass" id="source"><small>${s.cards.source.label}</small><h3>${s.cards.source.title}</h3><p>${s.cards.source.text}</p><a href="${REPO}" rel="noopener">${s.cards.source.link}</a></article>
    <article class="glass" id="about"><small>${s.cards.about.label}</small><h3>${s.cards.about.title}</h3><p>${s.cards.about.text}</p><span class="by">${s.cards.about.by} <a href="${AUTHOR_SITE}" rel="noopener">${s.cards.about.author}</a></span></article>
  </div>
</section>
</main>
${footer(s)}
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
${footer(s)}
</div>
<script src="${root}assets/site.js" defer></script>
</body>
</html>
`;
}
