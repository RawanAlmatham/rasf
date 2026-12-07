import { parser } from '@lezer/yaml';
import type { Tree } from '@lezer/common';
import { FLAG_LIMIT, type Flag } from '@rasf/core';
import { combineFlags, errorsLeft, swap, syntaxErrors, textRanges } from './flags.ts';
import type { FormatModule, TextLike } from './format.ts';

export const yaml: FormatModule = {
  id: 'yaml',
  name: 'YAML',
  extensions: ['.yaml', '.yml'],
  parser,
  lineDirection: 'ltr',
  pairs: ['{}', '[]', '""', "''"],
  folds: { FlowMapping: 'inside', FlowSequence: 'inside', Pair: 'rest', Item: 'rest' },
  // Every value is a field, a number or a truth value too; a key is not. A
  // line break typed in a value on one line would start a new entry: a space
  // is written instead. A key with nothing after its colon has an empty
  // field there, and what is typed in it is written after a space.
  fields: {
    Literal: { notIn: ['Key'], write: { '': { '\n': ' ', '\r': '' } } },
    QuotedLiteral: {
      notIn: ['Key'],
      write: {
        '"': { '"': '\\"', '\\': '\\\\', '\n': '\\n', '\r': '', '\t': '\\t' },
        "'": { "'": "''", '\n': ' ', '\r': '' },
      },
    },
    BlockLiteralContent: {},
    Pair: {
      emptyAfter: { child: ':', lead: ' ', lineEnd: true },
      write: { '': { '\n': ' ', '\r': '' } },
    },
  },
  nodes: {
    // A plain (unquoted) scalar, as a key or as a value.
    Literal: { kind: 'content' },
    // A quoted scalar. Backslash escapes exist only in double quotes; in
    // single quotes '' is the escaped quote.
    QuotedLiteral: {
      kind: 'content',
      open: ['"', "'"],
      close: ['"', "'"],
      escapes: /\\(?:x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|.)|''/g,
    },
    // The lines of a literal (|) or folded (>) block.
    BlockLiteralContent: { kind: 'content' },
    // "# " with its space is the marker; otherwise the space would move to
    // the far side of a right-to-left comment and the text would touch the #.
    Comment: { kind: 'content', open: ['# ', '#'] },
    // Anchors (&name), aliases (*name) and tags (!!str) are structure, even
    // with an Arabic name: they follow the left-to-right line and never take
    // the direction of the value next to them, which is its own region.
    Anchor: { kind: 'syntax' },
    Alias: { kind: 'syntax' },
    Tag: { kind: 'syntax' },
  },
  // Warnings: tabs in indentation, an Arabic comma between flow items.
  // Errors: what the parser did not expect.
  check: (tree, text) => {
    if (!tree) return [];
    const warnings = [...tabIndentation(tree, text), ...flowCommas(tree, text)].sort(
      (a, b) => a.from - b.from,
    );
    return combineFlags(
      text,
      warnings,
      errorsLeft(parser, text, warnings, syntaxErrors(tree, text)),
    );
  },
};

/**
 * Tabs in indentation. YAML indents with spaces only; a tab
 * there makes the file invalid or changes its meaning. Lines that hold only
 * spaces and tabs, or only a comment, may use tabs. Inside a block scalar
 * (| or >) a tab after the indentation is part of the text; only a tab at
 * the very start of such a line is flagged.
 */
function tabIndentation(tree: Tree, text: TextLike): Flag[] {
  const blocks = textRanges(tree, (node) => node.name === 'BlockLiteralContent');
  const source = text.slice(0, text.length);
  const flags: Flag[] = [];
  let block = 0;
  for (let start = 0; start <= source.length && flags.length < FLAG_LIMIT;) {
    const newline = source.indexOf('\n', start);
    const end = newline === -1 ? source.length : newline;
    let indent = start;
    while (indent < end && (source[indent] === ' ' || source[indent] === '\t')) indent++;
    const leading = source.slice(start, indent);
    if (
      leading.includes('\t') &&
      indent < end &&
      source[indent] !== '#' &&
      source[indent] !== '\r'
    ) {
      while (block < blocks.length && (blocks[block + 1] as number) <= start) block += 2;
      const inBlock = block < blocks.length && (blocks[block] as number) <= start;
      if (!inBlock || leading.startsWith('\t')) {
        // The fix: two spaces for each tab.
        const spaces = leading.split('\t').join('  ');
        flags.push({
          code: 'tab-indentation',
          severity: 'warning',
          from: start,
          to: indent,
          fix: swap(start, indent, spaces),
        });
      }
    }
    if (newline === -1) break;
    start = newline + 1;
  }
  return flags;
}

/**
 * An Arabic comma (،) inside a flow collection ([a, b] or {a: 1, b: 2}),
 * where YAML separates items with a comma. The parser takes it
 * as part of a plain value, so the items silently run together.
 */
function flowCommas(tree: Tree, text: TextLike): Flag[] {
  const flags: Flag[] = [];
  let depth = 0;
  tree.iterate({
    enter(node) {
      if (node.name === 'FlowSequence' || node.name === 'FlowMapping') depth++;
      else if (node.name === 'Literal' && depth > 0) {
        const value = text.slice(node.from, node.to);
        for (let i = value.indexOf('،'); i !== -1; i = value.indexOf('،', i + 1)) {
          if (flags.length < FLAG_LIMIT) {
            const at = node.from + i;
            flags.push({
              code: 'arabic-comma',
              severity: 'warning',
              from: at,
              to: at + 1,
              fix: swap(at, at + 1, ','),
            });
          }
        }
        return false;
      }
      return undefined;
    },
    leave(node) {
      if (node.name === 'FlowSequence' || node.name === 'FlowMapping') depth--;
    },
  });
  return flags;
}
