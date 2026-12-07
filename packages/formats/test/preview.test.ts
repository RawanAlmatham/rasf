// The Markdown preview as plain data (decision D-044), without a
// browser: what each block becomes, which side it starts from, where each
// piece came from in the source, and that raw HTML never gets through.

import { describe, expect, it } from 'vitest';
import {
  markdown,
  markdownPreview,
  type PreviewElement,
  type PreviewNode,
  type PreviewOptions,
} from '../src/index.ts';

const preview = (source: string, options?: PreviewOptions) => {
  const tree = markdown.parser?.parse(source);
  if (!tree) throw new Error('no parser');
  return markdownPreview(tree, source, options);
};

/** The model written like HTML, to read in a test. Text is in quotes. */
function show(nodes: readonly PreviewNode[]): string {
  return nodes
    .map((node) => {
      if (node.type === 'text') return JSON.stringify(node.text);
      const more = [
        node.dir ? ` ${node.dir}` : '',
        node.href === undefined ? '' : ` href=${node.href}`,
        node.src === undefined ? '' : ` src=${node.src}`,
        node.alt === undefined ? '' : ` alt=${node.alt}`,
        node.title === undefined ? '' : ` title=${node.title}`,
        node.align ? ` ${node.align}` : '',
        node.checked === undefined ? '' : node.checked ? ' checked' : ' unchecked',
        node.start === undefined ? '' : ` start=${String(node.start)}`,
        node.info === undefined ? '' : ` info=${node.info}`,
      ].join('');
      return `<${node.tag}${more}>${show(node.children)}</${node.tag}>`;
    })
    .join('');
}
const shown = (source: string, options?: PreviewOptions) => show(preview(source, options));

/** Every element, in document order. */
function all(nodes: readonly PreviewNode[]): PreviewElement[] {
  return nodes.flatMap((node) => (node.type === 'element' ? [node, ...all(node.children)] : []));
}
const tags = (source: string) => all(preview(source)).map((node) => node.tag);

