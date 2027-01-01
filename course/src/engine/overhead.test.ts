import { describe, expect, it } from 'vitest';
import { OVERHEAD_ASSUMPTIONS, estimateOverheads } from './overhead';

const DEFAULTS = { cyclesPerCall: 200, l1HitRate: 0.95, samplingHz: 999 };

describe('overhead model: default estimates', () => {
  it('defaults (200 cyc/call, 95% L1 hit, 999 Hz) give FP 5.02%, Shadow 2.52%, DWARF 0.50%', () => {
    const est = estimateOverheads(DEFAULTS);
    expect(est.framePointerPct).toBeCloseTo(5.02, 2);
    expect(est.shadowPct).toBeCloseTo(2.52, 2);
    expect(est.dwarfPct).toBeCloseTo(0.5, 2);
    expect(est.assumptions).toEqual(OVERHEAD_ASSUMPTIONS);
    expect(est.assumptions).not.toBe(OVERHEAD_ASSUMPTIONS);
  });

  it('orders methods at defaults: FP > Shadow > DWARF', () => {
    const est = estimateOverheads(DEFAULTS);
    expect(est.framePointerPct).toBeGreaterThan(est.shadowPct);
    expect(est.shadowPct).toBeGreaterThan(est.dwarfPct);
  });
});

describe('overhead model: monotonic effects', () => {
  it('higher L1 hit rate lowers per-call costs (FP, Shadow) and leaves DWARF unchanged', () => {
    const lowHit = estimateOverheads({ ...DEFAULTS, l1HitRate: 0.5 });
    const highHit = estimateOverheads({ ...DEFAULTS, l1HitRate: 0.99 });
    expect(highHit.framePointerPct).toBeLessThan(lowHit.framePointerPct);
    expect(highHit.shadowPct).toBeLessThan(lowHit.shadowPct);
    expect(highHit.dwarfPct).toBeCloseTo(lowHit.dwarfPct, 10);
  });

  it('higher sampling rate raises every estimate', () => {
    const slow = estimateOverheads({ ...DEFAULTS, samplingHz: 100 });
    const fast = estimateOverheads({ ...DEFAULTS, samplingHz: 5000 });
    expect(fast.framePointerPct).toBeGreaterThan(slow.framePointerPct);
    expect(fast.shadowPct).toBeGreaterThan(slow.shadowPct);
    expect(fast.dwarfPct).toBeGreaterThan(slow.dwarfPct);
  });

  it('more cycles per call lowers per-call costs but not DWARF', () => {
    const frequent = estimateOverheads({ ...DEFAULTS, cyclesPerCall: 50 });
    const sparse = estimateOverheads({ ...DEFAULTS, cyclesPerCall: 1000 });
    expect(sparse.framePointerPct).toBeLessThan(frequent.framePointerPct);
    expect(sparse.shadowPct).toBeLessThan(frequent.shadowPct);
    expect(sparse.dwarfPct).toBeCloseTo(frequent.dwarfPct, 10);
  });
});

describe('overhead model: clamping', () => {
  it('cyclesPerCall clamps to 20..5000', () => {
    expect(estimateOverheads({ ...DEFAULTS, cyclesPerCall: 1 }).framePointerPct)
      .toBeCloseTo(estimateOverheads({ ...DEFAULTS, cyclesPerCall: 20 }).framePointerPct, 10);
    expect(estimateOverheads({ ...DEFAULTS, cyclesPerCall: 99999 }).shadowPct)
      .toBeCloseTo(estimateOverheads({ ...DEFAULTS, cyclesPerCall: 5000 }).shadowPct, 10);
  });

  it('l1HitRate clamps to 0..1', () => {
    expect(estimateOverheads({ ...DEFAULTS, l1HitRate: 2 }).framePointerPct)
      .toBeCloseTo(estimateOverheads({ ...DEFAULTS, l1HitRate: 1 }).framePointerPct, 10);
    expect(estimateOverheads({ ...DEFAULTS, l1HitRate: -0.5 }).shadowPct)
      .toBeCloseTo(estimateOverheads({ ...DEFAULTS, l1HitRate: 0 }).shadowPct, 10);
  });

  it('samplingHz clamps to 1..10000', () => {
    expect(estimateOverheads({ ...DEFAULTS, samplingHz: 0 }).dwarfPct)
      .toBeCloseTo(estimateOverheads({ ...DEFAULTS, samplingHz: 1 }).dwarfPct, 10);
    expect(estimateOverheads({ ...DEFAULTS, samplingHz: 10 ** 9 }).dwarfPct)
      .toBeCloseTo(estimateOverheads({ ...DEFAULTS, samplingHz: 10000 }).dwarfPct, 10);
  });

  it('non-finite inputs fall back instead of poisoning the result', () => {
    const est = estimateOverheads({ cyclesPerCall: Number.NaN, l1HitRate: Number.NaN, samplingHz: Number.NaN });
    expect(Number.isFinite(est.framePointerPct)).toBe(true);
    expect(Number.isFinite(est.shadowPct)).toBe(true);
    expect(Number.isFinite(est.dwarfPct)).toBe(true);
    // Fallbacks: 20 cycles/call, hit rate 0, 1 Hz.
    expect(est.framePointerPct).toBeCloseTo(
      estimateOverheads({ cyclesPerCall: 20, l1HitRate: 0, samplingHz: 1 }).framePointerPct,
      10,
    );
  });
});
