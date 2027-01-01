import { useEffect, useMemo, useRef, useState } from 'react';
import { runSampling, collectSample, generateTrace, PERF_MODES } from '../engine/simulator';
import type { PerfMode, FlameNode, Sample } from '../engine/simulator';
import './PerfLab.css';

type ModeId = PerfMode;

type NormFlame = {
  name: string;
  value: number;
  children: NormFlame[];
};

type CapturedSample = {
  stack: string[];
  trueStack: string[] | null;
  index: number | null;
};

type Stats = {
  totalSamples: number;
  accuracyPct: number;
  extraWrites: number;
  overheadLabel: string;
};

type ModeResult = {
  samples: CapturedSample[];
  flame: NormFlame | null;
  stats: Stats | null;
  manual: boolean;
};

type ModeInfo = {
  mode: ModeId;
  label: string;
  shortLabel: string;
  tag: string;
  accuracyPct: number;
  overheadLabel: string;
  overheadPct: number;
  extraWritesPerCall: number;
  description: string;
};

type AnyRecord = Record<string, unknown>;

const MODE_ORDER: ModeId[] = ['fpo', 'frame-pointer', 'shadow-copy'];

const FALLBACK_MODES: ModeInfo[] = [
  {
    mode: 'fpo',
    label: 'No frame pointers (FPO)',
    shortLabel: 'FPO',
    tag: 'Fast, but blind',
    accuracyPct: 35,
    overheadLabel: '~0%',
    overheadPct: 0,
    extraWritesPerCall: 0,
    description:
      'The compiler drops the frame pointer, so each call leaves no breadcrumb behind. Fastest to run — but when the timer fires, the profiler cannot walk the stack and has to guess. Expect ??? frames and broken call chains.',
  },
  {
    mode: 'frame-pointer',
    label: 'Frame pointers',
    shortLabel: 'Frame ptr',
    tag: 'Accurate breadcrumb',
    accuracyPct: 99,
    overheadLabel: '~2–3%',
    overheadPct: 2.5,
    extraWritesPerCall: 0,
    description:
      'Every call saves a frame pointer that links to its caller, like a trail of breadcrumbs. When the timer fires, the profiler follows the trail back up the stack. Accurate — at an illustrative ~2–3% overhead.',
  },
  {
    mode: 'shadow-copy',
    label: 'Shadow copy',
    shortLabel: 'Shadow copy',
    tag: 'Accurate, no walk',
    accuracyPct: 100,
    overheadLabel: '~1–4%',
    overheadPct: 2,
    extraWritesPerCall: 1,
    description:
      'On every call, the return address is also copied (memcpy-style) into a protected shadow stack. The profiler just reads the copy — no walking needed. Accurate, but every call pays an extra write, which pressures non-leaf functions and the cache.',
  },
];

function asRecord(value: unknown): AnyRecord | null {
  return typeof value === 'object' && value !== null ? (value as AnyRecord) : null;
}

function parseNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const match = value.replace(/,/g, '').match(/-?\d+(\.\d+)?/);
    if (match) {
      const parsed = Number(match[0]);
      return Number.isFinite(parsed) ? parsed : null;
    }
  }
  return null;
}

function toPct(value: unknown, fallback: number): number {
  const parsed = parseNumber(value);
  if (parsed === null) return fallback;
  const pct = parsed <= 1 && parsed > 0 ? parsed * 100 : parsed;
  return Math.min(100, Math.max(0, pct));
}

function sameStack(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((frame, i) => frame === b[i]);
}

function frameName(value: unknown): string {
  if (typeof value === 'string') return value;
  const rec = asRecord(value);
  if (rec) {
    const name = rec.name ?? rec.function ?? rec.fn ?? rec.symbol ?? rec.pc ?? rec.address;
    if (typeof name === 'string' || typeof name === 'number') return String(name);
  }
  return '???';
}

function stackFromUnknown(value: unknown): string[] {
  if (Array.isArray(value)) {
    if (value.length === 0) return [];
    if (value.every((v) => typeof v === 'string')) return value as string[];
    return value.map(frameName);
  }
  if (typeof value === 'string' && value.length > 0) return [value];
  return [];
}

/** Display stacks are leaf-first (innermost frame at index 0), like profilers print them. */
function orientForDisplay(stack: string[]): string[] {
  if (stack.length > 1 && stack[0] === 'main') return [...stack].reverse();
  return stack;
}

function stackFromSample(sample: Sample | unknown): string[] {
  if (Array.isArray(sample) || typeof sample === 'string') return stackFromUnknown(sample);
  const rec = asRecord(sample);
  if (!rec) return [];
  const fields = ['stack', 'frames', 'callStack', 'callstack', 'capturedStack', 'captured', 'chain'];
  for (const field of fields) {
    const stack = stackFromUnknown(rec[field]);
    if (stack.length > 0) return stack;
  }
  return [];
}

