/**
 * Shadow-stack simulator engine (Worker 1 contract — implement verbatim).
 *
 * Model (see ARCHITECTURE.md):
 * - Program: `main` calls recursive `fib(n)` (base case n < 2). When
 *   `leafDemo` is set, `main` first calls the leaf helper `leafCalc`,
 *   which does add/mul and returns with a plain `ret` — no shadow ops.
 * - Every call made by a non-leaf caller (main, or a fib frame with
 *   n >= 2) to `fib` is a "non-leaf call": the caller executes `sspush`
 *   (return address copied to the shadow stack) immediately before `jal`
 *   (which pushes a normal-stack frame), and the callee executes
 *   `sspopchk` (pop shadow entry, compare with the normal saved ra)
 *   immediately before `ret`. Pushes therefore == non-leaf calls, and
 *   pushes == popchks in any fault-free trace.
 * - Stacks are root-first: index 0 is `main`, the last element is the
 *   currently executing (top) frame. `callStack` uses the same order.
 * - Each snapshot is the state AFTER executing `instr` (`pc` = instr.addr;
 *   the initial snapshot has instr = null). `sp`/`ssp` are byte offsets
 *   moving down by 16 per normal frame / 8 per shadow slot and back up
 *   on return. `fp` is the current frame-pointer offset; each frame's
 *   `savedFp` hex string chains back to its caller ('0x0' for main).
 * - `attack`: just before the first `sspopchk` executes (deepest return),
 *   the top normal frame's saved ra is overwritten with 0xdeadbeef; the
 *   following `sspopchk` snapshot faults with SEGV_CPERR and ends the trace.
 * - `illegalStore`: right after the first `sspush`, a normal `sw` to the
 *   shadow page is attempted and faults with ILLEGAL_STORE, ending the
 *   trace. Only sspush/sspopchk may write the shadow stack; normal reads
 *   (the perf "shadow copy") remain allowed.
 * - `leaf` is true only while executing inside the leaf helper
 *   `leafCalc` (a statically leaf function). `fib` is a non-leaf function
 *   even on its base-case path, so its snapshots keep leaf = false.
 */

export type PerfMode = 'fpo' | 'frame-pointer' | 'shadow-copy';

export interface Instr {
  id: string;
  addr: string;
  asm: string;
  cLine: string;
  kind: string;
  note: string;
}

export interface Frame {
  fn: string;
  n: number | null;
  locals: string[];
  savedFp: string;
  returnAddress: string;
}

export interface SimSnapshot {
  step: number;
  instr: Instr | null;
  pc: string;
  ra: string;
  sp: number;
  fp: number;
  ssp: number;
  a0: number | null;
  normalStack: Frame[];
  shadowStack: string[];
  callStack: string[];
  message: string;
  fault: null | 'SEGV_CPERR' | 'ILLEGAL_STORE';
  leaf: boolean;
}

export interface TraceOptions {
  attack?: boolean;
  illegalStore?: boolean;
  leafDemo?: boolean;
  tailCall?: boolean;
  setjmpDemo?: boolean;
}

export interface Sample {
  stack: string[];
  mode: PerfMode;
  step: number;
}

export interface FlameNode {
  name: string;
  value: number;
  children: FlameNode[];
}

export const PERF_MODES: {
  mode: PerfMode;
  label: string;
  accuracy: string;
  overhead: string;
  extraWritesPerCall: number;
  description: string;
}[] = [
  {
    mode: 'fpo',
    label: 'FPO (omit frame pointer)',
    accuracy: 'Low — middle frames lost, profiler guesses',
    overhead: 'None — fastest codegen, no extra writes',
    extraWritesPerCall: 0,
    description:
      'No frame pointer is kept, so a sampling profiler must unwind heuristically (return-address scan / guessing). Middle frames collapse to ???.',
  },
  {
    mode: 'frame-pointer',
    label: 'Frame pointer',
    accuracy: 'Exact — breadcrumb walk',
    overhead: 'High — push/pop saved fp per call; walk is O(depth) per sample',
    extraWritesPerCall: 1,
    description:
      'Each frame saves the previous fp, forming a breadcrumb chain fp -> savedFp -> ... that the profiler walks exactly. Costs one extra store per call plus walk time.',
  },
  {
    mode: 'shadow-copy',
    label: 'Shadow stack copy',
    accuracy: 'Exact — hardware-maintained copy',
    overhead: 'Low — one sspush/sspopchk pair per non-leaf call',
    extraWritesPerCall: 1,
    description:
      'zicfiss hardware pushes the return address onto a protected shadow stack at each call; the profiler can simply read (never write) that copy for an exact stack.',
  },
];

