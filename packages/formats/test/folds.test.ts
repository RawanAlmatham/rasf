// What each format lets the editor collapse (decision D-047): the
// names must be nodes its parser really makes, or the rule would never apply.

import { describe, expect, it } from 'vitest';
import { formats } from '../src/index.ts';

describe('folding rules', () => {
  it.each(formats.filter((format) => format.folds).map((format) => [format.id, format] as const))(
    '%s: every rule names a node of the parser',
    (_id, format) => {
      // Every parser used here keeps the list of its node types.
      const parser = format.parser as unknown as { nodeSet: { types: { name: string }[] } };
      const names = new Set(parser.nodeSet.types.map((type) => type.name));
      for (const [name, kind] of Object.entries(format.folds ?? {})) {
        expect(names.has(name), name).toBe(true);
        expect(['inside', 'rest', 'section']).toContain(kind);
        // A section is found by the level at the end of its name.
        if (kind === 'section') expect(name).toMatch(/Heading\d$/);
      }
    },
  );

  it('the formats with structure can fold; plain text cannot', () => {
    const can = Object.fromEntries(
      formats.map((format) => [format.id, format.folds !== undefined]),
    );
    expect(can).toEqual({ json: true, xml: true, yaml: true, markdown: true, text: false });
  });
});
