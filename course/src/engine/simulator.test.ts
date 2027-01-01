import { describe, expect, it } from 'vitest';
import {
  PERF_MODES,
  buildFlame,
  collectSample,
  fibProgram,
  generateTrace,
  runSampling,
  type Sample,
} from './simulator';

/** Calls made by non-leaf callers: main->fib(k), plus 2 per fib(j>=2) invocation. */
function expectedNonLeafCalls(k: number): number {
  const fromFib = (j: number): number => (j < 2 ? 0 : 2 + fromFib(j - 1) + fromFib(j - 2));
  return 1 + fromFib(k);
}

const pushes = (trace: ReturnType<typeof generateTrace>) =>
  trace.filter((s) => s.instr?.kind === 'sspush');
const popchks = (trace: ReturnType<typeof generateTrace>) =>
  trace.filter((s) => s.instr?.kind === 'sspopchk');

describe('fib trace: shadow pushes == non-leaf calls', () => {
  it('fib(3): pushes match the non-leaf call count and stay balanced', () => {
    const trace = generateTrace(3);
    // main->fib(3), fib(3)->fib(2), fib(3)->fib(1), fib(2)->fib(1), fib(2)->fib(0)
    expect(expectedNonLeafCalls(3)).toBe(5);
    expect(pushes(trace)).toHaveLength(expectedNonLeafCalls(3));
    expect(pushes(trace).every((s) => s.instr?.asm.includes('sspush'))).toBe(true);
    expect(popchks(trace)).toHaveLength(pushes(trace).length);
    const last = trace[trace.length - 1];
    expect(last.fault).toBeNull();
    expect(last.shadowStack).toEqual([]);
    expect(last.normalStack).toEqual([]);
    expect(last.a0).toBe(2); // fib(3) = 2
  });

  it('fib(0)/fib(4): single main call for fib(0); correct results; stacks end empty', () => {
    const t0 = generateTrace(0);
    expect(pushes(t0)).toHaveLength(1);
    expect(t0[t0.length - 1].a0).toBe(0);

    const t4 = generateTrace(4);
    expect(pushes(t4)).toHaveLength(expectedNonLeafCalls(4));
    expect(t4[t4.length - 1].a0).toBe(3); // fib(4) = 3
    expect(t4[t4.length - 1].shadowStack).toEqual([]);
  });

  it('sp/ssp move on push/pop and snapshots are independent copies', () => {
    const trace = generateTrace(3);
    const pushIdx = trace.findIndex((s) => s.instr?.kind === 'sspush');
    expect(trace[pushIdx].ssp).toBe(trace[pushIdx - 1].ssp - 8);
    expect(trace[pushIdx].shadowStack.length).toBe(trace[pushIdx - 1].shadowStack.length + 1);

    const jalIdx = trace.findIndex((s, i) => i > pushIdx && s.instr?.kind === 'jal');
    expect(trace[jalIdx].sp).toBe(trace[jalIdx - 1].sp - 16);
    expect(trace[jalIdx].callStack).toEqual(['main', 'fib(3)']);

    expect(trace[0].normalStack).not.toBe(trace[1].normalStack);
    expect(trace[0].shadowStack).not.toBe(trace[1].shadowStack);
  });
});

describe('attack: corrupted saved ra is caught by sspopchk', () => {
  it('ends in SEGV_CPERR mentioning SIGSEGV, with 0xdeadbeef on the top normal frame', () => {
    const trace = generateTrace(3, { attack: true });
    const last = trace[trace.length - 1];
    expect(last.fault).toBe('SEGV_CPERR');
    expect(last.message).toContain('SIGSEGV');
    expect(last.message).toContain('SEGV_CPERR');
    expect(last.instr?.kind).toBe('sspopchk');

    const top = last.normalStack[last.normalStack.length - 1];
    expect(top.returnAddress).toBe('0xdeadbeef');
    expect(trace.some((s) => s.instr?.kind === 'overflow')).toBe(true);
    // Fault snapshot is final — trace stops before any ret past the check.
    expect(trace.filter((s) => s.fault !== null)).toHaveLength(1);
  });
});

