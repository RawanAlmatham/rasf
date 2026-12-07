import type { FormatModule } from './format.ts';

/** Plain text: no structure; every line follows its own first strong character. */
export const text: FormatModule = {
  id: 'text',
  name: 'Plain text',
  extensions: ['.txt'],
  nodes: {},
  lineDirection: 'line',
};
