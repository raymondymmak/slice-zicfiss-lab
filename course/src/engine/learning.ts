/**
 * Teach-back + shaky-spots engine (Worker C contract).
 *
 * Teach-back is a quiet self-check: the learner explains an idea out
 * loud (or on paper), marks each prompt Solid or Revisit, and later
 * revisits whatever is still marked Revisit plus any missed trace
 * checks. There is no numeric mark attached to it.
 */

export const TEACHBACK_KEY = 'shadow-stack-lab-teachback-v1';
export const QUIZ_KEY = 'shadow-stack-lab-quiz-progress-v1';

export type Confidence = 'Solid' | 'Revisit';

export interface TeachbackPrompt {
  question: string;
  rubric: string[];
}

export const TEACHBACK_PROMPTS: Record<string, TeachbackPrompt[]> = {
  calas: [
    {
      question:
        'Teach back the CALAS to SLICE jump: which RISC-V facts carry over unchanged from DDCA/NEORV32 (jal/ra, sp discipline, pipeline hazards), and which parts are genuinely new with zicfiss (the ssp CSR, protected shadow pages, the sspush/sspopchk contract)? Where does treating sspush like an ordinary sw go wrong?',
      rubric: [
        'Carry-over is named precisely: jal writes ra, sp tracks the ordinary stack, and returns jump to whatever ra holds — that danger is the starting point, not the new material.',
        'New material is separated from it: ssp (CSR 0x011) is distinct from sp, shadow entries are 8 bytes on RV64 and the shadow stack grows toward lower addresses, and sspush lowers ssp only if its store succeeds.',
        'The page rule is stated both ways: ordinary stores to a shadow-stack page fault, sspush/sspopchk writes succeed, and ordinary loads are allowed so a tool can inspect the locked copy.',
        'The trap is named: modelling sspush as a normal store misses the fault, the privilege check, and why an attacker who can rewrite the ordinary saved ra still cannot rewrite the shadow copy.',
      ],
    },
    {
      question:
        'Explain leaf versus non-leaf as a compiler decision rather than a runtime guess: why can leafCalc skip sspush, why does fib still push in this lab even on the n < 2 base-case path, and what breaks if you push for every call including leaves, or skip the push for a function that spills ra?',
      rubric: [
        'Leaf means makes-no-calls: leafCalc keeps its return address in ra for its whole body, never spills it, and returns with a plain ret — no shadow entry is needed.',
        'fib is treated as non-leaf here even when n < 2, so each call to fib in the tree still gets one sspush and one matching sspopchk; for fib(3) that is 5 pushes, not one per distinct function name.',
        'Pushing unconditionally would create shadow entries with nothing meaningful to check on a path that never spilled ra, and skipping on a spilling call would leave the return unchecked or misaligned with ssp.',
        'The decision point is placed correctly: the compiler/codegen decides from the call graph whether ra can stay in a register, before any sampling or kernel question arises.',
      ],
    },
  ],
  debugger: [
    {
      question:
        'Walk the Debugger arithmetic out loud: starting from ssp at 0x2000 with 8-byte shadow slots growing down, track ssp through main to fib(3), fib(3) to fib(2), and fib(2) to fib(1), then through one successful sspopchk. What invariant must hold at every sspopchk, and when does ssp move?',
      rubric: [
        'The three pushes are counted before any pop: 0x2000 to 0x1FF8 to 0x1FF0 to 0x1FE8, so after those three sspush instructions ssp sits at 0x1FE8 with three entries live.',
        'sspopchk is described as compare-then-move: it loads mem[ssp], compares it bitwise with the named link register (usually the restored ra, x1 or x5), and raises ssp by 8 only after a successful match.',
        'The invariant is stated exactly: at return time the shadow top must equal the restored ra for that same frame; older shadow rows belong to older callers and are not compared now.',
        'Failure behaviour is not softened: a mismatch raises a software-check exception and blocks the return — ssp does not advance and the corrupt ra is not used anyway.',
      ],
    },
    {
      question:
        'Contrast the two Debugger attacks and say what each one proves: a buffer overflow that overwrites the ordinary saved ra, versus a normal sw store aimed at the shadow page itself. Why does the asymmetry — writes fault, reads allowed — matter differently to an attacker and to a profiler?',
      rubric: [
        'Overflow case: the ordinary-stack saved ra becomes 0xdeadbeef while the shadow top still holds the original address, so sspopchk sees 0x4BAD-style mismatch (here shadow 0x4010 versus restored 0xdeadbeef) and faults with SEGV_CPERR before ret.',
        'Illegal-store case: a normal sw to a shadow-stack page raises ILLEGAL_STORE immediately after the first sspush; only sspush/sspopchk may write that page, and instruction fetch from it is also forbidden.',
        'Attacker consequence: rewriting the public copy is detectable and rewriting the locked copy is blocked, so neither path yields a controlled return.',
        'Profiler consequence: ordinary loads may read the locked copy verbatim, which is exactly the opening a shadow-copy unwinder relies on — the same rule that stops the attacker enables the tool.',
      ],
    },
  ],
  perf: [
    {
      question:
        'Under FPO (frame pointers omitted), explain why each unwinding method succeeds or fails: the frame-pointer breadcrumb walk, FPO heuristics that guess, and the shadow-copy read. Then name the two things the shadow-copy method still does not settle — how perf finds the shadow-stack base, and what happens for a leaf with no shadow entry.',
      rubric: [
        'Frame-pointer walk needs the tabs: without a saved-fp chain it has nothing reliable to follow, so accuracy collapses rather than degrading gracefully.',
        'FPO heuristics are guessing by construction: they may recover a leaf and a root, but middle frames collapse to ??? and a flame graph built on guesses inherits the guesses.',
        'Shadow copy stays exact for spilled return addresses because the hardware already listed them in order and ordinary loads may read them — no walk and no .eh_frame parse are needed for those frames.',
        'Open edges are kept open: discovering the shadow-stack base and length from ssp alone is unsettled, and a leaf that kept ra in a register leaves no entry, so how a sample should show that leaf still needs an answer.',
      ],
    },
    {
      question:
        'Explain what a perf sample and a flame graph actually claim, and what they do not claim: a timer interrupt snapshot versus a single-step trace, bar width versus time order, and the sampling-versus-runtime-cost tradeoff when the sample rate climbs. Where do DWARF unwinding costs fit in that tradeoff?',
      rubric: [
        'A sample is a snapshot of one running moment plus a rebuilt call chain; it is not a movie of every instruction, so rare stacks can be missed entirely between samples.',
        'Flame width means samples seen on that stack, and left-to-right order is sorting, not clock time; a wide bar means often-on-stack, which may be perfectly normal work.',
        'Raising the sample rate buys finer coverage at a per-sample kernel copy cost (the analytical model charges 200 cycles per sample for the copy), so accuracy and overhead must be quoted together.',
        'DWARF shifts cost to sample time instead of call time: no per-call charge, but roughly 5000 cycles per sample to copy the stack and parse .eh_frame — the right choice depends on call frequency versus sample rate.',
      ],
    },
  ],
  pipeline: [
    {
      question:
        'Walk all seven pipeline layers from test program to FireSim and place each mechanism on its layer: sspush/sspopchk emission, prctl and CONFIG_RISCV_USER_CFI, Spike, the perf memcpy idea, and Rocket/BOOM RTL. For each layer say what it can prove and what it cannot prove.',
      rubric: [
        'Layers 1-2 are named: the test program sets the workload, and the compiler decides leaf versus non-leaf, frame-pointer keeping versus FPO, and where sspush/sspopchk are emitted.',
        'Layer 3 is kept distinct: Linux enables the feature per task through prctl names such as PR_SET_SHADOW_STACK_STATUS when CONFIG_RISCV_USER_CFI and zicfiss hardware allow it; prctl adds no instructions to the chip.',
        'Layers 4-5 are separated: Spike proves instruction results quickly with no cycle timing, while perf sampling (layer 5) proves where time was seen only as well as its unwinding method allows.',
        'Layers 6-7 are not conflated with layer 4: Rocket/BOOM RTL is the hardware design under test and FireSim runs it cycle-accurately on FPGAs, which is where timing questions get answered.',
      ],
    },
    {
      question:
        'Defend the bring-up order Spike first, then Rocket/BOOM RTL, then FireSim for measuring shadow-stack overhead: what does each stage settle that the previous one cannot, and why can neither a functional simulator nor a flame graph alone give you a trustworthy overhead number for real silicon?',
      rubric: [
        'Spike settles ISA correctness fast: ssp arithmetic, push/pop pairing, mismatch faults, and illegal-store traps can be checked in seconds with no board or bitstream wait.',
        'RTL settles microarchitecture: pipeline interaction, cache behaviour, and how the extra shadow writes compete for L1D lines only exist once there is a real pipeline and cache model — Rocket for the textbook in-order story, BOOM for out-of-order.',
        'FireSim settles long-run timing at speed: FPGA-accelerated cycle-accurate runs make end-to-end overhead measurement practical in a way software RTL simulation is too slow for.',
        'The limit is stated plainly: functional results plus sampled stacks describe correctness and attribution, but a cycles-or-percent overhead claim needs timed execution — which is why this lab labels its model analytical, not measured.',
      ],
    },
  ],
};