describe('illegal store: normal sw to the shadow page is trapped', () => {
  it('ends in ILLEGAL_STORE right after the first sspush', () => {
    const trace = generateTrace(3, { illegalStore: true });
    const last = trace[trace.length - 1];
    expect(last.fault).toBe('ILLEGAL_STORE');
    expect(last.message).toContain('ILLEGAL_STORE');
    expect(last.instr?.kind).toBe('illegal-store');
    expect(pushes(trace)).toHaveLength(1);
  });
});

describe('leaf demo: leafCalc runs without shadow ops', () => {
  it('leaf snapshots contain no sspush/sspopchk and fib calls still push', () => {
    const trace = generateTrace(2, { leafDemo: true });
    const leafSnaps = trace.filter((s) => s.leaf);
    expect(leafSnaps.length).toBeGreaterThan(0);
    expect(trace.some((s) => s.callStack.includes('leafCalc'))).toBe(true);
    for (const s of leafSnaps) {
      expect(s.instr?.kind).not.toBe('sspush');
      expect(s.instr?.kind).not.toBe('sspopchk');
      expect(s.instr?.asm).not.toContain('sspush');
      expect(s.instr?.asm).not.toContain('sspopchk');
    }
    expect(pushes(trace).length).toBe(expectedNonLeafCalls(2));
    expect(trace[trace.length - 1].a0).toBe(1); // fib(2) = 1
    expect(trace[trace.length - 1].fault).toBeNull();
  });

  it('without leafDemo there are no leaf snapshots', () => {
    expect(generateTrace(2).every((s) => s.leaf === false)).toBe(true);
  });
});

describe('perf modes: accuracy ordering and flame totals', () => {
  it('PERF_MODES lists all three modes with fpo writing nothing', () => {
    expect(PERF_MODES.map((m) => m.mode)).toEqual(['fpo', 'frame-pointer', 'shadow-copy']);
    expect(PERF_MODES.find((m) => m.mode === 'fpo')?.extraWritesPerCall).toBe(0);
    expect(PERF_MODES.find((m) => m.mode === 'shadow-copy')?.extraWritesPerCall).toBe(1);
    expect(PERF_MODES.find((m) => m.mode === 'frame-pointer')?.extraWritesPerCall).toBe(1);
  });

  it('collectSample: shadow-copy and frame-pointer are exact, fpo degrades middle frames', () => {
    const trace = generateTrace(3);
    const deep = trace.findIndex((s) => s.callStack.length >= 4); // main,fib(3),fib(2),fib(1)
    expect(deep).toBeGreaterThan(-1);
    const truth = trace[deep].callStack;

    expect(collectSample(trace, deep, 'shadow-copy').stack).toEqual(truth);
    expect(collectSample(trace, deep, 'frame-pointer').stack).toEqual(truth);

    const fpo = collectSample(trace, deep, 'fpo');
    expect(fpo.stack).toContain('???');
    expect(fpo.stack.length).toBeLessThan(truth.length);
    expect(fpo.stack[0]).toBe(truth[0]);
    expect(fpo.stack[fpo.stack.length - 1]).toBe(truth[truth.length - 1]);
    expect(fpo.mode).toBe('fpo');
    expect(fpo.step).toBe(trace[deep].step);
  });

  it('runSampling: fpo accuracy < exact modes; extra writes follow PERF_MODES', () => {
    const fpo = runSampling(3, 'fpo');
    const fp = runSampling(3, 'frame-pointer');
    const sc = runSampling(3, 'shadow-copy');
    expect(fpo.stats.accuracyPct).toBeLessThan(sc.stats.accuracyPct);
    expect(fp.stats.accuracyPct).toBe(100);
    expect(sc.stats.accuracyPct).toBe(100);
    expect(fpo.stats.extraWrites).toBe(0);
    expect(sc.stats.extraWrites).toBeGreaterThan(0);
    expect(sc.stats.totalSamples).toBe(sc.snapshots.length);
    expect(sc.flame.value).toBe(sc.stats.totalSamples);
  });

  it('buildFlame nests root->leaf with inclusive counts', () => {
    const samples: Sample[] = [
      { stack: ['main', 'fib(3)', 'fib(2)'], mode: 'shadow-copy', step: 0 },
      { stack: ['main', 'fib(3)', 'fib(2)'], mode: 'shadow-copy', step: 1 },
      { stack: ['main', 'fib(3)', 'fib(1)'], mode: 'shadow-copy', step: 2 },
      { stack: ['main'], mode: 'shadow-copy', step: 3 },
    ];
    const flame = buildFlame(samples);
    expect(flame.name).toBe('root');
    expect(flame.value).toBe(4);
    const main = flame.children.find((c) => c.name === 'main');
    expect(main?.value).toBe(4);
    const fib3 = main?.children.find((c) => c.name === 'fib(3)');
    expect(fib3?.value).toBe(3);
    expect(fib3?.children.find((c) => c.name === 'fib(2)')?.value).toBe(2);
    expect(fib3?.children.find((c) => c.name === 'fib(1)')?.value).toBe(1);
    expect(buildFlame([])).toEqual({ name: 'root', value: 0, children: [] });
  });
});

