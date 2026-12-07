import { parser } from '@lezer/xml';
import {
  combineFlags,
  errorsLeft,
  pairQuotes,
  quotesAtErrors,
  suspectFlags,
  syntaxErrors,
  textRanges,
} from './flags.ts';
import type { FormatModule, SyntaxRule } from './format.ts';

const inline: SyntaxRule = { kind: 'syntax', inline: true };

/** Where any character is fine: text, attribute values, comments, CDATA. */
const TEXT_NODES = new Set(['Text', 'AttributeValue', 'Comment', 'Cdata', 'ProcessingInst']);

export const xml: FormatModule = {
  id: 'xml',
  name: 'XML',
  extensions: ['.xml'],
  parser,
  lineDirection: 'ltr',
  // A tag reads one way only: Right moves the lines and leaves them as they are.
  rightMode: 'moved',
  // Inside a tag, a quote starts an attribute value.
  pairs: ['""', "''"],
  pairInside: ['OpenTag', 'SelfClosingTag'],
  westernDigits: 'in-tags',
  // The XML tokenizer remembers the input of the last tag name it read, and
  // with it the whole document. Reading a tiny document makes it forget.
  release: () => {
    parser.parse('<a/>');
  },
  // Warnings: a typographic quote (“ ” « ») where XML needs a straight quote,
  // as around an attribute value. Errors: what the parser did not expect, and
  // missing or mismatched close tags. The encoding declaration is
  // checked by the editor, which knows the file's encoding.
  check(tree, text) {
    if (!tree) return [];
    const ranges = textRanges(tree, (node) => TEXT_NODES.has(node.name));
    const extra = ['MissingCloseTag', 'MismatchedCloseTag'];
    const errors = syntaxErrors(tree, text, extra);
    const quotes = [
      ...suspectFlags(text, ranges, (flag) => flag.code === 'typographic-quote'),
      ...quotesAtErrors(text, errors),
    ].sort((a, b) => a.from - b.from);
    const warnings = pairQuotes(text, quotes);
    return combineFlags(text, warnings, errorsLeft(parser, text, warnings, errors, extra));
  },
  folds: { Element: 'inside' },
  // The value of an attribute and every piece of text between two tags are
  // fields, wherever they are: in a sentence with tags inside it, each piece
  // of text and each attribute of those tags is a field of its own. In the
  // value of an attribute, the quote around it and "<" are written as
  // entities; in text, "<" is: a tag is structure, and is not typed in this
  // view. An element with nothing between its tags is an empty field.
  fields: {
    AttributeValue: {
      write: {
        '"': { '"': '&quot;', '<': '&lt;', '\n': ' ', '\r': '' },
        "'": { "'": '&apos;', '<': '&lt;', '\n': ' ', '\r': '' },
      },
    },
    Text: { write: { '': { '<': '&lt;' } } },
    Cdata: {},
    Element: { emptyBetween: ['OpenTag', 'CloseTag'] },
  },
  nodes: {
    // Text between tags. Entities next to it (&lt; &#1575;) belong to the same
    // sentence, so text and entities together form one region.
    Text: { kind: 'content' },
    // An element inside a sentence of its parent travels in that sentence:
    // `نص <b>مهم</b> جدا` is one region, read right to left, and the tags
    // are left-to-right units in it (decision D-031).
    Element: {
      kind: 'nested',
      tags: ['OpenTag', 'CloseTag', 'SelfClosingTag', 'MismatchedCloseTag', 'MissingCloseTag'],
    },
    // Names are structure, but an Arabic name must stay one run of its own.
    TagName: { kind: 'content', rtlOnly: true },
    AttributeName: { kind: 'content', rtlOnly: true },
    EntityReference: inline,
    CharacterReference: inline,
    AttributeValue: { kind: 'content', open: ['"', "'"], close: ['"', "'"] },
    // The space that usually follows <!-- and precedes --> belongs to the
    // markers, so a right-to-left comment keeps even spacing on both sides.
    Comment: { kind: 'content', open: ['<!-- ', '<!--'], close: [' -->', '-->'] },
    Cdata: { kind: 'content', open: ['<![CDATA['], close: [']]>'] },
  },
};
