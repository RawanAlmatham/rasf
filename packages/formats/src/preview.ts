// The Markdown preview as plain data (decision D-044).
//
// The preview is made from the same parse tree the editor already has, so
// the two can never disagree about what a line is, every piece of the
// preview knows where it came from in the source (for scrolling together and
// for clicking), and each block gets its direction from the same rule as the
// source (decisions D-015, D-032).
//
// What comes out is a tree of plain objects, never HTML text. Raw HTML in the
// file is never passed on: a few harmless formatting tags are understood
// (bold, line breaks, `dir`), everything else is shown as its source or
// dropped. A script in the file is text here, and stays text.

import { readingOrder, type DirectionMode, type SideRule } from '@rasf/core';
import type { SyntaxNode, Tree } from '@lezer/common';
import type { TextLike } from './format.ts';
import { markdown } from './markdown.ts';
import { findBlocks } from './regions.ts';

export type PreviewTag =
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'h5'
  | 'h6'
  | 'p'
  | 'blockquote'
  | 'ul'
  | 'ol'
  | 'li'
  | 'hr'
  | 'table'
  | 'thead'
  | 'tbody'
  | 'tr'
  | 'th'
  | 'td'
  /** A code block: its text is the code, exactly. */
  | 'pre'
  /**
   * Front matter. When it is a plain list of keys and values its children
   * are entries; otherwise its one child is its text, the YAML exactly.
   */
  | 'front'
  /** One line of the front matter: a key and its value. */
  | 'entry'
  | 'key'
  /** A value of the front matter: its text, or its items when it is a list in brackets. */
  | 'value'
  | 'item'
  /** An HTML block that is not understood: its text is its source, shown, never run. */
  | 'html'
  | 'em'
  | 'strong'
  | 'del'
  | 'u'
  | 'sub'
  | 'sup'
  | 'kbd'
  | 'mark'
  | 'span'
  | 'code'
  | 'a'
  | 'img'
  | 'br';

export interface PreviewText {
  readonly type: 'text';
  readonly text: string;
  /**
   * Where its first character is in the source, when the text is a piece of
   * the source as written. Undefined for text that was worked out (an entity).
   */
  readonly from?: number;
}

export interface PreviewElement {
  readonly type: 'element';
  readonly tag: PreviewTag;
  /** The stretch of the source this came from. */
  readonly from: number;
  readonly to: number;
  /** For a block, a table cell or a value of the front matter: the order it reads in. */
  readonly dir?: 'ltr' | 'rtl';
  /**
   * For a block at the top, in Left and Right mode: the side everything in
   * it starts from, whatever order it reads in (decision D-051).
   */
  readonly side?: 'left' | 'right';
  /** A link's address, as written. It is shown, never followed by itself. */
  readonly href?: string;
  /** An image's address, as written. Nothing is fetched until the user asks. */
  readonly src?: string;
  /** An image's description. */
  readonly alt?: string;
  readonly title?: string;
  /** A table cell's alignment, from the row of dashes. */
  readonly align?: 'left' | 'center' | 'right';
  /** A task item: ticked or not. */
  readonly checked?: boolean;
  /** A numbered list: its first number. */
  readonly start?: number;
  /** A list whose items are set apart by empty lines: it is drawn with more room. */
  readonly loose?: boolean;
  /** A code block: the language named after the opening fence. */
  readonly info?: string;
  readonly children: readonly PreviewNode[];
}

export type PreviewNode = PreviewText | PreviewElement;

export interface PreviewOptions {
  /** Auto, Left or Right: the same mode as the source (decision D-022). */
  readonly mode?: DirectionMode;
  /** What decides the side of a block in Auto (a setting, decision D-059). */
  readonly sideRule?: SideRule;
}

type Dir = 'ltr' | 'rtl';

const HEADINGS: Readonly<Record<string, PreviewTag>> = {
  ATXHeading1: 'h1',
  ATXHeading2: 'h2',
  ATXHeading3: 'h3',
  ATXHeading4: 'h4',
  ATXHeading5: 'h5',
  ATXHeading6: 'h6',
  SetextHeading1: 'h1',
  SetextHeading2: 'h2',
};

