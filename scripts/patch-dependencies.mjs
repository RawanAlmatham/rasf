// Applies the fixes we carry for pinned dependencies. Runs after every
// install (the "postinstall" script in package.json).
//
// Each fix replaces exact pieces of text. If a piece is not found, the
// dependency has changed: the script fails, so the fix is looked at again
// instead of being silently lost. Decision D-018 in docs/decisions.md.
//
// --- @codemirror/view: isolated ranges inside right-to-left content ---------
//
// CodeMirror keeps its own model of the visual order of a line. It uses it to
// move the caret with the arrow keys and to decide on which side of a
// character the caret is drawn. Rasf marks content regions, and the escapes,
// entities and URLs inside them, as "isolated ranges". In one situation the
// model comes out different from what the browser draws: a left-to-right run
// (Latin text) that contains or touches an isolated range, inside
// right-to-left content. Example, an Arabic JSON string with a Windows path:
//
//     "افتح C:\\Users\\Admin"
//
// Three things go wrong in emitSpans (view/src/bidi.ts):
//
//   1. Walking a section from its end, an isolated range is taken off the
//      list before the check that decides whether it belongs to the current
//      run. If the check says no, the range is lost.
//   2. A left-to-right run inside a right-to-left section is emitted piece by
//      piece in the order of the surrounding section, so the pieces around an
//      isolated range come out in the wrong order. The mirror case (a
//      right-to-left run inside left-to-right text) is handled by a recursive
//      call; the fix uses the same recursive call here.
//   3. In that recursive call from the end-first walk, the ranges are
//      collected last-first, but the callee expects them first-first.
//
// The browser tests in e2e/arrows.spec.ts fail without this fix: they move
// the caret across every line of the fixtures and check that it never jumps
// backwards.

import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Replaces `before` with `after` exactly `count` times, or throws. */
function replaceExactly(source, before, after, count) {
  const parts = source.split(before);
  if (parts.length - 1 !== count) {
    throw new Error(`expected ${count} of ${JSON.stringify(before)}, found ${parts.length - 1}`);
  }
  return parts.join(after);
}

// The number in the marker goes up whenever a fix is added, so a copy that
// carries an older set of fixes is noticed instead of being taken as done.
const MARKER = '/* rasf patch D-018, set 2 */';
const ANY_MARKER = 'rasf patch D-018';

