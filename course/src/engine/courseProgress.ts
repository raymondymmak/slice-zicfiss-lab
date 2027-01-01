/**
 * Course mastery totals across the three lab parts (Worker C).
 *
 * Part I counts teach-back prompts marked Solid, Part II counts
 * completed project milestones, and Part III counts completed
 * readings. This is a plain tally over the persisted records — no
 * percentages, scores, or derived marks are produced here.
 */

import { TEACHBACK_PROMPTS, TEACHBACK_KEY } from './learning';
import { PROJECTS, PROJECTS_KEY } from './projects';
import { READINGS, READING_KEY } from './reading';

export { TEACHBACK_KEY, PROJECTS_KEY, READING_KEY };

export interface CourseProgress {
  part1: { solid: number; total: number };
  part2: { done: number; total: number };
  part3: { read: number; total: number };
}

type StorageLike = { getItem(k: string): string | null };

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

/** An entry's persisted id: the string itself, or its `.id` field. */
function entryId(entry: unknown): string | null {
  if (typeof entry === 'string') return entry;
  if (typeof entry === 'object' && entry !== null && !Array.isArray(entry)) {
    const id = (entry as Record<string, unknown>).id;
    return typeof id === 'string' ? id : null;
  }
  return null;
}

/** Every milestone entry across all projects (array or record shaped). */
function allMilestones(): unknown[] {
  const raw: unknown = PROJECTS;
  const projects: unknown[] = Array.isArray(raw)
    ? raw
    : typeof raw === 'object' && raw !== null
      ? Object.values(raw as Record<string, unknown>)
      : [];
  const milestones: unknown[] = [];
  for (const project of projects) {
    if (typeof project !== 'object' || project === null || Array.isArray(project)) {
      continue;
    }
    const list = (project as Record<string, unknown>).milestones;
    if (Array.isArray(list)) {
      milestones.push(...list);
    }
  }
  return milestones;
}

export function computeCourseProgress(input: {
  teachback: Record<string, unknown>;
  projects: Record<string, unknown>;
  reading: Record<string, unknown>;
}): CourseProgress {
  const teachback = asRecord(input?.teachback);
  const projects = asRecord(input?.projects);
  const reading = asRecord(input?.reading);

  // Part I — teach-back prompts marked Solid, keyed '<chapter>:<index>'.
  let part1Total = 0;
  let part1Solid = 0;
  for (const chapter of Object.keys(TEACHBACK_PROMPTS)) {
    const prompts: unknown = TEACHBACK_PROMPTS[chapter];
    if (!Array.isArray(prompts)) continue;
    for (let index = 0; index < prompts.length; index += 1) {
      part1Total += 1;
      if (teachback[`${chapter}:${index}`] === 'Solid') {
        part1Solid += 1;
      }
    }
  }

  // Part II — project milestones whose persisted value is true.
  const milestones = allMilestones();
  let part2Done = 0;
  for (const milestone of milestones) {
    const id = entryId(milestone);
    if (id !== null && projects[id] === true) {
      part2Done += 1;
    }
  }

  // Part III — readings whose persisted value is true.
  const readings: unknown[] = Array.isArray(READINGS) ? (READINGS as unknown[]) : [];
  let part3Read = 0;
  for (const item of readings) {
    const id = entryId(item);
    if (id !== null && reading[id] === true) {
      part3Read += 1;
    }
  }

  return {
    part1: { solid: part1Solid, total: part1Total },
    part2: { done: part2Done, total: milestones.length },
    part3: { read: part3Read, total: readings.length },
  };
}

function defaultStorage(): StorageLike | undefined {
  try {
    return globalThis.localStorage ?? undefined;
  } catch {
    return undefined;
  }
}

function readRecord(
  storage: StorageLike | undefined,
  key: string,
): Record<string, unknown> {
  if (!storage) return {};
  try {
    const raw = storage.getItem(key);
    if (!raw) return {};
    return asRecord(JSON.parse(raw) as unknown);
  } catch {
    return {};
  }
}

export function loadCourseProgress(
  storage?: { getItem(k: string): string | null },
): CourseProgress {
  const store: StorageLike | undefined = storage ?? defaultStorage();
  return computeCourseProgress({
    teachback: readRecord(store, TEACHBACK_KEY),
    projects: readRecord(store, PROJECTS_KEY),
    reading: readRecord(store, READING_KEY),
  });
}
