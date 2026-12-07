import { parseMixed, type Input } from '@lezer/common';
import { GFM, parser, type BlockContext, type MarkdownConfig } from '@lezer/markdown';
import type { ContentRule, FormatModule, SyntaxRule } from './format.ts';
import { yaml } from './yaml.ts';

// The dialect: CommonMark, plus the GitHub extensions (tables, task lists,
// strikethrough, autolinks), plus YAML front matter at the very top of the
// file. Not in it: footnotes, mathematics, definition lists, wiki links.
// Decision D-032; the rules are described in docs/formats.md.

const content: ContentRule = { kind: 'content' };
/** Syntax inside a paragraph that stays in the sentence, left to right. */
const inline: SyntaxRule = { kind: 'syntax', inline: true };
/** Syntax inside a content node that is not part of the sentence. */
const mark: SyntaxRule = { kind: 'syntax' };

// --- YAML front matter ------------------------------------------------------
//
// A block between two lines of three dashes at the very start of the file:
//
//   ---
//   title: عنوان
//   ---
//
// Its inside is parsed as YAML and follows the YAML rules. It is recognised
// only when its closing line is there, so that typing the first "---" of a
// new header does not turn the whole document below it into YAML.

/** How far the closing line is looked for. A longer header is not front matter. */
const FRONT_MATTER_LIMIT = 65_536;
const CLOSING_LINE = /^(?:---|\.\.\.)[ \t]*$/m;

/** Where the closing line of a front matter block starts, or -1. `from` is the start of its second line. */
function closingLine(cx: BlockContext, from: number): number {
  // The parser keeps the text it reads from in `input`. It is not part of its
  // documented interface; if it goes away, front matter is simply not
  // recognised (a unit test notices).
  const input = (cx as unknown as { input?: Input }).input;
  if (!input || from > input.length) return -1;
  const text = input.read(from, Math.min(input.length, from + FRONT_MATTER_LIMIT));
  const found = CLOSING_LINE.exec(text);
  return found ? from + found.index : -1;
}

const frontMatter: MarkdownConfig = {
  defineNodes: [{ name: 'FrontMatter', block: true }, 'FrontMatterMark', 'FrontMatterContent'],
  parseBlock: [
    {
      name: 'FrontMatter',
      before: 'HorizontalRule',
      parse(cx, line) {
        if (cx.lineStart !== 0 || !/^---[ \t]*$/.test(line.text)) return false;
        const contentFrom = line.text.length + 1;
        const close = closingLine(cx, contentFrom);
        if (close < 0) return false;
        while (cx.lineStart < close && cx.nextLine()) {
          // Move to the closing line.
        }
        const end = cx.lineStart + line.text.length;
        const children = [cx.elt('FrontMatterMark', 0, 3)];
        if (close - 1 > contentFrom) {
          children.push(cx.elt('FrontMatterContent', contentFrom, close - 1));
        }
        children.push(cx.elt('FrontMatterMark', close, close + 3));
        cx.addElement(cx.elt('FrontMatter', 0, end, children));
        cx.nextLine();
        return true;
      },
    },
  ],
  wrap: parseMixed((node) =>
    node.name === 'FrontMatterContent' && yaml.parser ? { parser: yaml.parser } : null,
  ),
};

export const markdown: FormatModule = {
  id: 'markdown',
  name: 'Markdown',
  extensions: ['.md', '.markdown'],
  parser: parser.configure([GFM, frontMatter]),
  // A paragraph, a whole list, a whole table or a whole quote takes one
  // direction, so markers and columns line up predictably.
  lineDirection: 'block',
  // Code and the front matter start from the left wherever they are; in
  // Right mode they go to the right with everything else (decision D-064).
  plainBlocks: ['FencedCode', 'CodeBlock', 'HTMLBlock', 'FrontMatter', 'LinkReference'],
  // The front matter is YAML: in Right mode it is mirrored as a YAML file is.
  mirroredBlocks: ['FrontMatter'],
  folds: {
    FencedCode: 'rest',
    ListItem: 'rest',
    Blockquote: 'rest',
    FrontMatter: 'rest',
    ATXHeading1: 'section',
    ATXHeading2: 'section',
    ATXHeading3: 'section',
    ATXHeading4: 'section',
    ATXHeading5: 'section',
    ATXHeading6: 'section',
    SetextHeading1: 'section',
    SetextHeading2: 'section',
  },
  nodes: {
    Paragraph: content,
    ATXHeading1: content,
    ATXHeading2: content,
    ATXHeading3: content,
    ATXHeading4: content,
    ATXHeading5: content,
    ATXHeading6: content,
    SetextHeading1: content,
    SetextHeading2: content,
    TableCell: content,
    Task: content,

    HeaderMark: mark,
    QuoteMark: mark,
    TaskMarker: mark,

    URL: inline,
    InlineCode: inline,
    HTMLTag: inline,
    Entity: inline,
    Comment: inline,
    ProcessingInstruction: inline,

    // The inside of the front matter is YAML; `Stream` is the top of a YAML tree.
    Stream: { kind: 'embedded', format: yaml },
  },
};
