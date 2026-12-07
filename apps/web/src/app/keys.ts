// Keyboard shortcuts.
//
// A shortcut is written "Mod+Shift+KeyS": modifiers, then the KEY'S PLACE on
// the keyboard (KeyboardEvent.code), not the character it types. So Ctrl+S
// is the same key whether the keyboard is set to English or Arabic, where
// that key types "س".
//
// "Mod" is Ctrl on Windows and Linux and Command on macOS. "Ctrl" is always
// the Control key.

export interface Shortcut {
  readonly mod: boolean;
  readonly ctrl: boolean;
  readonly shift: boolean;
  readonly alt: boolean;
  /** KeyboardEvent.code: "KeyS", "F3", "Comma". */
  readonly code: string;
}

export function isMacPlatform(): boolean {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
}

export function parseShortcut(text: string): Shortcut {
  const parts = text.split('+');
  const code = parts.pop() ?? '';
  return {
    mod: parts.includes('Mod'),
    ctrl: parts.includes('Ctrl'),
    shift: parts.includes('Shift'),
    alt: parts.includes('Alt'),
    code,
  };
}

/** The part of a keyboard event that shortcuts look at. */
export interface KeyPress {
  readonly code: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
}

export function matchesShortcut(event: KeyPress, text: string, mac = isMacPlatform()): boolean {
  const shortcut = parseShortcut(text);
  // AltGr arrives as Ctrl+Alt on Windows: asking for exact modifiers keeps
  // the characters typed with it out of the shortcuts.
  return (
    event.code === shortcut.code &&
    event.ctrlKey === (shortcut.ctrl || (shortcut.mod && !mac)) &&
    event.metaKey === (shortcut.mod && mac) &&
    event.shiftKey === shortcut.shift &&
    event.altKey === shortcut.alt
  );
}

const KEY_NAMES: Record<string, string> = {
  Comma: ',',
  Period: '.',
  BracketLeft: '[',
  BracketRight: ']',
  Equal: '+',
  Minus: '−',
  NumpadAdd: '+',
  NumpadSubtract: '−',
  Numpad0: '0',
  Escape: 'Esc',
  ArrowLeft: '←',
  ArrowRight: '→',
};

/** A shortcut as people read it: "Ctrl+Shift+S". Key names stay in Latin letters in every language. */
export function shortcutLabel(text: string, mac = isMacPlatform()): string {
  return text
    .split('+')
    .map((part) => {
      if (part === 'Mod') return mac ? 'Cmd' : 'Ctrl';
      if (part.startsWith('Key')) return part.slice(3);
      if (part.startsWith('Digit')) return part.slice(5);
      return KEY_NAMES[part] ?? part;
    })
    .join('+');
}
