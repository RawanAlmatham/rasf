// Generates the large fixtures for the speed measurements: about
// 1 MB and 10 MB for each format, filled with the mixed-content catalogue in
// real content positions, plus one file that is a single very long line.
//
// They are not committed and not written into the synced project folder: they
// go to the system temp folder and are rebuilt on demand. The same command
// always gives the same bytes; manifest.json records sizes and SHA-256.
//
//   node scripts/fixtures/generate-large.mjs [output folder]
//
// Default output folder: <system temp>/rasf-large-fixtures

import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { mixCatalogue } from './mix-catalogue.mjs';

export const defaultLargeFixturesDir = join(tmpdir(), 'rasf-large-fixtures');

const MB = 1_000_000;
const SIZES = [
  { label: '1mb', bytes: 1 * MB },
  { label: '10mb', bytes: 10 * MB },
];

const lines = mixCatalogue.map((l) => l.text);
/** Catalogue line number n, cycling through the 100 lines. */
const mix = (n) => lines[n % lines.length];

const xml = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const yamlSingle = (s) => `'${s.replace(/'/g, "''")}'`;
const utf8Length = (s) => Buffer.byteLength(s, 'utf8');

/**
 * Repeats `record(i)` between `head` and `tail` until the file reaches
 * `target` bytes. `separator` goes between records.
 */
function fill(target, head, record, separator, tail) {
  const parts = [head];
  let size = utf8Length(head) + utf8Length(tail);
  for (let i = 0; size < target; i++) {
    const piece = (i === 0 ? '' : separator) + record(i);
    parts.push(piece);
    size += utf8Length(piece);
  }
  parts.push(tail);
  return parts.join('');
}

const builders = {
  json: (target) =>
    fill(
      target,
      '{\n  "title": ' + JSON.stringify(mix(0)) + ',\n  "items": [\n',
      (i) =>
        [
          '    {',
          `      "id": ${i + 1},`,
          `      "title": ${JSON.stringify(mix(i))},`,
          `      "description": ${JSON.stringify(mix(i + 37))},`,
          `      "${mix(i + 7).replace(/["\\]/g, '')}": ${JSON.stringify(mix(i + 11))},`,
          `      "tags": [${JSON.stringify(mix(i + 3))}, ${JSON.stringify(mix(i + 5))}],`,
          `      "meta": { "count": ${(i * 7) % 1000}, "note": ${JSON.stringify(mix(i + 61))} }`,
          '    }',
        ].join('\n'),
      ',\n',
      '\n  ]\n}\n',
    ),

  xml: (target) =>
    fill(
      target,
      `<?xml version="1.0" encoding="UTF-8"?>\n<items title="${xml(mix(0))}">\n`,
      (i) =>
        [
          `  <item id="${i + 1}" label="${xml(mix(i + 13))}">`,
          `    <title>${xml(mix(i))}</title>`,
          `    <!-- ${mix(i + 29).replace(/--/g, '- -')} -->`,
          `    <note>${xml(mix(i + 37))} <b>${xml(mix(i + 41))}</b> ${xml(mix(i + 43))}</note>`,
          `  </item>`,
        ].join('\n'),
      '\n',
      '\n</items>\n',
    ),

  yaml: (target) =>
    fill(
      target,
      `title: ${yamlSingle(mix(0))}\nitems:\n`,
      (i) =>
        [
          `  - id: ${i + 1}`,
          `    title: ${yamlSingle(mix(i))}`,
          `    # ${mix(i + 29)}`,
          `    description: ${yamlSingle(mix(i + 37))}`,
          `    tags:`,
          `      - ${yamlSingle(mix(i + 3))}`,
          `      - ${yamlSingle(mix(i + 5))}`,
          `    body: |`,
          `      ${mix(i + 61)}`,
          `      ${mix(i + 67)}`,
        ].join('\n'),
      '\n',
      '\n',
    ),

  md: (target) =>
    fill(
      target,
      `# ${mix(0)}\n\n`,
      (i) =>
        [
          `## ${mix(i)}`,
          '',
          `${mix(i + 37)} ${mix(i + 41)} **${mix(i + 43)}**`,
          '',
          `- ${mix(i + 3)}`,
          `- ${mix(i + 5)}`,
          `  - ${mix(i + 7)}`,
          '',
          `| ${mix(i + 54)} | ${mix(i + 27)} |`,
          '| --- | --- |',
          `| ${mix(i + 1)} | ${mix(i + 38)} |`,
          '',
          `\`${mix(i + 68)}\` ${mix(i + 88)}`,
          '',
        ].join('\n'),
      '\n',
      '',
    ),
};

/** One very long line: a minified JSON array of about 1 MB, as tools often write it. */
function longLine(target) {
  return (
    fill(
      target - 1,
      '[',
      (i) =>
        JSON.stringify({ id: i + 1, title: mix(i), note: mix(i + 37), tags: [mix(i + 3)] }),
      ',',
      ']',
    ) + '\n'
  );
}

export function buildLargeFixtures() {
  const files = [];
  for (const [format, build] of Object.entries(builders)) {
    for (const size of SIZES) {
      files.push({ name: `large-${size.label}.${format}`, format, text: build(size.bytes) });
    }
  }
  files.push({ name: 'long-line-1mb.json', format: 'json', text: longLine(MB) });
  return files.map((f) => {
    const bytes = Buffer.from(f.text, 'utf8');
    return {
      name: f.name,
      format: f.format,
      bytes,
      size: bytes.length,
      lines: f.text.split('\n').length - (f.text.endsWith('\n') ? 1 : 0),
      longestLine: f.text.split('\n').reduce((max, l) => Math.max(max, l.length), 0),
      sha256: createHash('sha256').update(bytes).digest('hex'),
    };
  });
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const outDir = resolve(process.argv[2] ?? defaultLargeFixturesDir);
  mkdirSync(outDir, { recursive: true });
  const files = buildLargeFixtures();
  for (const f of files) writeFileSync(join(outDir, f.name), f.bytes);
  const manifest = files.map((f) => ({
    name: f.name,
    format: f.format,
    size: f.size,
    lines: f.lines,
    longestLine: f.longestLine,
    sha256: f.sha256,
  }));
  writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  for (const f of manifest) {
    console.log(`${f.name.padEnd(22)} ${String(f.size).padStart(10)} bytes  ${f.lines} lines`);
  }
  console.log(`Wrote ${files.length} files to ${outDir}`);
}