export interface ShakySpot {
  label: string;
  reason: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sortedKeys(record: Record<string, unknown>): string[] {
  return Object.keys(record).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function quizSpotsFromFlat(record: Record<string, unknown>): ShakySpot[] {
  const spots: ShakySpot[] = [];
  for (const key of sortedKeys(record)) {
    const value = record[key];
    if (isRecord(value) && value.correct === false) {
      spots.push({ label: key, reason: 'Missed trace check' });
    }
  }
  return spots;
}

/**
 * Shaky spots are every teach-back prompt marked Revisit plus every
 * quiz entry recorded as incorrect. Ordering is deterministic:
 * teach-back keys sorted ascending, then quiz keys sorted ascending.
 * Malformed input (null, arrays, primitives where records were
 * expected) yields no spots for that side instead of throwing.
 *
 * Quiz records may be flat ({ id: { correct: false } }) or nested one
 * level under a container key such as `answers`, `results`,
 * `progress`, or `questions` ({ answers: { id: { correct: false } } });
 * both shapes are recognised. Entries whose value is not an object
 * with `correct === false` are ignored.
 */
export function shakySpots(
  teachback: Record<string, Confidence>,
  quiz: Record<string, unknown>,
): ShakySpot[] {
  const spots: ShakySpot[] = [];

  if (isRecord(teachback)) {
    for (const key of sortedKeys(teachback)) {
      if (teachback[key] === 'Revisit') {
        spots.push({ label: key, reason: 'Marked Revisit' });
      }
    }
  }

  if (isRecord(quiz)) {
    const seen = new Set<string>();
    const collect = (record: Record<string, unknown>): void => {
      for (const spot of quizSpotsFromFlat(record)) {
        if (seen.has(spot.label)) continue;
        seen.add(spot.label);
        spots.push(spot);
      }
    };

    collect(quiz);

    for (const containerKey of ['answers', 'results', 'progress', 'questions']) {
      const container = quiz[containerKey];
      if (isRecord(container)) {
        collect(container);
      }
    }

    // Keep quiz spots in deterministic key order regardless of which
    // container shape supplied them: teach-back spots come first.
    const teachbackCount = spots.filter((s) => s.reason === 'Marked Revisit').length;
    const head = spots.slice(0, teachbackCount);
    const tail = spots
      .slice(teachbackCount)
      .sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
    return [...head, ...tail];
  }

  return spots;
}
