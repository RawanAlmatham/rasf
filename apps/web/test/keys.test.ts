// Shortcuts follow the place of a key, not the letter it types.

import { describe, expect, it } from 'vitest';
import { matchesShortcut, parseShortcut, shortcutLabel, type KeyPress } from '../src/app/keys.ts';

const press = (code: string, modifiers: Partial<KeyPress> = {}): KeyPress => ({
  code,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...modifiers,
});

describe('shortcuts', () => {
  it('are read as modifiers and the place of a key', () => {
    expect(parseShortcut('Mod+Shift+KeyS')).toEqual({
      mod: true,
      ctrl: false,
      shift: true,
      alt: false,
      code: 'KeyS',
    });
    expect(parseShortcut('F3').code).toBe('F3');
  });

  it('match the key by its place, whatever letter the keyboard types there', () => {
    // On an Arabic keyboard the S key types "س"; the event still says KeyS.
    expect(matchesShortcut(press('KeyS', { ctrlKey: true }), 'Mod+KeyS', false)).toBe(true);
    expect(matchesShortcut(press('KeyD', { ctrlKey: true }), 'Mod+KeyS', false)).toBe(false);
  });

  it('need exactly their modifiers', () => {
    expect(matchesShortcut(press('KeyS'), 'Mod+KeyS', false)).toBe(false);
    expect(
      matchesShortcut(press('KeyS', { ctrlKey: true, shiftKey: true }), 'Mod+KeyS', false),
    ).toBe(false);
    expect(
      matchesShortcut(press('KeyS', { ctrlKey: true, shiftKey: true }), 'Mod+Shift+KeyS', false),
    ).toBe(true);
    // AltGr arrives as Ctrl+Alt on Windows: the characters typed with it are not shortcuts.
    expect(matchesShortcut(press('KeyS', { ctrlKey: true, altKey: true }), 'Mod+KeyS', false)).toBe(
      false,
    );
    expect(matchesShortcut(press('F3'), 'F3', false)).toBe(true);
    expect(matchesShortcut(press('F3', { shiftKey: true }), 'F3', false)).toBe(false);
  });

  it('use Command on macOS where Windows uses Ctrl, and Ctrl where they say Ctrl', () => {
    expect(matchesShortcut(press('KeyS', { metaKey: true }), 'Mod+KeyS', true)).toBe(true);
    expect(matchesShortcut(press('KeyS', { ctrlKey: true }), 'Mod+KeyS', true)).toBe(false);
    expect(matchesShortcut(press('Tab', { ctrlKey: true }), 'Ctrl+Tab', true)).toBe(true);
    expect(matchesShortcut(press('Tab', { ctrlKey: true }), 'Ctrl+Tab', false)).toBe(true);
  });

  it('are written for people with the names on the keys', () => {
    expect(shortcutLabel('Mod+Shift+KeyS', false)).toBe('Ctrl+Shift+S');
    expect(shortcutLabel('Mod+Shift+KeyS', true)).toBe('Cmd+Shift+S');
    expect(shortcutLabel('Mod+Comma', false)).toBe('Ctrl+,');
    expect(shortcutLabel('Mod+Digit0', false)).toBe('Ctrl+0');
    expect(shortcutLabel('Shift+F3', false)).toBe('Shift+F3');
    expect(shortcutLabel('Ctrl+Tab', true)).toBe('Ctrl+Tab');
  });
});