function trueStackFromSample(sample: Sample | unknown): string[] | null {
  const rec = asRecord(sample);
  if (!rec) return null;
  const fields = ['trueStack', 'actualStack', 'expectedStack', 'realStack', 'groundTruth'];
  for (const field of fields) {
    const stack = stackFromUnknown(rec[field]);
    if (stack.length > 0) return stack;
  }
  return null;
}

function indexFromSample(sample: Sample | unknown, fallback: number | null): number | null {
  const rec = asRecord(sample);
  if (!rec) return fallback;
  const parsed = parseNumber(rec.index ?? rec.snapshotIndex ?? rec.step ?? rec.at ?? rec.i);
  return parsed === null ? fallback : parsed;
}

function flameValueOf(node: AnyRecord): number {
  const parsed = parseNumber(node.value ?? node.count ?? node.hits ?? node.samples ?? node.self ?? node.weight);
  return parsed === null ? 1 : Math.max(0, parsed);
}

function normalizeFlame(raw: FlameNode | unknown): NormFlame | null {
  if (Array.isArray(raw)) {
    const children = raw
      .map((child) => normalizeFlame(child))
      .filter((child): child is NormFlame => child !== null);
    if (children.length === 0) return null;
    return {
      name: '(all samples)',
      value: children.reduce((sum, child) => sum + child.value, 0),
      children,
    };
  }
  const rec = asRecord(raw);
  if (!rec) return null;
  const rawChildren = rec.children ?? rec.nodes ?? rec.entries;
  const children = Array.isArray(rawChildren)
    ? rawChildren
        .map((child) => normalizeFlame(child))
        .filter((child): child is NormFlame => child !== null)
        .sort((a, b) => b.value - a.value)
    : [];
  const name = typeof rec.name === 'string' ? rec.name : frameName(rec.name ?? rec.function ?? rec.fn);
  let value = flameValueOf(rec);
  if (children.length > 0) {
    const childTotal = children.reduce((sum, child) => sum + child.value, 0);
    if (childTotal > 0 && value < childTotal) value = childTotal;
  }
  return { name, value, children };
}

/** Local trie builder used for manually fired samples (engine flame wins until then). */
function buildFlameLocal(stacks: string[][]): NormFlame | null {
  const root: NormFlame = { name: '(all samples)', value: 0, children: [] };
  for (const displayStack of stacks) {
    const outerFirst = [...displayStack].reverse();
    let node = root;
    node.value += 1;
    for (const frame of outerFirst) {
      let child = node.children.find((c) => c.name === frame);
      if (!child) {
        child = { name: frame, value: 0, children: [] };
        node.children.push(child);
      }
      child.value += 1;
      node = child;
    }
  }
  const sortDeep = (node: NormFlame) => {
    node.children.sort((a, b) => b.value - a.value);
    node.children.forEach(sortDeep);
  };
  sortDeep(root);
  return root.value > 0 ? root : null;
}

function localTrace(n: number): string[][] {
  const k = Math.max(2, Math.min(16, Math.floor(n) || 8));
  const out: string[][] = [];
  const visit = (depth: number, stack: string[]) => {
    const display = [...stack];
    if (depth <= 1) display[display.length - 1] = 'leaf';
    out.push(orientForDisplay(display));
    if (depth > 1) {
      visit(depth - 1, [...stack, 'fib']);
      visit(depth - 2, [...stack, 'fib']);
    }
  };
  visit(k, ['main', 'fib']);
  if (out.length <= 400) return out;
  const stride = Math.ceil(out.length / 400);
  return out.filter((_, i) => i % stride === 0);
}

function degradeStack(trueStack: string[], mode: ModeId): string[] {
  if (mode !== 'fpo') return [...trueStack];
  const leaf = trueStack[0] ?? '???';
  const root = trueStack[trueStack.length - 1];
  return trueStack.length > 2 && root ? [leaf, '???', root] : [leaf, '???'];
}

function computeStats(samples: CapturedSample[], info: ModeInfo, engineStats: AnyRecord | null): Stats {
  const totalSamples =
    parseNumber(engineStats?.totalSamples ?? engineStats?.total ?? engineStats?.count) ?? samples.length;
  let accuracyPct = toPct(engineStats?.accuracyPct ?? engineStats?.accuracy, NaN);
  if (Number.isNaN(accuracyPct)) {
    const judged = samples.filter((s) => s.trueStack !== null);
    if (judged.length > 0) {
      const accurate = judged.filter((s) => s.trueStack !== null && sameStack(s.stack, s.trueStack)).length;
      accuracyPct = (accurate / judged.length) * 100;
    } else if (samples.length > 0) {
      accuracyPct = info.accuracyPct;
    } else {
      accuracyPct = info.accuracyPct;
    }
  }
  const extraWrites =
    parseNumber(engineStats?.extraWrites ?? engineStats?.extraWriteCount) ??
    Math.round(totalSamples * info.extraWritesPerCall);
  const engineOverhead =
    typeof engineStats?.overheadLabel === 'string'
      ? (engineStats.overheadLabel as string)
      : typeof engineStats?.overhead === 'string'
        ? (engineStats.overhead as string)
        : null;
  const overheadLabel =
    engineOverhead !== null && engineOverhead.length <= 24 ? engineOverhead : info.overheadLabel;
  return { totalSamples, accuracyPct, extraWrites, overheadLabel };
}

