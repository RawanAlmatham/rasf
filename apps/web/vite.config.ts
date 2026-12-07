import { readFileSync, readdirSync, statSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { join, relative, resolve, sep } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const fixturesDir = resolve(import.meta.dirname, '../../fixtures');

/** The version of the app: written in one place, the workspace's package.json (decision D-076). */
const appVersion = (
  JSON.parse(readFileSync(resolve(import.meta.dirname, '../../package.json'), 'utf8')) as {
    version: string;
  }
).version;

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? listFiles(full) : [full];
  });
}

/**
 * Serves the repository's fixtures under /fixtures/, byte for byte, in the
 * dev server and in the built site. The demo and the browser tests open them
 * like any other file.
 */
function fixtures(): Plugin {
  const send = (url: string | undefined, res: ServerResponse, next: () => void): void => {
    const path = decodeURIComponent((url ?? '').split('?')[0] ?? '');
    const file = resolve(fixturesDir, `.${path}`);
    if (!file.startsWith(fixturesDir + sep)) return next();
    try {
      const bytes = readFileSync(file);
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Cache-Control', 'no-store');
      res.end(bytes);
    } catch {
      next();
    }
  };
  return {
    name: 'rasf-fixtures',
    configureServer(server) {
      server.middlewares.use('/fixtures', (req, res, next) => send(req.url, res, next));
    },
    generateBundle() {
      for (const file of listFiles(fixturesDir)) {
        this.emitFile({
          type: 'asset',
          fileName: `fixtures/${relative(fixturesDir, file).split(sep).join('/')}`,
          source: readFileSync(file),
        });
      }
    },
  };
}

export default defineConfig({
  plugins: [fixtures()],
  define: { __RASF_VERSION__: JSON.stringify(appVersion) },
  build: {
    target: 'es2022',
  },
});
