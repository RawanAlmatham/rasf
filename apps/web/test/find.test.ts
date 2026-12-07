// The simple find: the text as typed, upper and lower case alike.

import { describe, expect, it } from 'vitest';
import { findAll } from '../src/app/findbar.ts';

describe('findAll', () => {
  it('finds every place, in order', () => {
    expect(findAll('one two one', 'one')).toEqual([
      { from: 0, to: 3 },
      { from: 8, to: 11 },
    ]);
    expect(findAll('one two', '')).toEqual([]);
    expect(findAll('one two', 'three')).toEqual([]);
  });

  it('treats upper and lower case alike', () => {
    expect(findAll('System system SYSTEM', 'system')).toHaveLength(3);
  });

  it('finds Arabic text and gives positions in the text as stored', () => {
    const text = '"a": "النظام جاهز", "b": "System النظام"';
    const matches = findAll(text, 'النظام');
    expect(matches.map((m) => text.slice(m.from, m.to))).toEqual(['النظام', 'النظام']);
    expect(matches[0]?.from).toBe(text.indexOf('النظام'));
  });

  it('takes what was typed as text, never as a pattern', () => {
    expect(findAll('a.b a+b (a) [a] a\\b $1', '.')).toEqual([{ from: 1, to: 2 }]);
    expect(findAll('(95%) (95%)', '(95%)')).toHaveLength(2);
    expect(findAll('a\\b', '\\')).toEqual([{ from: 1, to: 2 }]);
    expect(findAll('x [a] y', '[a]')).toEqual([{ from: 2, to: 5 }]);
  });

  it('stops at the limit', () => {
    expect(findAll('aaaaaaaaaa', 'a', 4)).toHaveLength(4);
  });

  it('keeps positions right after characters outside the basic plane', () => {
    const text = '😀 مرحبا 😀 مرحبا';
    const matches = findAll(text, 'مرحبا');
    expect(matches.map((m) => text.slice(m.from, m.to))).toEqual(['مرحبا', 'مرحبا']);
  });
});
