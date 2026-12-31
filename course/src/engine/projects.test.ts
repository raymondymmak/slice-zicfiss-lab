import { describe, expect, it } from 'vitest';
import {
  PROJECTS,
  PROJECTS_KEY,
  ladderProgress,
  projectProgress,
  toggleMilestone,
  type ProgressState,
} from './projects';

describe('project ladder data', () => {
  it('has 5 projects and 27 milestones in total', () => {
    expect(PROJECTS).toHaveLength(5);
    expect(PROJECTS_KEY).toBe('shadow-stack-lab-projects-v1');
    expect(ladderProgress({}).total).toBe(27);
    const sum = PROJECTS.reduce((n, p) => n + p.milestones.length, 0);
    expect(sum).toBe(27);
  });

  it('every acceptance criterion starts with "You\'re done when"', () => {
    for (const project of PROJECTS) {
      expect(project.acceptance.startsWith("You're done when")).toBe(true);
    }
  });

  it('P2 carries exactly 4 tricky traces', () => {
    const p2 = PROJECTS.find((p) => p.id === 'p2');
    expect(p2).toBeDefined();
    expect(p2?.trickyTraces).toHaveLength(4);
  });
});

describe('milestone toggling and progress', () => {
  it('toggleMilestone is immutable and flips on/off', () => {
    const s0: ProgressState = {};
    const s1 = toggleMilestone(s0, 'p1-m1');
    expect(s0).toEqual({});
    expect(s1['p1-m1']).toBe(true);
    const s2 = toggleMilestone(s1, 'p1-m1');
    expect(s1['p1-m1']).toBe(true);
    expect(s2['p1-m1']).toBe(false);
    const s3 = toggleMilestone(s2, 'p2-m1');
    expect(s3['p1-m1']).toBe(false);
    expect(s3['p2-m1']).toBe(true);
  });

  it('projectProgress counts done milestones within one project', () => {
    const p1 = PROJECTS[0];
    expect(projectProgress({}, p1)).toEqual({ done: 0, total: p1.milestones.length });
    const state: ProgressState = {
      [p1.milestones[0].id]: true,
      [p1.milestones[1].id]: true,
      [p1.milestones[2].id]: false,
    };
    expect(projectProgress(state, p1)).toEqual({ done: 2, total: p1.milestones.length });
  });

  it('ladderProgress counts across all projects', () => {
    const state: ProgressState = {};
    for (const m of PROJECTS[0].milestones) state[m.id] = true;
    for (const m of PROJECTS[1].milestones) state[m.id] = true;
    const expected = PROJECTS[0].milestones.length + PROJECTS[1].milestones.length;
    expect(ladderProgress(state)).toEqual({ done: expected, total: 27 });
    expect(ladderProgress({})).toEqual({ done: 0, total: 27 });
  });
});
