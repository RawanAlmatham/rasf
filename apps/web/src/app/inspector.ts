// The inspector of invisible characters (decision D-043).
//
// Two parts: a list that opens above the status bar (what the file holds,
// how many of each, "show me", remove), and a small card that says what one
// character is when the pointer rests on its marker or the list shows it.
//
// Showing and hiding markers is on screen only. Removing changes the file,
// so it happens only from a button here, one undo step each time.

import type {
  InvisibleAt,
  InvisibleCount,
  InvisibleId,
  RasfEditor,
  ScreenRect,
} from '@rasf/editor';
import type { App } from './app.ts';
import { fill, h } from './dom.ts';
import { ICONS } from './icons.ts';

/** How long the card stays after the pointer leaves a marker, to give time to reach it. */
const GRACE = 300;

export class Inspector {
  /** The list. The window puts it above the status bar. */
  readonly element: HTMLElement;
  readonly #app: App;
  readonly #card: HTMLElement;
  readonly #title: HTMLElement;
  readonly #switch: HTMLButtonElement;
  readonly #switchLabel: HTMLElement;
  readonly #removeSelection: HTMLButtonElement;
  readonly #removeFile: HTMLButtonElement;
  readonly #close: HTMLButtonElement;
  readonly #list: HTMLElement;
  #open = false;
  /** Where "Show next" stopped last, for each kind. */
  readonly #last = new Map<InvisibleId, number>();
  #cardTimer: ReturnType<typeof setTimeout> | undefined;
  #cardOn: InvisibleAt | undefined;

