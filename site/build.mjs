// Builds the site of Rasf into site/dist: the landing page, the user guide and the code signing
// policy, in Arabic and English.
//
//   node site/build.mjs            build
//   node site/build.mjs --serve    build, then serve it at http://localhost:4321 (rebuilt when a page is asked for)
//
// The page is static: no server, and its fonts and pictures come from the site itself. It is
// published with GitHub Pages (.github/workflows/site.yml). Two settings come from the
// environment, so neither is written in the code (docs/site.md):
//   RASF_SITE_URL   the site's address: sitemap.xml and the sitemap line of robots.txt
//   RASF_ANALYTICS  the id of a cookieless visit counter (Umami); without it none is loaded
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { guide, landing, PATHS, PICTURES, policy } from './lib/pages.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '..');

const ARABIC =
  'U+0600-06FF, U+0750-077F, U+0870-088E, U+0890-0891, U+0897-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FE74, U+FE76-FEFC';
const LATIN =
  'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';

/** The typefaces of the site: [family, package, subset, weights]. */
export const FONTS = [
  ['Noto Kufi Arabic', 'noto-kufi-arabic', 'arabic', [700, 800]],
  ['Readex Pro', 'readex-pro', 'arabic', [300, 400, 500, 600]],
  ['Readex Pro', 'readex-pro', 'latin', [300, 400, 500, 600, 700]],
  ['Geist Mono', 'geist-mono', 'latin', [400, 500]],
  ['Source Serif 4', 'source-serif-4', 'latin', [400, 600]],
];

const fontFile = (pkg, subset, weight) => `${pkg}-${subset}-${weight}-normal.woff2`;

function fontRules() {
  return FONTS.flatMap(([family, pkg, subset, weights]) =>
    weights.map(
      (weight) =>
        `@font-face { font-family: '${family}'; font-style: normal; font-weight: ${weight}; font-display: swap; src: url('fonts/${fontFile(pkg, subset, weight)}') format('woff2'); unicode-range: ${subset === 'arabic' ? ARABIC : LATIN}; }`,
    ),
  ).join('\n');
}

/** The window pictures the pages show. */
function pictureNames() {
  const names = new Set([PICTURES.marks[0], ...PICTURES.themes.map((id) => `theme-${id}-light`)]);
  for (const lang of ['ar', 'en']) {
    names.add(PICTURES[lang].window);
    names.add(PICTURES[lang].fields[0]);
  }
  return [...names];
}

/** Every file of the site, as [path under the root, text or bytes]. */
export function files() {
  const out = [];
  const depth = (path) => '../'.repeat(path.split('/').length - 1);
  for (const lang of ['ar', 'en']) {
    const home = PATHS[lang].home;
    out.push([`${home}index.html`, landing(lang, depth(`${home}x`))]);
    const guidePath = PATHS[lang].guide;
    out.push([
      `${guidePath}index.html`,
      guide(
        lang,
        depth(`${guidePath}x`),
        readFileSync(join(repo, `docs/guide/${lang}.md`), 'utf8'),
      ),
    ]);
    const signingPath = PATHS[lang].signing;
    out.push([
      `${signingPath}index.html`,
      policy(
        lang,
        depth(`${signingPath}x`),
        readFileSync(join(repo, `docs/code-signing/${lang}.md`), 'utf8'),
      ),
    ]);
  }
  out.push([
    'assets/style.css',
    `${fontRules()}\n\n${readFileSync(join(here, 'assets/style.css'), 'utf8')}`,
  ]);
  out.push(['assets/site.js', readFileSync(join(here, 'assets/site.js'), 'utf8')]);
  for (const [, pkg, subset, weights] of FONTS) {
    for (const weight of weights) {
      const name = fontFile(pkg, subset, weight);
      out.push([
        `assets/fonts/${name}`,
        join(repo, 'node_modules/@fontsource', pkg, 'files', name),
      ]);
    }
  }
  for (const name of pictureNames())
    out.push([`img/${name}.png`, join(repo, 'site/img', `${name}.png`)]);
  for (const name of readdirSync(join(repo, 'docs/guide/images')))
    out.push([`img/guide/${name}`, join(repo, 'docs/guide/images', name)]);
  out.push(['img/rasf-symbol.svg', join(repo, 'assets/icon/rasf-symbol.svg')]);
  out.push(['img/rasf-icon.svg', join(repo, 'assets/icon/rasf-icon.svg')]);
  // GitHub Pages: serve the folders as they are.
  out.push(['.nojekyll', '']);
  out.push(...searchFiles(process.env.RASF_SITE_URL));
  return out;
}

/** robots.txt, and with the site's address a sitemap of the pages. */
function searchFiles(address) {
  const base = address ? address.replace(/\/*$/, '/') : '';
  const lines = (rows) => rows.map((row) => `${row}\n`).join('');
  const robots = lines([
    'User-agent: *',
    'Allow: /',
    ...(base ? [`Sitemap: ${base}sitemap.xml`] : []),
  ]);
  if (!base) return [['robots.txt', robots]];
  const sitemap = lines([
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...Object.values(PATHS)
      .flatMap((paths) => [paths.home, paths.guide, paths.signing])
      .map((path) => `  <url><loc>${base}${path}</loc></url>`),
    '</urlset>',
  ]);
  return [
    ['robots.txt', robots],
    ['sitemap.xml', sitemap],
  ];
}

/** Writes the site. A path that ends in a known file name is copied; anything else is written as text. */
export function build(outDir = join(here, 'dist')) {
  rmSync(outDir, { recursive: true, force: true });
  const list = files();
  for (const [path, content] of list) {
    const to = join(outDir, path);
    mkdirSync(dirname(to), { recursive: true });
    if (/\.(woff2|png|svg)$/.test(path)) copyFileSync(content, to);
    else writeFileSync(to, content);
  }
  return list.length;
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

function serve(outDir, port) {
  createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
    // A page is asked for: build again, in a new process so that edited templates are read afresh.
    if (path.endsWith('/') || path.endsWith('.html'))
      execFileSync(process.execPath, [fileURLToPath(import.meta.url)]);
    let file = normalize(join(outDir, path));
    if (!file.startsWith(outDir)) {
      response.writeHead(403).end();
      return;
    }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) {
      response.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
      return;
    }
    response.writeHead(200, {
      'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    response.end(readFileSync(file));
  }).listen(port, () => console.log(`The site is at http://localhost:${port}`));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const outDir = join(here, 'dist');
  const count = build(outDir);
  console.log(`site/dist: ${count} files`);
  if (process.argv.includes('--serve')) serve(outDir, Number(process.env.PORT) || 4321);
}
