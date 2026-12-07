// A Host that keeps everything in memory. For tests, and as the reference for
// what a real host must do.

import {
  HostFileError,
  Listeners,
  type Host,
  type HostFile,
  type InterfaceLanguage,
  type OutsideChange,
  type OutsideChangeKind,
  type Theme,
  type Unsubscribe,
} from './host.ts';

export interface MemoryHostOptions {
  readonly theme?: Theme;
  readonly language?: InterfaceLanguage;
}

export class MemoryHost implements Host {
  readonly #files = new Map<string, { name: string; bytes: Uint8Array }>();
  readonly #watched = new Map<string, number>();
  readonly #pickQueue: (HostFile | undefined)[] = [];
  readonly #saveAsQueue: (string | undefined)[] = [];
  readonly #outside = new Listeners<OutsideChange>();
  readonly #themeListeners = new Listeners<Theme>();
  readonly #languageListeners = new Listeners<InterfaceLanguage>();
  #theme: Theme;
  #language: InterfaceLanguage;
  #unsaved = false;
  #nextId = 1;

  constructor(options: MemoryHostOptions = {}) {
    this.#theme = options.theme ?? 'light';
    this.#language = options.language ?? 'en';
  }

  // --- Test controls -------------------------------------------------------

  /** Adds a file as if it already existed on disk. */
  addFile(name: string, bytes: Uint8Array): HostFile {
    const id = `memory:${this.#nextId++}`;
    this.#files.set(id, { name, bytes: bytes.slice() });
    return { id, name };
  }

  /** The bytes currently stored for a file, or undefined if it does not exist. */
  bytesOf(file: HostFile): Uint8Array | undefined {
    return this.#files.get(file.id)?.bytes.slice();
  }

  /** The next pickFile call returns this file (undefined = the user cancels). */
  queuePick(file: HostFile | undefined): void {
    this.#pickQueue.push(file);
  }

  /** The next saveFileAs call saves under this name (undefined = the user cancels). */
  queueSaveAs(name: string | undefined): void {
    this.#saveAsQueue.push(name);
  }

  /** Another program changes the file. Watchers are told. */
  changeOutside(file: HostFile, bytes: Uint8Array): void {
    const entry = this.#entry(file);
    entry.bytes = bytes.slice();
    this.#notify(file, 'modified');
  }

  /** Another program deletes the file. Watchers are told. */
  deleteOutside(file: HostFile): void {
    this.#entry(file);
    this.#files.delete(file.id);
    this.#notify(file, 'deleted');
  }

  setTheme(theme: Theme): void {
    if (theme === this.#theme) return;
    this.#theme = theme;
    this.#themeListeners.emit(theme);
  }

  setLanguage(language: InterfaceLanguage): void {
    if (language === this.#language) return;
    this.#language = language;
    this.#languageListeners.emit(language);
  }

  /** What the editor last reported through setUnsaved. */
  get unsaved(): boolean {
    return this.#unsaved;
  }

  // --- Host ----------------------------------------------------------------

  pickFile(): Promise<HostFile | undefined> {
    return Promise.resolve(this.#pickQueue.shift());
  }

  readFile(file: HostFile): Promise<Uint8Array> {
    try {
      return Promise.resolve(this.#entry(file).bytes.slice());
    } catch (error) {
      return Promise.reject(error as Error);
    }
  }

  writeFile(file: HostFile, bytes: Uint8Array): Promise<void> {
    try {
      this.#entry(file).bytes = bytes.slice();
      return Promise.resolve();
    } catch (error) {
      return Promise.reject(error as Error);
    }
  }

  saveFileAs(suggestedName: string, bytes: Uint8Array): Promise<HostFile | undefined> {
    const queued = this.#saveAsQueue.length > 0 ? this.#saveAsQueue.shift() : suggestedName;
    if (queued === undefined) return Promise.resolve(undefined);
    return Promise.resolve(this.addFile(queued, bytes));
  }

  canWrite(file: HostFile): boolean {
    return this.#files.has(file.id);
  }

  setUnsaved(unsaved: boolean): void {
    this.#unsaved = unsaved;
  }

  watchFile(file: HostFile): Unsubscribe {
    this.#watched.set(file.id, (this.#watched.get(file.id) ?? 0) + 1);
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      const count = (this.#watched.get(file.id) ?? 1) - 1;
      if (count <= 0) this.#watched.delete(file.id);
      else this.#watched.set(file.id, count);
    };
  }

  onOutsideChange(listener: (change: OutsideChange) => void): Unsubscribe {
    return this.#outside.add(listener);
  }

  getTheme(): Theme {
    return this.#theme;
  }

  onThemeChange(listener: (theme: Theme) => void): Unsubscribe {
    return this.#themeListeners.add(listener);
  }

  getLanguage(): InterfaceLanguage {
    return this.#language;
  }

  onLanguageChange(listener: (language: InterfaceLanguage) => void): Unsubscribe {
    return this.#languageListeners.add(listener);
  }

  // --- Internals -----------------------------------------------------------

  #entry(file: HostFile): { name: string; bytes: Uint8Array } {
    const entry = this.#files.get(file.id);
    if (!entry) throw new HostFileError(file, 'not-found', `${file.name} does not exist`);
    return entry;
  }

  #notify(file: HostFile, kind: OutsideChangeKind): void {
    if (this.#watched.has(file.id)) this.#outside.emit({ file, kind });
  }
}