describe('static program listing', () => {
  it('fibProgram has sspush/sspopchk/jal/ret; leafCalc section has none', () => {
    const program = fibProgram();
    const asms = program.map((i) => i.asm).join('\n');
    expect(asms).toContain('sspush');
    expect(asms).toContain('sspopchk');
    expect(asms).toContain('jal fib');
    expect(program.some((i) => i.kind === 'ret')).toBe(true);

    const leaf = program.filter((i) => i.id.startsWith('leaf.'));
    expect(leaf.length).toBeGreaterThan(0);
    expect(leaf.every((i) => !i.asm.includes('sspush') && !i.asm.includes('sspopchk'))).toBe(true);
  });
});

describe('tail-call demo: one shadow entry serves the final return', () => {
  it('exactly 1 sspush, max shadow depth 1, result is fib(n)', () => {
    const trace = generateTrace(5, { tailCall: true });
    expect(pushes(trace)).toHaveLength(1);
    const maxDepth = Math.max(...trace.map((s) => s.shadowStack.length));
    expect(maxDepth).toBe(1);
    expect(trace.some((s) => s.instr?.kind === 'tail-call')).toBe(true);
    const last = trace[trace.length - 1];
    expect(last.fault).toBeNull();
    expect(last.a0).toBe(5); // fib(5) = 5
    expect(last.shadowStack).toEqual([]);
    expect(last.normalStack).toEqual([]);
  });

  it('tail-call fib(3) still returns fib(3) = 2 with a single push', () => {
    const trace = generateTrace(3, { tailCall: true });
    expect(pushes(trace)).toHaveLength(1);
    expect(trace[trace.length - 1].a0).toBe(2);
  });
});

describe('setjmp demo: longjmp restores ssp and unwinds both stacks', () => {
  it('catch snapshot restores ssp to 0x2000; trace ends clean with empty stacks and no fault', () => {
    const trace = generateTrace(3, { setjmpDemo: true });
    expect(trace.some((s) => s.instr?.kind === 'setjmp')).toBe(true);

    const longjmp = trace.find((s) => s.instr?.kind === 'longjmp');
    expect(longjmp).toBeDefined();
    expect(longjmp?.ssp).toBe(0x2000);

    const catchIdx = trace.findIndex((s) => s.instr?.id === 'main.setjmp-catch');
    expect(catchIdx).toBeGreaterThan(-1);
    expect(trace[catchIdx].ssp).toBe(0x2000);
    expect(trace[catchIdx].shadowStack).toEqual([]);
    expect(trace[catchIdx].callStack).toEqual(['main']);

    const last = trace[trace.length - 1];
    expect(last.fault).toBeNull();
    expect(last.ssp).toBe(0x2000);
    expect(last.shadowStack).toEqual([]);
    expect(last.normalStack).toEqual([]);
    expect(trace.every((s) => s.fault === null)).toBe(true);
  });
});