/** Marks of the syntax: they are structure, not part of what is read. */
const MARKS = new Set([
  'HeaderMark',
  'QuoteMark',
  'ListMark',
  'EmphasisMark',
  'StrikethroughMark',
  'CodeMark',
  'LinkMark',
  'LinkTitle',
  'LinkLabel',
  'TaskMarker',
  'TableDelimiter',
  'Comment',
  'CommentBlock',
]);

/** Inline HTML tags that only change how text looks. Everything else is dropped. */
const INLINE_HTML: Readonly<Record<string, PreviewTag>> = {
  b: 'strong',
  strong: 'strong',
  i: 'em',
  em: 'em',
  s: 'del',
  del: 'del',
  strike: 'del',
  u: 'u',
  sub: 'sub',
  sup: 'sup',
  kbd: 'kbd',
  code: 'code',
  mark: 'mark',
  span: 'span',
};

/** Block HTML tags that are understood when alone on their line: they may set a direction. */
const CONTAINER = /^\s*<(\/?)(div|p|section|article|center|span)\b([^>]*)>\s*$/i;
const DIR_ATTRIBUTE = /\bdir\s*=\s*["']?(rtl|ltr)\b/i;
const HTML_TAG = /^<(\/?)([A-Za-z][A-Za-z0-9]*)\b([^>]*?)\/?>$/;

const ENTITIES: Readonly<Record<string, number>> = {
  amp: 0x26,
  lt: 0x3c,
  gt: 0x3e,
  quot: 0x22,
  apos: 0x27,
  nbsp: 0xa0,
  copy: 0xa9,
  reg: 0xae,
  laquo: 0xab,
  raquo: 0xbb,
  ndash: 0x2013,
  mdash: 0x2014,
  hellip: 0x2026,
  lrm: 0x200e,
  rlm: 0x200f,
  zwj: 0x200d,
  zwnj: 0x200c,
};

/** `&amp;`, `&#1575;`, `&#x627;` as the character they stand for; unknown ones as written. */
function entity(source: string): string {
  const name = source.slice(1, -1);
  let code: number | undefined;
  if (name.startsWith('#x') || name.startsWith('#X')) code = Number.parseInt(name.slice(2), 16);
  else if (name.startsWith('#')) code = Number.parseInt(name.slice(1), 10);
  else code = ENTITIES[name];
  if (code === undefined || !Number.isFinite(code) || code <= 0 || code > 0x10ffff) return source;
  return String.fromCodePoint(code);
}

const text = (value: string, from?: number): PreviewText =>
  from === undefined ? { type: 'text', text: value } : { type: 'text', text: value, from };

// One line of front matter that is a key and a value on one line.
const ENTRY = /^([^\s:#\-[\]{}"'|>&*!%@`][^:#]*?):[ \t]+(\S.*?)[ \t]*$/;
const QUOTED = /^(["'])(.*)\1$/;

/**
 * The entries of a front matter block that is a plain list of keys with
 * their values, each on one line: `title: عنوان`, `tags: [a, b]`. Undefined
 * for anything else (a value over several lines, a list with dashes, a
 * nested map): that is shown as written.
 */
function frontEntries(yaml: string, from: number): PreviewElement[] | undefined {
  const out: PreviewElement[] = [];
  let at = from;
  for (const line of yaml.split('\n')) {
    const start = at;
    at += line.length + 1;
    if (line.trim().length === 0 || line.trimStart().startsWith('#')) continue;
    const found = ENTRY.exec(line);
    if (!found) return undefined;
    const key = found[1] as string;
    const raw = found[2] as string;
    const valueFrom = start + line.indexOf(raw, key.length + 1);
    const base = { type: 'element' as const };
    let children: PreviewNode[];
    // What the value says, for the order it reads in.
    let shown: string;
    if (raw.startsWith('[') && raw.endsWith(']') && !/[[\]{}]/.test(raw.slice(1, -1))) {
      // A list in brackets: its items, without their quotes.
      children = [];
      let offset = 1;
      for (const piece of raw.slice(1, -1).split(',')) {
        const trimmed = piece.trim();
        const itemFrom = valueFrom + offset + (piece.length - piece.trimStart().length);
        offset += piece.length + 1;
        if (trimmed.length === 0) continue;
        const quoted = QUOTED.exec(trimmed);
        children.push({
          ...base,
          tag: 'item',
          from: itemFrom,
          to: itemFrom + trimmed.length,
          children: [text(quoted ? (quoted[2] as string) : trimmed, itemFrom + (quoted ? 1 : 0))],
        });
      }
      shown = children
        .map((child) =>
          child.type === 'element' ? raw.slice(child.from - valueFrom, child.to - valueFrom) : '',
        )
        .join(' ');
    } else if (/^[[{|>&*!]/.test(raw)) {
      return undefined;
    } else {
      const quoted = QUOTED.exec(raw);
      shown = quoted ? (quoted[2] as string) : raw;
      children = [text(shown, valueFrom + (quoted ? 1 : 0))];
    }
    out.push({
      ...base,
      tag: 'entry',
      from: start,
      to: start + line.length,
      children: [
        { ...base, tag: 'key', from: start, to: start + key.length, children: [text(key, start)] },
        {
          ...base,
          tag: 'value',
          from: valueFrom,
          to: valueFrom + raw.length,
          dir: readingOrder(shown) ?? 'ltr',
          children,
        },
      ],
    });
  }
  return out.length > 0 ? out : undefined;
}

/**
 * The preview of a Markdown document. `limit` stops at the last block that
 * ends at or before it (the parser may not have read a large file to its end yet).
 */
export function markdownPreview(
  tree: Tree,
  source: TextLike,
  options: PreviewOptions = {},
  limit: number = source.length,
): PreviewElement[] {
  const mode = options.mode ?? 'auto';
  const sideRule = options.sideRule ?? 'order';
  const slice = (from: number, to: number): string => source.slice(from, to);

  // Link definitions written apart from their links: [label]: address
  const definitions = new Map<string, string>();
  const label = (value: string): string => value.replace(/\s+/g, ' ').trim().toLowerCase();
  for (let node = tree.topNode.firstChild; node; node = node.nextSibling) {
    if (node.name !== 'LinkReference') continue;
    const name = node.getChild('LinkLabel');
    const url = node.getChild('URL');
    if (name && url) definitions.set(label(slice(name.from + 1, name.to - 1)), address(url));
  }

  function address(url: SyntaxNode): string {
    const raw = slice(url.from, url.to);
    return raw.startsWith('<') && raw.endsWith('>') ? raw.slice(1, -1) : raw;
  }

  // --- Inside a block ---------------------------------------------------------

  /** The pieces of a node between `from` and `to`, as read: marks left out. */
  function inline(parent: SyntaxNode, from = parent.from, to = parent.to): PreviewNode[] {
    const root: PreviewNode[] = [];
    /** Inline HTML tags that are open, innermost last. */
    const open: { tag: PreviewTag; from: number; dir?: Dir; children: PreviewNode[] }[] = [];
    const out = (): PreviewNode[] => open[open.length - 1]?.children ?? root;
    const closeTop = (end: number): void => {
      const top = open.pop();
      if (!top) return;
      out().push({
        type: 'element',
        tag: top.tag,
        from: top.from,
        to: end,
        ...(top.dir ? { dir: top.dir } : {}),
        children: top.children,
      });
    };
    let at = from;
    const gap = (until: number): void => {
      if (until > at) out().push(text(slice(at, until), at));
      at = Math.max(at, until);
    };

    for (let node = parent.firstChild; node; node = node.nextSibling) {
      if (node.to <= from) continue;
      if (node.from >= to) break;
      gap(node.from);
      at = node.to;
      const name = node.name;
      if (MARKS.has(name)) continue;
      const element = (tag: PreviewTag, children: PreviewNode[], more = {}): void => {
        out().push({ type: 'element', tag, from: node.from, to: node.to, ...more, children });
      };
      switch (name) {
        case 'Emphasis':
          element('em', inline(node));
          break;
        case 'StrongEmphasis':
          element('strong', inline(node));
          break;
        case 'Strikethrough':
          element('del', inline(node));
          break;
        case 'InlineCode': {
          const marks = node.getChildren('CodeMark');
          const first = marks[0];
          const last = marks[marks.length - 1];
          const start = first ? first.to : node.from;
          const end = last && last !== first ? last.from : node.to;
          let code = slice(start, end).replace(/\n/g, ' ');
          let shift = 0;
          // One space of padding on both sides belongs to the marks.
          if (code.length > 2 && code.startsWith(' ') && code.endsWith(' ') && code.trim() !== '') {
            code = code.slice(1, -1);
            shift = 1;
          }
          element('code', [text(code, start + shift)]);
          break;
        }
        case 'Link':
        case 'Image': {
          const marks = node.getChildren('LinkMark');
          const opener = marks[0];
          const closer = marks[1];
          const inner =
            opener && closer
              ? inline(node, opener.to, closer.from)
              : [text(slice(node.from, node.to))];
          const url = node.getChild('URL');
          const reference = node.getChild('LinkLabel');
          const written =
            opener && closer ? slice(opener.to, closer.from) : slice(node.from, node.to);
          const target = url
            ? address(url)
            : definitions.get(
                label(reference ? slice(reference.from + 1, reference.to - 1) : written),
              );
          const title = node.getChild('LinkTitle');
          const more = title ? { title: slice(title.from + 1, title.to - 1) } : {};
          if (name === 'Image') {
            element('img', [], { ...(target ? { src: target } : {}), alt: plain(inner), ...more });
          } else if (target === undefined) {
            // A reference with no definition is ordinary text in brackets.
            out().push(text(slice(node.from, node.to), node.from));
          } else {
            element('a', inner, { href: target, ...more });
          }
          break;
        }
        case 'Autolink': {
          const url = node.getChild('URL');
          const target = url ? slice(url.from, url.to) : slice(node.from + 1, node.to - 1);
          element('a', [text(target, url?.from ?? node.from + 1)], { href: target });
          break;
        }
        case 'URL':
          element('a', [text(slice(node.from, node.to), node.from)], {
            href: slice(node.from, node.to),
          });
          break;
        case 'HardBreak':
          element('br', []);
          break;
        case 'Escape':
          out().push(text(slice(node.from + 1, node.to), node.from + 1));
          break;
        case 'Entity':
          out().push(text(entity(slice(node.from, node.to))));
          break;
        case 'HTMLTag': {
          const found = HTML_TAG.exec(slice(node.from, node.to));
          const tagName = found?.[2]?.toLowerCase() ?? '';
          if (tagName === 'br') element('br', []);
          const tag = INLINE_HTML[tagName];
          if (!found || !tag) break;
          if (found[1] === '/') {
            // Close back to the matching opening tag, if there is one.
            const index = open.map((entry) => entry.tag).lastIndexOf(tag);
            while (index >= 0 && open.length > index) closeTop(node.to);
          } else {
            const dir = DIR_ATTRIBUTE.exec(found[3] ?? '')?.[1]?.toLowerCase() as Dir | undefined;
            open.push({ tag, from: node.from, ...(dir ? { dir } : {}), children: [] });
          }
          break;
        }
        default:
          // Anything else that holds text: read what is inside it.
          out().push(...inline(node));
      }
    }
    gap(to);
    // A tag left open closes with its block.
    while (open.length > 0) closeTop(to);
    return root;
  }

  /** The text of some pieces, without their formatting. */
  function plain(nodes: readonly PreviewNode[]): string {
    return nodes
      .map((node) => (node.type === 'text' ? node.text : (node.alt ?? plain(node.children))))
      .join('');
  }

  // --- Blocks -------------------------------------------------------------------

  function blocksOf(
    parent: SyntaxNode,
    dirAt: (position: number) => Dir,
    forced: Dir | undefined,
  ): PreviewElement[] {
    const out: PreviewElement[] = [];
    /** Directions set by HTML containers that are open, innermost last. */
    const containers: (Dir | undefined)[] = [];
    for (let node = parent.firstChild; node; node = node.nextSibling) {
      if (node.to > limit) break;
      if (node.name === 'HTMLBlock') {
        const found = CONTAINER.exec(slice(node.from, node.to));
        if (found) {
          if (found[1] === '/') containers.pop();
          else {
            containers.push(
              DIR_ATTRIBUTE.exec(found[3] ?? '')?.[1]?.toLowerCase() as Dir | undefined,
            );
          }
          continue;
        }
      }
      const inherited = [...containers].reverse().find((dir) => dir !== undefined) ?? forced;
      const made = block(node, dirAt, inherited);
      if (made) out.push(made);
    }
    return out;
  }

  /** Whether an empty line stands between two items of a list, or between two blocks of one item. */
  function loose(list: SyntaxNode): boolean {
    const apart = (a: SyntaxNode, b: SyntaxNode): boolean =>
      /\n[ \t>]*\n/.test(slice(a.to, b.from));
    for (let item = list.firstChild; item; item = item.nextSibling) {
      if (item.nextSibling && apart(item, item.nextSibling)) return true;
      for (let part = item.firstChild; part?.nextSibling; part = part.nextSibling) {
        if (part.name !== 'ListMark' && apart(part, part.nextSibling)) return true;
      }
    }
    return false;
  }

  function block(
    node: SyntaxNode,
    dirAt: (position: number) => Dir,
    forced: Dir | undefined,
  ): PreviewElement | undefined {
    const name = node.name;
    if (MARKS.has(name) || name === 'LinkReference') return undefined;
    const dir = forced ?? dirAt(node.from);
    const base = { type: 'element' as const, from: node.from, to: node.to };
    const heading = HEADINGS[name];
    if (heading) return { ...base, tag: heading, dir, children: inline(node) };
    switch (name) {
      case 'Paragraph':
        return { ...base, tag: 'p', dir, children: inline(node) };
      case 'Blockquote':
        return { ...base, tag: 'blockquote', dir, children: blocksOf(node, dirAt, forced) };
      case 'BulletList':
        return {
          ...base,
          tag: 'ul',
          dir,
          ...(loose(node) ? { loose: true } : {}),
          children: blocksOf(node, dirAt, forced),
        };
      case 'OrderedList': {
        const mark = node.firstChild?.getChild('ListMark');
        const start = mark ? Number.parseInt(slice(mark.from, mark.to), 10) : 1;
        return {
          ...base,
          tag: 'ol',
          dir,
          ...(Number.isFinite(start) && start !== 1 ? { start } : {}),
          ...(loose(node) ? { loose: true } : {}),
          children: blocksOf(node, dirAt, forced),
        };
      }
      case 'ListItem': {
        const task = node.getChild('Task');
        const marker = task?.getChild('TaskMarker');
        const checked = marker ? /x/i.test(slice(marker.from, marker.to)) : undefined;
        return {
          ...base,
          tag: 'li',
          dir,
          ...(checked === undefined ? {} : { checked }),
          children: blocksOf(node, dirAt, forced),
        };
      }
      case 'Task':
        return { ...base, tag: 'p', dir, children: inline(node) };
      case 'FencedCode':
      case 'CodeBlock': {
        const pieces = node.getChildren('CodeText');
        const first = pieces[0];
        const last = pieces[pieces.length - 1];
        const info = node.getChild('CodeInfo');
        let code = first && last ? slice(first.from, last.to) : '';
        // An indented block: the indentation of its later lines is not part of the code.
        if (name === 'CodeBlock') code = code.replace(/\n(?: {4}|\t)/g, '\n');
        return {
          ...base,
          tag: 'pre',
          dir: 'ltr',
          ...(info ? { info: slice(info.from, info.to).trim() } : {}),
          children: [text(code, first?.from)],
        };
      }
      case 'HorizontalRule':
        return { ...base, tag: 'hr', children: [] };
      case 'HTMLBlock':
        return {
          ...base,
          tag: 'html',
          dir: 'ltr',
          children: [text(slice(node.from, node.to), node.from)],
        };
      case 'FrontMatter': {
        // Its inside is a YAML tree of its own: the text is what lies between the two marks.
        const marks = node.getChildren('FrontMatterMark');
        const first = marks[0];
        const last = marks[marks.length - 1];
        const from = first ? first.to + 1 : node.from;
        const to = last && last !== first ? last.from - 1 : node.to;
        const yaml = to > from ? slice(from, to) : '';
        return {
          ...base,
          tag: 'front',
          dir: 'ltr',
          children: frontEntries(yaml, from) ?? (yaml ? [text(yaml, from)] : []),
        };
      }
      case 'Table':
        return table(node, dir);
      default:
        // A block this version does not know: its text, as a paragraph.
        return { ...base, tag: 'p', dir, children: [text(slice(node.from, node.to), node.from)] };
    }
  }

  function table(node: SyntaxNode, dir: Dir): PreviewElement {
    const base = { type: 'element' as const };
    const delimiter = node.getChild('TableDelimiter');
    const aligns = delimiter
      ? slice(delimiter.from, delimiter.to)
          .replace(/^\s*\|/, '')
          .replace(/\|\s*$/, '')
          .split('|')
          .map((cell): PreviewElement['align'] => {
            const dashes = cell.trim();
            const left = dashes.startsWith(':');
            const right = dashes.endsWith(':');
            return left && right ? 'center' : right ? 'right' : left ? 'left' : undefined;
          })
      : [];
    const row = (line: SyntaxNode, tag: 'th' | 'td'): PreviewElement => {
      const cells: PreviewElement[] = [];
      // Each cell reads in the order of its own text, as in the source; a
      // cell with no letter follows the table.
      const cell = (from: number, to: number, children: PreviewNode[]): void => {
        const align = aligns[cells.length];
        const order = to > from ? (readingOrder(slice(from, to)) ?? dir) : dir;
        cells.push({ ...base, tag, from, to, dir: order, ...(align ? { align } : {}), children });
      };
      // The parser makes no node for an empty cell: two bars with nothing
      // between them are one, so every row keeps its columns.
      let filled = true;
      for (let child = line.firstChild; child; child = child.nextSibling) {
        if (child.name === 'TableCell') {
          cell(child.from, child.to, inline(child));
          filled = true;
        } else if (child.name === 'TableDelimiter') {
          const leading = child === line.firstChild || slice(line.from, child.from).trim() === '';
          if (!filled && !leading) cell(child.from, child.from, []);
          filled = false;
        }
      }
      // A short row is filled up to the heading's columns; extra cells are left out.
      if (aligns.length > 0) {
        while (cells.length < aligns.length) cell(line.to, line.to, []);
        cells.length = aligns.length;
      }
      return { ...base, tag: 'tr', from: line.from, to: line.to, children: cells };
    };
    const header = node.getChild('TableHeader');
    const rows = node.getChildren('TableRow');
    const section = (tag: 'thead' | 'tbody', lines: PreviewElement[]): PreviewElement[] => {
      const first = lines[0];
      const last = lines[lines.length - 1];
      return first && last
        ? [{ ...base, tag, from: first.from, to: last.to, children: lines }]
        : [];
    };
    return {
      ...base,
      tag: 'table',
      from: node.from,
      to: node.to,
      dir,
      children: [
        ...section('thead', header ? [row(header, 'th')] : []),
        ...section(
          'tbody',
          rows.map((line) => row(line, 'td')),
        ),
      ],
    };
  }

  // --- The document: one top-level block at a time -----------------------------------

  const out: PreviewElement[] = [];
  const containers: (Dir | undefined)[] = [];
  for (let node = tree.topNode.firstChild; node; node = node.nextSibling) {
    if (node.to > limit) break;
    if (node.name === 'HTMLBlock') {
      const found = CONTAINER.exec(slice(node.from, node.to));
      if (found) {
        if (found[1] === '/') containers.pop();
        else {
          containers.push(
            DIR_ATTRIBUTE.exec(found[3] ?? '')?.[1]?.toLowerCase() as Dir | undefined,
          );
        }
        continue;
      }
    }
    // The same rule as the source gives every block inside this one its side.
    const sides = findBlocks(markdown, tree, source, node.from, node.to, mode, sideRule);
    const dirAt = (position: number): Dir => {
      for (let i = sides.length - 1; i >= 0; i--) {
        const side = sides[i];
        if (side && side.from <= position && position <= side.to) {
          return side.order ?? side.direction;
        }
      }
      return 'ltr';
    };
    const forced = [...containers].reverse().find((dir) => dir !== undefined);
    const made = block(node, dirAt, forced);
    if (!made) continue;
    // The side of a block is said when it is not the side of its order: in
    // Left and Right always, in Auto when the side goes by the first character.
    const side = sides.find((block) => block.from <= node.from && node.from <= block.to)?.side;
    const own = made.dir === 'rtl' ? 'right' : 'left';
    out.push(
      mode !== 'auto' ? { ...made, side: mode } : side && side !== own ? { ...made, side } : made,
    );
  }
  return out;
}
