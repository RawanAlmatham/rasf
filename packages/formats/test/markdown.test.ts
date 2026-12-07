// The Markdown module, without a browser: the dialect, the
// direction of blocks, list items, tables, code, links and YAML front matter.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findBlocks, findRegions, markdown, type Block, type Region } from '../src/index.ts';

const fixturesDir = join(import.meta.dirname, '..', '..', '..', 'fixtures');
const fixture = (path: string) => readFileSync(join(fixturesDir, path), 'utf8');
const parse = (source: string) => markdown.parser?.parse(source);
const regionsOf = (source: string) => findRegions(markdown, parse(source), source);
const blocksOf = (source: string, mode: 'auto' | 'left' | 'right' = 'auto') =>
  findBlocks(markdown, parse(source), source, 0, source.length, mode);

/** Regions as readable strings: "rtl:النص" for content, "  ltr:..." for a unit. */
const show = (source: string, regions: readonly Region[]) =>
  regions
    .filter((r) => r.kind !== 'part')
    .map((r) => `${r.kind === 'unit' ? '  ' : ''}${r.direction}:${source.slice(r.from, r.to)}`);
const lines = (source: string) => show(source, regionsOf(source));

/** The direction each line of the text starts from, after every block is applied. */
function lineDirections(source: string, blocks: readonly Block[]): string[] {
  const out: string[] = [];
  let from = 0;
  for (const line of source.split('\n')) {
    const to = from + line.length;
    let direction = 'ltr';
    for (const block of blocks) {
      if (block.from <= to && block.to >= from) direction = block.direction;
    }
    out.push(`${direction} ${line}`);
    from = to + 1;
  }
  return out;
}

const nodeNames = (source: string) => {
  const names = new Set<string>();
  parse(source)?.iterate({ enter: (n) => void names.add(n.name) });
  return names;
};

