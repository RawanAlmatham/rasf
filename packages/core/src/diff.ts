// Which lines differ between two versions of a file: the user's
// version in the window and the one another program wrote to the disk.
// Plain functions over strings; the window draws the result.

export type LineChange =
  /** The same line in both. */
  | { readonly kind: 'same'; readonly a: number; readonly b: number }
  /** A line only in the first version (the user's). */
  | { readonly kind: 'removed'; readonly a: number }
  /** A line only in the second version (the disk's). */
  | { readonly kind: 'added'; readonly b: number };

/**
 * Past this many changed lines the middle is shown as all changed, so the
 * work and the memory stay bounded (about 16 MB at the limit).
 */
export const DIFF_LIMIT = 2000;

/**
 * The lines of `a` and `b` in order, each marked same, removed or added
 * (Myers' algorithm, with the common start and end taken off first). Line
 * numbers count from 0.
 */
export function diffLines(a: readonly string[], b: readonly string[]): LineChange[] {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const out: LineChange[] = [];
  for (let i = 0; i < start; i++) out.push({ kind: 'same', a: i, b: i });
  for (const change of middle(a, b, start, endA, start, endB)) out.push(change);
  for (let i = 0; endA + i < a.length; i++) out.push({ kind: 'same', a: endA + i, b: endB + i });
  return out;
}

function allChanged(fromA: number, toA: number, fromB: number, toB: number): LineChange[] {
  const out: LineChange[] = [];
  for (let i = fromA; i < toA; i++) out.push({ kind: 'removed', a: i });
  for (let j = fromB; j < toB; j++) out.push({ kind: 'added', b: j });
  return out;
}

function middle(
  a: readonly string[],
  b: readonly string[],
  fromA: number,
  toA: number,
  fromB: number,
  toB: number,
): LineChange[] {
  const n = toA - fromA;
  const m = toB - fromB;
  if (n === 0 || m === 0) return allChanged(fromA, toA, fromB, toB);
  const max = Math.min(n + m, DIFF_LIMIT);
  const offset = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  for (let d = 0; d <= max; d++) {
    // Only the diagonals the backtrack can read at this step.
    trace.push(v.slice(offset - d, offset + d + 1));
    for (let k = -d; k <= d; k += 2) {
      let x =
        k === -d || (k !== d && (v[offset + k - 1] as number) < (v[offset + k + 1] as number))
          ? (v[offset + k + 1] as number)
          : (v[offset + k - 1] as number) + 1;
      let y = x - k;
      while (x < n && y < m && a[fromA + x] === b[fromB + y]) {
        x++;
        y++;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) return backtrack(trace, d, n, m, fromA, fromB);
    }
  }
  return allChanged(fromA, toA, fromB, toB);
}

function backtrack(
  trace: readonly Int32Array[],
  depth: number,
  n: number,
  m: number,
  fromA: number,
  fromB: number,
): LineChange[] {
  const out: LineChange[] = [];
  let x = n;
  let y = m;
  for (let d = depth; d > 0; d--) {
    const v = trace[d] as Int32Array;
    const at = (k: number): number => v[k + d] as number;
    const k = x - y;
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const prevK = down ? k + 1 : k - 1;
    const prevX = at(prevK);
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      x--;
      y--;
      out.push({ kind: 'same', a: fromA + x, b: fromB + y });
    }
    if (down) {
      y--;
      out.push({ kind: 'added', b: fromB + y });
    } else {
      x--;
      out.push({ kind: 'removed', a: fromA + x });
    }
  }
  while (x > 0 && y > 0) {
    x--;
    y--;
    out.push({ kind: 'same', a: fromA + x, b: fromB + y });
  }
  return out.reverse();
}
