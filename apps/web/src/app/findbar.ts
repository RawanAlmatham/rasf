// The find row (docs/design.md: "Find is a row, not a dialog"), with search
// and replace that understand Arabic writing.
//
// The matching is in @rasf/core (search.ts); this file only draws the row.
// One compact row: three small switches inside the field (match case, whole word,
// pattern), a button that opens the switches for Arabic letters and says how
// many are on, and a button that opens a second row for replacing.

import {
  SEARCH_LIMIT,
  foldText,
  replacementFor,
  search,
  type FoldedText,
  type RasfEditor,
  type SearchMatch,
  type SearchOptions,
} from '@rasf/editor';
import { fill, h } from './dom.ts';
import { ICONS } from './icons.ts';
import type { Messages } from '../locales/index.ts';

export interface Match {
  readonly from: number;
  readonly to: number;
}

/** Every place `query` occurs in `text`, upper and lower case alike, up to `limit` (the simple find). */
export function findAll(text: string, query: string, limit = SEARCH_LIMIT): Match[] {
  const result = search(text, query, {}, limit);
  return 'matches' in result ? result.matches.map(({ from, to }) => ({ from, to })) : [];
}

/** The switches inside the field, with the sign each one shows. */
const IN_FIELD = [
  ['matchCase', 'Aa'],
  ['wholeWord', '“w”'],
  ['regex', '.*'],
] as const satisfies readonly (readonly [keyof SearchOptions, string])[];

/** The switches for Arabic letters, in the order of the menu, with the letters each is about. */
const ARABIC = [
  ['ignoreDiacritics', 'بَ بُ بِ'],
  ['alefForms', 'أ إ آ ا'],
  ['hamzaForms', 'ؤ ئ ء'],
  ['tehYeh', 'ة ه · ى ي'],
  ['ignoreTatweel', 'ـ'],
  ['prefixes', 'و ف ب ك ل ال'],
] as const satisfies readonly (readonly [keyof SearchOptions, string])[];

type OptionName = (typeof IN_FIELD)[number][0] | (typeof ARABIC)[number][0];

const HAS_ARABIC = /\p{Script=Arabic}/u;

export class FindBar {
  readonly element: HTMLElement;
  readonly #input: HTMLInputElement;
  readonly #count: HTMLElement;
  readonly #previous: HTMLButtonElement;
  readonly #next: HTMLButtonElement;
  readonly #close: HTMLButtonElement;
  readonly #optionsButton: HTMLButtonElement;
  readonly #replaceButton: HTMLButtonElement;
  /** The small menu of switches for Arabic letters. */
  readonly #optionsRow: HTMLElement;
  readonly #field: HTMLElement;
  readonly #optionBoxes = new Map<
    OptionName,
    { box: HTMLInputElement; label: HTMLElement; holder: HTMLElement; sample?: HTMLElement }
  >();
  readonly #replaceRow: HTMLElement;
  readonly #replaceInput: HTMLInputElement;
  readonly #replaceOne: HTMLButtonElement;
  readonly #replaceAll: HTMLButtonElement;
  readonly #editor: () => RasfEditor | undefined;
  readonly #onClose: () => void;
  #messages: Messages;
  #options: SearchOptions = {};
  #matches: readonly SearchMatch[] = [];
  #complete = true;
  #error: string | undefined;
  #replaced: number | undefined;
  #current = -1;
  #timer: ReturnType<typeof setTimeout> | undefined;
  /** The text folded under the options, kept while neither changes. */
  #folded: FoldedText | undefined;

  constructor(messages: Messages, editor: () => RasfEditor | undefined, onClose: () => void) {
    this.#messages = messages;
    this.#editor = editor;
    this.#onClose = onClose;
    const input = (id: string, className: string): HTMLInputElement =>
      h('input', {
        type: 'text',
        id,
        class: className,
        dir: 'auto',
        autocomplete: 'off',
        spellcheck: 'false',
      });
    this.#input = input('find-input', 'find-input');
    this.#count = h('span', { id: 'find-count', class: 'find-count', 'aria-live': 'polite' });
    const iconButton = (id: string, icon: string, run: () => void): HTMLButtonElement =>
      h('button', { type: 'button', id, class: 'icon-button', html: icon, onclick: run });
    const pill = (id: string, run: () => void): HTMLButtonElement =>
      h('button', {
        type: 'button',
        id,
        class: 'find-pill',
        'aria-expanded': 'false',
        onclick: run,
      });
    this.#previous = iconButton('find-previous', ICONS.up, () => this.step(-1));
    this.#next = iconButton('find-next', ICONS.down, () => this.step(1));
    this.#close = iconButton('find-close', ICONS.close, () => this.close());
    this.#optionsButton = pill('find-options-toggle', () => this.#toggleMenu());
    this.#optionsButton.setAttribute('aria-controls', 'find-options');
    this.#replaceButton = pill('find-replace-toggle', () => {
      this.#replaceRow.hidden = !this.#replaceRow.hidden;
      this.#replaceButton.setAttribute('aria-expanded', String(!this.#replaceRow.hidden));
      if (!this.#replaceRow.hidden) this.#replaceInput.focus();
    });

