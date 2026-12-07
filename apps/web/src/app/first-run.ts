// The first start (decision D-074): one question, the language of
// the window. It is asked in both languages at once, because the app does not
// know yet which one its reader reads. The answer is kept with the settings,
// so the question is never asked again; it says so that it can be changed.

import type { InterfaceLanguage } from '@rasf/editor';
import { messagesFor } from '../locales/index.ts';
import { h, trapFocus } from './dom.ts';
import { APP_ICON_GROUND } from './icons.ts';

const LANGUAGES: readonly InterfaceLanguage[] = ['ar', 'en'];

/**
 * Asks which language the window should speak. `suggested` (the language of
 * the system) is the one in front; Enter or Escape takes it. Resolves with
 * the choice.
 */
export function askLanguage(
  overlay: HTMLElement,
  suggested: InterfaceLanguage,
): Promise<InterfaceLanguage> {
  return new Promise((resolve) => {
    const texts = LANGUAGES.map((language) => messagesFor(language));
    const done = (language: InterfaceLanguage): void => {
      backdrop.remove();
      resolve(language);
    };
    const buttons = LANGUAGES.map((language) =>
      h(
        'button',
        {
          type: 'button',
          class: language === suggested ? 'first-run-choice suggested' : 'first-run-choice',
          'data-language': language,
          lang: language,
          onclick: () => done(language),
        },
        messagesFor(language).languages[language],
      ),
    );
    const line = (pick: (index: number) => string): HTMLElement[] =>
      LANGUAGES.map((language, index) =>
        h('span', { lang: language, dir: language === 'ar' ? 'rtl' : 'ltr' }, pick(index)),
      );
    const dialog = h(
      'div',
      {
        class: 'first-run',
        id: 'first-run',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': 'first-run-title',
      },
      h('div', { class: 'first-run-icon', html: APP_ICON_GROUND, 'aria-hidden': 'true' }),
      h('h2', {}, `${texts[0]?.appName ?? ''} · ${texts[1]?.appName ?? ''}`),
      h('p', { id: 'first-run-title' }, ...line((index) => texts[index]?.firstRun.title ?? '')),
      h('div', { class: 'first-run-choices' }, ...buttons),
      h('p', { class: 'first-run-note' }, ...line((index) => texts[index]?.firstRun.note ?? '')),
    );
    const backdrop = h('div', { class: 'backdrop' }, dialog);
    backdrop.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        done(suggested);
      } else trapFocus(dialog, event);
    });
    overlay.append(backdrop);
    (buttons[LANGUAGES.indexOf(suggested)] ?? buttons[0])?.focus();
  });
}

/**
 * The second question of the first start, where the app can look for new
 * versions (decision D-077): may it? Only the question and Yes or
 * No, in the language just chosen. Escape answers No.
 */
export function askUpdates(overlay: HTMLElement, language: InterfaceLanguage): Promise<boolean> {
  return new Promise((resolve) => {
    const m = messagesFor(language);
    const done = (yes: boolean): void => {
      backdrop.remove();
      resolve(yes);
    };
    const yes = h(
      'button',
      {
        type: 'button',
        class: 'first-run-choice suggested',
        id: 'first-run-updates-yes',
        onclick: () => done(true),
      },
      m.updates.yes,
    );
    const no = h(
      'button',
      {
        type: 'button',
        class: 'first-run-choice',
        id: 'first-run-updates-no',
        onclick: () => done(false),
      },
      m.updates.no,
    );
    const dialog = h(
      'div',
      {
        class: 'first-run',
        id: 'first-run-updates',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': 'first-run-updates-title',
        lang: language,
        dir: language === 'ar' ? 'rtl' : 'ltr',
      },
      h('div', { class: 'first-run-icon', html: APP_ICON_GROUND, 'aria-hidden': 'true' }),
      h('p', { id: 'first-run-updates-title' }, m.updates.question),
      h('div', { class: 'first-run-choices' }, yes, no),
    );
    const backdrop = h('div', { class: 'backdrop' }, dialog);
    backdrop.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        done(false);
      } else trapFocus(dialog, event);
    });
    overlay.append(backdrop);
    yes.focus();
  });
}