/* ------------------------------------------------------------------ */
/* Static program listing                                              */
/* ------------------------------------------------------------------ */

const A = {
  entry: '0x4000',
  mainJalLeaf: '0x4008',
  mainRetLeaf: '0x400c',
  mainSspushFib: '0x4010',
  mainJalFib: '0x4014',
  mainRetFib: '0x4018',
  mainExit: '0x4020',
  fibEntry: '0x4030',
  fibCheck: '0x4034',
  fibBase: '0x4038',
  fibSspush1: '0x4040',
  fibJal1: '0x4044',
  fibRet1: '0x4048',
  fibSave: '0x404c',
  fibSspush2: '0x4050',
  fibJal2: '0x4054',
  fibRet2: '0x4058',
  fibAdd: '0x405c',
  fibSspopchk: '0x4060',
  fibRet: '0x4064',
  tailCall: '0x4068',
  setjmp: '0x4024',
  longjmp: '0x4094',
  leafEntry: '0x4080',
  leafAdd: '0x4084',
  leafMul: '0x4088',
  leafRet: '0x408c',
  corrupt: '0x4090',
  illegal: '0x40f0',
} as const;

function mk(id: string, addr: string, asm: string, cLine: string, kind: string, note: string): Instr {
  return { id, addr, asm, cLine, kind, note };
}

/** Static listing of main + fib + leafCalc. Dynamic traces reuse these ids/addrs. */
export function fibProgram(): Instr[] {
  return [
    mk('main.entry', A.entry, 'addi sp, sp, -16        # main prologue', 'int main(int argc, char** argv) {', 'prologue', 'main pushes its normal frame; fp points at it.'),
    mk('main.jal-leaf', A.mainJalLeaf, 'jal leafCalc', 'leafCalc(7, 6);  // leaf demo call', 'jal', 'Leaf call: plain jal, no shadow push (see leafCalc).'),
    mk('main.ret-leaf', A.mainRetLeaf, 'nop                    # back in main', 'return fib(n);', 'nop', 'Return site after the leaf helper returns.'),
    mk('main.sspush-fib', A.mainSspushFib, 'sspush ra', 'return fib(n);', 'sspush', 'Non-leaf call: copy ra to the shadow stack before jumping.'),
    mk('main.jal-fib', A.mainJalFib, 'jal fib', 'return fib(n);', 'jal', 'Call fib; jal writes ra and the callee frame is pushed on the normal stack.'),
    mk('main.ret-fib', A.mainRetFib, 'nop                    # back in main', 'return fib(n);', 'nop', 'Return site after fib(n) returns to main.'),
    mk('main.exit', A.mainExit, 'ret                    # exit', '}', 'ret', 'main returns; program ends with both stacks empty.'),
    mk('fib.entry', A.fibEntry, 'addi sp, sp, -16       # fib prologue', 'int fib(int n) {', 'prologue', 'fib frame: saved s-regs/ra slot; fp chained to caller.'),
    mk('fib.check', A.fibCheck, 'blt a0, x2, .Lbase   # n < 2 ?', 'if (n < 2) return n;', 'branch', 'Base case when n < 2, otherwise fall through to recurse.'),
    mk('fib.base', A.fibBase, 'mv a0, a0              # base: a0 already = n', 'if (n < 2) return n;', 'base', 'fib(0)=0, fib(1)=1: result is n itself.'),
    mk('fib.sspush1', A.fibSspush1, 'sspush ra', 'return fib(n - 1) + fib(n - 2);', 'sspush', 'First recursive call: push return address on shadow stack.'),
    mk('fib.jal1', A.fibJal1, 'jal fib                # fib(n-1)', 'return fib(n - 1) + fib(n - 2);', 'jal', 'Call fib(n-1); normal frame pushed, sp/fp move down.'),
    mk('fib.ret1', A.fibRet1, 'nop                    # back in fib(n)', 'return fib(n - 1) + fib(n - 2);', 'nop', 'Return site after fib(n-1) returns (already checked).'),
    mk('fib.save', A.fibSave, 'mv s1, a0              # save left result', 'return fib(n - 1) + fib(n - 2);', 'move', 'Stash fib(n-1) in a callee-saved register across the second call.'),
    mk('fib.sspush2', A.fibSspush2, 'sspush ra', 'return fib(n - 1) + fib(n - 2);', 'sspush', 'Second recursive call: push return address on shadow stack.'),
    mk('fib.jal2', A.fibJal2, 'jal fib                # fib(n-2)', 'return fib(n - 1) + fib(n - 2);', 'jal', 'Call fib(n-2); normal frame pushed, sp/fp move down.'),
    mk('fib.ret2', A.fibRet2, 'nop                    # back in fib(n)', 'return fib(n - 1) + fib(n - 2);', 'nop', 'Return site after fib(n-2) returns (already checked).'),
    mk('fib.add', A.fibAdd, 'add a0, s1, a0', 'return fib(n - 1) + fib(n - 2);', 'add', 'Combine: a0 = fib(n-1) + fib(n-2).'),
    mk('fib.sspopchk', A.fibSspopchk, 'sspopchk ra', 'return fib(n - 1) + fib(n - 2);', 'sspopchk', 'Pop shadow entry and compare with the normal saved ra; mismatch faults.'),
    mk('fib.ret', A.fibRet, 'ret', '}', 'ret', 'Return to caller (normal frame popped).'),
    mk('leaf.entry', A.leafEntry, 'add t0, a0, a1         # t0 = x + y', 'int leafCalc(int x, int y) {', 'add', 'Leaf helper: makes no calls, never spills ra to the stack.'),
    mk('leaf.mul', A.leafMul, 'mul a0, t0, a1         # a0 = (x + y) * y', 'return (x + y) * y;', 'mul', 'Leaf arithmetic: result in a0.'),
    mk('leaf.ret', A.leafRet, 'ret', '}', 'ret', 'Plain leaf ret: ra never left the register, so no shadow check is needed.'),
  ];
}

