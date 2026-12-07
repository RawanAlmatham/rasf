import { describe, expect, it } from 'vitest';
import { diffLines, type LineChange } from '../src/index.ts';

/** "=a" same, "-a" only in the first, "+b" only in the second. */
const show = (a: string[], b: string[], changes: LineChange[]) =>
  changes.map((c) =>
    c.kind === 'same' ? `=${a[c.a]}` : c.kind === 'removed' ? `-${a[c.a]}` : `+${b[c.b]}`,
  );

/** Applying the changes to `a` must give `b`, and every line of each appears once, in order. */
function check(a: string[], b: string[]): LineChange[] {
  const changes = diffLines(a, b);
  const fromA = changes.filter((c) => c.kind !== 'added').map((c) => ('a' in c ? c.a : -1));
  const fromB = changes.filter((c) => c.kind !== 'removed').map((c) => ('b' in c ? c.b : -1));
  expect(fromA).toEqual(a.map((_, i) => i));
  expect(fromB).toEqual(b.map((_, i) => i));
  for (const c of changes) if (c.kind === 'same') expect(a[c.a]).toBe(b[c.b]);
  return changes;
}

describe('diffLines', () => {
  it('marks one changed line between equal ones', () => {
    const a = ['{', '  "الاسم": "أحمد",', '  "n": 1', '}'];
    const b = ['{', '  "الاسم": "سارة",', '  "n": 1', '}'];
    expect(show(a, b, check(a, b))).toEqual([
      '={',
      '-  "الاسم": "أحمد",',
      '+  "الاسم": "سارة",',
      '=  "n": 1',
      '=}',
    ]);
  });

  it('finds added and removed lines', () => {
    const a = ['a', 'b', 'c', 'd'];
    const b = ['a', 'c', 'x', 'd', 'e'];
    expect(show(a, b, check(a, b))).toEqual(['=a', '-b', '=c', '+x', '=d', '+e']);
  });

  it('handles empty and equal versions', () => {
    expect(diffLines([], [])).toEqual([]);
    expect(show([], ['x'], check([], ['x']))).toEqual(['+x']);
    expect(show(['x'], [], check(['x'], []))).toEqual(['-x']);
    const same = ['ا', 'ب'];
    expect(check(same, same).every((c) => c.kind === 'same')).toBe(true);
  });

  it('is minimal and consistent on random versions', () => {
    let seed = 11;
    const random = (n: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % n;
    };
    for (let round = 0; round < 200; round++) {
      const a = Array.from({ length: random(12) }, () => 'abc'[random(3)] as string);
      const b = Array.from({ length: random(12) }, () => 'abc'[random(3)] as string);
      const changes = check(a, b);
      // The number of same lines is the longest common subsequence.
      const width = b.length + 1;
      const lcs = new Array<number>((a.length + 1) * width).fill(0);
      const at = (i: number, j: number): number => lcs[i * width + j] ?? 0;
      for (let i = a.length - 1; i >= 0; i--) {
        for (let j = b.length - 1; j >= 0; j--) {
          lcs[i * width + j] =
            a[i] === b[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
        }
      }
      expect(changes.filter((c) => c.kind === 'same').length).toBe(at(0, 0));
    }
  });

  it('stays fast on large versions with a few changes', () => {
    const a = Array.from({ length: 200_000 }, (_, i) => `line ${i}`);
    const b = a.slice();
    b[1000] = 'changed';
    b.splice(150_000, 1);
    const start = performance.now();
    const changes = check(a, b);
    // About half a second on a developer machine and three on a CI runner. A
    // comparison that grows with the square of the file would take minutes.
    expect(performance.now() - start).toBeLessThan(15_000);
    expect(changes.filter((c) => c.kind !== 'same')).toHaveLength(3);
  });
});
