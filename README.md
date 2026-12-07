<p align="center">
  <img src="assets/icon/rasf-icon.svg" width="96" alt="">
</p>

<h1 align="center">Rasf · رصف</h1>

<p align="center" dir="rtl" lang="ar"><b>رصفٌ يليق بالعربية</b></p>

<p align="center">
  <b>An editor for JSON, XML, YAML and Markdown that makes Arabic content easy to read and edit.</b><br>
  محرر لملفات JSON وXML وYAML وMarkdown يجعل المحتوى العربي سهل القراءة والتحرير.
</p>

<p align="center">
  <a href="https://github.com/qunaieer/rasf/releases/latest"><b>Download</b></a> ·
  <a href="docs/guide/en.md">User guide</a> ·
  <a href="docs/guide/ar.md">دليل المستخدم</a> ·
  Windows, macOS, Linux · MIT
</p>

![Rasf with a JSON file: the syntax reads left to right, each Arabic text reads right to left](docs/images/window-json.png)

## Why

Technical files are written left to right, but the Arabic inside them reads right to left. In ordinary editors the two collide: words swap places, brackets and punctuation jump, and the caret moves where you do not expect. Rasf gives every piece of text its own direction, **on the screen only**: the file is never changed to make it look right.

## What it does

- **Arabic reads as it is written,** inside the syntax of each format, with three modes: Left, Auto and Right.
- **The file stays yours.** No hidden direction marks; open and save an unedited file and you get the same bytes. Encodings and line endings are kept.
- **Predictable editing** where Arabic and English meet: the caret, selection, deletion, Home and End.
- **The Fields view** for JSON, YAML and XML: every value is a box, and typing never breaks the syntax.
- **Arabic tools:** search that can ignore diacritics and alef forms, invisible characters shown and cleaned, warnings for an Arabic comma or digits where the format needs its own.
- **A calm window** in Arabic or English, five themes light and dark, Markdown preview, and updates only if you allow them.

![The Arabic interface in a dark theme, a Markdown file with its preview](docs/images/window-markdown-arabic.png)

## Status

Version 1 is in testing (`1.0.0-beta`). The installers are not code-signed yet: the [user guide](docs/guide/en.md#if-a-warning-appears) explains the warning and how to check a download.

## Build from source

Node 22 and, for the desktop app, Rust.

```sh
npm install
npm run dev            # the window in a browser
npm run desktop:dev    # the desktop app
```

Everything else, from the project layout to the tests: [docs/development.md](docs/development.md). Design decisions and their reasons: [docs/decisions.md](docs/decisions.md). Contributions in English or Arabic are welcome: [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). The bundled fonts are under the SIL Open Font License.
