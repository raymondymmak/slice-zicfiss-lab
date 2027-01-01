import { describe, expect, it } from 'vitest';
import { READINGS, READING_KEY, readingProgress, toggleReading, type ReadState } from './reading';

describe('reading map data', () => {
  it('has 7 readings in r1..r7 order', () => {
    expect(READINGS.map((r) => r.id)).toEqual(['r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7']);
    expect(READING_KEY).toBe('shadow-stack-lab-reading-v1');
  });

  it('r3 detail carries the Joonho writeup URL', () => {
    const r3 = READINGS.find((r) => r.id === 'r3');
    expect(r3?.detail).toContain('joonho3020.github.io');
  });

  it('r7 detail says to ask Lux', () => {
    const r7 = READINGS.find((r) => r.id === 'r7');
    expect(r7?.detail).toContain('Ask Lux');
  });
});

describe('reading toggling and progress', () => {
  it('toggleReading is immutable and flips on/off', () => {
    const s0: ReadState = {};
    const s1 = toggleReading(s0, 'r1');
    expect(s0).toEqual({});
    expect(s1['r1']).toBe(true);
    const s2 = toggleReading(s1, 'r1');
    expect(s1['r1']).toBe(true);
    expect(s2['r1']).toBe(false);
  });

  it('readingProgress counts checked readings', () => {
    expect(readingProgress({})).toEqual({ read: 0, total: 7 });
    expect(readingProgress({ r1: true, r3: true, r7: true, r2: false })).toEqual({ read: 3, total: 7 });
    expect(readingProgress({ bogus: true })).toEqual({ read: 0, total: 7 });
  });
});
