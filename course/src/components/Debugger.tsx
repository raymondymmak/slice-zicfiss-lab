import { useEffect, useMemo, useRef, useState } from 'react';
import {
  generateTrace,
  fibProgram,
  type SimSnapshot,
  type Instr,
} from '../engine/simulator';
import './Debugger.css';

type Frame = SimSnapshot['normalStack'][number];
type Mnemonic = 'jal' | 'sspush' | 'sspopchk' | 'ret' | 'overflow' | 'illegal-store' | 'other';

type CLine = {
  key: string;
  text: string;
  show: 'always' | 'leaf' | 'attack' | 'illegal';
};

const C_LINES: CLine[] = [
  { key: 'leaf-sig', text: 'int leafCalc(int x, int y) {', show: 'leaf' },
  { key: 'leaf-body', text: '  return (x + y) * y;', show: 'leaf' },
  { key: 'leaf-end', text: '}', show: 'leaf' },
  { key: 'blank-leaf', text: '', show: 'leaf' },
  { key: 'fib-sig', text: 'int fib(int n) {', show: 'always' },
  { key: 'fib-base', text: '  if (n < 2) return n;', show: 'always' },
  { key: 'fib-rec', text: '  return fib(n - 1) + fib(n - 2);', show: 'always' },
  { key: 'fib-end', text: '}', show: 'always' },
  { key: 'blank-main', text: '', show: 'always' },
  { key: 'main-sig', text: 'int main(int argc, char** argv) {', show: 'always' },
  { key: 'main-leaf', text: '  leafCalc(7, 6);  // leaf demo call', show: 'leaf' },
  { key: 'main-fib', text: '  return fib(n);', show: 'always' },
  { key: 'main-end', text: '}', show: 'always' },
  { key: 'blank-atk', text: '', show: 'attack' },
  { key: 'atk-line', text: 'strcpy(buf, evil);  // overflow overwrites saved ra', show: 'attack' },
  { key: 'blank-ill', text: '', show: 'illegal' },
  { key: 'ill-line', text: 'shadow[0] = (void*)evil;  // crafted normal store', show: 'illegal' },
];

function clampN(value: number): number {
  if (!Number.isFinite(value)) return 4;
  return Math.min(7, Math.max(0, Math.round(value)));
}

function hexNum(value: number): string {
  return `0x${(value >>> 0).toString(16)}`;
}

function formatReg(value: string | number | null | undefined, asHex: boolean): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'number') return asHex ? `${hexNum(value)} (${value})` : String(value);
  return value;
}

function mnemonicOf(instr: Instr | null | undefined): Mnemonic {
  if (!instr) return 'other';
  const kind = String(instr.kind ?? '').toLowerCase();
  const asm = String(instr.asm ?? '').trim().toLowerCase();
  const token = asm.split(/\s+/)[0] ?? '';
  if (kind === 'overflow' || kind.includes('overflow')) return 'overflow';
  if (kind === 'illegal-store' || kind.includes('illegal')) return 'illegal-store';
  if (kind.includes('sspush') || token === 'sspush') return 'sspush';
  if (kind.includes('sspopchk') || token === 'sspopchk') return 'sspopchk';
  if (kind === 'jal' || token === 'jal' || token === 'jalr') return 'jal';
  if (kind === 'ret' || token === 'ret') return 'ret';
  return 'other';
}

function kindClass(instr: Instr): string {
  const m = mnemonicOf(instr);
  return m === 'other' ? '' : `kind-${m}`;
}

