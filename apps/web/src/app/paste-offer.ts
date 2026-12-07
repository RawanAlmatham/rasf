// The quiet offer after a paste (decision D-042): when the pasted
// text holds hidden direction marks, no-break spaces, curly quotes, old
// letter forms or unusual line breaks, a small row offers to clean it; when
// it landed in a JSON string or XML text and would break it, the row also
// offers to fit it. Nothing changes unless the user chooses; cleaning touches
// only the pasted text and is one undo step. The row goes away at the next
// edit.
//
// One row above the status bar, out of the way: the kinds found are words to
// switch on or off, then "Clean".

import {
  cleanPasted,
  findPasteIssues,
  fitPasted,
  tickedByDefault,
  type RasfEditor,
  type PasteInfo,
  type PasteIssue,
} from '@rasf/editor';
import type { Messages } from '../locales/index.ts';
import { fill, h } from './dom.ts';
import { ICONS } from './icons.ts';

interface Shown {
  readonly editor: RasfEditor;
  readonly from: number;
  readonly to: number;
  readonly text: string;
  readonly context: PasteInfo['context'];
  /** The length of the document when the row was shown: any later edit ends the offer. */
  readonly length: number;
}

export class PasteOffer {
  readonly element: HTMLElement;
  #messages: Messages;
  #shown: Shown | undefined;
  #chosen = new Set<PasteIssue>();

  constructor(messages: Messages) {
    this.#messages = messages;
    this.element = h('div', {
      class: 'paste-offer',
      id: 'paste-offer',
      role: 'status',
      hidden: true,
    });
  }

  setMessages(messages: Messages): void {
    this.#messages = messages;
    this.#render();
  }

  /** After a paste: shows the row if there is anything to offer. */
  show(editor: RasfEditor, paste: PasteInfo): void {
    this.#shown = {
      editor,
      from: paste.from,
      to: paste.to,
      text: paste.text,
      context: paste.context,
      length: editor.length,
    };
    this.#chosen = new Set(
      findPasteIssues(paste.text)
        .map((found) => found.issue)
        .filter(tickedByDefault),
    );
    this.#render();
  }

  hide(): void {
    this.#shown = undefined;
    this.#render();
  }

  /** The text changed: the offer ends, unless the pasted text is still exactly in place. */
  textChanged(editor: RasfEditor): void {
    const shown = this.#shown;
    if (!shown || shown.editor !== editor) return;
    if (editor.length !== shown.length || editor.slice(shown.from, shown.to) !== shown.text) {
      this.hide();
    }
  }

  #replace(insert: string): void {
    const shown = this.#shown;
    if (!shown || shown.editor.slice(shown.from, shown.to) !== shown.text) {
      this.hide();
      return;
    }
    shown.editor.replaceRanges([{ from: shown.from, to: shown.to, insert }]);
    // What is left to offer about the text now in place (curly quotes kept, say).
    this.show(shown.editor, {
      from: shown.from,
      to: shown.from + insert.length,
      text: insert,
      ...(shown.context ? { context: shown.context } : {}),
    });
    shown.editor.focus();
  }

  #render(): void {
    const shown = this.#shown;
    const m = this.#messages;
    const issues = shown ? findPasteIssues(shown.text) : [];
    const fitted = shown?.context ? fitPasted(shown.text, shown.context) : undefined;
    this.element.hidden = !shown || (issues.length === 0 && fitted === undefined);
    if (this.element.hidden || !shown) {
      this.element.replaceChildren();
      return;
    }
    const button = (id: string, label: string, run: () => void, main = false): HTMLButtonElement =>
      h(
        'button',
        { type: 'button', id, class: main ? 'button main' : 'button', onclick: run },
        label,
      );
    const row = h(
      'div',
      { class: 'paste-row' },
      h('span', { class: 'paste-label' }, issues.length > 0 ? m.pasteHas : m.pasteLabel),
    );
    if (issues.length > 0) {
      const clean = button(
        'paste-clean',
        m.pasteClean,
        () => this.#replace(cleanPasted(shown.text, this.#chosen)),
        true,
      );
      clean.disabled = this.#chosen.size === 0;
      row.append(
        h(
          'div',
          { class: 'paste-choices', id: 'paste-choices', role: 'group', 'aria-label': m.pasteHas },
          ...issues.map(({ issue, count }) => {
            const box = h('input', { type: 'checkbox', id: `paste-${issue}` });
            box.checked = this.#chosen.has(issue);
            box.addEventListener('change', () => {
              if (box.checked) this.#chosen.add(issue);
              else this.#chosen.delete(issue);
              clean.disabled = this.#chosen.size === 0;
            });
            return h(
              'label',
              { class: 'paste-choice', for: `paste-${issue}` },
              box,
              fill(m.pasteIssues[issue], { count }),
            );
          }),
        ),
        clean,
      );
    }
    if (fitted !== undefined && shown.context) {
      const label = shown.context === 'json-string' ? m.pasteFitJson : m.pasteFitXml;
      row.append(button('paste-fit', label, () => this.#replace(fitted)));
    }
    row.append(
      h('span', { class: 'grow' }),
      h('button', {
        type: 'button',
        class: 'icon-button',
        id: 'paste-dismiss',
        html: ICONS.close,
        title: m.dismiss,
        'aria-label': m.dismiss,
        onclick: () => {
          this.hide();
          shown.editor.focus();
        },
      }),
    );
    this.element.replaceChildren(row);
  }
}
