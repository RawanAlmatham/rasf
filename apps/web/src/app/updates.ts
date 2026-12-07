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

import type { App } from './app.ts';
import { fill, h } from './dom.ts';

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

export class UpdateFlow {
  readonly element: HTMLElement;
  readonly #app: App;
  readonly #text: HTMLElement;
  readonly #news: HTMLButtonElement;
  readonly #install: HTMLButtonElement;
  readonly #later: HTMLButtonElement;
  #support: { readonly check: boolean; readonly install: boolean } | undefined;
  #found: AvailableVersion | undefined;
  #state: 'hidden' | 'found' | 'installing' | 'failed' | 'look-failed' | 'none' = 'hidden';

  constructor(app: App) {
    this.#app = app;
    this.#text = h('span', { id: 'update-text' });
    this.#news = h('button', {
      type: 'button',
      class: 'button',
      id: 'update-news',
      onclick: () => this.#openReleases(),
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

  /**
   * Looks now. `told` says the user asked (the button in About): then "there
   * is none" and a failed look are said too.
   */
  async check(told: boolean): Promise<void> {
    const host = this.#app.host.updates;
    if (!host || !(await this.supported())) return;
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

  render(): void {
    const m = this.#app.messages.updates;
    const found = this.#found;
    const installable = this.#support?.install === true;
    this.element.hidden = this.#state === 'hidden';
    this.#news.hidden = !(this.#state === 'found' && found);
    this.#install.hidden = this.#state !== 'found' && this.#state !== 'installing';
    this.#install.disabled = this.#state === 'installing';
    this.#news.textContent = m.whatsNew;
    this.#install.textContent = installable ? m.install : m.download;
    this.#later.textContent = this.#state === 'found' ? m.later : this.#app.messages.dismiss;
    this.#later.hidden = this.#state === 'installing';
    const version = found?.version ?? '';
    this.#text.textContent =
      this.#state === 'found'
        ? fill(installable ? m.ready : m.readyPortable, { version })
        : this.#state === 'installing'
          ? m.installing
          : this.#state === 'failed'
            ? m.failed
            : this.#state === 'look-failed'
              ? m.lookFailed
              : this.#state === 'none'
                ? m.none
                : '';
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
