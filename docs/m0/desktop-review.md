# Desktop window: hand review

M0 check 5 asks for checks 1 to 3 in the real Tauri window, on each system's own web engine. Automated browser tests already cover Chromium, WebKit and Firefox (see [browser-results.md](browser-results.md)). This review covers what they cannot: the real window, native dialogs, input methods and keyboard switching.

During development only Windows is reviewed by hand (decision D-021). The Linux and macOS columns are for the review before release.

Write the results in the table at the end.

## Get the app

| System | How |
|---|---|
| Windows | Build it: `npm run desktop:build`, then run `apps/desktop/src-tauri/target/release/rasf-desktop.exe`. Or download `desktop-windows-latest` from the latest Desktop workflow run and run the installer. Windows may warn that the installer is unsigned (decision D-011): choose "More info" then "Run anyway". |
| Linux (WSL) | One-time setup in PowerShell: `wsl --install -d Ubuntu`, then restart if asked and create the Linux user. Download `desktop-ubuntu-latest` from the latest Desktop workflow run and unzip it. In Ubuntu: `sudo apt update && sudo apt install -y fonts-noto-core`, then `sudo apt install ./Rasf_0.1.0_amd64.deb` from the unzipped folder (Windows drives are under `/mnt/c/...`). Start it with `rasf-desktop`; the window opens on the Windows desktop (WSLg). If the window stays blank, start it with `WEBKIT_DISABLE_DMABUF_RENDERER=1 rasf-desktop`. |
| macOS | No Mac: review the screenshots in [screenshots/tauri-macos/](screenshots/tauri-macos/), taken by the Desktop workflow. Newer ones are in the `desktop-macos-latest` artifact of each run. |

## What to check

Use the **Sample** menu for fixtures, and **Open** for your own files.

1. **Reading:** open `json/content.json`, `xml/content.xml`, `yaml/content.yaml` and `markdown/content.md`. Arabic text reads right to left; keys, tags and other syntax stay left to right.
2. **Shaping:** letters stay joined across colour changes and with diacritics (`extra/diacritics.txt`, `extra/lam-alef.txt`). Nothing looks broken apart.
3. **Caret and selection** in an Arabic string: arrows left and right, Home and End, click, Shift+arrows, Backspace and Delete, Ctrl+Z. Behaviour matches [caret-behaviour.md](caret-behaviour.md); the known open points (Home and End, the caret side at a boundary) are not failures.
4. **Typing:** switch the keyboard between Arabic and English with the system shortcut and type in a string. Type quickly on a line where the direction changes (the WebKit "no pause" case, test TYPE-08). Note where the caret lands.
5. **Open and save:** Open uses the system's file dialog. Open `bytes/utf8-mixed-endings.txt` from a copy of the fixtures folder (or any file with CRLF), save without editing, and compare: `git diff --no-index --stat` shows no change. Edit one string, save, and check that only that line changed.
6. **Unsaved changes:** after an edit, the window title starts with ●. Closing the window asks first.
7. **Outside changes:** with a file open, change it in another editor. The window offers to reload.
8. **Interface language and theme:** the English/Arabic and dark/light buttons work; the close question follows the language.

## Results

| Check | Windows (WebView2) | Linux (WebKitGTK, WSL) | macOS (screenshots) |
|---|---|---|---|
| 1 Reading | | | |
| 2 Shaping | | | |
| 3 Caret and selection | | | not reviewable from screenshots |
| 4 Typing, keyboard switching | | | not reviewable from screenshots |
| 5 Open and save | | | not reviewable from screenshots |
| 6 Unsaved changes | | | not reviewable from screenshots |
| 7 Outside changes | | | not reviewable from screenshots |
| 8 Language and theme | | | |

Notes:
