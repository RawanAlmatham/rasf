# Rasf · رصف for VS Code

**A text editor that respects how Arabic works, inside VS Code.** Open a JSON, XML, YAML, Markdown or text file in Rasf and the Arabic in it reads right to left while the syntax around it stays left to right. Each piece of text gets its own direction **on the screen only**: the file is never changed to make it look right.

محرر يراعي طبيعة العربية داخل VS Code: افتح ملف JSON أو XML أو YAML أو Markdown في رصف، فيُقرأ النص العربي من اليمين إلى اليسار وتبقى بنية الملف كما هي، على الشاشة فقط.

## How to use it

- Open a file, then choose **Open in Rasf** from the button at the top right of the editor, or right-click the file's tab and choose **Reopen Editor With… > Rasf**.
- VS Code still owns the file: **Save**, **Undo**, **Redo**, the unsaved mark and the line endings are VS Code's.
- From the Command Palette, while a Rasf tab is in front:
  - **Rasf: Direction: Left / Auto / Right**
  - **Rasf: Fields View: On or Off** (JSON, YAML and XML: every value is a box)
  - **Rasf: Invisible Characters: Show or Hide**
- The colours follow VS Code's light or dark theme; the text size follows `editor.fontSize`.

## Build

From the root of the repository:

```sh
npm install
npm run vscode:build      # apps/vscode/dist
npm run vscode:package    # apps/vscode/dist/rasf.vsix
```

Install the `.vsix` with **Extensions: Install from VSIX…**. More in [docs/development.md](../../docs/development.md#the-vs-code-extension).

## License

[MIT](LICENSE). The bundled fonts (IBM Plex Sans Arabic, Geist Mono) are under the SIL Open Font License.
