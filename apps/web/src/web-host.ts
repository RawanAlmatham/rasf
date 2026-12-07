// The browser implementation of the editor's Host.
//
// Two ways to reach files, chosen per browser:
//   - File System Access (Chromium): the user picks a file and we keep a
//     handle, so Save writes back in place and outside changes can be seen.
//   - Fallback (WebKit, Firefox): an <input type="file"> to open and a
//     download to save. Such a file cannot be written in place.

import {
  HostFileError,
  Listeners,
  type Host,
  type HostFile,
  type InterfaceLanguage,
  type OutsideChange,
  type Theme,
  type Unsubscribe,
} from '@rasf/editor';

// Minimal shapes of the File System Access API. It is not in every browser
// and not fully in TypeScript's DOM library, so we describe what we use.
interface WritableLike {
  write(data: Uint8Array<ArrayBuffer>): Promise<void>;
  close(): Promise<void>;
}
interface FileHandleLike {
  readonly name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<WritableLike>;
}
interface FileSystemAccess {
  showOpenFilePicker(options?: { multiple?: boolean }): Promise<FileHandleLike[]>;
  showSaveFilePicker(options?: { suggestedName?: string }): Promise<FileHandleLike>;
}

interface Entry {
  readonly name: string;
  /** Present when the file can be read again and written in place. */
  readonly handle?: FileHandleLike;
  /** The bytes source for files opened through the fallback input. */
  readonly blob?: Blob;
  /** Modification time we last saw, to detect outside changes. */
  lastModified?: number;
}

export interface WebHostOptions {
  /** Set to false to force the input and download fallback (used by tests). */
  readonly fileSystemAccess?: boolean;
  readonly window?: Window;
}

export class WebHost implements Host {
  readonly #window: Window;
  readonly #fs: FileSystemAccess | undefined;
  readonly #entries = new Map<string, Entry>();
  readonly #watched = new Map<string, number>();
  readonly #outside = new Listeners<OutsideChange>();
  readonly #themeListeners = new Listeners<Theme>();
  readonly #languageListeners = new Listeners<InterfaceLanguage>();
  readonly #darkQuery: MediaQueryList;
  #themeOverride: Theme | undefined;
  #language: InterfaceLanguage;
  #unsaved = false;
  #nextId = 1;
  #checking = false;

  constructor(options: WebHostOptions = {}) {
    const win = options.window ?? window;
    this.#window = win;
    const candidate = win as unknown as Partial<FileSystemAccess>;
    this.#fs =
      options.fileSystemAccess !== false &&
      typeof candidate.showOpenFilePicker === 'function' &&
      typeof candidate.showSaveFilePicker === 'function'
        ? (candidate as FileSystemAccess)
        : undefined;

    this.#darkQuery = win.matchMedia('(prefers-color-scheme: dark)');
    this.#darkQuery.addEventListener('change', () => {
      if (this.#themeOverride === undefined) this.#themeListeners.emit(this.getTheme());
    });

    this.#language = win.navigator.language.toLowerCase().startsWith('ar') ? 'ar' : 'en';

    win.addEventListener('beforeunload', (event) => {
      if (this.#unsaved) event.preventDefault();
    });
    // The browser gives no change events for files, so look again whenever
    // the user comes back to the page.
    win.addEventListener('focus', () => void this.checkOutsideChanges());
    win.document.addEventListener('visibilitychange', () => {
      if (win.document.visibilityState === 'visible') void this.checkOutsideChanges();
    });
  }

  /** True when files are opened and saved in place rather than by upload and download. */
  get savesInPlace(): boolean {
    return this.#fs !== undefined;
  }

  // --- Files ---------------------------------------------------------------

  async pickFile(): Promise<HostFile | undefined> {
    if (this.#fs) {
      let handle: FileHandleLike | undefined;
      try {
        [handle] = await this.#fs.showOpenFilePicker({ multiple: false });
      } catch (error) {
        if (isAbort(error)) return undefined;
        throw new HostFileError(undefined, 'failed', messageOf(error));
      }
      if (!handle) return undefined;
      return this.#register({ name: handle.name, handle });
    }
    const picked = await this.#pickWithInput();
    return picked ? this.#register({ name: picked.name, blob: picked }) : undefined;
  }

  async readFile(file: HostFile): Promise<Uint8Array> {
    const entry = this.#entry(file);
    try {
      if (entry.handle) {
        const current = await entry.handle.getFile();
        entry.lastModified = current.lastModified;
        return new Uint8Array(await current.arrayBuffer());
      }
      if (entry.blob) return new Uint8Array(await entry.blob.arrayBuffer());
    } catch (error) {
      throw new HostFileError(file, reasonOf(error), messageOf(error));
    }
    throw new HostFileError(file, 'denied', `${file.name} was saved as a download; open it again`);
  }

  async writeFile(file: HostFile, bytes: Uint8Array): Promise<void> {
    const entry = this.#entry(file);
    if (!entry.handle) {
      throw new HostFileError(file, 'denied', `${file.name} cannot be written in place`);
    }
    try {
      await writeThrough(entry.handle, bytes);
      entry.lastModified = (await entry.handle.getFile()).lastModified;
    } catch (error) {
      throw new HostFileError(file, reasonOf(error), messageOf(error));
    }
  }

