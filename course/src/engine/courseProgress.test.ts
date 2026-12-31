import { describe, expect, it } from 'vitest';
import { TEACHBACK_PROMPTS } from './learning';
import { PROJECTS, PROJECTS_KEY } from './projects';
import { READING_KEY } from './reading';
import { TEACHBACK_KEY, computeCourseProgress, loadCourseProgress } from './courseProgress';

const ZERO = {
  part1: { solid: 0, total: 8 },
  part2: { done: 0, total: 27 },
  part3: { read: 0, total: 7 },
};

describe('computeCourseProgress', () => {
  it('empty records give zero counts with totals 8 / 27 / 7', () => {
    expect(computeCourseProgress({ teachback: {}, projects: {}, reading: {} })).toEqual(ZERO);
  });

  it('counts only Solid teach-backs and true flags at real ids', () => {
    const firstMilestone = PROJECTS[0].milestones[0].id;
    const secondMilestone = PROJECTS[0].milestones[1].id;
    const result = computeCourseProgress({
      teachback: {
        'calas:0': 'Solid',
        'calas:1': 'Revisit',
        'debugger:0': 'Solid',
        'bogus:0': 'Solid',
        'perf:9': 'Solid',
        'perf:0': 'solid',
      },
      projects: {
        [firstMilestone]: true,
        [secondMilestone]: false,
        'not-a-milestone': true,
      },
      reading: { r1: true, r2: false, r3: 'true', nope: true },
    });
    expect(result).toEqual({
      part1: { solid: 2, total: 8 },
      part2: { done: 1, total: 27 },
      part3: { read: 1, total: 7 },
    });
  });

  it('all-Solid teach-backs count 8', () => {
    const teachback: Record<string, unknown> = {};
    for (const chapter of Object.keys(TEACHBACK_PROMPTS)) {
      TEACHBACK_PROMPTS[chapter].forEach((_, i) => {
        teachback[`${chapter}:${i}`] = 'Solid';
      });
    }
    expect(computeCourseProgress({ teachback, projects: {}, reading: {} }).part1).toEqual({
      solid: 8,
      total: 8,
    });
  });

  it('defensive: nullish/garbage input yields zero counts, never throws', () => {
    const junk = null as unknown as Record<string, unknown>;
    expect(computeCourseProgress({ teachback: junk, projects: junk, reading: junk })).toEqual(ZERO);
  });
});

describe('loadCourseProgress', () => {
  const fakeStorage = (map: Record<string, string>) => ({
    getItem: (k: string) => (k in map ? map[k] : null),
  });

  it('reads persisted records from fake storage', () => {
    const firstMilestone = PROJECTS[0].milestones[0].id;
    const storage = fakeStorage({
      [TEACHBACK_KEY]: JSON.stringify({ 'calas:0': 'Solid', 'calas:1': 'Solid', 'perf:0': 'Revisit' }),
      [PROJECTS_KEY]: JSON.stringify({ [firstMilestone]: true }),
      [READING_KEY]: JSON.stringify({ r3: true }),
    });
    expect(loadCourseProgress(storage)).toEqual({
      part1: { solid: 2, total: 8 },
      part2: { done: 1, total: 27 },
      part3: { read: 1, total: 7 },
    });
  });

  it('missing keys give zero counts with full totals', () => {
    expect(loadCourseProgress(fakeStorage({}))).toEqual(ZERO);
  });

  it('malformed JSON gives zero counts with full totals', () => {
    const storage = fakeStorage({
      [TEACHBACK_KEY]: 'not json{{',
      [PROJECTS_KEY]: '[1,2',
      [READING_KEY]: '"a string, not a record"',
    });
    expect(loadCourseProgress(storage)).toEqual(ZERO);
  });

  it('throwing getItem gives zero counts with full totals', () => {
    const storage = {
      getItem: (_k: string): string | null => {
        throw new Error('storage unavailable');
      },
    };
    expect(loadCourseProgress(storage)).toEqual(ZERO);
  });
});
