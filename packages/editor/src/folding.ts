// Folding (decision D-047): what is between brackets or tags, under
// a key, or under a heading can be collapsed to one line and opened again.
// On screen only: the text is never changed, and what is collapsed is still
// searched, checked and saved.
//
// A format says which of its nodes can be collapsed (FormatModule.folds); the
// editor does the rest from the parse tree it already has.

import {
  codeFolding,
  foldAll,
  foldCode,
  foldGutter,
  foldService,
  foldedRanges,
  syntaxTree,
  unfoldAll,
  unfoldCode,
} from '@codemirror/language';
import type { EditorState, Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { FormatModule } from '@rasf/formats';
import type { SyntaxNode } from '@lezer/common';

type FoldKind = NonNullable<FormatModule['folds']>[string];

const HEADING = /Heading(\d)$/;

/** The end of a stretch, without the spaces and line breaks after its last character. */
function trimmed(state: EditorState, from: number, to: number): number {
  while (to > from && /\s/.test(state.doc.sliceString(to - 1, to))) to--;
  return to;
}

/** The stretch a node hides when it is collapsed, or null when it has none on this line. */
function rangeOf(
  state: EditorState,
  node: SyntaxNode,
  kind: FoldKind,
  lineEnd: number,
): { from: number; to: number } | null {
  if (kind === 'inside') {
    // Between the opening and the closing: brackets, or the two tags of an element.
    const first = node.firstChild;
    const last = node.lastChild;
    if (!first || !last || first === last) return null;
    const from = first.to;
    const to = last.from > from ? last.from : node.to;
    return from <= lineEnd && to > lineEnd ? { from, to } : null;
  }
  if (kind === 'section') {
    // Under a heading: up to the next heading of the same level or a higher one.
    const level = Number(HEADING.exec(node.name)?.[1] ?? 6);
    let end = state.doc.length;
    for (let next = node.nextSibling; next; next = next.nextSibling) {
      const other = HEADING.exec(next.name);
      if (other && Number(other[1]) <= level) {
        end = next.from;
        break;
      }
    }
    const to = trimmed(state, lineEnd, end);
    return to > lineEnd ? { from: lineEnd, to } : null;
  }
  // Everything after the first line, up to the last character that is not a space.
  const to = trimmed(state, lineEnd, node.to);
  return to > lineEnd ? { from: lineEnd, to } : null;
}

/** What the line can collapse: the outermost thing that opens on it and closes after it. */
export function formatFolds(format: FormatModule): Extension {
  const folds = format.folds;
  if (!folds) return [];
  return foldService.of((state, lineStart, lineEnd) => {
    const tree = syntaxTree(state);
    if (tree.length < lineEnd) return null;
    let found: { from: number; to: number } | null = null;
    for (let node: SyntaxNode | null = tree.resolveInner(lineEnd, -1); node; node = node.parent) {
      if (node.from < lineStart) break;
      const kind = folds[node.name];
      if (!kind) continue;
      // A heading ends on its own line and hides what follows it; the others must reach past the line.
      if (kind !== 'section' && node.to <= lineEnd) continue;
      found = rangeOf(state, node, kind, lineEnd) ?? found;
    }
    return found;
  });
}

function arrow(open: boolean): HTMLElement {
  const marker = document.createElement('span');
  marker.className = `rasf-fold-arrow ${open ? 'rasf-fold-open' : 'rasf-fold-closed'}`;
  return marker;
}

/** The arrows beside the line numbers and the mark where something is collapsed. */
export const folding: Extension = [
  codeFolding({
    placeholderDOM(_view, onclick) {
      const mark = document.createElement('span');
      mark.className = 'rasf-fold-mark';
      mark.textContent = '…';
      mark.setAttribute('aria-hidden', 'true');
      mark.addEventListener('click', onclick);
      return mark;
    },
  }),
  foldGutter({ markerDOM: arrow }),
  // The caret steps over a collapsed stretch as over one character: it never
  // rests inside what cannot be seen. (Going there on purpose, by a search or
  // a click on the mark, opens the stretch.)
  EditorView.atomicRanges.of((view) => foldedRanges(view.state)),
];

/** Collapses what the caret's line opens. False when there is nothing to collapse there. */
export const foldHere = (view: EditorView): boolean => foldCode(view);
/** Opens what is collapsed on the caret's line. */
export const unfoldHere = (view: EditorView): boolean => unfoldCode(view);
export const foldEverything = (view: EditorView): boolean => foldAll(view);
export const unfoldEverything = (view: EditorView): boolean => unfoldAll(view);

/** The stretches that are collapsed now, in order. */
export function collapsed(state: EditorState): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  foldedRanges(state).between(0, state.doc.length, (from, to) => {
    out.push({ from, to });
  });
  return out;
}