describe('the dialect', () => {
  it('is CommonMark with tables, task lists, strikethrough and autolinks', () => {
    const names = nodeNames(
      [
        '# عنوان',
        '',
        '- [ ] مهمة ~~ملغاة~~',
        '',
        '| أ | ب |',
        '| - | - |',
        '| ج | د |',
        '',
        'https://example.com و `code`',
      ].join('\n'),
    );
    for (const name of ['ATXHeading1', 'Task', 'Strikethrough', 'Table', 'TableCell', 'URL']) {
      expect(names, name).toContain(name);
    }
  });

  it.each(['markdown/content.md', 'extra/incomplete.md'])(
    '%s: regions are well formed and never hold a block marker',
    (path) => {
      const source = fixture(path);
      const regions = regionsOf(source);
      expect(regions.length).toBeGreaterThan(0);
      let content: Region | undefined;
      for (const region of regions) {
        const body = source.slice(region.from, region.to);
        expect(body).not.toContain('\n');
        if (region.kind !== 'content') continue;
        if (content) expect(region.from).toBeGreaterThanOrEqual(content.to);
        content = region;
        // The marker of a heading, a list item or a quote is never content.
        expect(body, body).not.toMatch(/^(?:#{1,6} |[-*+] |\d+\. |> )/);
      }
    },
  );
});

describe('blocks', () => {
  it('a paragraph, a heading, a quote, a list and a table each take the direction of their first letter', () => {
    const source = [
      '# عنوان',
      '',
      'An English paragraph',
      '',
      '> اقتباس',
      '',
      '- بند',
      '- Item',
      '',
      '| أ | b |',
      '| - | - |',
      '| c | د |',
    ].join('\n');
    expect(lineDirections(source, blocksOf(source))).toEqual([
      'rtl # عنوان',
      'ltr ',
      'ltr An English paragraph',
      'ltr ',
      'rtl > اقتباس',
      'ltr ',
      'rtl - بند',
      'rtl - Item',
      'ltr ',
      'rtl | أ | b |',
      'rtl | - | - |',
      'rtl | c | د |',
    ]);
  });

  it('each piece of text still has its own direction inside its block', () => {
    const source = '- بند\n- Item\n\n| أ | b |\n| - | - |\n| c | د |';
    expect(lines(source)).toEqual(['rtl:بند', 'ltr:Item', 'rtl:أ', 'ltr:b', 'ltr:c', 'rtl:د']);
  });

  it('a whole list follows its first item, and a table keeps one direction', () => {
    const source = '- بند\n- Item\n  - فرعي\n  - Sub\n- آخر';
    expect(lineDirections(source, blocksOf(source))).toEqual([
      'rtl - بند',
      'rtl - Item',
      'rtl   - فرعي',
      'rtl   - Sub',
      'rtl - آخر',
    ]);
    const table = '- بند\n- 123\n\n| أ | b |\n| - | - |\n| c | د |';
    expect(lineDirections(table, blocksOf(table))).toEqual([
      'rtl - بند',
      'rtl - 123',
      'ltr ',
      'rtl | أ | b |',
      'rtl | - | - |',
      'rtl | c | د |',
    ]);
  });

  it('in Left and Right the lines run in the direction of the side, so a marker is first on that side', () => {
    // Decision D-064. The text after the marker keeps its order as content.
    const source =
      '# عنوان\n\n- [ ] مهمة\n- Item\n\n> اقتباس\n\n## Heading\n\n| أ | b |\n| - | - |\n';
    expect(lineDirections(source, blocksOf(source, 'left'))).toEqual([
      'ltr # عنوان',
      'ltr ',
      'ltr - [ ] مهمة',
      'ltr - Item',
      'ltr ',
      'ltr > اقتباس',
      'ltr ',
      'ltr ## Heading',
      'ltr ',
      'ltr | أ | b |',
      'ltr | - | - |',
      'ltr ',
    ]);
    expect(lineDirections(source, blocksOf(source, 'right')).filter((l) => l.length > 4)).toEqual([
      'rtl # عنوان',
      'rtl - [ ] مهمة',
      'rtl - Item',
      'rtl > اقتباس',
      'rtl ## Heading',
      'rtl | أ | b |',
      'rtl | - | - |',
    ]);
    // The order of each text is still its own.
    const order = (mode: 'left' | 'right') =>
      blocksOf(source, mode).map((b) => `${b.order ?? b.direction} ${b.side}`);
    expect(order('left')).toEqual(['rtl left', 'rtl left', 'rtl left', 'ltr left', 'rtl left']);
    expect(order('right')).toEqual([
      'rtl right',
      'rtl right',
      'rtl right',
      'ltr right',
      'rtl right',
    ]);
    for (const mode of ['left', 'right'] as const) {
      expect(findRegions(markdown, parse(source), source, 0, source.length, mode)).toEqual(
        findRegions(markdown, parse(source), source),
      );
    }
  });

  it('code and the front matter start from the left, and in Right from the right', () => {
    const source =
      '---\ntitle: عنوان\n---\n\nنص\n\n```js\nconst x = 1;\n```\n\n- بند\n\n  ```\n  code\n  ```\n';
    const plain = (mode: 'auto' | 'left' | 'right') =>
      blocksOf(source, mode)
        .filter((b) => /^(?:---|\s*```)/.test(source.slice(b.from, b.to)))
        .map((b) => `${b.direction} ${b.side}`);
    expect(plain('auto')).toEqual(['ltr left', 'ltr left', 'ltr left']);
    expect(plain('left')).toEqual(['ltr left', 'ltr left', 'ltr left']);
    // The front matter is mirrored as a YAML file is; code is moved as it is.
    expect(plain('right')).toEqual(['rtl right', 'ltr right', 'ltr right']);
  });

  it('code always starts from the left, even inside a right-to-left list', () => {
    const source = '- بند\n\n  ```js\n  const x = "نص";\n  ```\n\n- آخر\n\n```\ntop\n```\n';
    expect(lineDirections(source, blocksOf(source)).filter((l) => l.length > 4)).toEqual([
      'rtl - بند',
      'ltr   ```js',
      'ltr   const x = "نص";',
      'ltr   ```',
      'rtl - آخر',
      'ltr ```',
      'ltr top',
      'ltr ```',
    ]);
    // Code is not content: no region inside it.
    expect(lines(source)).toEqual(['rtl:بند', 'rtl:آخر']);
  });
});

describe('inline code, links and HTML', () => {
  it('are left-to-right units inside the sentence', () => {
    const source = 'استخدم `print("مرحبا")` ثم [الموقع](https://example.com/a?b=1) و <b>هذا</b>.';
    expect(lines(source)).toEqual([
      `rtl:${source}`,
      '  ltr:`print("مرحبا")`',
      // The Arabic inside the code is a name of its own in it.
      '  rtl:مرحبا',
      '  ltr:https://example.com/a?b=1',
      '  ltr:<b>هذا</b>',
      '  rtl:هذا',
    ]);
  });
});

describe('YAML front matter', () => {
  const header = '---\ntitle: عنوان المقال\ntags: [أخبار, "tech"]\n---\n';
  const body = '\n# مرحبا\n\nنص\n';

  it('is read with the YAML rules', () => {
    const source = header + body;
    expect(nodeNames(source)).toContain('FrontMatter');
    expect(lines(source)).toEqual([
      'ltr:title',
      'rtl:عنوان المقال',
      'ltr:tags',
      'rtl:أخبار',
      'ltr:tech',
      'rtl:مرحبا',
      'rtl:نص',
    ]);
  });

  it('its lines always start from the left', () => {
    const source = header + body;
    expect(lineDirections(source, blocksOf(source)).slice(0, 4)).toEqual([
      'ltr ---',
      'ltr title: عنوان المقال',
      'ltr tags: [أخبار, "tech"]',
      'ltr ---',
    ]);
  });

  it('may end with three dots, and may be empty', () => {
    expect(nodeNames('---\na: 1\n...\n\nنص')).toContain('FrontMatter');
    expect(nodeNames('---\n---\n\nنص')).toContain('FrontMatter');
  });

  it('is only at the very top of the file', () => {
    expect(nodeNames('\n---\na: 1\n---\n')).not.toContain('FrontMatter');
    expect(nodeNames('نص\n\n---\na: 1\n---\n')).not.toContain('FrontMatter');
  });

  it('needs its closing line: typing the first one changes nothing below', () => {
    const below = regionsOf(body);
    for (const start of ['-', '--', '---', '---\n', '---\nti', '---\ntitle: x']) {
      const source = start + '\n' + body;
      expect(nodeNames(source), JSON.stringify(start)).not.toContain('FrontMatter');
      const shifted = regionsOf(source)
        .filter((r) => r.from >= start.length + 1 && /[؀-ۿ]/.test(source.slice(r.from, r.to)))
        .map((r) => [r.from - start.length - 1, r.to - start.length - 1, r.direction]);
      expect(shifted, JSON.stringify(start)).toEqual(below.map((r) => [r.from, r.to, r.direction]));
    }
  });
});
