import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/coverage/**',
      'fixtures/**',
      'scenarios/files/**',
      'test-results/**',
      'playwright-report/**',
      '**/src-tauri/target/**',
      '**/src-tauri/gen/**',
      '.claude/**',
      'tmp/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: [
      'scripts/**/*.{js,mjs}',
      '*.config.{js,ts}',
      'apps/*/vite.config.ts',
      'apps/*/scripts/**/*.{js,mjs,ts}',
      'e2e/**/*.ts',
    ],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['test/**/*.ts', 'packages/*/test/**/*.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    // The site: its build runs in Node, its one script in the visitor's browser.
    files: ['site/**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['site/assets/**/*.js'],
    languageOptions: { globals: globals.browser },
  },
  {
    // Measurement scripts run code in the page through Playwright.
    files: ['scripts/speed/**/*.mjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  prettier,
);
