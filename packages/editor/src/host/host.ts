// The host interface: everything the editor needs from the program it runs in
// (desktop app, browser, later a VS Code panel). Decision D-005.
//
// The editor never touches a file system, a window or a settings store itself;
// it calls a Host. Each product is a thin adapter that implements this file.
//
// Rules for this file:
//   - Plain TypeScript only. No Tauri, browser file-system, VS Code or
//     CodeMirror type may appear here.
//   - Files travel as bytes. Turning bytes into text and back is the job of
//     @rasf/core, so every host gets the same byte-exact behaviour.

/**
 * A file the host has given the editor access to.
 *
 * The `id` is opaque: only the host that issued it understands it (a path on
 * the desktop, a handle key in the browser, a URI in VS Code). The editor only
 * stores it and hands it back.
 */
export interface HostFile {
  readonly id: string;
  /** Name to show the user, for example "config.json". Not a path. */
  readonly name: string;
  /**
   * The file exists and cannot be written in place (a read-only file). Saving
   * then asks for another place; the window says why.
   */
  readonly readOnly?: boolean;
}

export type Theme = 'light' | 'dark';

/** Language of the interface text (menus, messages), not of the file content. */
export type InterfaceLanguage = 'en' | 'ar';

/** What happened to a file outside the editor. */
export type OutsideChangeKind = 'modified' | 'deleted';

export interface OutsideChange {
  readonly file: HostFile;
  readonly kind: OutsideChangeKind;
}

/** Call to stop listening. Calling it twice is harmless. */
export type Unsubscribe = () => void;

/** Raised by a host when a file operation fails. */
export class HostFileError extends Error {
  constructor(
    readonly file: HostFile | undefined,
    readonly reason: 'not-found' | 'denied' | 'failed',
    message: string,
  ) {
    super(message);
    this.name = 'HostFileError';
  }
}

export interface Host {
  // --- Files ---------------------------------------------------------------

  /** Lets the user choose a file to open. Resolves to undefined if they cancel. */
  pickFile(): Promise<HostFile | undefined>;

  /** Reads the file's bytes exactly as stored. Rejects with HostFileError. */
  readFile(file: HostFile): Promise<Uint8Array>;

  /**
   * Replaces the file's content with exactly these bytes. Rejects with
   * HostFileError; the old content must then still be intact.
   */
  writeFile(file: HostFile, bytes: Uint8Array): Promise<void>;

  /**
   * Saves bytes to a place the user chooses ("Save as", or the first save of
   * a new file). Resolves to the new file, or undefined if they cancel.
   *
   * A host that cannot write in place (a browser without file-system access)
   * may deliver the bytes as a download; the returned file is then not
   * writable again and `canWrite` says so.
   */
  saveFileAs(suggestedName: string, bytes: Uint8Array): Promise<HostFile | undefined>;

  /** False when writeFile cannot work for this file and saveFileAs must be used. */
  canWrite(file: HostFile): boolean;

  // --- Unsaved state -------------------------------------------------------

  /**
   * The editor reports whether any open document has unsaved changes. The
   * host uses it to mark the window and to warn before closing.
   */
  setUnsaved(unsaved: boolean): void;

  // --- Outside changes -----------------------------------------------------

  /**
   * Starts watching a file the editor has open. The listener given to
   * onOutsideChange is called when another program modifies or deletes it. A
   * write made through writeFile is not an outside change.
   */
  watchFile(file: HostFile): Unsubscribe;

  onOutsideChange(listener: (change: OutsideChange) => void): Unsubscribe;

  // --- Appearance ----------------------------------------------------------

  getTheme(): Theme;
  onThemeChange(listener: (theme: Theme) => void): Unsubscribe;

  getLanguage(): InterfaceLanguage;
  onLanguageChange(listener: (language: InterfaceLanguage) => void): Unsubscribe;
}

/** A small typed listener list that hosts can reuse. */
export class Listeners<T> {
  readonly #listeners = new Set<(value: T) => void>();

  add(listener: (value: T) => void): Unsubscribe {
    // Wrap so the same function can be added twice and removed independently.
    const entry = (value: T): void => listener(value);
    this.#listeners.add(entry);
    return () => {
      this.#listeners.delete(entry);
    };
  }

  emit(value: T): void {
    for (const listener of [...this.#listeners]) listener(value);
  }

  get size(): number {
    return this.#listeners.size;
  }
}