  async saveFileAs(suggestedName: string, bytes: Uint8Array): Promise<HostFile | undefined> {
    if (this.#fs) {
      let handle: FileHandleLike;
      try {
        handle = await this.#fs.showSaveFilePicker({ suggestedName });
      } catch (error) {
        if (isAbort(error)) return undefined;
        throw new HostFileError(undefined, 'failed', messageOf(error));
      }
      try {
        await writeThrough(handle, bytes);
        const lastModified = (await handle.getFile()).lastModified;
        return this.#register({ name: handle.name, handle, lastModified });
      } catch (error) {
        throw new HostFileError(undefined, reasonOf(error), messageOf(error));
      }
    }
    this.#download(suggestedName, bytes);
    return this.#register({ name: suggestedName });
  }

  canWrite(file: HostFile): boolean {
    return this.#entries.get(file.id)?.handle !== undefined;
  }

  // --- Unsaved state -------------------------------------------------------

  /** True while any open file has unsaved changes; leaving the page then asks first. */
  get unsaved(): boolean {
    return this.#unsaved;
  }

  /** A link of the Markdown preview: in a new tab that knows nothing of this page. */
  openLink(address: string): void {
    window.open(address, '_blank', 'noopener,noreferrer');
  }

  setUnsaved(unsaved: boolean): void {
    this.#unsaved = unsaved;
  }

  // --- Outside changes -----------------------------------------------------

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

  /** Compares each watched file with what we last saw. Only possible with a file handle. */
  async checkOutsideChanges(): Promise<void> {
    if (this.#checking) return;
    this.#checking = true;
    try {
      for (const id of [...this.#watched.keys()]) {
        const entry = this.#entries.get(id);
        if (!entry?.handle) continue;
        const file: HostFile = { id, name: entry.name };
        try {
          const current = await entry.handle.getFile();
          if (entry.lastModified !== undefined && current.lastModified !== entry.lastModified) {
            entry.lastModified = current.lastModified;
            this.#outside.emit({ file, kind: 'modified' });
          }
        } catch (error) {
          if (reasonOf(error) === 'not-found') this.#outside.emit({ file, kind: 'deleted' });
        }
      }
    } finally {
      this.#checking = false;
    }
  }

  // --- Appearance ----------------------------------------------------------

  getTheme(): Theme {
    return this.#themeOverride ?? (this.#darkQuery.matches ? 'dark' : 'light');
  }

  /** The user's choice in the page; undefined follows the system again. */
  setTheme(theme: Theme | undefined): void {
    const before = this.getTheme();
    this.#themeOverride = theme;
    if (this.getTheme() !== before) this.#themeListeners.emit(this.getTheme());
  }

  onThemeChange(listener: (theme: Theme) => void): Unsubscribe {
    return this.#themeListeners.add(listener);
  }

  getLanguage(): InterfaceLanguage {
    return this.#language;
  }

  setLanguage(language: InterfaceLanguage): void {
    if (language === this.#language) return;
    this.#language = language;
    this.#languageListeners.emit(language);
  }

  onLanguageChange(listener: (language: InterfaceLanguage) => void): Unsubscribe {
    return this.#languageListeners.add(listener);
  }

  // --- Internals -----------------------------------------------------------

  #register(entry: Entry): HostFile {
    const id = `web:${this.#nextId++}`;
    this.#entries.set(id, entry);
    return { id, name: entry.name };
  }

  #entry(file: HostFile): Entry {
    const entry = this.#entries.get(file.id);
    if (!entry) throw new HostFileError(file, 'not-found', `${file.name} is not open in this page`);
    return entry;
  }

  #pickWithInput(): Promise<File | undefined> {
    const doc = this.#window.document;
    return new Promise((resolve) => {
      const input = doc.createElement('input');
      input.type = 'file';
      input.hidden = true;
      const finish = (file: File | undefined): void => {
        input.remove();
        resolve(file);
      };
      let done = false;
      const finishOnce = (file: File | undefined): void => {
        if (done) return;
        done = true;
        finish(file);
      };
      input.addEventListener('change', () => finishOnce(input.files?.[0]));
      // Some engines announce "cancel" and then deliver a file all the same,
      // so a cancel only counts if no file has arrived a moment later.
      input.addEventListener('cancel', () => {
        this.#window.setTimeout(() => finishOnce(input.files?.[0]), 300);
      });
      doc.body.append(input);
      input.click();
    });
  }

  #download(name: string, bytes: Uint8Array): void {
    const doc = this.#window.document;
    const url = URL.createObjectURL(
      new Blob([bytes.slice()], { type: 'application/octet-stream' }),
    );
    const link = doc.createElement('a');
    link.href = url;
    link.download = name;
    link.hidden = true;
    doc.body.append(link);
    link.click();
    link.remove();
    this.#window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

async function writeThrough(handle: FileHandleLike, bytes: Uint8Array): Promise<void> {
  const writable = await handle.createWritable();
  // A copy with its own buffer: the stream may not accept a view on a shared one.
  await writable.write(bytes.slice());
  await writable.close();
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function reasonOf(error: unknown): 'not-found' | 'denied' | 'failed' {
  if (error instanceof DOMException) {
    if (error.name === 'NotFoundError') return 'not-found';
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') return 'denied';
  }
  return 'failed';
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
