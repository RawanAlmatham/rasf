// The page inside a VS Code editor tab: one file in Rasf. The text comes
// from the extension and every change goes back to it (see ../shared/sync.ts).

import geist400 from '@fontsource/geist-mono/files/geist-mono-latin-400-normal.woff2?url';
import geist700 from '@fontsource/geist-mono/files/geist-mono-latin-700-normal.woff2?url';
import plexArabic400 from '@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-400-normal.woff2?url';
import plexArabic700 from '@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-700-normal.woff2?url';
import { DEFAULT_FONTS, RasfEditor, type EditorFonts } from '@rasf/editor';
import {
  changeBetween,
  editMessage,
  type FromPage,
  type PageCommand,
  type ToPage,
} from '../shared/sync.ts';
import { VsCodeHost } from './vscode-host.ts';
import './style.css';

interface VsCodeApi {
  postMessage(message: FromPage): void;
}
declare function acquireVsCodeApi(): VsCodeApi;

const vscode = acquireVsCodeApi();
const encoder = new TextEncoder();

const woff2 = (url: string): string => `url("${url}") format("woff2")`;

/** The fonts of the design guide, shipped with the extension; sizes follow VS Code's. */
function fonts(size: number): EditorFonts {
  return {
    arabic: {
      ...DEFAULT_FONTS.arabic,
      size: size + 1,
      sources: [
        { src: woff2(plexArabic400), weight: 400 },
        { src: woff2(plexArabic700), weight: 700 },
      ],
    },
    latin: {
      ...DEFAULT_FONTS.latin,
      size,
      sources: [
        { src: woff2(geist400), weight: 400 },
        { src: woff2(geist700), weight: 700 },
      ],
    },
  };
}

let editor: RasfEditor | undefined;
/** The text as the extension last knew it. */
let synced = '';
/** The version of the extension's document that `synced` is. */
let version = 0;

function start(init: Extract<ToPage, { type: 'init' }>): void {
  const parent = document.getElementById('editor');
  if (!parent) return;
  document.documentElement.lang = init.language;
  const host = new VsCodeHost(document.body, init.language);
  editor = new RasfEditor({
    parent,
    host,
    fonts: fonts(init.fontSize),
    label: init.fileName,
    // Ctrl+Z goes to VS Code, which keeps the file's undo history.
    undoKeys: false,
  });
  editor.load(encoder.encode(init.text), init.fileName);
  synced = init.text;
  version = init.version;
  if (init.readOnly) parent.setAttribute('aria-readonly', 'true');

  editor.onTextChange(() => {
    if (!editor) return;
    const now = editor.text;
    const change = changeBetween(synced, now);
    if (!change) return;
    vscode.postMessage(editMessage(synced, change, version));
    synced = now;
    // Each edit the extension applies makes one new version of its document.
    version++;
  });
  editor.focus();
}

/** The text changed in VS Code: show it, keeping the caret where it can stay. */
function showText(text: string, newVersion: number): void {
  if (!editor) return;
  synced = text;
  version = newVersion;
  const change = changeBetween(editor.text, text);
  if (change) editor.replaceRanges([change]);
}

function run(command: PageCommand): void {
  if (!editor) return;
  switch (command.name) {
    case 'direction':
      editor.setDirectionMode(command.mode);
      break;
    case 'toggleFields':
      editor.setFieldsView(!editor.fieldsView);
      break;
    case 'toggleInvisibles':
      editor.setShowInvisibles(!editor.showInvisibles);
      break;
  }
}

window.addEventListener('message', (event: MessageEvent<ToPage>) => {
  const message = event.data;
  switch (message.type) {
    case 'init':
      start(message);
      break;
    case 'text':
      showText(message.text, message.version);
      break;
    case 'command':
      run(message.command);
      break;
  }
});

// Undo and redo are VS Code's. A browser can still ask the editor for them
// itself (the Edit menu, a touch gesture): that is turned away here.
document.addEventListener(
  'beforeinput',
  (event) => {
    if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
      event.preventDefault();
      event.stopPropagation();
    }
  },
  true,
);

vscode.postMessage({ type: 'ready' });