describe('blocks', () => {
  it('makes headings and paragraphs', () => {
    expect(shown('# Title\n\nSome text\nmore.\n')).toBe(
      '<h1 ltr>" Title"</h1><p ltr>"Some text\\nmore."</p>',
    );
    expect(shown('Title\n=====\n\nSub\n---\n')).toBe(
      '<h1 ltr>"Title\\n"</h1><h2 ltr>"Sub\\n"</h2>',
    );
    expect(tags('###### six')).toEqual(['h6']);
  });

  it('makes lists, with the first number and the ticks of a task list', () => {
    expect(shown('- one\n- two\n')).toBe(
      '<ul ltr><li ltr><p ltr>"one"</p></li><li ltr><p ltr>"two"</p></li></ul>',
    );
    expect(shown('3. three\n4. four\n')).toBe(
      '<ol ltr start=3><li ltr><p ltr>"three"</p></li><li ltr><p ltr>"four"</p></li></ol>',
    );
    expect(shown('- [x] done\n- [ ] not yet\n')).toBe(
      '<ul ltr><li ltr checked><p ltr>" done"</p></li><li ltr unchecked><p ltr>" not yet"</p></li></ul>',
    );
  });

  it('says when the items of a list are set apart by empty lines', () => {
    const lists = (source: string) =>
      all(preview(source))
        .filter((node) => node.tag === 'ul' || node.tag === 'ol')
        .map((node) => node.loose ?? false);
    expect(lists('- one\n- two\n')).toEqual([false]);
    expect(lists('- one\n\n- two\n')).toEqual([true]);
    expect(lists('1. one\n\n   more\n2. two\n')).toEqual([true]);
    expect(lists('- one\n  - inner\n\n  - inner two\n- two\n')).toEqual([false, true]);
  });

  it('keeps a list inside a list', () => {
    expect(tags('- one\n  - inner\n- two\n')).toEqual([
      'ul',
      'li',
      'p',
      'ul',
      'li',
      'p',
      'li',
      'p',
    ]);
  });

  it('makes a quote, leaving its marks out', () => {
    expect(shown('> first\n> second\n')).toBe(
      '<blockquote ltr><p ltr>"first\\n"" second"</p></blockquote>',
    );
  });

  it('gives a code block its text exactly, and the language named', () => {
    expect(shown('```js\nconst a = 1;\n  b();\n```\n')).toBe(
      '<pre ltr info=js>"const a = 1;\\n  b();"</pre>',
    );
    expect(shown('    indented\n    more\n')).toBe('<pre ltr>"indented\\nmore"</pre>');
    expect(shown('```\n```\n')).toBe('<pre ltr>""</pre>');
  });

  it('makes a rule', () => {
    expect(shown('a\n\n---\n\nb\n')).toBe('<p ltr>"a"</p><hr></hr><p ltr>"b"</p>');
  });

  it('makes a table with its alignments', () => {
    expect(shown('| a | b | c |\n|:--|:-:|--:|\n| 1 | 2 | 3 |\n')).toBe(
      '<table ltr><thead><tr><th ltr left>"a"</th><th ltr center>"b"</th><th ltr right>"c"</th></tr></thead>' +
        '<tbody><tr><td ltr left>"1"</td><td ltr center>"2"</td><td ltr right>"3"</td></tr></tbody></table>',
    );
  });

  it('gives each cell of a table the order of its own text', () => {
    const cells = all(preview('| الدالة | Input |\n|---|---|\n| `normalize` | أحمد |\n| 12 | |\n'))
      .filter((node) => node.tag === 'th' || node.tag === 'td')
      .map((node) => node.dir);
    // The table is Arabic: a cell with no letter follows it.
    expect(cells).toEqual(['rtl', 'ltr', 'ltr', 'rtl', 'rtl', 'rtl']);
  });

  it('keeps the columns of a table when a cell is empty', () => {
    const rows = all(
      preview('| a | b | c |\n|---|---|---|\n| 1 |   | 3 |\n|   | 2 |   |\n'),
    ).filter((node) => node.tag === 'tr');
    expect(rows.map((row) => row.children.map((cell) => show([cell])))).toEqual([
      ['<th ltr>"a"</th>', '<th ltr>"b"</th>', '<th ltr>"c"</th>'],
      ['<td ltr>"1"</td>', '<td ltr></td>', '<td ltr>"3"</td>'],
      ['<td ltr></td>', '<td ltr>"2"</td>', '<td ltr></td>'],
    ]);
  });

  it('reads the front matter as keys and values, each value in its own order', () => {
    expect(shown('---\ntitle: عنوان\n---\n\nنص\n')).toBe(
      '<front ltr><entry><key>"title"</key><value rtl>"عنوان"</value></entry></front><p rtl>"نص"</p>',
    );
    const source =
      '---\ntitle: "دليل «واحة»"\n# a note\ndate: 2026-12-05\ntags: [توثيق, "عربي", Markdown]\n---\n';
    const front = preview(source)[0] as PreviewElement;
    expect(show(front.children)).toBe(
      '<entry><key>"title"</key><value rtl>"دليل «واحة»"</value></entry>' +
        '<entry><key>"date"</key><value ltr>"2026-12-05"</value></entry>' +
        '<entry><key>"tags"</key><value rtl><item>"توثيق"</item><item>"عربي"</item><item>"Markdown"</item></value></entry>',
    );
    // Every piece knows where it came from.
    const pieces = all(front.children)
      .flatMap((node) => node.children)
      .filter((node): node is Extract<PreviewNode, { type: 'text' }> => node.type === 'text');
    for (const piece of pieces) {
      expect(source.slice(piece.from, (piece.from ?? 0) + piece.text.length)).toBe(piece.text);
    }
  });

  it('shows front matter that is more than keys and values as it is written', () => {
    for (const yaml of ['list:\n  - a\n  - b', 'text: |\n  line', 'a: {b: c}', 'just words']) {
      expect(shown(`---\n${yaml}\n---\n`), yaml).toBe(`<front ltr>${JSON.stringify(yaml)}</front>`);
    }
  });

  it('leaves out link definitions and comments', () => {
    expect(shown('[a]: https://example.org\n\n<!-- note -->\n\ntext\n')).toBe('<p ltr>"text"</p>');
  });
});

