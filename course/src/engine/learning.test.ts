import { describe, expect, it } from 'vitest';
import {
  QUIZ_KEY,
  TEACHBACK_KEY,
  TEACHBACK_PROMPTS,
  shakySpots,
  type Confidence,
} from './learning';

describe('teach-back prompts', () => {
  it('covers calas/debugger/perf/pipeline with questions and rubrics', () => {
    for (const key of ['calas', 'debugger', 'perf', 'pipeline']) {
      const prompts = TEACHBACK_PROMPTS[key];
      expect(prompts.length).toBeGreaterThan(0);
      for (const p of prompts) {
        expect(p.question.length).toBeGreaterThan(0);
        expect(p.rubric.length).toBeGreaterThan(0);
      }
    }
  });

  it('uses the persisted keys', () => {
    expect(TEACHBACK_KEY).toBe('shadow-stack-lab-teachback-v1');
    expect(QUIZ_KEY).toBe('shadow-stack-lab-quiz-progress-v1');
  });
});

describe('shakySpots', () => {
  it('collects Revisit marks, sorted by key', () => {
    const spots = shakySpots(
      { 'b:0': 'Revisit', 'a:1': 'Solid', 'a:0': 'Revisit' } as Record<string, Confidence>,
      {},
    );
    expect(spots).toEqual([
      { label: 'a:0', reason: 'Marked Revisit' },
      { label: 'b:0', reason: 'Marked Revisit' },
    ]);
  });

  it('collects missed trace checks (correct === false) from a flat quiz record', () => {
    const spots = shakySpots({}, {
      q2: { correct: true },
      q1: { correct: false },
      q3: { correct: 'yes' },
      q4: 'not-an-object',
    });
    expect(spots).toEqual([{ label: 'q1', reason: 'Missed trace check' }]);
  });

  it('also recognises quiz records nested under a container key', () => {
    const spots = shakySpots({}, { answers: { q9: { correct: false }, q8: { correct: true } } });
    expect(spots).toEqual([{ label: 'q9', reason: 'Missed trace check' }]);
  });

  it('orders teach-back spots before quiz spots, each sorted, deduped across containers', () => {
    const spots = shakySpots(
      { z: 'Revisit', a: 'Revisit' } as Record<string, Confidence>,
      { m: { correct: false }, answers: { b: { correct: false }, m: { correct: false } } },
    );
    expect(spots.map((s) => s.label)).toEqual(['a', 'z', 'b', 'm']);
    expect(spots.filter((s) => s.label === 'm')).toHaveLength(1);
  });

  it('empty input yields no spots', () => {
    expect(shakySpots({}, {})).toEqual([]);
    expect(shakySpots({ a: 'Solid' } as Record<string, Confidence>, { q: { correct: true } })).toEqual([]);
  });

  it('defensive: null / array / primitive inputs yield no spots for that side instead of throwing', () => {
    const asRec = (v: unknown) => v as Record<string, Confidence>;
    expect(shakySpots(asRec(null), {})).toEqual([]);
    expect(shakySpots({}, null as unknown as Record<string, unknown>)).toEqual([]);
    expect(shakySpots(asRec(null), null as unknown as Record<string, unknown>)).toEqual([]);
    expect(shakySpots(asRec(['Revisit']), [] as unknown as Record<string, unknown>)).toEqual([]);
    expect(shakySpots(asRec('Revisit'), { q1: { correct: false } })).toEqual([
      { label: 'q1', reason: 'Missed trace check' },
    ]);
  });
});
