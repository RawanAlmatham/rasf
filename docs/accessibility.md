# Keyboard and accessibility

What Rasf promises to people who use the keyboard only, a screen reader, or need stronger contrast, and how each promise is checked. The rules are decision D-037. The tests are `e2e/keyboard.spec.ts`, `apps/web/test/keys.test.ts` and `packages/editor/test/look.test.ts`.

Tested on Windows and Chromium only for now (decision D-028). macOS VoiceOver and Linux Orca are checked before release.

## Every action from the keyboard

- Every action of the window is a **command**. One list of commands feeds the small menu, the command box, the shortcut page and the keyboard, so they cannot disagree.
- **Ctrl+Shift+P** opens the command box, which lists every action that can run now. Typing a few letters, in English or Arabic, finds one. This is the keyboard path for actions that have no shortcut of their own (the encodings, the line endings, the sample files).
- **F1** shows the list of shortcuts, in the interface language. It opens in place of the file.
- On macOS, Command takes the place of Ctrl.

### The shortcuts

| Group | Action | Keys |
|---|---|---|
| File | New file, Open, Save, Save as, Close tab | Ctrl+N, Ctrl+O, Ctrl+S, Ctrl+Shift+S, Ctrl+W |
| Tabs | Next, previous | Ctrl+Tab, Ctrl+Shift+Tab (also Ctrl+PageDown, Ctrl+PageUp) |
| Tabs | Move the tab back, forward | Ctrl+Shift+PageUp, Ctrl+Shift+PageDown |
| Direction | Right, Left | Ctrl + Right Shift, Ctrl + Left Shift (as in Windows) |
| Direction | Auto | Ctrl+Shift+A |
| Find | Find, next match, previous match, close | Ctrl+F, F3, Shift+F3, Esc |
| Editing | Undo, redo | Ctrl+Z; Ctrl+Y or Ctrl+Shift+Z |
| Editing | First and last character of the line, word by word | Home, End; Ctrl+Left, Ctrl+Right |
| Editing | Indent, outdent | Tab, Shift+Tab |
| Editing | Fix what is flagged on the caret's line | Ctrl+. |
| Editing | Collapse what the line opens, open it again | Ctrl+Shift+[, Ctrl+Shift+] |
| Editing | Collapse everything, open everything | Ctrl+Alt+[, Ctrl+Alt+] |
| Text size | Larger, smaller, normal | Ctrl+Plus, Ctrl+Minus, Ctrl+0 |
| Window | Settings, this list, all actions | Ctrl+Comma, F1, Ctrl+Shift+P |
| Window | Markdown: show or hide the preview | Ctrl+Shift+M |
| Window | Next and previous part of the window | F6, Shift+F6 |
| Window | Leave the file with the keyboard | Esc, then Tab |

### Shortcuts and the Arabic keyboard

A shortcut is the **place of a key**, not the letter it types. Ctrl+S is the key that types "s" on an English keyboard and "س" on an Arabic one; it saves on both. The window's shortcuts compare the key's place (`KeyboardEvent.code`); the editor's own (undo, select all) fall back to the key's place when the letter is not Latin. AltGr combinations are never taken for shortcuts.

## Moving with the keyboard

- **Tab in the file indents.** To leave the file with the keyboard, press **Esc, then Tab**: the next Tab moves the focus on instead of indenting. **F6** and **Shift+F6** also move between the three parts of the window: the strip, the file (or the page shown in its place), the status bar.
- **In the strip,** Tab stops at the tab of the file in front, the new-file button, the direction switch, and each of the five tools, in the order they are read: left to right in English, right to left in Arabic.
- **In the row of tabs,** the arrow keys show the next and the previous file, Home and End the first and the last, Delete closes the file. **In the direction switch** and in every group of choices in Settings, the arrow keys move between the choices; the group is one stop for Tab.
- **The small menu:** Up and Down, Home and End, Enter; Esc closes it and gives the focus back to the "…" button. **The command box:** Up and Down, Page Up and Page Down, Enter; Esc closes it and gives the focus back to where it was.
- **The Markdown preview** is one more stop for F6, between the file and the status bar; the arrow keys scroll it, and Esc goes back to the file. It is a view: everything in it can be reached and changed in the source.
- **In the find row,** the three switches inside the field (match case, whole word, pattern) are tick boxes with their names; "Arabic letters" opens a small menu of switches, where Tab moves and Space switches; Esc closes the menu and stays in the row.
- **Errors and warnings:** the words beside the caret's line are for the eye. With the keyboard, Ctrl+. fixes what is flagged on the line, and the list (from the status bar) gives every one with its place, its words and its Fix.
- **A question** (closing a file with unsaved changes) keeps the keyboard inside it until it is answered. Esc is "Cancel". The window's shortcuts wait meanwhile.
- **The focus can always be seen:** a 1 px accent outline with a soft halo, on every control, drawn only when moving with the keyboard.

