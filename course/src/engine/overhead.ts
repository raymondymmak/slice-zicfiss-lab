/**
 * Analytical overhead model for the Shadow-Stack Lab (Worker C contract).
 *
 * These are transparent back-of-the-envelope formulas for teaching —
 * NOT measured silicon numbers. No hardware counters are involved.
 *
 * Inputs (all clamped inside `estimateOverheads`):
 * - cyclesPerCall: average cycles between calls; clamped to 20..5000.
 * - l1HitRate: fraction 0..1 of the extra memory ops hitting in L1;
 *   clamped to 0..1.
 * - samplingHz: profiler sample rate in samples/second; clamped to
 *   1..10000.
 *
 * Core assumed constants:
 * - 1e9 cycles/s core (the 1e9 denominator below).
 * - L1 hit cost 1 cycle; L1 miss cost 31 cycles (1 + 30 miss penalty).
 * - Frame pointers: ~4 memory ops per call (save/restore fp chain).
 * - Shadow stack: ~2 memory ops per call (sspush + sspopchk).
 * - Sampling copy (frame-pointer walk and shadow copy alike):
 *   200 cycles per sample for the kernel callchain copy.
 * - DWARF unwinding: 0 cycles per call at runtime, plus 5000 cycles
 *   per sample (stack copy + .eh_frame parse).
 *
 * Formulas (percent of core time):
 * - callsPerCycle = 1 / cyclesPerCall
 * - avgMemCost = hitRate * 1 + (1 - hitRate) * 31
 * - samplingCopyPct = samplingHz * 200 / 1e9 * 100
 * - framePointerPct = callsPerCycle * 4 * avgMemCost * 100 + samplingCopyPct
 * - shadowPct       = callsPerCycle * 2 * avgMemCost * 100 + samplingCopyPct
 * - dwarfPct        = samplingHz * 5000 / 1e9 * 100   (no per-call term)
 */

export interface OverheadInputs {
  cyclesPerCall: number;
  l1HitRate: number;
  samplingHz: number;
}

export interface OverheadEstimate {
  framePointerPct: number;
  dwarfPct: number;
  shadowPct: number;
  assumptions: string[];
}

export const OVERHEAD_ASSUMPTIONS: string[] = [
  'Analytical estimates only — NOT measured silicon numbers.',
  'Assumes a 1e9 cycles/s core (1e9 denominator in every sampling term).',
  'L1 hit costs 1 cycle; L1 miss costs 31 cycles (1 + 30 miss penalty); avgMemCost = hitRate * 1 + (1 - hitRate) * 31.',
  'callsPerCycle = 1 / cyclesPerCall.',
  'Frame pointers: ~4 memory ops per call (save/restore fp chain), so FP% = callsPerCycle * 4 * avgMemCost * 100 + samplingCopy%.',
  'Shadow stack: ~2 memory ops per call (sspush + sspopchk), so Shadow% = callsPerCycle * 2 * avgMemCost * 100 + samplingCopy%.',
  'samplingCopy% = samplingHz * 200 / 1e9 * 100 (200-cycle kernel callchain copy per sample).',
  'DWARF: 0 per-call cost + samplingHz * 5000 / 1e9 * 100 (5000-cycle stack-copy + .eh_frame parse per sample).',
  'Inputs are clamped: cyclesPerCall 20..5000, l1HitRate 0..1, samplingHz 1..10000.',
];

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function estimateOverheads(inputs: OverheadInputs): OverheadEstimate {
  const cyclesPerCall = clamp(inputs?.cyclesPerCall, 20, 5000, 20);
  const l1HitRate = clamp(inputs?.l1HitRate, 0, 1, 0);
  const samplingHz = clamp(inputs?.samplingHz, 1, 10000, 1);

  const callsPerCycle = 1 / cyclesPerCall;
  const avgMemCost = l1HitRate * 1 + (1 - l1HitRate) * 31;
  const samplingCopyPct = (samplingHz * 200) / 1e9 * 100;

  const framePointerPct = callsPerCycle * 4 * avgMemCost * 100 + samplingCopyPct;
  const shadowPct = callsPerCycle * 2 * avgMemCost * 100 + samplingCopyPct;
  const dwarfPct = (samplingHz * 5000) / 1e9 * 100;

  return {
    framePointerPct,
    dwarfPct,
    shadowPct,
    assumptions: [...OVERHEAD_ASSUMPTIONS],
  };
}