function colorForFrame(name: string): string | undefined {
  const lower = name.toLowerCase();
  if (lower.includes('???')) return undefined;
  if (lower.includes('main')) return '#3e5c76';
  if (lower.includes('fib')) return '#9a5b12';
  if (lower.includes('leaf') || lower.includes('base')) return '#35704a';
  if (lower.includes('root') || lower.includes('all')) return '#64748b';
  const palette = ['#33506b', '#5b7b9a', '#6b7c8d', '#8a8a85', '#7a6a4f', '#4a6b57', '#546e82', '#97743a'];
  let hash = 0;
  for (let i = 0; i < lower.length; i += 1) hash = (hash * 31 + lower.charCodeAt(i)) >>> 0;
  return palette[hash % palette.length];
}

function FlameView({
  node,
  depth,
  total,
  onHover,
}: {
  node: NormFlame;
  depth: number;
  total: number;
  onHover: (info: { name: string; value: number; pct: number; depth: number } | null) => void;
}) {
  const pct = total > 0 ? (node.value / total) * 100 : 0;
  const isUnknown = node.name.includes('???');
  const isRoot = depth === 0;
  const label =
    isRoot && (node.name === '(all samples)' || node.name === 'root')
      ? `all samples · ${node.value}`
      : node.name;
  return (
    <div className="pl-flame-node">
      <div
        className={
          'pl-flame-bar' +
          (isUnknown ? ' pl-flame-bar--unknown' : '') +
          (isRoot ? ' pl-flame-bar--root' : '')
        }
        style={{ background: colorForFrame(node.name) }}
        title={`${node.name} — ${node.value} sample${node.value === 1 ? '' : 's'} (${pct.toFixed(1)}%)`}
        tabIndex={0}
        onMouseEnter={() => onHover({ name: node.name, value: node.value, pct, depth })}
        onMouseLeave={() => onHover(null)}
        onFocus={() => onHover({ name: node.name, value: node.value, pct, depth })}
        onBlur={() => onHover(null)}
      >
        <span className="pl-flame-bar-name">{label}</span>
        {pct >= 4 && <span className="pl-flame-bar-count">{node.value}</span>}
      </div>
      {node.children.length > 0 && (
        <div className="pl-flame-children">
          {node.children.map((child, i) => (
            <div
              key={`${child.name}-${i}`}
              className="pl-flame-child"
              style={{ flex: `${Math.max(child.value, 0.001)} 0 0` }}
            >
              <FlameView node={child} depth={depth + 1} total={total} onHover={onHover} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function StatBar({ label, pct, tone, caption }: { label: string; pct: number; tone: string; caption: string }) {
  const clamped = Math.min(100, Math.max(0, pct));
  return (
    <div className="pl-bar-row">
      <span className="pl-bar-label">{label}</span>
      <span className="pl-bar-track" aria-hidden="true">
        <span className={'pl-bar-fill pl-bar-fill--' + tone} style={{ width: `${clamped}%` }} />
      </span>
      <span className="pl-bar-caption">{caption}</span>
    </div>
  );
}

export default function PerfLab() {
  const [n, setN] = useState(8);
  const [activeMode, setActiveMode] = useState<ModeId>('frame-pointer');
  const [cursor, setCursor] = useState(0);
  const [results, setResults] = useState<Record<ModeId, ModeResult | null>>({
    fpo: null,
    'frame-pointer': null,
    'shadow-copy': null,
  });
  const [autoRunning, setAutoRunning] = useState(false);
  const [hovered, setHovered] = useState<{ name: string; value: number; pct: number; depth: number } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const cursorRef = useRef(0);
  const activeModeRef = useRef<ModeId>(activeMode);
  const samplesListRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    cursorRef.current = cursor;
  }, [cursor]);
  useEffect(() => {
    activeModeRef.current = activeMode;
  }, [activeMode]);

  const modeInfos = useMemo<ModeInfo[]>(() => {
    const engineEntries = (PERF_MODES as unknown[] | undefined) ?? [];
    return MODE_ORDER.map((mode) => {
      const fallback = FALLBACK_MODES.find((m) => m.mode === mode) ?? FALLBACK_MODES[0];
      const entry = engineEntries
        .map((e) => asRecord(e))
        .find((rec) => rec !== null && rec.mode === mode);
      if (!entry) return fallback;
      const accuracyPct = toPct(entry.accuracy ?? entry.accuracyPct, fallback.accuracyPct);
      const rawOverhead =
        typeof entry.overhead === 'string'
          ? entry.overhead
          : typeof entry.overheadLabel === 'string'
            ? entry.overheadLabel
            : fallback.overheadLabel;
      const overheadLabel = rawOverhead.length <= 24 ? rawOverhead : fallback.overheadLabel;
      const overheadPct = parseNumber(overheadLabel) ?? parseNumber(rawOverhead) ?? fallback.overheadPct;
      const extraWritesPerCall =
        parseNumber(entry.extraWritesPerCall ?? entry.extraWrites) ?? fallback.extraWritesPerCall;
      return {
        ...fallback,
        label: typeof entry.label === 'string' ? entry.label : fallback.label,
        accuracyPct,
        overheadLabel,
        overheadPct,
        extraWritesPerCall,
        description: typeof entry.description === 'string' ? entry.description : fallback.description,
      };
    });
  }, []);

  const traceData = useMemo(() => {
    let rawEntries: unknown[] = [];
    try {
      if (typeof generateTrace === 'function') {
        const raw: unknown = generateTrace(n);
        if (Array.isArray(raw)) {
          rawEntries = raw;
        } else {
          const rec = asRecord(raw);
          const inner = rec?.snapshots ?? rec?.trace ?? rec?.stacks ?? rec?.entries;
          if (Array.isArray(inner)) rawEntries = inner;
        }
      }
    } catch {
      rawEntries = [];
    }
    const fromEngine = rawEntries
      .map((entry) => orientForDisplay(stackFromSample(entry)))
      .filter((stack) => stack.length > 0);
    const stacks = fromEngine.length > 0 ? fromEngine : localTrace(n);
    return { stacks, rawEntries };
  }, [n]);

  const traceRef = useRef(traceData);
  useEffect(() => {
    traceRef.current = traceData;
  }, [traceData]);

  const infoFor = (mode: ModeId): ModeInfo =>
    modeInfos.find((m) => m.mode === mode) ?? FALLBACK_MODES[0];

  const captureOne = (index: number, mode: ModeId): CapturedSample => {
    const { stacks, rawEntries } = traceRef.current;
    const trueStack = stacks[index] ?? stacks[stacks.length - 1] ?? ['leaf', 'fib', 'main'];
    const attempts: Array<() => unknown> = [
      () => (collectSample as unknown as (t: unknown[], i: number, m: ModeId) => unknown)(rawEntries, index, mode),
      () => (collectSample as unknown as (a: unknown, m: ModeId) => unknown)(rawEntries[index] ?? trueStack, mode),
      () => (collectSample as unknown as (i: number, m: ModeId) => unknown)(index, mode),
    ];
    if (typeof collectSample === 'function') {
      for (const attempt of attempts) {
        try {
          const rawSample = attempt();
          const stack = stackFromSample(orientForDisplay(stackFromUnknown(stackFromSample(rawSample))));
          if (stack.length > 0) {
            return {
              stack,
              trueStack: trueStackFromSample(rawSample) ?? trueStack,
              index: indexFromSample(rawSample, index),
            };
          }
        } catch {
          // try the next calling convention
        }
      }
    }
    return { stack: degradeStack(trueStack, mode), trueStack, index };
  };

  const appendSample = (mode: ModeId, sample: CapturedSample) => {
    setResults((prev) => {
      const existing = prev[mode];
      const samples = existing ? [...existing.samples, sample] : [sample];
      return {
        ...prev,
        [mode]: {
          samples,
          flame: buildFlameLocal(samples.map((s) => s.stack)),
          stats: computeStats(samples, infoFor(mode), null),
          manual: true,
        },
      };
    });
  };

  const fireAtCursor = (mode: ModeId = activeModeRef.current) => {
    const index = Math.min(cursorRef.current, Math.max(traceRef.current.stacks.length - 1, 0));
    const sample = captureOne(index, mode);
    appendSample(mode, sample);
    const last = Math.max(traceRef.current.stacks.length - 1, 0);
    setCursor(index >= last ? 0 : index + 1);
    return sample;
  };

  useEffect(() => {
    if (!autoRunning) return undefined;
    const timer = window.setInterval(() => {
      const idx = cursorRef.current;
      const last = Math.max(traceRef.current.stacks.length - 1, 0);
      appendSample(activeModeRef.current, captureOne(idx, activeModeRef.current));
      if (idx >= last) {
        setAutoRunning(false);
        setCursor(last);
        setNotice('Automatic sampling reached the end of the trace. Scrub the index back, reset, or fire single interrupts.');
      } else {
        setCursor(idx + 1);
      }
    }, 450);
    return () => window.clearInterval(timer);
    // captureOne/appendSample read refs + setState, so the interval only needs autoRunning.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRunning]);

  useEffect(() => {
    const el = samplesListRef.current;
    if (el && autoRunning) el.scrollTop = el.scrollHeight;
  }, [results, autoRunning]);

  const runMode = (mode: ModeId) => {
    const info = infoFor(mode);
    let samples: CapturedSample[] = [];
    let flame: NormFlame | null = null;
    let stats: Stats | null = null;
    try {
      if (typeof runSampling !== 'function') throw new Error('runSampling unavailable');
      const raw = runSampling(n, mode) as unknown;
      const rec = asRecord(raw);
      const rawSamples = Array.isArray(rec?.samples) ? (rec.samples as unknown[]) : [];
      const rawSnapshots = Array.isArray(rec?.snapshots) ? (rec.snapshots as unknown[]) : [];
      samples = rawSamples.map((rawSample, i) => ({
        stack: orientForDisplay(stackFromSample(rawSample)),
        trueStack:
          trueStackFromSample(rawSample) ??
          (rawSnapshots[i] ? orientForDisplay(stackFromSample(rawSnapshots[i])) : null),
        index: indexFromSample(rawSample, i),
      }));
      flame = normalizeFlame(rec?.flame);
      stats = computeStats(samples, info, asRecord(rec?.stats));
    } catch {
      samples = traceData.stacks.map((trueStack, i) => ({
        stack: degradeStack(trueStack, mode),
        trueStack,
        index: i,
      }));
      flame = buildFlameLocal(samples.map((s) => s.stack));
      stats = computeStats(samples, info, null);
      setNotice(`Simulator call for ${info.shortLabel} was unavailable, so this run uses the built-in fallback trace.`);
    }
    if (samples.length > 0 && flame === null) {
      flame = buildFlameLocal(samples.map((s) => s.stack));
    }
    setResults((prev) => ({ ...prev, [mode]: { samples, flame, stats, manual: false } }));
    setActiveMode(mode);
  };

  const runAllModes = () => {
    MODE_ORDER.forEach((mode) => runMode(mode));
    setNotice('Ran all 3 modes on the same workload. Compare the flame widths and the stats below.');
  };

  const resetSamples = () => {
    setAutoRunning(false);
    setResults({ fpo: null, 'frame-pointer': null, 'shadow-copy': null });
    setCursor(0);
    setHovered(null);
    setNotice('Samples cleared. Fire a timer interrupt or run automatic sampling to start again.');
  };

  const changeN = (next: number) => {
    setN(next);
    setCursor(0);
    setAutoRunning(false);
    setResults({ fpo: null, 'frame-pointer': null, 'shadow-copy': null });
    setHovered(null);
    setNotice(null);
  };

  const activeInfo = infoFor(activeMode);
  const activeResult = results[activeMode];
  const activeSamples = activeResult?.samples ?? [];
  const activeFlame = activeResult?.flame ?? null;
  const flameTotal = activeFlame ? activeFlame.value : 0;
  const trueStackAtCursor = traceData.stacks[cursor] ?? traceData.stacks[traceData.stacks.length - 1] ?? [];
  const maxOverheadPct = Math.max(1, ...modeInfos.map((m) => m.overheadPct));
  const maxExtraPerCall = Math.max(1, ...modeInfos.map((m) => m.extraWritesPerCall));

  return (
    <section className="pl-wrap" aria-labelledby="pl-title">
      <header className="pl-header">
        <h2 id="pl-title">When the timer fires, what can the profiler see?</h2>
        <p className="pl-intro">
          A timer interrupts the program thousands of times per second. Each interrupt is one{' '}
          <strong>sample</strong>: where are you right now, plus the full call chain that got you
          there. The flame graph changes with the unwinding mode.
        </p>
        <p className="pl-disclaimer">
          All overhead, accuracy, and extra-write numbers in this lab are <strong>illustrative / simulated</strong>{' '}
          for teaching — not measured on real hardware.
        </p>
      </header>

      <div className="pl-cards" role="group" aria-label="Sampling modes">
        {modeInfos.map((info) => {
          const result = results[info.mode];
          const selected = info.mode === activeMode;
          return (
            <article
              key={info.mode}
              className={'pl-card' + (selected ? ' pl-card--selected' : '')}
              onClick={() => setActiveMode(info.mode)}
            >
              <div className="pl-card-top">
                <h3>{info.label}</h3>
                <span className="pl-card-tag">{info.tag}</span>
              </div>
              <p className="pl-card-desc">{info.description}</p>
              <div className="pl-card-stats">
                <StatBar label="Accuracy" pct={info.accuracyPct} tone="good" caption={`${info.accuracyPct.toFixed(0)}%`} />
                <StatBar
                  label="Overhead"
                  pct={(info.overheadPct / maxOverheadPct) * 100}
                  tone="warn"
                  caption={info.overheadLabel}
                />
                <StatBar
                  label="Extra writes / call"
                  pct={(info.extraWritesPerCall / maxExtraPerCall) * 100}
                  tone="extra"
                  caption={`${info.extraWritesPerCall}`}
                />
              </div>
              <p className="pl-card-result">
                {result && result.stats
                  ? `${result.stats.totalSamples} samples · ${result.stats.accuracyPct.toFixed(0)}% accurate · ${result.stats.extraWrites} extra writes`
                  : 'Not run yet — use the button below or the controls.'}
              </p>
              <div className="pl-card-actions">
                <button
                  type="button"
                  className={'pl-btn' + (selected ? ' pl-btn--primary' : '')}
                  aria-pressed={selected}
                  onClick={() => setActiveMode(info.mode)}
                >
                  {selected ? 'Selected' : 'Select'}
                </button>
                <button
                  type="button"
                  className="pl-btn"
                  onClick={(event) => {
                    event.stopPropagation();
                    runMode(info.mode);
                  }}
                >
                  Run {info.shortLabel}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <div className="pl-controls">
        <div className="pl-control-row">
          <label className="pl-control-label" htmlFor="pl-n">
            Workload size <span className="pl-control-value">n = {n}</span>
          </label>
          <input
            id="pl-n"
            type="range"
            min={2}
            max={12}
            step={1}
            value={n}
            onChange={(event) => changeN(Number(event.target.value))}
          />
          <span className="pl-control-hint">
            Passed to the simulator as <code>n</code> · trace has {traceData.stacks.length} snapshots
          </span>
        </div>

        <div className="pl-control-row">
          <label className="pl-control-label" htmlFor="pl-index">
            Timer fires at snapshot{' '}
            <span className="pl-control-value">
              #{Math.min(cursor + 1, Math.max(traceData.stacks.length, 1))} / {traceData.stacks.length}
            </span>
          </label>
          <input
            id="pl-index"
            type="range"
            min={0}
            max={Math.max(traceData.stacks.length - 1, 0)}
            step={1}
            value={Math.min(cursor, Math.max(traceData.stacks.length - 1, 0))}
            disabled={autoRunning || traceData.stacks.length === 0}
            onChange={(event) => {
              setCursor(Number(event.target.value));
              setNotice(null);
            }}
          />
          <span className="pl-control-hint">
            True stack here: <code>{trueStackAtCursor.join(' → ') || '—'}</code>
          </span>
        </div>

        <div className="pl-button-row">
          <button type="button" className="pl-btn pl-btn--primary" onClick={() => fireAtCursor()} disabled={autoRunning}>
            Fire timer interrupt — capture 1 sample ({activeInfo.shortLabel})
          </button>
          <button
            type="button"
            className="pl-btn"
            onClick={() => {
              setNotice(null);
              setAutoRunning((running) => !running);
            }}
            aria-pressed={autoRunning}
          >
            {autoRunning ? 'Pause automatic sampling' : 'Run automatic sampling'}
          </button>
          <button type="button" className="pl-btn" onClick={runAllModes}>
            Run all 3 modes
          </button>
          <button type="button" className="pl-btn pl-btn--ghost" onClick={resetSamples}>
            Reset samples
          </button>
        </div>
        {autoRunning && (
          <p className="pl-status" role="status">
            Sampling {activeInfo.label}… {activeSamples.length} sample{activeSamples.length === 1 ? '' : 's'} captured
            so far. Pause any time.
          </p>
        )}
        {notice && (
          <p className="pl-status" role="status">
            {notice}
          </p>
        )}
      </div>

      <div className="pl-main">
        <div className="pl-panel pl-panel--flame">
          <div className="pl-panel-head">
            <h3>Flame graph — {activeInfo.label}</h3>
            <span className="pl-panel-sub">Width = samples · hover or tab to a block for its name + count</span>
          </div>
          <div className="pl-legend" aria-hidden="true">
            <span><i className="pl-swatch" style={{ background: '#3e5c76' }} /> main</span>
            <span><i className="pl-swatch" style={{ background: '#9a5b12' }} /> fib</span>
            <span><i className="pl-swatch" style={{ background: '#35704a' }} /> leaf</span>
            <span><i className="pl-swatch pl-swatch--unknown" /> ??? unknown / guessed</span>
          </div>
          {activeFlame && flameTotal > 0 ? (
            <>
              <FlameView node={activeFlame} depth={0} total={flameTotal} onHover={setHovered} />
              <p className="pl-hover-readout" role="status">
                {hovered
                  ? `${hovered.name} — ${hovered.value} sample${hovered.value === 1 ? '' : 's'} (${hovered.pct.toFixed(1)}%)`
                  : `${flameTotal} samples total for ${activeInfo.shortLabel}. The widest blocks are where time goes.`}
              </p>
            </>
          ) : (
            <div className="pl-empty">
              <p>No samples for {activeInfo.label} yet.</p>
              <p>
                Fire a timer interrupt, run automatic sampling, or press{' '}
                <strong>Run {activeInfo.shortLabel}</strong> on its card above.
              </p>
            </div>
          )}
          <h4 className="pl-subhead">Breakdown — {activeInfo.shortLabel}</h4>
          {activeResult?.stats ? (
            <div className="pl-tiles">
              <div className="pl-tile">
                <span className="pl-tile-value">{activeResult.stats.totalSamples}</span>
                <span className="pl-tile-label">total samples</span>
              </div>
              <div className="pl-tile">
                <span className="pl-tile-value">{activeResult.stats.accuracyPct.toFixed(0)}%</span>
                <span className="pl-tile-label">accuracy (illustrative)</span>
              </div>
              <div className="pl-tile">
                <span className="pl-tile-value">{activeResult.stats.extraWrites}</span>
                <span className="pl-tile-label">extra writes</span>
              </div>
              <div className="pl-tile">
                <span className="pl-tile-value">{activeResult.stats.overheadLabel}</span>
                <span className="pl-tile-label">overhead (illustrative)</span>
              </div>
            </div>
          ) : (
            <p className="pl-muted">Run this mode to fill in its breakdown. Expected overhead: {activeInfo.overheadLabel} (illustrative).</p>
          )}
        </div>

        <div className="pl-side">
          <div className="pl-panel">
            <div className="pl-panel-head">
              <h3>Side-by-side stats</h3>
              <span className="pl-panel-sub">same workload, all 3 modes · illustrative</span>
            </div>
            {modeInfos.map((info) => {
              const result = results[info.mode];
              return (
                <div key={info.mode} className={'pl-compare-row' + (info.mode === activeMode ? ' pl-compare-row--active' : '')}>
                  <div className="pl-compare-head">
                    <strong>{info.shortLabel}</strong>
                    <span>{result?.stats ? `${result.stats.totalSamples} samples` : 'not run'}</span>
                  </div>
                  <StatBar
                    label="Accuracy"
                    pct={result?.stats?.accuracyPct ?? info.accuracyPct}
                    tone="good"
                    caption={`${(result?.stats?.accuracyPct ?? info.accuracyPct).toFixed(0)}%`}
                  />
                  <StatBar
                    label="Overhead"
                    pct={((result?.stats ? parseNumber(result.stats.overheadLabel) ?? info.overheadPct : info.overheadPct) / maxOverheadPct) * 100}
                    tone="warn"
                    caption={result?.stats?.overheadLabel ?? info.overheadLabel}
                  />
                  <StatBar
                    label="Extra writes"
                    pct={(((result?.stats ? result.stats.extraWrites : info.extraWritesPerCall * Math.max(n, 1)) / Math.max(1, ...MODE_ORDER.map((m) => results[m]?.stats?.extraWrites ?? infoFor(m).extraWritesPerCall * Math.max(n, 1)))) * 100)}
                    tone="extra"
                    caption={`${result?.stats?.extraWrites ?? info.extraWritesPerCall * Math.max(n, 1)}`}
                  />
                </div>
              );
            })}
          </div>

          <div className="pl-panel">
            <div className="pl-panel-head">
              <h3>Captured samples — {activeInfo.shortLabel}</h3>
              <span className="pl-panel-sub">leaf → caller · ??? = profiler had to guess</span>
            </div>
            <div className="pl-samples" ref={samplesListRef}>
              {activeSamples.length === 0 ? (
                <p className="pl-muted">
                  Nothing captured yet. Fire a timer interrupt to grab one sample at the current snapshot, or run
                  automatic sampling to walk the whole trace.
                </p>
              ) : (
                <ol className="pl-sample-list">
                  {activeSamples.slice(-80).map((sample, i) => {
                    const verdict =
                      sample.trueStack === null
                        ? null
                        : sameStack(sample.stack, sample.trueStack)
                          ? 'accurate'
                          : 'guessed';
                    return (
                      <li key={`${sample.index ?? 'x'}-${i}`} className="pl-sample-row">
                        <span className="pl-sample-num">{activeSamples.length - Math.min(activeSamples.slice(-80).length, activeSamples.length) + i + 1}</span>
                        <span className="pl-sample-at">@{sample.index === null ? '?' : sample.index + 1}</span>
                        <span className="pl-sample-stack">
                          {sample.stack.map((frame, j) => (
                            <span key={j}>
                              {j > 0 && <span className="pl-sample-arrow"> → </span>}
                              <span className={'pl-chip' + (frame.includes('???') ? ' pl-chip--unknown' : '')}>{frame}</span>
                            </span>
                          ))}
                        </span>
                        {verdict && (
                          <span className={'pl-verdict pl-verdict--' + verdict}>
                            {verdict === 'accurate' ? 'accurate' : '? guessed'}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
              {activeSamples.length > 80 && (
                <p className="pl-muted">Showing the latest 80 of {activeSamples.length} samples.</p>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="pl-try">
        <h3>Try this</h3>
        <ol>
          <li>Press <strong>Run all 3 modes</strong>. Which flame graph has red ??? blocks? Why?</li>
          <li>Fire single timer interrupts in <strong>FPO</strong> mode, then scrub the snapshot slider. The leaf is known — the callers are not.</li>
          <li>Compare the side-by-side bars: what does frame-pointer mode pay for its breadcrumbs, and what does shadow-copy pay instead?</li>
        </ol>
      </div>

      <section className="pl-notes" aria-labelledby="pl-four-ways">
        <h3 id="pl-four-ways">Four ways to get a call stack</h3>
        <p className="pl-notes-lead">
          A sample needs the program counter (PC) plus the chain of callers. These four
          methods recover that chain. Cells are architectural or software costs, not
          measured cycle counts. The interactive lab above simulates three of them:
          frame-pointer omit (FPO) guessing, a frame-pointer walk, and a shadow-stack
          copy. DWARF (Debugging With Attributed Record Formats) unwinding and hardware
          branch recording are listed for contrast; this lab does not run them.
        </p>
        <div className="pl-table-wrap">
          <table className="pl-table">
            <caption>
              Contrast of four stack-recovery methods. Latency and payload size are
              qualitative.
            </caption>
            <thead>
              <tr>
                <th scope="col">Method</th>
                <th scope="col">Register cost</th>
                <th scope="col">Unwind latency</th>
                <th scope="col">Sample payload size</th>
                <th scope="col">Leaf-function visibility</th>
                <th scope="col">Binary compatibility</th>
                <th scope="col">Security guarantee</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Frame pointers (−fno-omit-frame-pointer)</th>
                <td>
                  Reserves s0/fp (x8) as the frame pointer for the life of the
                  function.
                </td>
                <td>
                  Walk latency: one dependent load per frame along the saved-fp
                  chain.
                </td>
                <td>
                  PC plus one saved frame pointer (or return address) per live
                  frame. Grows with depth.
                </td>
                <td>
                  Leaf is named by the sampled PC. A leaf that never saved fp is
                  still visible from that PC; callers come from the walk.
                </td>
                <td>
                  Needs a rebuild with frame pointers kept, including libraries
                  you want in the chain.
                </td>
                <td>
                  None. The chain lives on the writable data stack.
                </td>
              </tr>
              <tr>
                <th scope="row">DWARF .eh_frame stack-copy unwinding</th>
                <td>No general-purpose register reserved.</td>
                <td>
                  Highest of the four: copy the live stack, then parse Call Frame
                  Information (CFI) tables in .eh_frame.
                </td>
                <td>
                  PC plus a snapshot of the live stack bytes. Size grows with
                  stack depth, not only with frame count.
                </td>
                <td>
                  Leaf is named by PC plus DWARF. Inlined frames need the tables
                  to describe them.
                </td>
                <td>
                  Needs .eh_frame (or .debug_frame) shipped with the binary.
                </td>
                <td>None. Unwind data describes the writable stack.</td>
              </tr>
              <tr>
                <th scope="row">Hardware branch recording (Intel LBR / ARM BRBE)</th>
                <td>
                  No extra general-purpose register. Last Branch Record (LBR) on
                  Intel and Branch Record Buffer Extension (BRBE) on ARM keep a
                  hardware ring.
                </td>
                <td>
                  Low relative to a stack walk: read the ring. Depth is capped by
                  ring size.
                </td>
                <td>
                  Branch records (from/to pairs), not a full reconstructed stack.
                </td>
                <td>
                  Recent taken branches include returns from leaves. The payload
                  is still a branch list, not a frame chain.
                </td>
                <td>
                  No recompile. Needs the CPU feature plus kernel/perf support.
                  Architecture-specific.
                </td>
                <td>None. Records are telemetry.</td>
              </tr>
              <tr>
                <th scope="row">RISC-V zicfiss shadow-stack sampling</th>
                <td>
                  Uses the ssp Control and Status Register (CSR). No
                  general-purpose register reserved.
                </td>
                <td>
                  Kernel memcpy of the shadow stack. Low versus DWARF parse; the
                  copy is ordinary loads of a readable page.
                </td>
                <td>
                  Payload is the return-address stack: one XLEN word per
                  non-leaf frame, plus PC (and ra when needed).
                </td>
                <td>
                  A leaf is invisible from the shadow stack alone. Combine PC
                  and ra with the shadow copy.
                </td>
                <td>
                  Needs zicfiss codegen, a kernel with user CFI (Control-Flow
                  Integrity), and a runtime prctl enable.
                </td>
                <td>
                  Backward-edge security: sspopchk detects a corrupted return
                  address on the normal stack.
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <h3 id="pl-edge-cases">Edge cases a sampler still has to handle</h3>
        <ul className="pl-edge-list">
          <li>
            <strong>Leaf functions.</strong> A leaf that never spills ra does not
            push the shadow stack. The shadow copy alone cannot name that leaf.
            Combine the sampled PC and ra with the shadow stack.
          </li>
          <li>
            <strong>Tail-call elided frames.</strong> A tail call reuses the
            caller’s return address and may skip a push/pop pair. The elided
            frame is absent from both the normal stack and the shadow stack.
          </li>
          <li>
            <strong>Inline functions.</strong> An inlined callee has no call, no
            return, and no shadow slot. Naming it needs debug information; the
            shadow stack only sees the enclosing non-inlined frame.
          </li>
          <li>
            <strong>setjmp/longjmp and C++ exceptions.</strong> These abandon
            frames without matching returns. Runtime unwind must also unwind
            ssp, or later sspopchk checks will see a stale shadow top. The
            RISC-V CFI note requires that unwind.
          </li>
          <li>
            <strong>PMU interrupt mid-prologue or mid-epilogue.</strong> A
            Performance Monitoring Unit (PMU) sample can land between jal and
            sspush, or between sspopchk and ret. PC, ra, and ssp can then
            disagree by one frame. Treat that as an off-by-one, not as a
            corrupted stack.
          </li>
        </ul>
      </section>
    </section>
  );
}
