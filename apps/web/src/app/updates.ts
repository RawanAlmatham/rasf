// New versions (decision D-077). The host looks and installs; the
// page decides when to look and asks the user before anything is installed.
//
// - The user is asked once whether Rasf may look for new versions; the answer
//   is kept with the settings and can be changed in Settings.
// - When allowed, the app looks at start, at most once every three days.
// - A new version is announced in a bar over the file: "What's new" opens the
//   page of the release, "Update and restart" asks about unsaved files as
//   closing does, then installs, and "Later" puts the bar away until the next
//   look. A portable copy is never updated in place: its bar offers the
//   download page instead.
// - A failed look says nothing; a failed update says so, and the working
//   version stays.
// - A look asked for in Settings > About is followed right under its button
//   (looking, nothing new, no connection, or the new version with its
//   buttons), so the update is done without leaving Settings; the bar stays
//   away meanwhile.

import type { App } from './app.ts';
import { h } from './dom.ts';
import { readReleaseNotes, type NotePiece } from './release-notes.ts';

/** What the host says about a newer version. */
export interface AvailableVersion {
  readonly version: string;
  readonly notes?: string | undefined;
}

/** What a host that can look for new versions gives the page. */
export interface UpdateHost {
  /** Whether this copy can look, and whether it can install (not in portable mode). */
  support(): Promise<{ readonly check: boolean; readonly install: boolean }>;
  /** Looks for a newer version; rejects when the look itself failed. */
  check(): Promise<AvailableVersion | undefined>;
  /** Downloads, verifies, installs and restarts; rejects, changing nothing, when it fails. */
  install(): Promise<void>;
  /** The page of the releases: what is new, and the downloads. */
  readonly releasesPage: string;
}

/** The time between two looks. */
export const CHECK_EVERY_MS = 3 * 24 * 60 * 60 * 1000;

/** True when it is time to look again. */
export function dueForCheck(lastCheck: number, now: number): boolean {
  return !(lastCheck > 0 && now >= lastCheck && now - lastCheck < CHECK_EVERY_MS);
}

type State = 'hidden' | 'checking' | 'found' | 'installing' | 'failed' | 'look-failed' | 'none';

/**
 * Puts a message with `{version}` in an element. The version is an element
 * of its own, left to right: inside an Arabic sentence "1.0.0-beta.4" would
 * otherwise be drawn as "beta.4-1.0.0".
 */
function withVersion(element: HTMLElement, template: string, version: string): void {
  const [before = '', after = ''] = template.split('{version}');
  if (!template.includes('{version}')) {
    element.textContent = template;
    return;
  }
  element.replaceChildren(
    before,
    h('bdi', { dir: 'ltr', class: 'update-version' }, version),
    after,
  );
}

/** A line of the notes as text, with bold and code drawn as such; never as HTML. */
function drawn(pieces: readonly NotePiece[]): (string | HTMLElement)[] {
  return pieces.map((piece) =>
    piece.kind === 'bold'
      ? h('b', {}, piece.text)
      : piece.kind === 'code'
        ? h('code', { dir: 'ltr' }, piece.text)
        : piece.text,
  );
}

export class UpdateFlow {
  /** The bar over the file. */
  readonly element: HTMLElement;
  /** What a look asked for in Settings > About shows, under its button. */
  readonly panel: HTMLElement;
  readonly #app: App;
  readonly #text: HTMLElement;
  readonly #news: HTMLButtonElement;
  readonly #install: HTMLButtonElement;
  readonly #later: HTMLButtonElement;
  readonly #panelMark: HTMLElement;
  readonly #panelText: HTMLElement;
  readonly #panelActions: HTMLElement;
  readonly #panelInstall: HTMLButtonElement;
  readonly #panelNews: HTMLButtonElement;
  readonly #panelNotes: HTMLElement;
  #support: { readonly check: boolean; readonly install: boolean } | undefined;
  #found: AvailableVersion | undefined;
  #state: State = 'hidden';
  /** Where the last look was asked for: it is followed there. */
  #place: 'bar' | 'settings' = 'bar';
  /** The button in About that looks now; it waits while a look is under way. */
  checkButton: HTMLButtonElement | undefined;