    // --- Options: every one is a tick box underneath, drawn as a switch ---
    const box = (name: OptionName): HTMLInputElement => {
      const made = h('input', { type: 'checkbox', id: `find-option-${name}` });
      made.addEventListener('change', () => {
        this.#options = { ...this.#options, [name]: made.checked };
        this.#renderOptions();
        this.#folded = undefined;
        this.#search(false);
      });
      return made;
    };
    const inField = IN_FIELD.map(([name, sign]) => {
      const made = box(name);
      const label = h('span', { 'aria-hidden': 'true', dir: 'ltr' }, sign);
      const holder = h('label', { class: 'find-switch', for: made.id }, made, label);
      this.#optionBoxes.set(name, { box: made, label, holder });
      return holder;
    });
    const rows = ARABIC.map(([name, letters]) => {
      const made = box(name);
      made.classList.add('switch-box');
      const label = h('span', { class: 'find-menu-label' });
      const sample = h('span', { class: 'find-menu-letters', dir: 'rtl', lang: 'ar' }, letters);
      const holder = h(
        'label',
        { class: 'find-menu-row', for: made.id },
        h('span', { class: 'find-menu-text' }, label, sample),
        made,
      );
      this.#optionBoxes.set(name, { box: made, label, holder, sample });
      return holder;
    });
    this.#optionsRow = h(
      'div',
      { class: 'find-menu', id: 'find-options', role: 'group', hidden: true },
      ...rows,
    );
    // The menu closes when the keyboard or the pointer goes elsewhere.
    this.#optionsRow.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      this.#toggleMenu(false);
      this.#optionsButton.focus();
    });
    // In WebKit (macOS, Linux) a clicked button does not take the focus, so
    // Escape may come from anywhere: while the menu is open it closes the
    // menu first, before anything else sees it.
    document.addEventListener(
      'keydown',
      (event) => {
        if (event.key !== 'Escape' || this.#optionsRow.hidden) return;
        event.preventDefault();
        event.stopPropagation();
        this.#toggleMenu(false);
        this.#optionsButton.focus();
      },
      true,
    );
    document.addEventListener('pointerdown', (event) => {
      const target = event.target as Node | null;
      if (
        !this.#optionsRow.hidden &&
        !this.#optionsRow.contains(target) &&
        !this.#optionsButton.contains(target)
      ) {
        this.#toggleMenu(false);
      }
    });
    this.#optionsRow.addEventListener('focusout', (event) => {
      const next = event.relatedTarget as Node | null;
      if (next && !this.#optionsRow.contains(next) && next !== this.#optionsButton) {
        this.#toggleMenu(false);
      }
    });
    window.addEventListener('resize', () => this.#toggleMenu(false));

    // --- Replace ---
    this.#replaceInput = input('replace-input', 'find-input');
    this.#replaceOne = h('button', {
      type: 'button',
      class: 'button',
      id: 'replace-one',
      onclick: () => this.replaceOne(),
    });
    this.#replaceAll = h('button', {
      type: 'button',
      class: 'button',
      id: 'replace-all',
      onclick: () => this.replaceAll(),
    });
    this.#replaceRow = h(
      'div',
      { class: 'find-row find-replace', id: 'find-replace', hidden: true },
      this.#replaceInput,
      this.#replaceOne,
      this.#replaceAll,
    );

    this.#field = h('div', { class: 'find-field' }, this.#input, ...inField);
    this.element = h(
      'div',
      { class: 'find-area', id: 'findbar', role: 'search', hidden: true },
      h(
        'div',
        { class: 'findbar' },
        h('span', { class: 'find-icon', html: ICONS.find }),
        this.#field,
        this.#count,
        this.#previous,
        this.#next,
        this.#optionsButton,
        this.#replaceButton,
        h('span', { class: 'grow' }),
        this.#close,
      ),
      this.#replaceRow,
      this.#optionsRow,
    );
    this.#input.addEventListener('input', () => this.#search(true));
    this.element.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && event.target === this.#replaceInput) {
        event.preventDefault();
        if (event.ctrlKey || event.metaKey) this.replaceAll();
        else this.replaceOne();
      } else if (event.key === 'Enter' && event.target === this.#input) {
        event.preventDefault();
        this.step(event.shiftKey ? -1 : 1);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.close();
      }
    });
    this.setMessages(messages);
  }

  get isOpen(): boolean {
    return !this.element.hidden;
  }

  get options(): SearchOptions {
    return this.#options;
  }

  setMessages(messages: Messages): void {
    this.#messages = messages;
    const m = messages;
    this.element.setAttribute('aria-label', m.find);
    this.#input.placeholder = m.findPlaceholder;
    this.#input.setAttribute('aria-label', m.findPlaceholder);
    this.#replaceInput.placeholder = m.replaceWith;
    this.#replaceInput.setAttribute('aria-label', m.replaceWith);
    for (const [button, label] of [
      [this.#previous, m.findPrevious],
      [this.#next, m.findNext],
      [this.#close, m.findClose],
    ] as const) {
      button.title = label;
      button.setAttribute('aria-label', label);
    }
    this.#replaceButton.textContent = m.replace;
    this.#replaceOne.textContent = m.replace;
    this.#replaceAll.textContent = m.replaceAll;
    this.#optionsRow.setAttribute('aria-label', m.findArabic);
    this.#replaceRow.setAttribute('aria-label', m.replace);
    for (const [name, { box, label, holder, sample }] of this.#optionBoxes) {
      const text = m.findOption[name];
      if (sample) {
        label.textContent = text;
        // A text that already shows its letters (the Arabic one) needs no second sample.
        sample.hidden = HAS_ARABIC.test(text);
      } else {
        // In the field there is room for a sign only: the words are the name and the tooltip.
        box.setAttribute('aria-label', text);
        holder.title = text;
      }
    }
    this.#renderOptions();
    this.#renderCount();
  }

  /** Shows the row with the selected text, if it is short and on one line, as what to find. */
  open(withReplace = false): void {
    const editor = this.#editor();
    if (!editor) return;
    this.element.hidden = false;
    const { anchor, head } = editor.selection;
    const selected = editor.text.slice(Math.min(anchor, head), Math.max(anchor, head));
    if (selected !== '' && selected.length <= 200 && !selected.includes('\n')) {
      this.#input.value = selected;
    }
    if (withReplace) {
      this.#replaceRow.hidden = false;
      this.#replaceButton.setAttribute('aria-expanded', 'true');
    }
    this.#input.focus();
    this.#input.select();
    this.#folded = undefined;
    this.#search(false);
  }

  close(): void {
    if (!this.isOpen) return;
    clearTimeout(this.#timer);
    this.#toggleMenu(false);
    this.element.hidden = true;
    this.#matches = [];
    this.#current = -1;
    this.#folded = undefined;
    const editor = this.#editor();
    editor?.setMarks([]);
    this.#onClose();
    editor?.focus();
  }

  /** The document changed, or another one is shown: look again, a moment later. */
  refresh(): void {
    if (!this.isOpen) return;
    this.#folded = undefined;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#search(false), 150);
  }

  /** Goes to the next (1) or the previous (-1) match, round and round. */
  step(by: 1 | -1): void {
    if (!this.isOpen) {
      this.open();
      return;
    }
    const total = this.#matches.length;
    if (total === 0) return;
    this.#current = (this.#current + by + total) % total;
    this.#show();
  }

  /**
   * Replaces the current match and goes to the next. The first press, when
   * the current match is not selected yet, only selects it.
   */
  replaceOne(): void {
    const editor = this.#editor();
    const match = this.#matches[this.#current];
    if (!editor || !match) return;
    const { anchor, head } = editor.selection;
    if (Math.min(anchor, head) !== match.from || Math.max(anchor, head) !== match.to) {
      this.#show();
      return;
    }
    const insert = replacementFor(
      editor.text,
      match,
      this.#replaceInput.value,
      this.#options.regex === true,
    );
    editor.replaceRanges([{ from: match.from, to: match.to, insert }]);
    this.#folded = undefined;
    this.#search(false);
    const after = match.from + insert.length;
    const next = this.#matches.findIndex((other) => other.from >= after);
    this.#current = this.#matches.length === 0 ? -1 : next < 0 ? 0 : next;
    if (this.#current >= 0) this.#show();
    else this.#renderCount();
  }

  /** Replaces every match at once: one edit, which one undo takes back. */
  replaceAll(): void {
    const editor = this.#editor();
    const query = this.#input.value;
    if (!editor || query === '') return;
    const text = editor.text;
    const result = search(this.#foldedFor(editor), query, this.#options, Infinity);
    if ('error' in result) return;
    const regex = this.#options.regex === true;
    const replacement = this.#replaceInput.value;
    editor.replaceRanges(
      result.matches.map((match) => ({
        from: match.from,
        to: match.to,
        insert: replacementFor(text, match, replacement, regex),
      })),
    );
    this.#folded = undefined;
    this.#search(false);
    this.#replaced = result.matches.length;
    this.#renderCount();
  }

  /** Opens or closes the menu of switches for Arabic letters, under its button. */
  #toggleMenu(open = this.#optionsRow.hidden): void {
    const menu = this.#optionsRow;
    if (open === !menu.hidden) return;
    menu.hidden = !open;
    this.#optionsButton.setAttribute('aria-expanded', String(open));
    if (!open) return;
    const button = this.#optionsButton.getBoundingClientRect();
    const width = menu.offsetWidth;
    const rtl = document.documentElement.dir === 'rtl';
    const wanted = rtl ? button.right - width : button.left;
    menu.style.top = `${String(Math.round(button.bottom + 6))}px`;
    menu.style.left = `${String(Math.round(Math.max(8, Math.min(wanted, window.innerWidth - width - 8))))}px`;
    this.#optionBoxes.get('ignoreDiacritics')?.box.focus();
  }

  #foldedFor(editor: RasfEditor): FoldedText {
    this.#folded ??= foldText(editor.text, this.#options);
    return this.#folded;
  }

  /** `jump` selects the first match at or after the caret; without it the selection stays. */
  #search(jump: boolean): void {
    const editor = this.#editor();
    if (!editor) return;
    this.#replaced = undefined;
    const result = search(this.#foldedFor(editor), this.#input.value, this.#options);
    if ('error' in result) {
      this.#error = result.error;
      this.#matches = [];
      this.#complete = true;
    } else {
      this.#error = undefined;
      this.#matches = result.matches;
      this.#complete = result.complete;
    }
    editor.setMarks(this.#matches);
    const { anchor, head } = editor.selection;
    const start = Math.min(anchor, head);
    const at = this.#matches.findIndex((match) => match.from >= start);
    this.#current = this.#matches.length === 0 ? -1 : at < 0 ? 0 : at;
    if (jump && this.#current >= 0) this.#show();
    else this.#renderCount();
  }

  #show(): void {
    const match = this.#matches[this.#current];
    if (match) this.#editor()?.select(match.from, match.to);
    this.#renderCount();
  }

  #renderOptions(): void {
    const m = this.#messages;
    const on = ARABIC.filter(([name]) => this.#options[name] === true).length;
    this.#optionsButton.textContent = on === 0 ? m.findArabic : fill(m.findArabicOn, { count: on });
    this.#optionsButton.classList.toggle('on', on > 0);
    for (const [name, { box, holder }] of this.#optionBoxes) {
      box.checked = this.#options[name] === true;
      // Prefixes belong to whole words.
      if (name === 'prefixes') {
        box.disabled = this.#options.wholeWord !== true;
        holder.title = box.disabled ? m.findPrefixesNeed : '';
      }
    }
  }

  #renderCount(): void {
    const m = this.#messages;
    const total = this.#matches.length;
    const none = total === 0 && this.#input.value !== '';
    this.#count.textContent =
      this.#error !== undefined
        ? m.findBadPattern
        : this.#replaced !== undefined
          ? fill(m.replacedCount, { count: this.#replaced })
          : none
            ? m.findNone
            : total === 0
              ? ''
              : fill(m.findCount, {
                  current: this.#current + 1,
                  total: this.#complete ? total : `${total}+`,
                });
    if (this.#error !== undefined) this.#count.title = this.#error;
    else this.#count.removeAttribute('title');
    this.#field.classList.toggle('none', none || this.#error !== undefined);
    this.#previous.disabled = total === 0;
    this.#next.disabled = total === 0;
    this.#replaceOne.disabled = total === 0;
    this.#replaceAll.disabled = total === 0;
  }
}
