// The site (site/): its pages in both languages, their links, and the guide made from docs/guide.
import { existsSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { describe, expect, it } from 'vitest';
import { files } from '../site/build.mjs';
import { markdown, slug } from '../site/lib/markdown.mjs';
import { SLOGAN, STRINGS } from '../site/lib/strings.mjs';

const all = new Map<string, string>(files() as [string, string][]);
const page = (path: string): string => {
  const html = all.get(path);
  if (html === undefined) throw new Error(`no page ${path}`);
  return html;
};
const PAGES = [
  'index.html',
  'en/index.html',
  'guide/index.html',
  'en/guide/index.html',
  'code-signing/index.html',
  'en/code-signing/index.html',
];
const attributes = (html: string, name: string): string[] =>
  [...html.matchAll(new RegExp(` ${name}="([^"]*)"`, 'g'))].map((m) => m[1] ?? '');
const ids = (html: string): Set<string> => new Set(attributes(html, 'id'));
const decode = (text: string): string =>
  text
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

describe('the pages of the site', () => {
  it('has the landing page and the guide, in Arabic and English', () => {
    for (const path of PAGES) expect(all.has(path), path).toBe(true);
    expect(page('index.html')).toContain('<html lang="ar" dir="rtl"');
    expect(page('en/index.html')).toContain('<html lang="en" dir="ltr"');
    expect(page('guide/index.html')).toContain('<html lang="ar" dir="rtl"');
    expect(page('en/guide/index.html')).toContain('<html lang="en" dir="ltr"');
  });

  it('has the same parts in both languages, and the menu jumps to each', () => {
    const parts = ['why', 'features', 'download', 'guide', 'source', 'about'];
    for (const path of ['index.html', 'en/index.html']) {
      const html = page(path);
      for (const part of parts) expect(ids(html).has(part), `${path} #${part}`).toBe(true);
      const menu = /<nav[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? '';
      expect(attributes(menu, 'href')).toEqual([
        '#why',
        '#features',
        '#download',
        path === 'index.html' ? 'guide/' : '../en/guide/',
        '#source',
        '#about',
      ]);
    }
  });

  it('carries the slogan in Arabic on every page', () => {
    for (const path of PAGES) expect(page(path), path).toContain(SLOGAN);
  });

  it('every link and picture inside the site leads to a file of the site', () => {
    for (const path of PAGES) {
      const html = page(path);
      const here = posix.dirname(path);
      for (const target of [...attributes(html, 'href'), ...attributes(html, 'src')]) {
        if (/^(https?:|mailto:)/.test(target)) continue;
        const [file = '', anchor] = decode(target).split('#');
        let to = posix.normalize(posix.join(here, file));
        if (to === '.' || to === './') to = '';
        if (file === '' && anchor !== undefined) {
          if (anchor !== 'top') expect(ids(html).has(anchor), `${path}: #${anchor}`).toBe(true);
          continue;
        }
        if (to === '' || to.endsWith('/')) to += 'index.html';
        expect(all.has(to), `${path}: ${target} -> ${to}`).toBe(true);
        if (anchor !== undefined)
          expect(ids(page(to)).has(anchor), `${path}: ${target}`).toBe(true);
      }
    }
  });

  it('has the code signing policy in both languages, linked from every page', () => {
    for (const [path, lang] of [
      ['code-signing/index.html', 'ar'],
      ['en/code-signing/index.html', 'en'],
    ] as const) {
      expect(page(path)).toContain(
        `<h1 id="${lang === 'ar' ? 'سياسة-توقيع-الشيفرة' : 'code-signing-policy'}">`,
      );
      expect(page(path)).toContain('SignPath Foundation');
    }
    for (const path of PAGES) {
      const foot = /<footer[^>]*>([\s\S]*?)<\/footer>/.exec(page(path))?.[1] ?? '';
      const to = posix.join(posix.dirname(path), attributes(foot, 'href')[0] ?? '');
      expect(to, path).toBe(path.startsWith('en/') ? 'en/code-signing/' : 'code-signing/');
    }
    // SignPath asks the download part to say that the project uses it.
    for (const path of ['index.html', 'en/index.html'])
      expect(page(path)).toMatch(/<p class="dlnote signing">[^<]*SignPath Foundation/);
  });

  it('every file the site copies exists', () => {
    for (const [path, source] of all) {
      if (/\.(woff2|png|svg)$/.test(path))
        expect(existsSync(source), `${path} <- ${source}`).toBe(true);
    }
  });

  it('loads a visit counter and writes a sitemap only when the build is given them (D-086)', () => {
    expect(page('index.html')).not.toContain('umami.is');
    expect(page('robots.txt')).not.toContain('Sitemap');
    for (const path of ['index.html', 'en/index.html'])
      for (const event of ['download', 'guide', 'repository', 'language'])
        expect(page(path), `${path}: ${event}`).toContain(`data-umami-event="${event}"`);
  });

  it('every download is one the script knows how to find in a release', () => {
    const script = page('assets/site.js');
    const known = new Set([...script.matchAll(/^\s+(\w+): '[^']+',$/gm)].map((m) => m[1]));
    expect(known.size).toBe(7);
    for (const path of ['index.html', 'en/index.html']) {
      const wanted = attributes(page(path), 'data-asset');
      expect(wanted.length).toBeGreaterThanOrEqual(6);
      for (const key of wanted) expect(known.has(key), `${path}: ${key}`).toBe(true);
      // Before the script answers, and without it, a download opens the releases, newest first.
      expect(page(path)).toMatch(
        /data-asset="setup"[^>]* href="https:\/\/github\.com\/qunaieer\/rasf\/releases"/,
      );
    }
  });

  it('shows the comparison as the first feature, and a tile for every feature (D-085)', () => {
    for (const lang of ['ar', 'en'] as const) {
      const html = page(lang === 'ar' ? 'index.html' : 'en/index.html');
      const section =
        /<section class="part" id="features">([\s\S]*?)<\/section>/.exec(html)?.[1] ?? '';
      const tiles = [...section.matchAll(/<li class="glass tile[^"]*"[^>]*>/g)].map((m) => m[0]);
      // The comparison, six from the list, the Fields view, the two about hidden characters, the themes.
      expect(tiles).toHaveLength(11);
      expect(tiles[0]).toContain('id="why"');
      const features = STRINGS[lang].features;
      const titles = [
        ...features.list.map((item) => item.title),
        features.fields.title,
        features.same.title,
        features.marks.title,
        features.themes.title,
      ];
      // The order of the wording is the order on the page.
      const places = titles.map((title) => section.indexOf(`<h3>${title}</h3>`));
      expect(places.every((place) => place > 0)).toBe(true);
      expect([...places].sort((a, b) => a - b)).toEqual(places);
    }
  });

  it('the file names the script looks for are the ones of docs/releasing.md', () => {
    const script = page('assets/site.js');
    // A release marked as a pre-release must be found too: "latest" leaves those out.
    expect(script).not.toContain('releases/latest');
    expect(page('index.html')).not.toContain('releases/latest');
    const releasing = readFileSync('docs/releasing.md', 'utf8');
    for (const [, end] of script.matchAll(/^\s+\w+: '([^']+)',$/gm))
      expect(releasing, end).toContain(end);
  });

  it('offers each system its download, and marks none before the visitor is known', () => {
    for (const path of ['index.html', 'en/index.html']) {
      const html = page(path);
      expect(html).toContain('data-os="none"');
      for (const os of ['windows', 'mac', 'linux']) {
        expect(html).toContain(`class="os" data-os="${os}"`);
        expect(html).toContain(`data-os-is="${os}"`);
      }
    }
  });
});

describe('the guide on the site', () => {
  it('is the guide of docs/guide, with its own list of contents left to the side list', () => {
    const arabic = page('guide/index.html');
    const english = page('en/guide/index.html');
    expect(arabic).toContain('<h1 id="دليل-رصف">دليل رصف</h1>');
    expect(english).toContain('<h1 id="rasf-user-guide">Rasf user guide</h1>');
    expect(arabic).not.toContain('<h2 id="المحتويات">');
    expect(english).not.toContain('<h2 id="contents">');
    expect(arabic).not.toContain('en.md');
    expect(english).not.toContain('ar.md');
    // Every part of the guide is in the list at the side.
    for (const html of [arabic, english]) {
      const side = /<nav class="contents"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? '';
      const parts = [...html.matchAll(/<h2 id="([^"]+)">/g)].map((m) => m[1]);
      expect(parts.length).toBeGreaterThan(10);
      expect(attributes(side, 'href')).toEqual(parts.map((id) => `#${id}`));
    }
  });

  it('keeps its pictures and its keys', () => {
    const arabic = page('guide/index.html');
    expect(arabic).toContain('<img src="../img/guide/ar-window.png"');
    expect(arabic).toContain('<kbd>Ctrl</kbd>+<kbd>O</kbd>');
    expect(page('en/guide/index.html')).toContain('<img src="../../img/guide/en-window.png"');
  });
});

describe('the Markdown of the guide', () => {
  it('names a heading as GitHub does', () => {
    expect(slug('اتجاه الأسطر: يسار، تلقائي، يمين')).toBe('اتجاه-الأسطر-يسار-تلقائي-يمين');
    expect(slug('ما لا يغيّره رصف في ملفك أبداً')).toBe('ما-لا-يغيّره-رصف-في-ملفك-أبداً');
    expect(slug('The side of the lines: Left, Auto, Right')).toBe(
      'the-side-of-the-lines-left-auto-right',
    );
    expect(slug('معاينة Markdown')).toBe('معاينة-markdown');
  });

  it('writes headings, paragraphs, emphasis, code and links', () => {
    const made = markdown(
      '# One\n\nA **bold** word, _slanted_, `a < b` and [a link](#one).\nSecond line.\n\n## Two\n',
    );
    expect(made.html).toBe(
      '<h1 id="one">One</h1>\n<p>A <strong>bold</strong> word, <em>slanted</em>, <code dir="ltr">a &lt; b</code> and <a href="#one">a link</a>. Second line.</p>\n<h2 id="two">Two</h2>',
    );
    expect(made.headings).toEqual([
      { level: 1, id: 'one', text: 'One' },
      { level: 2, id: 'two', text: 'Two' },
    ]);
  });

  it('writes lists, with a list inside an item', () => {
    expect(markdown('1. one\n2. two\n\n- a\n  - inside\n- b\n').html).toBe(
      '<ol><li>one</li><li>two</li></ol>\n<ul><li>a<ul><li>inside</li></ul></li><li>b</li></ul>',
    );
  });

  it('writes a table, a picture and the keys', () => {
    const made = markdown(
      '| A | B |\n|---|---|\n| <kbd>Ctrl</kbd>+<kbd>S</kbd> | `x` |\n\n![A picture](images/p.png)\n',
      {
        image: (src) => `/pictures/${src}`,
      },
    );
    expect(made.html).toContain(
      '<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td><kbd>Ctrl</kbd>+<kbd>S</kbd></td><td><code dir="ltr">x</code></td></tr></tbody></table>',
    );
    expect(made.html).toContain(
      '<figure><img src="/pictures/images/p.png" alt="A picture" loading="lazy"><figcaption>A picture</figcaption></figure>',
    );
  });

  it('never lets text of the guide through as markup', () => {
    expect(markdown('a <script>x</script> & b').html).toBe(
      '<p>a &lt;script&gt;x&lt;/script&gt; &amp; b</p>',
    );
  });

  it('gives two headings of the same words two names', () => {
    expect(markdown('## Same\n\n## Same\n').headings.map((h) => h.id)).toEqual(['same', 'same-1']);
  });
});