  constructor(app: App) {
    this.#app = app;
    this.#panelMark = h('span', { class: 'update-mark', 'aria-hidden': 'true' });
    this.#panelText = h('span', { class: 'update-panel-text', id: 'set-update-text' });
    this.#panelInstall = h('button', {
      type: 'button',
      class: 'button main',
      id: 'set-update-install',
      onclick: () => void this.#installNow(),
    });
    this.#panelNews = h('button', {
      type: 'button',
      class: 'button',
      id: 'set-update-news',
      onclick: () => this.#openReleases(),
    });
    this.#panelNotes = h('div', { class: 'update-notes', id: 'set-update-notes', hidden: true });
    this.#panelActions = h(
      'div',
      { class: 'update-panel-actions' },
      this.#panelInstall,
      this.#panelNews,
    );
    this.panel = h(
      'div',
      { class: 'update-panel', id: 'set-update', role: 'status', hidden: true },
      h('p', { class: 'update-panel-line' }, this.#panelMark, this.#panelText),
      this.#panelNotes,
      this.#panelActions,
    );
    this.#text = h('span', { id: 'update-text' });
    this.#news = h('button', {
      type: 'button',
      class: 'button',
      id: 'update-news',
      onclick: () => this.#showNews(),
    });
    this.#install = h('button', {
      type: 'button',
      class: 'button main',
      id: 'update-install',
      onclick: () => void this.#installNow(),
    });
    this.#later = h('button', {
      type: 'button',
      class: 'button',
      id: 'update-later',
      onclick: () => {
        this.#state = 'hidden';
        this.render();
        app.focusBody();
      },
    });
    this.element = h(
      'div',
      { class: 'notice', id: 'update', role: 'status', hidden: true },
      this.#text,
      this.#news,
      this.#install,
      this.#later,
    );
  }

  /** Whether this copy can look for new versions at all. */
  async supported(): Promise<boolean> {
    const host = this.#app.host.updates;
    if (!host) return false;
    this.#support ??= await host.support().catch(() => ({ check: false, install: false }));
    return this.#support.check;
  }

  /** At start: looks when allowed and due. The question itself is asked by the app. */
  async start(): Promise<void> {
    const settings = this.#app.settings.value;
    if (settings.checkUpdates !== 'yes' || !(await this.supported())) return;
    if (!dueForCheck(settings.updatesCheckedAt, Date.now())) return;
    await this.check(false);
  }

  /** True while a look or an update is under way. */
  get busy(): boolean {
    return this.#state === 'checking' || this.#state === 'installing';
  }

  /**
   * Looks now. `told` says the user asked (the button in About): then "there
   * is none" and a failed look are said too, and the look is followed under
   * that button.
   */
  async check(told: boolean): Promise<void> {
    const host = this.#app.host.updates;
    if (!host || this.busy || !(await this.supported())) return;
    this.#place = told ? 'settings' : 'bar';
    if (told) {
      this.#state = 'checking';
      this.render();
    }
    try {
      const found = await host.check();
      this.#app.settings.set({ updatesCheckedAt: Date.now() });
      this.#found = found;
      this.#state = found ? 'found' : told ? 'none' : 'hidden';
    } catch {
      this.#state = told ? 'look-failed' : 'hidden';
    }
    this.render();
  }

  /** Settings closed: what was found there is announced in the bar from now on. */
  settingsClosed(): void {
    if (this.#place !== 'settings') return;
    this.#place = 'bar';
    // Only a new version is worth the bar; "nothing new" was already seen.
    if (this.#state !== 'found' && !this.busy) this.#state = 'hidden';
    this.render();
  }

  render(): void {
    const m = this.#app.messages.updates;
    const found = this.#found;
    const installable = this.#support?.install === true;
    this.#renderPanel();
    this.element.hidden =
      this.#state === 'hidden' || this.#state === 'checking' || this.#place === 'settings';
    this.#news.hidden = !(this.#state === 'found' && found);
    this.#install.hidden = this.#state !== 'found' && this.#state !== 'installing';
    this.#install.disabled = this.#state === 'installing';
    this.#news.textContent = m.whatsNew;
    this.#install.textContent = installable ? m.install : m.download;
    this.#later.textContent = this.#state === 'found' ? m.later : this.#app.messages.dismiss;
    this.#later.hidden = this.#state === 'installing';
    withVersion(this.#text, this.#message(this.#state), found?.version ?? '');
  }

  /** What is said in a state; `{version}` stands for the new version. */
  #message(state: State): string {
    const m = this.#app.messages.updates;
    const installable = this.#support?.install === true;
    const messages: Record<State, string> = {
      hidden: '',
      checking: m.checking,
      found: installable ? m.ready : m.readyPortable,
      installing: m.installing,
      failed: m.failed,
      'look-failed': m.lookFailed,
      none: m.none,
    };
    return messages[state];
  }

  #renderPanel(): void {
    const m = this.#app.messages.updates;
    const state = this.#place === 'settings' ? this.#state : 'hidden';
    const installable = this.#support?.install === true;
    this.panel.hidden = state === 'hidden';
    this.panel.dataset['state'] = state;
    withVersion(this.#panelText, this.#message(state), this.#found?.version ?? '');
    this.#panelActions.hidden = state !== 'found';
    if (this.checkButton) this.checkButton.disabled = this.busy;
    this.#panelInstall.textContent = installable ? m.install : m.download;
    // The changes of the new version, in the window's language (D-093); the
    // button then opens the full page, as "Details".
    const notes = state === 'found' ? this.#notes() : undefined;
    this.#panelNotes.hidden = !notes;
    this.#panelNotes.replaceChildren(
      ...(notes?.summary
        ? [h('p', { class: 'update-notes-summary' }, ...drawn(notes.summary))]
        : []),
      ...(notes?.items.length
        ? [h('ul', {}, ...notes.items.map((item) => h('li', {}, ...drawn(item))))]
        : []),
    );
    this.#panelNews.textContent = notes ? m.details : m.whatsNew;
  }

  /** The notes of the version found, read for the window's language. */
  #notes(): ReturnType<typeof readReleaseNotes> {
    return readReleaseNotes(this.#found?.notes, this.#app.host.getLanguage());
  }

  /** "What's new" in the bar: the notes in About when there are some, else the release page. */
  #showNews(): void {
    if (!this.#notes()) {
      this.#openReleases();
      return;
    }
    this.#place = 'settings';
    this.#app.showSettings('about');
    this.render();
  }

  #openReleases(): void {
    const host = this.#app.host.updates;
    if (host) this.#app.host.openLink?.(host.releasesPage);
  }

  async #installNow(): Promise<void> {
    const host = this.#app.host.updates;
    if (!host || !this.#found) return;
    if (this.#support?.install !== true) {
      // A portable copy: the user downloads the new one themself.
      this.#openReleases();
      return;
    }
    // As when the window closes: unsaved files are saved or left, on the user's word.
    if (!(await this.#app.session.confirmClose())) return;
    this.#state = 'installing';
    this.render();
    try {
      await host.install();
    } catch {
      // The working version is still there, and so is the window: go on as before.
      this.#app.session.resume();
      this.#state = 'failed';
      this.render();
    }
  }
}