describe('inside a block', () => {
  it('makes emphasis, strong, strikethrough and code', () => {
    expect(shown('a *b* **c** ~~d~~ `e`')).toBe(
      '<p ltr>"a "<em>"b"</em>" "<strong>"c"</strong>" "<del>"d"</del>" "<code>"e"</code></p>',
    );
    expect(shown('`` a ` b ``')).toBe('<p ltr><code>"a ` b"</code></p>');
  });

  it('makes links: written out, by reference, and bare addresses', () => {
    expect(shown('[text](https://example.org "T")')).toBe(
      '<p ltr><a href=https://example.org title=T>"text"</a></p>',
    );
    expect(shown('[text][Ref] and [ref]\n\n[ref]: <https://example.org/a b>\n')).toBe(
      '<p ltr><a href=https://example.org/a b>"text"</a>" and "<a href=https://example.org/a b>"ref"</a></p>',
    );
    expect(shown('<https://example.org> www.example.org')).toBe(
      '<p ltr><a href=https://example.org>"https://example.org"</a>" "<a href=www.example.org>"www.example.org"</a></p>',
    );
  });

  it('leaves brackets with no definition as ordinary text', () => {
    expect(shown('see [1] and [ ] there')).toBe('<p ltr>"see ""[1]"" and [ ] there"</p>');
  });

  it('makes an image with its address and description, and fetches nothing', () => {
    expect(shown('![صورة *جميلة*](pic.png)')).toBe(
      '<p rtl><img src=pic.png alt=صورة جميلة></img></p>',
    );
  });

  it('reads escapes, entities and hard breaks', () => {
    expect(shown('\\*a\\* &amp; &#x627; &unknown;  \nb')).toBe(
      '<p ltr>"*""a""*"" ""&"" ""ا"" ""&unknown;"<br></br>"b"</p>',
    );
  });
});

describe('direction', () => {
  it('starts each block from the side of its first letter', () => {
    const source = '# عنوان\n\nEnglish paragraph\n\nفقرة عربية with English\n';
    expect(preview(source).map((node) => node.dir)).toEqual(['rtl', 'ltr', 'rtl']);
  });

  it('keeps code on the left whatever is in it', () => {
    expect(preview('```\nنص عربي\n```\n')[0]?.dir).toBe('ltr');
  });

  it('gives a whole list one side', () => {
    const source = '- عربي\n- English\n';
    const sides = all(preview(source))
      .filter((node) => node.tag === 'li')
      .map((node) => node.dir);
    expect(sides).toEqual(['rtl', 'rtl']);
  });

  it('Left and Right move the blocks to a side and leave their order alone', () => {
    const source = 'عربي\n\nEnglish\n';
    const sides = (mode: 'auto' | 'left' | 'right') =>
      preview(source, { mode }).map((node) =>
        node.type === 'element' ? `${node.dir} ${node.side ?? '-'}` : '',
      );
    expect(sides('auto')).toEqual(['rtl -', 'ltr -']);
    expect(sides('left')).toEqual(['rtl left', 'ltr left']);
    expect(sides('right')).toEqual(['rtl right', 'ltr right']);
  });

  it('honours a direction set by an HTML container around blocks', () => {
    const source = '<div dir="rtl">\n\nEnglish first\n\n</div>\n\nEnglish again\n';
    expect(shown(source)).toBe('<p rtl>"English first"</p><p ltr>"English again"</p>');
  });

  it('honours a direction set on a span', () => {
    expect(shown('a <span dir="rtl">b</span> c')).toBe('<p ltr>"a "<span rtl>"b"</span>" c"</p>');
  });
});

describe('raw HTML', () => {
  it('shows a block of HTML as its source and never as HTML', () => {
    const source = '<script>alert(1)</script>\n';
    expect(shown(source)).toBe('<html ltr>"<script>alert(1)</script>"</html>');
  });

  it('understands harmless formatting tags and drops the rest', () => {
    expect(shown('a <b>b</b> <u>c</u><br> H<sub>2</sub>O <kbd>Ctrl</kbd>')).toBe(
      '<p ltr>"a "<strong>"b"</strong>" "<u>"c"</u><br></br>" H"<sub>"2"</sub>"O "<kbd>"Ctrl"</kbd></p>',
    );
    expect(shown('x <img src="https://example.org/a.png" onerror="run()"> y')).toBe(
      '<p ltr>"x "" y"</p>',
    );
    expect(shown('x <a href="javascript:run()">link</a> y')).toBe('<p ltr>"x ""link"" y"</p>');
  });

  it('closes a tag left open with its block', () => {
    expect(shown('a <b>b\n\nc')).toBe('<p ltr>"a "<strong>"b"</strong></p><p ltr>"c"</p>');
  });

  it('never makes a tag outside its list', () => {
    const made = new Set(all(preview(SAMPLE)).map((node) => node.tag));
    for (const tag of made) expect(KNOWN).toContain(tag);
  });
});