/* ------------------------------------------------------------------ */
/* Dynamic trace generation                                            */
/* ------------------------------------------------------------------ */

const FRAME_SIZE = 16;
const SLOT = 8;
const SP0 = 0x1000;
const SSP0 = 0x2000;
const EVIL = '0xdeadbeef';

class Halt extends Error {}

function hex(n: number): string {
  return '0x' + n.toString(16);
}

function display(fn: string, n: number | null): string {
  return fn === 'fib' && n !== null ? `fib(${n})` : fn;
}

export function generateTrace(n: number, opts?: TraceOptions): SimSnapshot[] {
  const nn = Number.isFinite(n) ? Math.max(0, Math.min(12, Math.floor(n))) : 0;
  const attack = opts?.attack === true;
  const illegalStore = opts?.illegalStore === true;
  const leafDemo = opts?.leafDemo === true;
  const tailCall = opts?.tailCall === true;
  const setjmpDemo = opts?.setjmpDemo === true;
  let setjmpFired = false;
  let savedSp = SP0;
  let savedSsp = SSP0;
  let savedFp = 0;
  let savedRa = 0;
  let savedNormalDepth = 1;
  let savedShadowDepth = 0;

  const snapshots: SimSnapshot[] = [];
  let sp = SP0;
  let ssp = SSP0;
  let fp = 0;
  let a0: number | null = null;
  let raNum = 0;
  let leafNow = false;
  let attackDone = false;
  let illegalDone = false;
  const normal: Frame[] = [];
  const shadow: string[] = [];

  const cloneFrames = (): Frame[] =>
    normal.map((f) => ({ ...f, locals: [...f.locals] }));

  function emit(instr: Instr | null, message: string, fault: SimSnapshot['fault'] = null): void {
    snapshots.push({
      step: snapshots.length,
      instr: instr ? { ...instr } : null,
      pc: instr ? instr.addr : A.entry,
      ra: hex(raNum),
      sp,
      fp,
      ssp,
      a0,
      normalStack: cloneFrames(),
      shadowStack: [...shadow],
      callStack: normal.map((f) => display(f.fn, f.n)),
      message,
      fault,
      leaf: leafNow,
    });
  }

  function pushFrame(fn: string, fnArg: number | null, retSite: number, locals: string[]): void {
    const saved = fp;
    sp -= FRAME_SIZE;
    fp = sp;
    raNum = retSite;
    normal.push({ fn, n: fnArg, locals: [...locals], savedFp: hex(saved), returnAddress: hex(retSite) });
  }

  function popFrame(): Frame {
    const f = normal.pop() as Frame;
    sp += FRAME_SIZE;
    fp = parseInt(f.savedFp, 16);
    return f;
  }

  interface Site {
    sspush: Instr;
    jal: Instr;
    retSite: number;
    callee: string;
  }

  function sspush(site: Site): void {
    shadow.push(hex(site.retSite));
    ssp -= SLOT;
    emit(site.sspush, `sspush: return address ${hex(site.retSite)} copied to shadow stack (ssp=${hex(ssp)})`);
    if (illegalStore && !illegalDone) {
      illegalDone = true;
      emit(
        mk('sim.illegal', A.illegal, 'sw ra, 0(a1)      # shadow page', 'shadow[0] = (void*)evil;  // crafted normal store', 'illegal-store', 'A normal store tries to write the shadow stack. Hardware traps every normal write to that page.'),
        'ILLEGAL_STORE: normal sw to the shadow-stack page trapped — only sspush/sspopchk may write the shadow stack (normal reads for the perf copy are still allowed)',
        'ILLEGAL_STORE',
      );
      throw new Halt();
    }
  }

  function jalTo(site: Site, fnArg: number | null, locals: string[], msg: string): void {
    pushFrame(site.callee, fnArg, site.retSite, locals);
    emit(site.jal, msg);
  }

  const sspopchkInstr = (): Instr =>
    mk('fib.sspopchk', A.fibSspopchk, 'sspopchk ra', 'return fib(n - 1) + fib(n - 2);', 'sspopchk', 'Pop shadow entry and compare with the normal saved ra; mismatch faults.');

  function returnFromFib(result: number): void {
    const top = normal[normal.length - 1];
    a0 = result;
    if (attack && !attackDone) {
      attackDone = true;
      top.returnAddress = EVIL;
      emit(
        mk('sim.overflow', A.corrupt, 'strcpy(buf, evil)  # overflow past locals', 'strcpy(buf, evil);  // overflow overwrites saved ra', 'overflow', 'Attacker-controlled input smashes the normal-stack saved return address. The shadow copy is untouched.'),
        `ATTACK: buffer overflow overwrote the top normal frame's saved ra with ${EVIL}; the shadow stack still holds ${shadow[shadow.length - 1] ?? '0x0'}`,
      );
      const expected = shadow[shadow.length - 1] ?? '0x0';
      shadow.pop();
      ssp += SLOT;
      emit(
        sspopchkInstr(),
        `SIGSEGV (SEGV_CPERR): sspopchk mismatch — shadow ${expected} != normal ${EVIL}; return blocked before ret`,
        'SEGV_CPERR',
      );
      throw new Halt();
    }
    const expected = shadow[shadow.length - 1] ?? '0x0';
    shadow.pop();
    ssp += SLOT;
    emit(
      sspopchkInstr(),
      `sspopchk ok: shadow ${expected} == normal saved ra ${top.returnAddress} — return verified${tailCall && !setjmpDemo ? ' — tail-call: this ONE shadow entry serves the final return; intermediate fib frames were elided' : ''}`,
    );
    popFrame();
    const backIn = normal.length > 0 ? display(normal[normal.length - 1].fn, normal[normal.length - 1].n) : 'exit';
    emit(
      mk('fib.ret', A.fibRet, 'ret', '}', 'ret', 'Return to caller (normal frame popped).'),
      `ret: returning to ${backIn} with a0=${result}`,
    );
  }

  function executeFib(k: number): number {
    a0 = k;
    const frame = normal[normal.length - 1];
    if (k < 2) {
      emit(
        mk('fib.base', A.fibBase, 'mv a0, a0              # base: a0 already = n', 'if (n < 2) return n;', 'base', 'Base case n < 2: result is n itself.'),
        `base case: fib(${k}) = ${k}`,
      );
      if (setjmpDemo && !setjmpFired) {
        setjmpFired = true;
        normal.length = savedNormalDepth;
        shadow.length = savedShadowDepth;
        sp = savedSp;
        ssp = savedSsp;
        fp = savedFp;
        raNum = savedRa;
        a0 = 1;
        leafNow = false;
        emit(
          mk('sim.longjmp', A.longjmp, 'longjmp buf, 1', 'longjmp(buf, 1);  // unwind to catch point', 'longjmp', 'Longjmp restores the saved context: sp/fp/ra and (in this simplified model) ssp.'),
          `longjmp: jumps back to the setjmp catch point in main — normal stack unwound to depth ${savedNormalDepth}, shadow stack unwound to depth ${savedShadowDepth}, ssp restored to saved ${hex(savedSsp)}; software/longjmp must restore ssp (simplified model — hardware does not automatically rewind the shadow stack)`,
        );
        throw new Halt();
      }
      returnFromFib(k);
      return k;
    }
    emit(
      mk('fib.check', A.fibCheck, 'blt a0, x2, .Lbase   # n < 2 ?', 'if (n < 2) return n;', 'branch', 'n >= 2: fall through to the recursive case.'),
      `recursive case: fib(${k}) calls fib(${k - 1}) and fib(${k - 2})`,
    );

    const site1: Site = {
      sspush: mk('fib.sspush1', A.fibSspush1, 'sspush ra', 'return fib(n - 1) + fib(n - 2);', 'sspush', 'First recursive call: push return address on shadow stack.'),
      jal: mk('fib.jal1', A.fibJal1, 'jal fib                # fib(n-1)', 'return fib(n - 1) + fib(n - 2);', 'jal', 'Call fib(n-1); normal frame pushed, sp/fp move down.'),
      retSite: parseInt(A.fibRet1, 16),
      callee: 'fib',
    };
    sspush(site1);
    jalTo(site1, k - 1, [`n=${k - 1}`], `jal fib(${k - 1}): normal frame pushed (sp=${hex(sp)}, fp=${hex(fp)})`);
    const left = executeFib(k - 1);

    frame.locals.push(`left=${left}`);
    a0 = left;
    emit(
      mk('fib.save', A.fibSave, 'mv s1, a0              # save left result', 'return fib(n - 1) + fib(n - 2);', 'move', 'Stash fib(n-1) in a callee-saved register across the second call.'),
      `s1 = fib(${k - 1}) = ${left}`,
    );

    const site2: Site = {
      sspush: mk('fib.sspush2', A.fibSspush2, 'sspush ra', 'return fib(n - 1) + fib(n - 2);', 'sspush', 'Second recursive call: push return address on shadow stack.'),
      jal: mk('fib.jal2', A.fibJal2, 'jal fib                # fib(n-2)', 'return fib(n - 1) + fib(n - 2);', 'jal', 'Call fib(n-2); normal frame pushed, sp/fp move down.'),
      retSite: parseInt(A.fibRet2, 16),
      callee: 'fib',
    };
    sspush(site2);
    jalTo(site2, k - 2, [`n=${k - 2}`], `jal fib(${k - 2}): normal frame pushed (sp=${hex(sp)}, fp=${hex(fp)})`);
    const right = executeFib(k - 2);

    const total = left + right;
    a0 = total;
    frame.locals.push(`result=${total}`);
    emit(
      mk('fib.add', A.fibAdd, 'add a0, s1, a0', 'return fib(n - 1) + fib(n - 2);', 'add', 'Combine: a0 = fib(n-1) + fib(n-2).'),
      `a0 = ${left} + ${right} = ${total}`,
    );
    returnFromFib(total);
    return total;
  }

  function executeTailFib(k0: number): number {
    a0 = k0;
    const frame = normal[normal.length - 1];
    emit(
      mk('fib.check', A.fibCheck, 'blt a0, x2, .Lbase   # n < 2 ?', 'if (n < 2) return n;', 'branch', 'Tail-recursive form: the recursive step is a tail call, so it can reuse this frame.'),
      `tail-call demo: fib(${k0}) uses a tail-recursive form — each step is a tail call that reuses the frame (ssp=${hex(ssp)})`,
    );
    let cur = k0;
    let a = 0;
    let b = 1;
    while (cur > 0) {
      const nextA = b;
      const nextB = a + b;
      a = nextA;
      b = nextB;
      const from = cur;
      cur -= 1;
      frame.n = cur;
      frame.locals = [`n=${cur}`, `a=${a}`, `b=${b}`];
      a0 = cur;
      emit(
        mk('fib.tail-call', A.tailCall, 'tail fib(n-1)       # tail call, reuse frame', 'return fib(n - 1);  // tail call', 'tail-call', 'Tail call reuses this frame: sp/ssp unchanged, no sspush, ra still names the original caller.'),
        `tail-call: fib(${from}) reuses its frame for fib(${cur}) — logical caller frame elided, no new sspush; only ONE shadow entry serves the final return to main (ssp=${hex(ssp)} unchanged, shadow depth ${shadow.length})`,
      );
    }
    emit(
      mk('fib.base', A.fibBase, 'mv a0, a0              # base: a0 already = n', 'if (n < 2) return n;', 'base', 'Accumulator finished: a holds fib(k0).'),
      `base case: tail-recursive fib(${k0}) finished — a0 (accumulator a) = ${a}`,
    );
    returnFromFib(a);
    return a;
  }

  function runLeafHelper(): void {
    // x=7, y=6 -> add: 13, mul: (x+y)*y = 78. Plain jal/ret, no shadow ops.
    pushFrame('leafCalc', null, parseInt(A.mainRetLeaf, 16), ['x=7', 'y=6']);
    leafNow = true;
    a0 = 7;
    emit(
      mk('main.jal-leaf', A.mainJalLeaf, 'jal leafCalc', 'leafCalc(7, 6);  // leaf demo call', 'jal', 'Leaf call: plain jal, no shadow push (see leafCalc).'),
      'jal leafCalc: leaf call with no shadow push — ra stays in the register',
    );
    emit(
      mk('leaf.entry', A.leafEntry, 'add t0, a0, a1         # t0 = x + y', 'int leafCalc(int x, int y) {', 'add', 'Leaf helper: makes no calls, never spills ra to the stack.'),
      'leafCalc: t0 = x + y = 13 (all in registers)',
    );
    a0 = 78;
    emit(
      mk('leaf.mul', A.leafMul, 'mul a0, t0, a1         # a0 = (x + y) * y', 'return (x + y) * y;', 'mul', 'Leaf arithmetic: result in a0.'),
      'leafCalc: a0 = (x + y) * y = 78',
    );
    popFrame();
    leafNow = false;
    emit(
      mk('leaf.ret', A.leafRet, 'ret', '}', 'ret', 'Plain leaf ret: ra never left the register, so no shadow check is needed.'),
      'leafCalc ret: plain ret with no shadow check — back in main',
    );
  }

  // main prologue (reflected in the initial snapshot) + execution.
  pushFrame('main', null, 0, [`n=${nn}`]);
  emit(null, `main entry: fib(${nn}) about to run (sp=${hex(sp)}, fp=${hex(fp)})`);

  try {
    if (leafDemo) runLeafHelper();

    if (setjmpDemo) {
      savedSp = sp;
      savedSsp = ssp;
      savedFp = fp;
      savedRa = raNum;
      savedNormalDepth = normal.length;
      savedShadowDepth = shadow.length;
      emit(
        mk('main.setjmp', A.setjmp, 'setjmp buf           # save sp/ssp/fp/ra', 'if (setjmp(buf) == 0) {', 'setjmp', 'setjmp saves sp, ssp, fp and ra; longjmp can restore all of them to jump back here.'),
        `setjmp: catch point saved in main — sp=${hex(sp)}, ssp=${hex(ssp)}, fp=${hex(fp)} (normal depth ${normal.length}, shadow depth ${shadow.length})`,
      );
    }

    const mainSite: Site = {
      sspush: mk('main.sspush-fib', A.mainSspushFib, 'sspush ra', 'return fib(n);', 'sspush', 'Non-leaf call: copy ra to the shadow stack before jumping.'),
      jal: mk('main.jal-fib', A.mainJalFib, 'jal fib', 'return fib(n);', 'jal', 'Call fib; jal writes ra and the callee frame is pushed on the normal stack.'),
      retSite: parseInt(A.mainRetFib, 16),
      callee: 'fib',
    };
    sspush(mainSite);
    jalTo(mainSite, nn, [`n=${nn}`], `jal fib(${nn}): normal frame pushed (sp=${hex(sp)}, fp=${hex(fp)})`);
    const result = tailCall && !setjmpDemo ? executeTailFib(nn) : executeFib(nn);

    a0 = result;
    popFrame();
    emit(
      mk('main.exit', A.mainExit, 'ret                    # exit', '}', 'ret', 'main returns; program ends with both stacks empty.'),
      `main ret: fib(${nn}) = ${result}; program exit (both stacks empty)`,
    );
  } catch (e) {
    if (!(e instanceof Halt)) throw e;
    if (setjmpFired) {
      emit(
        mk('main.setjmp-catch', A.setjmp, 'setjmp buf           # returns 1 here', '} else { /* longjmp landed here */ }', 'setjmp', 'Catch point: execution resumes in main as if setjmp returned 1.'),
        `catch point: setjmp returned 1 in main — sp=${hex(sp)}, ssp=${hex(ssp)} (restored to saved ${hex(savedSsp)}), normal depth ${normal.length}, shadow depth ${shadow.length}`,
      );
      popFrame();
      emit(
        mk('main.exit', A.mainExit, 'ret                    # exit', '}', 'ret', 'main returns; program ends with both stacks empty.'),
        `main ret: longjmp path exits — fib(${nn}) abandoned by longjmp; both stacks empty`,
      );
    }
  }
  return snapshots;
}

