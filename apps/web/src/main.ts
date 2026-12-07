import { type InterfaceLanguage, type RasfEditor, type Theme } from '@rasf/editor';
import { App, type PageHost, type Sample } from './app/app.ts';
import { h } from './app/dom.ts';
import { SECTIONS, type Section } from './app/settings-page.ts';
import {
  SettingsStore,
  browserBackend,
  readSettings,
  type Settings,
  type SettingsBackend,
} from './app/settings.ts';
import { windowFontCss } from './fonts.ts';
import { WebHost } from './web-host.ts';

// The page: the Rasf window (apps/web/src/app). In a browser it is the web
// version and the test harness; the desktop app shows this same page.
//
// Address parameters, for tests and screenshots. With any of them the
// settings are kept for this visit only and nothing is stored:
//   ?fixture=json/content.json   open a sample file at start
//   ?theme=dark | light          instead of the system theme
//   ?lang=ar | en                interface language
//   ?picker=input                force the file input and download fallback
//   ?mode=left | auto | right    direction mode
//   ?family=rasf | paper | khuzama | sadu | diriyah  theme family
//   ?marks=1                     show direction characters as markers
//   ?items=separate              Markdown: each list item on its own side
//
// A program that embeds this page (the desktop app) may set window.rasfHost
// before the page's scripts run; the page then uses that host instead of the
// browser one. The page itself never imports anything from such a program.

export type { PageHost } from './app/app.ts';

const params = new URLSearchParams(location.search);

const embeddedHost = (window as unknown as { rasfHost?: PageHost }).rasfHost;
const host: PageHost =
  embeddedHost ?? new WebHost({ fileSystemAccess: params.get('picker') !== 'input' });

const themeParam = params.get('theme');
if (themeParam === 'light' || themeParam === 'dark') host.setTheme(themeParam);
const langParam = params.get('lang');
if (langParam === 'en' || langParam === 'ar') host.setLanguage(langParam);

/** Settings named in the address. */
function settingsFromAddress(): Partial<Settings> {
  const mode = params.get('mode');
  const family = params.get('family');
  return {
    ...(mode ? { directionMode: mode as Settings['directionMode'] } : {}),
    ...(family ? { themeFamily: family as Settings['themeFamily'] } : {}),
    ...(params.get('marks') === '1' ? { showInvisibles: true } : {}),
    // For the screenshots of the desktop window on each system.
    ...(params.get('fields') === '1' ? { showFields: true } : {}),
    ...(params.get('preview') === '1' ? { showPreview: true } : {}),
  };
}

/** Keeps the settings for this visit only. */
function memoryBackend(start: Partial<Settings>): SettingsBackend {
  let text: string | undefined = JSON.stringify(readSettings(start));
  return {
    load: () => Promise.resolve(text),
    save: (next) => {
      text = next;
      return Promise.resolve();
    },
  };
}

export interface RasfTestHook {
  /** The editor of the file in front. Opens an empty file when there is none. */
  readonly editor: RasfEditor;
  readonly app: App;
  readonly host: PageHost;
  loadFixture(path: string): Promise<void>;
  setTheme(theme: Theme): void;
  setLanguage(language: InterfaceLanguage): void;
  /** Resolves when the page has finished starting. */
  readonly ready: Promise<void>;
}

const samplesUrl = `${import.meta.env.BASE_URL}fixtures/`;

async function start(): Promise<App> {
  document.head.append(h('style', { 'data-rasf-window-fonts': true }, windowFontCss));
  const visitOnly = [...params.keys()].length > 0;
  const settings = new SettingsStore(
    visitOnly
      ? memoryBackend(settingsFromAddress())
      : (host.settingsBackend ?? browserBackend(window.localStorage)),
  );
  await settings.load();
  const root = document.getElementById('app');
  if (!root) throw new Error('Missing #app');
  // Nothing stored yet, and not a visit with an address that says what to show:
  // this is the first start, and the app asks for its language once.
  const askLanguage = settings.fresh && !visitOnly;
  const app = new App(root, host, settings, { samplesUrl, askLanguage, visit: visitOnly });
  await app.ready;
  // The sample files are a convenience; the window works without them.
  try {
    const response = await fetch(`${samplesUrl}manifest.json`);
    app.samples = ((await response.json()) as { fixtures: Sample[] }).fixtures;
  } catch {
    app.samples = [];
  }
  const fixture = params.get('fixture');
  if (fixture) await app.loadSample(fixture);
  // A section of the settings window, opened from the address.
  const section = params.get('section');
  if (section && (SECTIONS as readonly string[]).includes(section)) {
    app.showSettings(section as Section);
  }
  // Recent files, recovery after a crash, files opened from outside.
  // Not awaited: the question about recovered work must not hold up the start.
  void app.session.start().catch((error: unknown) => app.run(() => Promise.reject(error)));
  return app;
}

const started = start();
let app: App | undefined;
const ready = started.then((made) => {
  app = made;
});

const running = (): App => {
  if (!app) throw new Error('The page has not finished starting; wait for rasf.ready.');
  return app;
};

// The browser tests drive the page through this object.
const hook: RasfTestHook = {
  get editor() {
    return running().editorForTests();
  },
  get app() {
    return running();
  },
  host,
  loadFixture: (path) => running().loadSample(path),
  setTheme: (theme) => host.setTheme(theme),
  setLanguage: (language) => host.setLanguage(language),
  ready,
};
(window as unknown as { rasf: RasfTestHook }).rasf = hook;

ready.catch((error: unknown) => {
  document.body.textContent = error instanceof Error ? error.message : String(error);
});