function cLineActive(line: CLine, instr: Instr | null): boolean {
  if (!instr) return false;
  const id = instr.id;
  switch (line.key) {
    case 'leaf-sig':
      return id === 'leaf.entry';
    case 'leaf-body':
      return id === 'leaf.mul';
    case 'leaf-end':
      return id === 'leaf.ret';
    case 'fib-sig':
      return id === 'fib.entry';
    case 'fib-base':
      return id === 'fib.check' || id === 'fib.base';
    case 'fib-rec':
      return (
        id === 'fib.sspush1' ||
        id === 'fib.jal1' ||
        id === 'fib.ret1' ||
        id === 'fib.save' ||
        id === 'fib.sspush2' ||
        id === 'fib.jal2' ||
        id === 'fib.ret2' ||
        id === 'fib.add' ||
        id === 'fib.sspopchk'
      );
    case 'fib-end':
      return id === 'fib.ret';
    case 'main-sig':
      return id === 'main.entry';
    case 'main-leaf':
      return id === 'main.jal-leaf';
    case 'main-fib':
      return (
        id === 'main.ret-leaf' ||
        id === 'main.sspush-fib' ||
        id === 'main.jal-fib' ||
        id === 'main.ret-fib'
      );
    case 'main-end':
      return id === 'main.exit';
    case 'atk-line':
      return id === 'sim.overflow' || instr.kind === 'overflow';
    case 'ill-line':
      return id === 'sim.illegal' || instr.kind === 'illegal-store';
    default:
      return instr.cLine.trim() === line.text.trim() && line.text.trim() !== '' && line.text.trim() !== '}';
  }
}

function isCorruptedReturn(frame: Frame): boolean {
  return frame.returnAddress.toLowerCase() === '0xdeadbeef';
}

function frameTitle(frame: Frame): string {
  if (frame.fn === 'fib' && frame.n !== null) return `fib(${frame.n})`;
  return frame.fn;
}