## Names and roles for a screen reader

- The row of tabs is a tab list; each tab says its file name, its format and "unsaved" in words (the dot is not the only sign). The file is the tab's panel.
- The direction switch is a group of three radio buttons named "Direction". The tools are a toolbar; each icon button has a name ("Open", "Save"…), which is also its tooltip, with its shortcut.
- The file is a multi-line text box named "File content". The status bar is named; its buttons say what they hold and that a press changes it ("Encoding: UTF-8. Change it").
- The command box is a dialog with a combo box and a list; the small menu is a menu; a question is an alert dialog with a title and a text.
- Settings is a dialog with its name, beside the file and not modal: the file can still be reached. Switches are switches with their labels; choices are radio groups (the themes and each row of colours too, where every dot has a name such as "The theme's colour" or "The colour of: Numbers"); steppers are groups with two named buttons and a live value; its parts are a navigation list with the current one marked. Esc closes it while the keyboard is in it, and F6 stops at it.
- The page says its language and direction, and both change with the interface language.
- Notices are announced politely (they never take the focus); the count of matches in the find row is announced as it changes.

A test (`e2e/keyboard.spec.ts`) fails when any control on screen has no name, in English or Arabic, in every part of the window.

## Contrast

Three promises, all checked by tests for all ten themes.

1. **The interface can always be read (WCAG AA).** The text of the window (tabs, status bar, menus, pages, dialogs) and the labels of buttons have a contrast of at least 4.5 to 1; the accent used as a shape (the caret, the focus ring, the line under the active tab) at least 3 to 1. Where a designed colour fell a little short, it is adjusted by the smallest step that is enough (`packages/editor/src/themes.ts`).
2. **Every colour of the file's text has at least 4.5 to 1,** in every theme as designed: keys, values, numbers, tag and attribute names, comments, brackets and punctuation (decision D-045). Line numbers are marks, not text, and are fainter.
3. **With "More contrast", line numbers reach 4.5 to 1 too, and every colour of the file's text reaches 7 to 1,** a user's own colours included. It is a switch in Settings, under Look, and it is on by itself when the system asks for more contrast.

A user may choose their own colours for kinds of token (Settings, Colours). Such a colour is drawn as chosen, even when it is hard to read; "More contrast" strengthens it.

Colour never carries meaning alone: an unsaved file has a dot and the word; the active mode has a line and is announced as checked; a note in the status bar has a dot and its words.

## Other needs

- **Zoom:** the window works at 200% zoom, which is the same as a window half as wide (tested at 550 by 400 pixels). Ctrl+Plus and Ctrl+Minus change the text of the file without zooming the window.
- **Reduced motion:** the only movement is the switch knob (120 ms); it is off when the system asks for reduced motion.

## What has not been checked

- **A real screen reader.** The names and roles above are checked by tests, but nobody has listened to the window with NVDA yet: that needs a person at the machine. The steps are below.
- macOS VoiceOver and Linux Orca.
- How a screen reader reads mixed Arabic and English lines inside the file, and whether hidden direction characters are announced. The text box is CodeMirror's; Rasf adds its name only.
- The close button on a tab is for the mouse; the keyboard and screen readers close a file with Ctrl+W or Delete on the tab.

## Checking with NVDA (about 15 minutes)

NVDA is free: nvaccess.org. Start it, then run `npm run desktop:dev` and try these with the screen off or your eyes closed.

1. Press F6 until you hear "Open files, tab list". Arrow between two open files: each is announced with its name, format, and "unsaved" if it is.
2. Tab on: "New file, button", "Direction, radio button, Auto, checked", then the five tools by name.
3. Press F6: you are in the file, announced as "File content, edit, multi line". Arrow down a few lines of a file with Arabic values: are the lines read, and in a sensible order?
4. Type a letter. Press Ctrl+S, cancel the dialog.
5. Press Ctrl+Shift+P: "All actions". Type "حفظ": the first result is read. Esc.
6. Press Ctrl+Comma: "Settings". Tab through one section: every control is announced with its name and state. Change the language to Arabic and listen again.
7. Press Ctrl+W on a file with changes: the question and its three buttons are read. Esc.
8. Press F6 to the status bar: "Encoding: UTF-8. Change it, button".

Write down anything that is silent, wrong, or read in a confusing order.
