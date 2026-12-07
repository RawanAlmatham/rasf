// Highlighted ranges on top of the text: search matches now, diagnostics
// later. A mark is drawn inside a direction region and can start or end in
// the middle of a word; Arabic letters must stay joined across its edges.

import { StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';

import type { MarkRange } from './types.ts';

export const setMarks = StateEffect.define<readonly MarkRange[]>();

const mark = Decoration.mark({ class: 'rasf-mark' });

export const marksField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, tr) {
    let next = marks.map(tr.changes);
    for (const effect of tr.effects) {
      if (!effect.is(setMarks)) continue;
      const length = tr.newDoc.length;
      next = Decoration.set(
        effect.value
          .filter((r) => r.from < r.to && r.from >= 0 && r.to <= length)
          .map((r) => mark.range(r.from, r.to)),
        true,
      );
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});