  constructor(app: App, overlay: HTMLElement) {
    this.#app = app;
    this.#title = h('h2', { id: 'inspector-title' });
    this.#switchLabel = h('span', { id: 'inspector-show-label' });
    this.#switch = h('button', {
      type: 'button',
      class: 'switch',
      id: 'inspector-show',
      role: 'switch',
      'aria-labelledby': 'inspector-show-label',
      onclick: () => app.toggleMarks(),
    });
    this.#removeSelection = h('button', {
      type: 'button',
      class: 'link',
      id: 'inspector-remove-selection',
      onclick: () => this.#remove('selection'),
    });
    this.#removeFile = h('button', {
      type: 'button',
      class: 'link',
      id: 'inspector-remove-all',
      onclick: () => this.#remove('file'),
    });
    this.#close = h('button', {
      type: 'button',
      class: 'icon-button',
      id: 'inspector-close',
      html: ICONS.close,
      onclick: () => app.toggleInspector(false),
    });
    this.#list = h('ol', { id: 'inspector-list', class: 'panel-list' });
    this.element = h(
      'section',
      { class: 'panel', id: 'inspector', hidden: true, 'aria-labelledby': 'inspector-title' },
      h(
        'header',
        { class: 'panel-head' },
        this.#title,
        h('label', { class: 'panel-switch' }, this.#switchLabel, this.#switch),
        h('span', { class: 'grow' }),
        this.#removeSelection,
        this.#removeFile,
        this.#close,
      ),
      this.#list,
    );
    this.#card = h('div', { class: 'card', id: 'invisible-card', role: 'dialog', hidden: true });
    this.#card.addEventListener('mouseenter', () => clearTimeout(this.#cardTimer));
    this.#card.addEventListener('mouseleave', () => this.hideCard());
    overlay.append(this.#card);
  }

  get isOpen(): boolean {
    return this.#open;
  }

  toggle(): void {
    if (this.#open) this.close();
    else this.open();
  }

  open(): void {
    this.#open = true;
    this.render();
    if (!this.element.hidden) this.#switch.focus();
  }

  close(): void {
    this.#open = false;
    this.render();
  }

  /**
   * The selection changed while the list is open: "Remove all in the
   * selection" can be chosen as soon as something is selected. Before, the
   * button was looked at only when the list was drawn, so text selected
   * after opening the list left it greyed out (found by the tests of Part 3).
   */
  selectionChanged(): void {
    const editor = this.#app.active?.editor;
    if (!this.#open || this.element.hidden || !editor) return;
    const { anchor, head } = editor.selection;
    this.#removeSelection.disabled = anchor === head;
  }

  /** Draws the list from what the file in front holds now. */
  render(): void {
    const m = this.#app.messages;
    const doc = this.#app.active;
    const summary = doc?.invisible;
    const show = this.#open && doc !== undefined && summary !== undefined && summary.total > 0;
    this.element.hidden = !show;
    if (!show) {
      this.#list.replaceChildren();
      return;
    }
    const editor = doc.editor;
    this.#title.textContent = fill(m.hiddenMarks, { count: summary.total });
    this.#switchLabel.textContent = m.invisible.showInText;
    this.#switch.setAttribute('aria-checked', String(this.#app.settings.value.showInvisibles));
    this.#removeSelection.textContent = m.invisible.removeSelection;
    this.#removeFile.textContent = m.invisible.removeFile;
    const { anchor, head } = editor.selection;
    this.#removeSelection.disabled = anchor === head;
    this.#close.title = m.close;
    this.#close.setAttribute('aria-label', m.close);

    const risky = new Map<InvisibleId, InvisibleAt['misleading']>();
    for (const found of summary.misleading) {
      // An override outranks "no partner": it is the worse of the two.
      if (risky.get(found.id) !== 'override') risky.set(found.id, found.reason);
    }
    this.#list.replaceChildren(
      ...summary.counts.map((entry) => this.#row(editor, entry, risky.get(entry.id))),
    );
  }

  /** The pointer came to rest on a marker (or left it). */
  pointed(
    editor: RasfEditor,
    hit: (InvisibleAt & { readonly rect: ScreenRect }) | undefined,
  ): void {
    clearTimeout(this.#cardTimer);
    if (!hit) {
      this.#cardTimer = setTimeout(() => this.hideCard(), GRACE);
      return;
    }
    this.#showCard(editor, hit, hit.rect);
  }

  hideCard(): void {
    clearTimeout(this.#cardTimer);
    this.#card.hidden = true;
    this.#cardOn = undefined;
  }

  /** Goes to one invisible character: shows the markers, selects it, and says what it is. */
  show(editor: RasfEditor, position: number): void {
    const found = editor.invisibleAt(position);
    if (!found) return;
    if (!this.#app.settings.value.showInvisibles) this.#app.toggleMarks();
    editor.select(position, position + 1);
    editor.focus();
    // The marker is drawn, and the text scrolled, in the next frame.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const rect = editor.coordsAt(position, 1);
        if (rect) this.#showCard(editor, found, rect);
      }),
    );
  }

  #row(editor: RasfEditor, entry: InvisibleCount, risk: InvisibleAt['misleading']): HTMLElement {
    const m = this.#app.messages;
    const texts = m.invisible;
    const note = risk ? texts[risk] : entry.normal ? texts.normalHere : texts.what[entry.id];
    const next = h(
      'button',
      {
        type: 'button',
        class: 'link',
        'data-action': 'show',
        onclick: () => {
          const from = (this.#last.get(entry.id) ?? -1) + 1;
          const position = risk
            ? this.#nextRisky(entry.id, from)
            : editor.nextInvisible(from, [entry.id]);
          if (position === undefined) return;
          this.#last.set(entry.id, position);
          this.show(editor, position);
        },
      },
      risk ? texts.showMe : texts.showNext,
    );
    const remove = entry.normal
      ? undefined
      : h(
          'button',
          {
            type: 'button',
            class: 'link',
            'data-action': 'remove',
            onclick: () => {
              editor.removeInvisibles({ ids: [entry.id] });
              this.#done(editor);
            },
          },
          texts.removeKind,
        );
    return h(
      'li',
      { class: risk ? 'panel-row danger' : 'panel-row', 'data-id': entry.id },
      // A sign as well as a colour: colour never carries the meaning alone.
      h('span', { class: 'panel-sign', 'aria-hidden': 'true' }, risk ? '×' : ''),
      h(
        'span',
        { class: 'panel-text' },
        h('b', {}, fill(texts.countOf, { count: entry.count, name: texts.names[entry.id] })),
        h('code', { class: 'panel-code' }, entry.id),
        h('small', {}, note),
      ),
      next,
      remove,
    );
  }

  /** The next character of this kind that can mislead, at or after `from`, going round. */
  #nextRisky(id: InvisibleId, from: number): number | undefined {
    const places = (this.#app.active?.invisible.misleading ?? [])
      .filter((found) => found.id === id)
      .map((found) => found.index);
    return places.find((index) => index >= from) ?? places[0];
  }

  #remove(what: 'selection' | 'file'): void {
    const editor = this.#app.active?.editor;
    if (!editor) return;
    if (what === 'file') editor.removeInvisibles();
    else {
      const { anchor, head } = editor.selection;
      editor.removeInvisibles({ from: Math.min(anchor, head), to: Math.max(anchor, head) });
    }
    this.#done(editor);
  }

  /** After a removal: count again at once, and give the keyboard back to the file. */
  #done(editor: RasfEditor): void {
    this.hideCard();
    this.#last.clear();
    this.#app.recountInvisible();
    editor.focus();
  }

  #showCard(editor: RasfEditor, found: InvisibleAt, rect: ScreenRect): void {
    clearTimeout(this.#cardTimer);
    const m = this.#app.messages;
    const texts = m.invisible;
    const hex = found.code.toString(16).toUpperCase().padStart(4, '0');
    const name = texts.names[found.id];
    const note = found.misleading
      ? texts[found.misleading]
      : found.normal
        ? texts.normalHere
        : undefined;
    const act = (id: string, label: string, run: () => void): HTMLButtonElement =>
      h('button', { type: 'button', class: 'link', id, onclick: run }, label);
    this.#card.setAttribute('aria-label', name);
    this.#card.classList.toggle('danger', found.misleading !== undefined);
    this.#card.replaceChildren(
      h('h3', {}, name, h('code', {}, `${found.id} · U+${hex}`)),
      h('p', {}, texts.what[found.id]),
      // An empty paragraph takes no room when there is nothing more to say.
      h('p', { class: 'card-note', hidden: note === undefined }, note ?? ''),
      h(
        'div',
        { class: 'card-actions' },
        act('invisible-remove-one', texts.removeThis, () => {
          editor.removeInvisibles({ from: found.from, to: found.from + 1 });
          this.#done(editor);
        }),
        found.normal
          ? undefined
          : act('invisible-remove-like', texts.removeLike, () => {
              editor.removeInvisibles({ ids: [found.id] });
              this.#done(editor);
            }),
      ),
    );
    this.#card.hidden = false;
    this.#cardOn = found;
    // Under the marker; above it when there is no room below.
    const width = this.#card.offsetWidth;
    const height = this.#card.offsetHeight;
    const left = Math.min(Math.max(8, rect.left - 12), window.innerWidth - width - 8);
    const below = rect.bottom + 8;
    const top = below + height > window.innerHeight - 8 ? rect.top - height - 8 : below;
    this.#card.style.left = `${Math.round(left)}px`;
    this.#card.style.top = `${Math.round(Math.max(8, top))}px`;
  }

  /** The character the card is about, if the card is open. */
  get cardFor(): InvisibleAt | undefined {
    return this.#cardOn;
  }
}