export default function Debugger() {
  const [n, setN] = useState(4);
  const [leafDemo, setLeafDemo] = useState(false);
  const [attack, setAttack] = useState(false);
  const [illegalStore, setIllegalStore] = useState(false);
  const [tailCall, setTailCall] = useState(false);
  const [setjmpDemo, setSetjmpDemo] = useState(false);
  const [predictOn, setPredictOn] = useState(false);
  const [predSsp, setPredSsp] = useState<'decrease' | 'increase' | 'unchanged'>('unchanged');
  const [predFault, setPredFault] = useState<'none' | 'SEGV_CPERR' | 'ILLEGAL_STORE'>('none');
  const [prediction, setPrediction] = useState<{
    from: number;
    to: number;
    predSsp: 'decrease' | 'increase' | 'unchanged';
    predFault: 'none' | 'SEGV_CPERR' | 'ILLEGAL_STORE';
  } | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(700);

  const program = useMemo(() => fibProgram(), []);

  const trace = useMemo(
    () => generateTrace(n, { attack, illegalStore, leafDemo, tailCall, setjmpDemo }),
    [n, attack, illegalStore, leafDemo, tailCall, setjmpDemo],
  );

  const total = trace.length;
  const lastIndex = Math.max(0, total - 1);
  const snapshot: SimSnapshot | null = total > 0 ? trace[Math.min(stepIndex, lastIndex)] : null;
  const currentInstr = snapshot?.instr ?? null;

  const visibleC = C_LINES.filter((line) => {
    if (line.show === 'always') return true;
    if (line.show === 'leaf') return leafDemo;
    if (line.show === 'attack') return attack;
    return illegalStore;
  });

  const currentInListing =
    currentInstr != null && program.some((instr) => instr.id === currentInstr.id);

  const currentAsmRef = useRef<HTMLLIElement | null>(null);
  const dynamicAsmRef = useRef<HTMLParagraphElement | null>(null);

  useEffect(() => {
    setStepIndex(0);
    setPlaying(false);
    setPrediction(null);
  }, [n, attack, illegalStore, leafDemo, tailCall, setjmpDemo]);

  useEffect(() => {
    if (stepIndex > lastIndex) setStepIndex(lastIndex);
  }, [stepIndex, lastIndex]);

  useEffect(() => {
    if (currentInListing) {
      currentAsmRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } else {
      dynamicAsmRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [currentInstr?.id, stepIndex, currentInListing]);

  useEffect(() => {
    if (!playing) return;
    if (snapshot?.fault || stepIndex >= lastIndex) {
      setPlaying(false);
      return;
    }
    const id = window.setTimeout(() => {
      setStepIndex((s) => Math.min(s + 1, lastIndex));
    }, speedMs);
    return () => window.clearTimeout(id);
  }, [playing, stepIndex, lastIndex, speedMs, snapshot?.fault]);

  const atStart = stepIndex <= 0;
  const atEnd = total === 0 || stepIndex >= lastIndex;
  const progressPct = total <= 1 ? (total === 1 ? 100 : 0) : (stepIndex / lastIndex) * 100;

  const shadowStack = snapshot?.shadowStack ?? [];
  const normalStack = snapshot?.normalStack ?? [];

  const currentMnemonic = mnemonicOf(currentInstr);
  const calasBridgeText: string =
    snapshot?.fault ||
    currentMnemonic === 'sspopchk' ||
    currentMnemonic === 'overflow' ||
    currentMnemonic === 'illegal-store'
      ? 'CALAS bridge — sspopchk / fault: DDCA Ch8 used the PTE/TLB permission trick (Page Table Entry / Translation Lookaside Buffer) to block the wrong access. Here shadow-stack page permissions do the same job: blocking normal sd while perf reads allowed — a normal sd/sw store faults, sspush/sspopchk succeed, and plain loads may still read the stack so perf can memcpy it.'
      : currentMnemonic === 'jal' || currentMnemonic === 'sspush'
        ? 'CALAS bridge — jal / sspush: You already know jal+ra+sp from DDCA Ch6 & NEORV32 — sspush ra mirrors ra into ssp-pointed stack without touching sp (RV64: +8B entries).'
        : currentMnemonic === 'ret'
          ? 'CALAS bridge — ret / cache: DDCA Ch8 capacity/conflict misses are the cost to watch — perf shadow mode trades extra L1D write per call vs keeping s0/fp, where L1D is the Level-1 Data cache. The extra shadow write to a second region competes for L1D lines; keeping s0/fp (frame pointer) costs work on every call instead.'
          : 'CALAS bridge: You already know PC, ra, sp and jal/ret from DDCA Ch6 & NEORV32 — this lab adds a second, ssp-pointed shadow stack alongside them. Step to a jal, sspush, sspopchk or ret to see the matching CALAS idea right here, in flow.';

  const sspLabel = (key: 'decrease' | 'increase' | 'unchanged'): string =>
    key === 'decrease' ? 'decrease by 8' : key === 'increase' ? 'increase by 8' : 'unchanged';

  let predictionLine: string | null = null;
  if (predictOn && prediction && prediction.to === stepIndex && stepIndex > prediction.from) {
    const fromSnap = trace[prediction.from];
    const toSnap = trace[stepIndex];
    if (fromSnap && toSnap) {
      const delta = toSnap.ssp - fromSnap.ssp;
      const actualKey: 'decrease' | 'increase' | 'unchanged' | 'other' =
        delta === -8 ? 'decrease' : delta === 8 ? 'increase' : delta === 0 ? 'unchanged' : 'other';
      const actualSspLabel =
        actualKey === 'other' ? `change ${delta > 0 ? '+' : ''}${delta}` : sspLabel(actualKey);
      const predFaultLabel = prediction.predFault === 'none' ? 'no fault' : prediction.predFault;
      const actualFaultLabel = toSnap.fault ?? 'no fault';
      const sspOk = prediction.predSsp === actualKey;
      const faultOk =
        (prediction.predFault === 'none' && toSnap.fault === null) ||
        prediction.predFault === toSnap.fault;
      const correct = sspOk && faultOk;
      let why = '';
      if (!correct) {
        const parts: string[] = [];
        if (!sspOk) {
          const kind = toSnap.instr?.kind ?? '';
          parts.push(
            kind === 'sspush'
              ? 'sspush copies ra and moves ssp down by 8.'
              : kind === 'sspopchk'
                ? 'sspopchk pops one shadow entry, so ssp moves up by 8.'
                : kind === 'longjmp'
                  ? 'longjmp restores the saved ssp in one jump, not by 8.'
                  : kind === 'setjmp'
                    ? 'setjmp saves ssp; it does not move it.'
                    : kind === 'tail-call'
                      ? 'a tail call reuses the frame, so ssp does not move.'
                      : kind === 'jal'
                        ? 'jal moves sp, not ssp — ssp moves only at the sspush before it.'
                        : 'only sspush/sspopchk move ssp by 8 in a single step.',
          );
        }
        if (!faultOk) {
          parts.push(
            toSnap.fault === 'SEGV_CPERR'
              ? 'sspopchk found shadow != saved ra, so SEGV_CPERR traps before ret.'
              : toSnap.fault === 'ILLEGAL_STORE'
                ? 'a normal store to the shadow page traps ILLEGAL_STORE.'
                : 'this step completed normally — faults happen only at a mismatched sspopchk or an illegal shadow store.',
          );
        }
        why = ` Why: ${parts.join(' ')}`;
      }
      predictionLine = `Prediction vs actual — ssp: predicted ${sspLabel(prediction.predSsp)}, actual ${actualSspLabel} (Δ ${delta > 0 ? '+' : ''}${delta}); fault: predicted ${predFaultLabel}, actual ${actualFaultLabel}.${correct ? ' Correct.' : why}`;
    }
  }

  function stepForward() {
    setPlaying(false);
    if (predictOn) {
      setPrediction({
        from: stepIndex,
        to: Math.min(stepIndex + 1, lastIndex),
        predSsp,
        predFault,
      });
    } else {
      setPrediction(null);
    }
    setStepIndex((s) => Math.min(s + 1, lastIndex));
  }

  function stepBack() {
    setPlaying(false);
    setPrediction(null);
    setStepIndex((s) => Math.max(s - 1, 0));
  }

  function reset() {
    setPlaying(false);
    setPrediction(null);
    setStepIndex(0);
  }

  function togglePlay() {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (atEnd || snapshot?.fault) {
      setStepIndex(0);
    }
    setPrediction(null);
    setPlaying(true);
  }

  return (
    <section className="dbg-root" aria-labelledby="dbg-title">
      <header className="dbg-header">
        <div>
          <h2 className="dbg-title" id="dbg-title">
            Dual-stack execution debugger
          </h2>
          <p className="dbg-lead">
            Watch <code>main</code> call recursive <code>fib</code> one instruction at a time.
            The ordinary call stack holds frames a program can overwrite; the hardware shadow
            stack keeps a second copy of each return address that ordinary stores cannot touch.
            zicfiss is the RISC-V control-flow integrity extension that provides that shadow stack.
          </p>
        </div>
        <dl className="dbg-glossary" aria-label="Acronyms used in this debugger">
          <div>
            <dt>PC</dt>
            <dd>program counter</dd>
            <dt>RA</dt>
            <dd>return address</dd>
            <dt>SP</dt>
            <dd>stack pointer</dd>
          </div>
          <div>
            <dt>FP</dt>
            <dd>frame pointer (register s0)</dd>
            <dt>SSP</dt>
            <dd>shadow-stack pointer</dd>
            <dt>a0</dt>
            <dd>argument / return-value register</dd>
          </div>
          <div>
            <dt>ROP</dt>
            <dd>return-oriented programming</dd>
            <dt>CFI</dt>
            <dd>control-flow integrity</dd>
            <dt>SIGSEGV</dt>
            <dd>segmentation-fault signal</dd>
          </div>
        </dl>
      </header>

      <div className="dbg-controls">
        <div className="dbg-card">
          <h3 id="dbg-n-label">Fibonacci input n</h3>
          <div className="dbg-n-row">
            <label className="dbg-sr-only" htmlFor="dbg-n-slider">
              Fibonacci n, slider from 0 to 7
            </label>
            <input
              id="dbg-n-slider"
              type="range"
              min={0}
              max={7}
              step={1}
              value={n}
              aria-labelledby="dbg-n-label"
              onChange={(e) => setN(clampN(Number(e.target.value)))}
            />
            <label className="dbg-sr-only" htmlFor="dbg-n-number">
              Fibonacci n, number from 0 to 7
            </label>
            <input
              id="dbg-n-number"
              type="number"
              min={0}
              max={7}
              step={1}
              value={n}
              aria-labelledby="dbg-n-label"
              onChange={(e) => setN(clampN(Number(e.target.value)))}
            />
          </div>
          <p className="dbg-hint">
            Default n = 4, so fib(4) = 3. Base case is n &lt; 2. The slider stays at 7 so the
            call tree remains readable.
          </p>
        </div>

        <div className="dbg-card">
          <h3>Scenario toggles</h3>
          <div className="dbg-toggles">
            <label className="dbg-toggle">
              <input
                type="checkbox"
                checked={leafDemo}
                onChange={(e) => setLeafDemo(e.target.checked)}
              />
              <span>
                <strong>Leaf-function demo</strong>
                <span>
                  main first calls leafCalc(7, 6). A leaf makes no nested calls and never
                  spills RA, so it returns with a plain ret and no sspush/sspopchk.
                </span>
              </span>
            </label>
            <label className="dbg-toggle is-attack">
              <input
                type="checkbox"
                checked={attack}
                onChange={(e) => setAttack(e.target.checked)}
              />
              <span>
                <strong>ROP / buffer-overflow: corrupt return address</strong>
                <span>
                  Just before the first sspopchk, the top normal frame’s saved RA is smashed
                  to 0xdeadbeef. The shadow stack still holds the original address.
                </span>
              </span>
            </label>
            <label className="dbg-toggle is-illegal">
              <input
                type="checkbox"
                checked={illegalStore}
                onChange={(e) => setIllegalStore(e.target.checked)}
              />
              <span>
                <strong>Illegal store to the shadow stack</strong>
                <span>
                  After the first sspush, a normal sw tries to write the shadow page.
                  Hardware rejects that store.
                </span>
              </span>
            </label>
            <label className="dbg-toggle">
              <input
                type="checkbox"
                checked={tailCall}
                onChange={(e) => setTailCall(e.target.checked)}
              />
              <span>
                <strong>Tail-call demo</strong>
                <span>
                  fib tail-calls with frame reuse: the logical caller frame is elided and only
                  one shadow entry serves the final return.
                </span>
              </span>
            </label>
            <label className="dbg-toggle">
              <input
                type="checkbox"
                checked={setjmpDemo}
                onChange={(e) => setSetjmpDemo(e.target.checked)}
              />
              <span>
                <strong>setjmp / longjmp demo</strong>
                <span>
                  Deep fib call, then longjmp unwinds both stacks to the setjmp catch point;
                  ssp is restored to its saved value.
                </span>
              </span>
            </label>
          </div>
        </div>

        <div className="dbg-card dbg-transport">
          <h3>Execution</h3>
          <div className="dbg-btn-row" role="group" aria-label="Debugger transport controls">
            <button
              type="button"
              className="dbg-btn"
              onClick={stepBack}
              disabled={atStart || total === 0}
              aria-label="Step back one instruction"
            >
              Step Back
            </button>
            <button
              type="button"
              className="dbg-btn dbg-btn-primary"
              onClick={stepForward}
              disabled={atEnd || total === 0}
              aria-label="Step forward one instruction"
            >
              Step
            </button>
            <button
              type="button"
              className="dbg-btn"
              onClick={togglePlay}
              disabled={total === 0}
              aria-pressed={playing}
              aria-label={playing ? 'Pause automatic stepping' : 'Play automatic stepping'}
            >
              {playing ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              className="dbg-btn"
              onClick={reset}
              disabled={total === 0}
              aria-label="Reset to the first step"
            >
              Reset
            </button>
          </div>
          <div className="dbg-progress">
            <div className="dbg-progress-label">
              <span>
                Step {total === 0 ? 0 : stepIndex + 1} / {total}
              </span>
              <span>{playing ? 'Playing' : snapshot?.fault ? 'Faulted' : 'Paused'}</span>
            </div>
            <div
              className="dbg-progress-bar"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={Math.max(total, 1)}
              aria-valuenow={total === 0 ? 0 : stepIndex + 1}
              aria-label="Trace progress"
            >
              <span style={{ width: `${progressPct}%` }} />
            </div>
          </div>
          <label className="dbg-speed" htmlFor="dbg-speed">
            Speed
            <input
              id="dbg-speed"
              type="range"
              min={200}
              max={1600}
              step={50}
              value={1800 - speedMs}
              onChange={(e) => setSpeedMs(1800 - Number(e.target.value))}
              aria-valuetext={`${speedMs} milliseconds per step`}
            />
            <span>{speedMs} ms</span>
          </label>
          <div className="dbg-predict">
            <label className="dbg-toggle">
              <input
                type="checkbox"
                checked={predictOn}
                onChange={(e) => {
                  setPredictOn(e.target.checked);
                  setPrediction(null);
                }}
              />
              <span>
                <strong>Predict before stepping</strong>
                <span>Choose a prediction, then press Step to reveal the actual ssp change and fault.</span>
              </span>
            </label>
            {predictOn ? (
              <div className="dbg-predict-row">
                <fieldset>
                  <legend>Predicted ssp change</legend>
                  <label>
                    <input
                      type="radio"
                      name="dbg-pred-ssp"
                      value="decrease"
                      checked={predSsp === 'decrease'}
                      onChange={() => setPredSsp('decrease')}
                    />
                    decrease by 8
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="dbg-pred-ssp"
                      value="increase"
                      checked={predSsp === 'increase'}
                      onChange={() => setPredSsp('increase')}
                    />
                    increase by 8
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="dbg-pred-ssp"
                      value="unchanged"
                      checked={predSsp === 'unchanged'}
                      onChange={() => setPredSsp('unchanged')}
                    />
                    unchanged
                  </label>
                </fieldset>
                <fieldset>
                  <legend>Predicted fault</legend>
                  <label>
                    <input
                      type="radio"
                      name="dbg-pred-fault"
                      value="none"
                      checked={predFault === 'none'}
                      onChange={() => setPredFault('none')}
                    />
                    no fault
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="dbg-pred-fault"
                      value="SEGV_CPERR"
                      checked={predFault === 'SEGV_CPERR'}
                      onChange={() => setPredFault('SEGV_CPERR')}
                    />
                    SEGV_CPERR
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="dbg-pred-fault"
                      value="ILLEGAL_STORE"
                      checked={predFault === 'ILLEGAL_STORE'}
                      onChange={() => setPredFault('ILLEGAL_STORE')}
                    />
                    ILLEGAL_STORE
                  </label>
                </fieldset>
              </div>
            ) : null}
            {predictionLine ? (
              <p className="dbg-predict-result" role="status">
                {predictionLine}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      {snapshot?.fault === 'SEGV_CPERR' && (
        <div className="dbg-fault" role="alert">
          <strong>Fault SEGV_CPERR — shadow-stack check failed (SIGSEGV)</strong>
          <p>
            <code>sspopchk</code> (shadow-stack pop-and-check) compared the return address
            saved on the normal stack with the value popped from the hardware shadow stack.
            They did not match, so the CPU raised a control-protection error (CPERR). The
            operating system delivers SIGSEGV, a segmentation-fault signal, and the hijacked
            return never runs.
          </p>
        </div>
      )}

      {snapshot?.fault === 'ILLEGAL_STORE' && (
        <div className="dbg-fault is-illegal" role="alert">
          <strong>Fault ILLEGAL_STORE — shadow-stack page permission</strong>
          <p>
            Shadow-stack pages are writable only by shadow-stack instructions such as{' '}
            <code>sspush</code> and <code>sspopchk</code>. A normal store is rejected.
            Ordinary loads may still read that memory so a profiler can copy the shadow
            stack cheaply; the protection is on writes.
          </p>
        </div>
      )}

      <div
        className={`dbg-callout${snapshot?.leaf ? ' is-leaf' : ''}`}
        role="status"
        aria-live="polite"
      >
        <p>
          {snapshot?.message ||
            (total === 0
              ? 'The simulator trace is empty. Reset after choosing n and the scenario toggles.'
              : 'No message for this step.')}
        </p>
        {currentInstr?.note ? <p className="dbg-note">{currentInstr.note}</p> : null}
        <div className="dbg-badges">
          {snapshot?.leaf ? (
            <span className="dbg-badge">Inside leafCalc — no shadow ops</span>
          ) : null}
          {currentInstr ? (
            <span className="dbg-badge">
              {mnemonicOf(currentInstr) === 'other'
                ? currentInstr.kind || 'instr'
                : mnemonicOf(currentInstr)}
            </span>
          ) : (
            <span className="dbg-badge">main entry</span>
          )}
          {attack ? <span className="dbg-badge">Attack scenario on</span> : null}
        </div>
      </div>

      <div
        className="dbg-callout dbg-calas-bridge"
        role="note"
        aria-label="CALAS bridge refresher for the current step"
        style={{
          borderColor: '#9a5b12',
          background: '#fbf3e4',
          color: '#6b3d0a',
        }}
      >
        <p>
          <strong>Already know (CALAS):</strong> {calasBridgeText}
        </p>
      </div>

      <div className="dbg-layout">
        <div className="dbg-col dbg-col-left">
          <section className="dbg-panel" aria-labelledby="dbg-c-heading">
            <div className="dbg-panel-head">
              <h3 id="dbg-c-heading">C source — main, fib, leafCalc</h3>
              <p>Highlighted line matches the current instruction</p>
            </div>
            <ol className="dbg-code">
              {visibleC.map((line, i) => {
                const current = cLineActive(line, currentInstr);
                return (
                  <li
                    key={line.key}
                    className={`dbg-code-line${current ? ' is-current' : ''}`}
                    aria-current={current ? 'step' : undefined}
                  >
                    <span className="dbg-ln">{i + 1}</span>
                    <span>{line.text || ' '}</span>
                  </li>
                );
              })}
            </ol>
          </section>

          <section className="dbg-panel" aria-labelledby="dbg-asm-heading">
            <div className="dbg-panel-head">
              <h3 id="dbg-asm-heading">RISC-V assembly</h3>
              <p>Current instruction stays in view</p>
            </div>
            <ol className="dbg-asm">
              {program.map((instr, i) => {
                const current = currentInstr != null && currentInstr.id === instr.id;
                return (
                  <li
                    key={instr.id}
                    ref={current ? currentAsmRef : undefined}
                    className={`dbg-asm-line ${kindClass(instr)}${current ? ' is-current' : ''}`}
                    aria-current={current ? 'step' : undefined}
                  >
                    <span className="dbg-ln">{i + 1}</span>
                    <span className="dbg-addr">{instr.addr}</span>
                    <span>
                      <span className="dbg-mnem">{instr.asm}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
            {currentInstr && !currentInListing ? (
              <p
                ref={dynamicAsmRef}
                className={`dbg-dynamic ${kindClass(currentInstr)}`}
              >
                This step: {currentInstr.addr} {currentInstr.asm}
              </p>
            ) : null}
            <div className="dbg-legend" aria-label="Instruction color key">
              <span className="jal">
                <i>jal</i> call
              </span>
              <span className="sspush">
                <i>sspush</i> push RA to shadow stack
              </span>
              <span className="sspopchk">
                <i>sspopchk</i> pop and check RA
              </span>
              <span className="ret">
                <i>ret</i> return
              </span>
            </div>
          </section>

          <section className="dbg-panel" aria-labelledby="dbg-regs-heading">
            <div className="dbg-panel-head">
              <h3 id="dbg-regs-heading">Registers</h3>
              <p>State after this step (snapshot 0 is main entry)</p>
            </div>
            <dl className="dbg-regs">
              <div className="dbg-reg">
                <dt>
                  PC <span className="dbg-reg-name">program counter</span>
                </dt>
                <dd>{formatReg(snapshot?.pc, true)}</dd>
              </div>
              <div className="dbg-reg">
                <dt>
                  RA <span className="dbg-reg-name">return address</span>
                </dt>
                <dd>{formatReg(snapshot?.ra, true)}</dd>
              </div>
              <div className="dbg-reg">
                <dt>
                  SP <span className="dbg-reg-name">stack pointer</span>
                </dt>
                <dd>{formatReg(snapshot?.sp, true)}</dd>
              </div>
              <div className="dbg-reg">
                <dt>
                  FP / s0 <span className="dbg-reg-name">frame pointer</span>
                </dt>
                <dd>{formatReg(snapshot?.fp, true)}</dd>
              </div>
              <div className="dbg-reg">
                <dt>
                  SSP <span className="dbg-reg-name">shadow-stack pointer</span>
                </dt>
                <dd>{formatReg(snapshot?.ssp, true)}</dd>
              </div>
              <div className="dbg-reg">
                <dt>
                  a0 <span className="dbg-reg-name">arg / result</span>
                </dt>
                <dd>{formatReg(snapshot?.a0, false)}</dd>
              </div>
            </dl>
          </section>
        </div>

        <div className="dbg-col">
          <section className="dbg-panel" aria-labelledby="dbg-normal-heading">
            <div className="dbg-panel-head">
              <h3 id="dbg-normal-heading">Normal call stack</h3>
              <p>Root at the bottom of the model; top frame is executing now</p>
            </div>
            {snapshot?.callStack && snapshot.callStack.length > 0 ? (
              <p className="dbg-callstack">
                Call chain: {snapshot.callStack.join(' → ')}
              </p>
            ) : null}
            <div className="dbg-stack-body">
              {normalStack.length === 0 ? (
                <p className="dbg-empty">No frames on the normal stack at this step.</p>
              ) : (
                [...normalStack].reverse().map((frame, idx) => {
                  const top = idx === 0;
                  const corrupted = isCorruptedReturn(frame);
                  return (
                    <article
                      key={`${frame.fn}-${frame.n}-${idx}`}
                      className={`dbg-frame${top ? ' is-top' : ''}`}
                    >
                      <div className="dbg-frame-title">
                        <span>{frameTitle(frame)}</span>
                        {top ? <span>top</span> : null}
                      </div>
                      <dl className="dbg-frame-meta">
                        <div>
                          <dt>Locals</dt>
                          <dd>{frame.locals.length > 0 ? frame.locals.join(', ') : '—'}</dd>
                        </div>
                        <div>
                          <dt>Saved FP</dt>
                          <dd>{frame.savedFp}</dd>
                        </div>
                        <div>
                          <dt>Return address</dt>
                          <dd className={corrupted ? 'dbg-corrupt' : undefined}>
                            {frame.returnAddress}
                            {corrupted ? '  corrupted' : ''}
                          </dd>
                        </div>
                      </dl>
                    </article>
                  );
                })
              )}
            </div>
          </section>
        </div>

        <div className="dbg-col">
          <section className="dbg-panel dbg-shadow-panel" aria-labelledby="dbg-shadow-heading">
            <div className="dbg-panel-head">
              <h3 id="dbg-shadow-heading">Hardware shadow stack</h3>
              <p className="dbg-shadow-lock">Protected · return addresses only</p>
            </div>
            <p className="dbg-callstack">
              SSP (shadow-stack pointer) = {formatReg(snapshot?.ssp, true)}. The arrow marks
              the newest return address, which SSP names after each push.
            </p>
            <div className="dbg-stack-body">
              {shadowStack.length === 0 ? (
                <p className="dbg-empty">
                  Shadow stack is empty. A non-leaf call pushes RA with <code>sspush</code>.
                  leafCalc never pushes, because RA stays in the register.
                </p>
              ) : (
                [...shadowStack].reverse().map((addr, idx) => {
                  const top = idx === 0;
                  return (
                    <div
                      key={`${addr}-${idx}`}
                      className={`dbg-shadow-entry${top ? ' is-ssp' : ''}`}
                    >
                      <span>[{shadowStack.length - 1 - idx}]</span>
                      <span>{addr}</span>
                      {top ? <span className="dbg-ssp-arrow">← SSP</span> : <span />}
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </div>
    </section>
  );
}