describe('where each piece came from', () => {
  it('gives every block its stretch of the source', () => {
    const source = '# One\n\ntwo\n\n- three\n';
    expect(preview(source).map((node) => source.slice(node.from, node.to))).toEqual([
      '# One',
      'two',
      '- three',
    ]);
  });

  it('gives every text taken from the source its place', () => {
    const check = (nodes: readonly PreviewNode[]): number => {
      let count = 0;
      for (const node of nodes) {
        if (node.type === 'element') count += check(node.children);
        else if (node.from !== undefined && node.text !== '') {
          // An indented code block drops its indentation: only its first line is compared.
          const first = node.text.split('\n')[0] ?? '';
          expect(SAMPLE.slice(node.from, node.from + first.length).replace(/\n/g, ' ')).toBe(
            first.replace(/\n/g, ' '),
          );
          count++;
        }
      }
      return count;
    };
    expect(check(preview(SAMPLE))).toBeGreaterThan(30);
  });

  it('keeps blocks in order and inside the file', () => {
    const blocks = preview(SAMPLE);
    let last = 0;
    for (const block of blocks) {
      expect(block.from).toBeGreaterThanOrEqual(last);
      expect(block.to).toBeLessThanOrEqual(SAMPLE.length);
      last = block.to;
    }
  });
});

describe('limits', () => {
  it('stops at the last block that ends before the limit', () => {
    const source = 'one\n\ntwo\n\nthree\n';
    const tree = markdown.parser?.parse(source);
    if (!tree) throw new Error('no parser');
    expect(show(markdownPreview(tree, source, {}, 9))).toBe('<p ltr>"one"</p><p ltr>"two"</p>');
  });

  it('reads a large file in reasonable time', () => {
    const source = SAMPLE.repeat(Math.ceil(1_000_000 / SAMPLE.length));
    const tree = markdown.parser?.parse(source);
    if (!tree) throw new Error('no parser');
    const started = performance.now();
    const blocks = markdownPreview(tree, source);
    const took = performance.now() - started;
    expect(blocks.length).toBeGreaterThan(1000);
    // Generous: this guards against a mistake that makes it grow with the square of the size.
    // (A CI runner is about five times slower than a developer machine.)
    expect(took).toBeLessThan(10_000);
  });
});

const KNOWN = [
  ...['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'blockquote', 'ul', 'ol', 'li', 'hr'],
  ...['table', 'thead', 'tbody', 'tr', 'th', 'td', 'pre', 'front', 'html'],
  ...['entry', 'key', 'value', 'item'],
  ...['em', 'strong', 'del', 'u', 'sub', 'sup', 'kbd', 'mark', 'span', 'code', 'a', 'img', 'br'],
];

const SAMPLE = `---
title: مثال
---

# عنوان المستند

فقرة عربية فيها **نص غامق** و*مائل* و\`code\` ورابط [هنا](https://example.org/path).

An English paragraph with ~~struck~~ text, an image ![alt text](pic.png "Title") and <b>bold</b>.

- عنصر أول
- Second item
  1. nested one
  2. nested two
- [x] مهمة منجزة

> اقتباس
> على سطرين

\`\`\`json
{ "اسم": "قيمة" }
\`\`\`

    indented code
    second line

| الاسم | Value | ملاحظة |
|:------|:-----:|-------:|
| أحمد  | 10    | جيد    |
| Sara  |       | —      |

<div dir="rtl">

English inside a right-to-left container.

</div>

<details><summary>More</summary>hidden</details>

<!-- a comment -->

Final line with a bare link https://example.org and [ref] and \\*escaped\\* &amp; done.

[ref]: https://example.org/ref
`;