/* ------------------------------------------------------------------ */
/* Sampling profiler                                                   */
/* ------------------------------------------------------------------ */

export function collectSample(trace: SimSnapshot[], index: number, mode: PerfMode): Sample {
  const i = Math.max(0, Math.min(trace.length - 1, Math.floor(index) || 0));
  const snap = trace[i];
  let stack: string[];
  if (mode === 'fpo') {
    // Degraded unwind: keep root + leaf, collapse everything between to ???.
    stack = snap.callStack.length <= 2
      ? [...snap.callStack]
      : [snap.callStack[0], '???', snap.callStack[snap.callStack.length - 1]];
  } else {
    // 'shadow-copy': read the hardware copy verbatim.
    // 'frame-pointer': walk the saved-fp breadcrumb chain — also exact,
    // just slower (the cost difference lives in PERF_MODES overhead).
    stack = [...snap.callStack];
  }
  return { stack, mode, step: snap.step };
}

export function buildFlame(samples: Sample[]): FlameNode {
  const root: FlameNode = { name: 'root', value: 0, children: [] };
  for (const sample of samples) {
    root.value += 1;
    let node = root;
    for (const name of sample.stack) {
      let child = node.children.find((c) => c.name === name);
      if (!child) {
        child = { name, value: 0, children: [] };
        node.children.push(child);
      }
      child.value += 1;
      node = child;
    }
  }
  const sortDeep = (node: FlameNode): void => {
    node.children.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
    node.children.forEach(sortDeep);
  };
  sortDeep(root);
  return root;
}

export function runSampling(
  n: number,
  mode: PerfMode,
  opts?: { attack?: boolean },
): {
  snapshots: SimSnapshot[];
  samples: Sample[];
  flame: FlameNode;
  stats: { totalSamples: number; accuracyPct: number; extraWrites: number; overheadLabel: string };
} {
  const snapshots = generateTrace(n, { attack: opts?.attack });
  const samples = snapshots.map((_, i) => collectSample(snapshots, i, mode));
  const flame = buildFlame(samples);
  const meta = PERF_MODES.find((p) => p.mode === mode) as (typeof PERF_MODES)[number];
  const exact = samples.reduce(
    (acc, s, i) => acc + (s.stack.length === snapshots[i].callStack.length && s.stack.every((v, j) => v === snapshots[i].callStack[j]) ? 1 : 0),
    0,
  );
  const accuracyPct = samples.length === 0 ? 100 : Math.round((exact / samples.length) * 1000) / 10;
  const callCount = snapshots.filter((s) => s.instr?.kind === 'jal').length;
  const extraWrites = meta.extraWritesPerCall * callCount;
  return {
    snapshots,
    samples,
    flame,
    stats: { totalSamples: samples.length, accuracyPct, extraWrites, overheadLabel: meta.overhead },
  };
}
