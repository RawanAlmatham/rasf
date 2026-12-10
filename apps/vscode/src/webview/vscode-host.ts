// The host of the editor inside a VS Code page (decision D-005). VS Code owns
// the file: it reads it, saves it and watches it, so the file operations here
// are never used. Only the look of the window comes from here.

import {
  Listeners,
  type Host,
  type HostFile,
  type InterfaceLanguage,
  type Theme,
  type Unsubscribe,
} from '@rasf/editor';

/** VS Code marks the page's body with the kind of its colour theme. */
function themeOf(body: HTMLElement): Theme {
  const classes = body.classList;
  if (classes.contains('vscode-high-contrast-light')) return 'light';
  return classes.contains('vscode-dark') || classes.contains('vscode-high-contrast')
    ? 'dark'
    : 'light';
}

export class VsCodeHost implements Host {
  readonly #themes = new Listeners<Theme>();
  readonly #languages = new Listeners<InterfaceLanguage>();
  #theme: Theme;
  #language: InterfaceLanguage;

  constructor(body: HTMLElement, language: InterfaceLanguage) {
    this.#theme = themeOf(body);
    this.#language = language;
    new MutationObserver(() => {
      const theme = themeOf(body);
      if (theme === this.#theme) return;
      this.#theme = theme;
      this.#themes.emit(theme);
    }).observe(body, { attributes: true, attributeFilter: ['class'] });
  }

  pickFile(): Promise<HostFile | undefined> {
    return Promise.resolve(undefined);
  }

  readFile(): Promise<Uint8Array> {
    return Promise.reject(new Error('VS Code reads the file'));
  }

  writeFile(): Promise<void> {
    return Promise.reject(new Error('VS Code saves the file'));
  }

  saveFileAs(): Promise<HostFile | undefined> {
    return Promise.resolve(undefined);
  }

  canWrite(): boolean {
    return false;
  }

  setUnsaved(): void {
    // VS Code marks its own tab.
  }

  watchFile(): Unsubscribe {
    return () => undefined;
  }

  onOutsideChange(): Unsubscribe {
    return () => undefined;
  }

  getTheme(): Theme {
    return this.#theme;
  }

  onThemeChange(listener: (theme: Theme) => void): Unsubscribe {
    return this.#themes.add(listener);
  }

  getLanguage(): InterfaceLanguage {
    return this.#language;
  }

  onLanguageChange(listener: (language: InterfaceLanguage) => void): Unsubscribe {
    return this.#languages.add(listener);
  }
}