function fixIsolatesInRtlContent(source) {
  let out = source;

  // 2. Recurse for a left-to-right run inside a right-to-left section too.
  out = replaceExactly(
    out,
    'let sameDir = true, isNum = false;',
    `let sameDir = true, isNum = false, isLtr = false; ${MARKER}`,
    2,
  );
  out = replaceExactly(
    out,
    'isNum = next == 16 /* T.AN */;',
    'isNum = next == 16 /* T.AN */; isLtr = next == 1 /* T.L */;',
    2,
  );
  out = replaceExactly(
    out,
    'let recurse = !sameDir && ourType == 1 /* T.L */ ? [] : null;',
    'let recurse = !sameDir && (ourType == 1 /* T.L */ || isLtr) ? [] : null;',
    2,
  );

  // 1 and 3 are in the end-first walk only.
  const split = '// Iterate in reverse to flip the span order.';
  const [head, tail, ...rest] = out.split(split);
  if (tail === undefined || rest.length > 0) throw new Error('end-first walk not found');
  let reverse = tail;
  reverse = replaceExactly(reverse, 'let iso = isolates[--iI];', 'let iso = isolates[iI - 1];', 1);
  reverse = replaceExactly(
    reverse,
    'for (let upto = iso.from, jI = iI;;) {',
    'for (let upto = iso.from, jI = iI - 1;;) {',
    1,
  );
  // The first "if (recurse) {" after the scan-ahead loop: take the range here.
  reverse = replaceExactly(
    reverse,
    /if \(recurse\) \{\s*recurse\.push\(iso\);/.exec(reverse)?.[0] ?? 'recurse.push(iso) not found',
    'iI--;\n                    if (recurse) {\n                        recurse.unshift(iso);',
    1,
  );
  out = head + split + reverse;

  // 4. Dashes, curly quotes, symbols and emoji have no direction of their
  //    own (the browser treats them as neutral); CodeMirror classed every
  //    character it has no table for as a left-to-right letter. U+200F is a
  //    right-to-left mark, U+200E a left-to-right one.
  out = replaceExactly(
    out,
    '0x2000 <= ch && ch <= 0x200c ? 256 /* T.NI */ :',
    'ch == 0x200f ? 2 /* T.R */ : ' +
      '(0x2000 <= ch && ch <= 0x2bff && ch != 0x200e) || (0x3000 <= ch && ch <= 0x303f) || ' +
      '(0xd83c <= ch && ch <= 0xd83e) || (0xdc00 <= ch && ch <= 0xdfff) || ' +
      '(0xfe00 <= ch && ch <= 0xfe0f) ? 256 /* T.NI */ :',
    1,
  );

  // 9. The solidus is a common separator in Unicode (class CS), like the
  //    full stop and the colon: "3/4" and "01/12/2026" after an Arabic word
  //    are one number. CodeMirror's table has it as neutral, which split
  //    such a number in two and reversed its halves.
  out = replaceExactly(
    out,
    'return ch <= 0xf7 ? LowTypes[ch] :',
    'return ch == 0x2f ? 128 /* T.CS */ : ch <= 0xf7 ? LowTypes[ch] :',
    1,
  );

  // 5. Unicode rule N0: digits inside a pair of brackets count as
  //    right-to-left text when the direction of the brackets is decided.
  out = replaceExactly(
    out,
    'else if ((type = types[i]) == 2 /* T.R */ || type == 1 /* T.L */) {',
    'else if ((type = types[i]) == 8 /* T.EN */ || type == 16 /* T.AN */ ? (type = 2 /* T.R */) : ' +
      'type == 2 /* T.R */ || type == 1 /* T.L */) {',
    1,
  );

  // 6 and 7 are in computeCharTypes.
  const start = out.indexOf('function computeCharTypes(');
  const end = out.indexOf('// Process brackets throughout a run sequence.');
  if (start < 0 || end < start) throw new Error('computeCharTypes not found');
  let fn = out.slice(start, end);
  // 7. The last strong character before an isolated range still counts after
  //    it (rules W2 and W7 look back across it, as across any neutral).
  fn = replaceExactly(
    fn,
    'function computeCharTypes(line, rFrom, rTo, isolates, outerType) {',
    'function computeCharTypes(line, rFrom, rTo, isolates, outerType) {\n' +
      '    let rasfStrong = [outerType, outerType];',
    1,
  );
  const second = fn.indexOf('// W5. A sequence of European terminators');
  if (second < 0) throw new Error('second pass of computeCharTypes not found');
  let pass1 = fn.slice(0, second);
  let pass2 = fn.slice(second);
  const loopHead = 'prevStrong = prevType; i < to; i++) {';
  pass1 = replaceExactly(pass1, loopHead, 'prevStrong = rasfStrong[0]; i < to; i++) {', 1);
  pass1 = replaceExactly(pass1, 'prevStrong = type;', 'prevStrong = rasfStrong[0] = type;', 1);
  pass2 = replaceExactly(pass2, loopHead, 'prevStrong = rasfStrong[1]; i < to; i++) {', 1);
  pass2 = replaceExactly(pass2, 'prevStrong = type;', 'prevStrong = rasfStrong[1] = type;', 1);
  // 6. Rule W7 also applies to a separator inside a number: in "Python 3.12"
  //    the dot becomes left-to-right together with the digits.
  pass2 = replaceExactly(
    pass2,
    'type = types[i] = prev;',
    'type = prev, types[i] = prev == 8 /* T.EN */ && prevStrong == 1 /* T.L */ ? 1 /* T.L */ : prev;',
    1,
  );
  out = out.slice(0, start) + pass1 + pass2 + out.slice(end);

  // 8. The caret at the very end (or start) of a line, on the outer side:
  //    use the run that is outermost ON SCREEN, not the run that holds the
  //    last character of the text. They differ when the line ends in
  //    right-to-left text with a Latin word inside it.
  const outer =
    /if \(pos == line\.to\) \{\s*pos = line\.from \+ span\.from;\s*side = 1;\s*\}\s*else \{\s*pos = line\.from \+ span\.to;\s*side = -1;\s*\}/;
  const found = outer.exec(out);
  if (!found) throw new Error('line-end handling in coordsAtPos not found');
  // The same applies when the text ends with a Latin word nested inside
  // right-to-left text: that run has the line's direction but not its level.
  out = replaceExactly(
    out,
    'span.dir != this.textDirectionAt(line.from)) {',
    'span.level != (this.textDirectionAt(line.from) == Direction.LTR ? 0 : 1)) {',
    1,
  );
  out = replaceExactly(
    out,
    found[0],
    'let rasfDir = this.textDirectionAt(line.from), rasfEnd = pos == line.to;\n' +
      '            span = order[rasfEnd ? order.length - 1 : 0];\n' +
      '            pos = line.from + span.side(rasfEnd, rasfDir);\n' +
      '            side = (span.dir == rasfDir) == rasfEnd ? -1 : 1;',
    1,
  );
  return out;
}

const patches = [
  {
    name: '@codemirror/view: isolated ranges inside right-to-left content',
    writtenFor: ['node_modules/@codemirror/view/package.json', '6.44.2'],
    files: [
      'node_modules/@codemirror/view/dist/index.js',
      'node_modules/@codemirror/view/dist/index.cjs',
    ],
    apply: fixIsolatesInRtlContent,
  },
];

let failed = false;
for (const patch of patches) {
  const [packageFile, expectedVersion] = patch.writtenFor;
  if (!existsSync(join(root, packageFile))) {
    console.log(`patch skipped (package not installed): ${patch.name}`);
    continue;
  }
  const version = JSON.parse(readFileSync(join(root, packageFile), 'utf8')).version;
  for (const file of patch.files) {
    const path = join(root, file);
    const source = readFileSync(path, 'utf8');
    if (source.includes(MARKER)) {
      console.log(`patch already applied: ${file}`);
      continue;
    }
    if (source.includes(ANY_MARKER)) {
      console.error(
        `PATCH OUT OF DATE: ${file} carries an older set of fixes.\n` +
          '  Install the package again so the current set is applied:\n' +
          '    delete the folder node_modules/@codemirror/view, then run: npm install',
      );
      failed = true;
      continue;
    }
    try {
      writeFileSync(path, patch.apply(source));
      console.log(`patch applied: ${file}`);
    } catch (error) {
      console.error(
        `PATCH FAILED: ${patch.name}\n  ${file} (version ${version}, written for ${expectedVersion}): ` +
          `${error instanceof Error ? error.message : error}\n` +
          '  Check whether the fix is still needed: docs/decisions.md, D-018.',
      );
      failed = true;
    }
  }
}

// The dev server keeps pre-bundled copies of dependencies; drop them so the
// patched code is used.
rmSync(join(root, 'apps', 'web', 'node_modules', '.vite'), { recursive: true, force: true });
rmSync(join(root, 'node_modules', '.vite'), { recursive: true, force: true });

if (failed) process.exit(1);
