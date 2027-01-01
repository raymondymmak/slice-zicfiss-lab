export const PROJECTS_KEY = 'shadow-stack-lab-projects-v1';

export interface Milestone {
  id: string;
  label: string;
}

export interface Project {
  id: string;
  title: string;
  runsWhere: string;
  deliverable: string;
  why: string;
  milestones: Milestone[];
  acceptance: string;
  traps: string[];
  trickyTraces?: string[];
}

export const PROJECTS: Project[] = [
  {
    id: 'p1',
    title: 'Winter break, Steps 1–2 — Spike + Linux bring-up with CONFIG_RISCV_USER_CFI',
    runsWhere: 'Your laptop, on Spike (a functional simulator) running a RISC-V Linux kernel you build.',
    deliverable:
      'A reproducible fault log: a clean run, a smashed-ra run, and the ssp spot-checks that explain the difference between them.',
    why: 'You see the whole mechanism end to end — the compiler emits the push, the kernel enables it, the hardware checks it — and you watch the exact fault a smashed return address produces.',
    milestones: [
      {
        id: 'p1-m1',
        label:
          'Build Spike with zicfiss support and a RISC-V Linux kernel with CONFIG_RISCV_USER_CFI enabled. Save the config snippet and the exact versions you built.',
      },
      {
        id: 'p1-m2',
        label:
          'Compile fib and a call-heavy C program with zicfiss flags (-march=rv64gc_zicfiss). Disassemble both and confirm sspush before jal and sspopchk before ret.',
      },
      {
        id: 'p1-m3',
        label:
          'Boot Linux on Spike to a shell. Run the unmodified binary with the shadow stack enabled via prctl and confirm it completes normally.',
      },
      {
        id: 'p1-m4',
        label:
          'Settle the prctl constants before trusting the enable call: print the values from your system headers (74/75/76) and from the Joonho patch (76/75/77), and record which tuple your kernel expects.',
      },
      {
        id: 'p1-m5',
        label:
          'Inspect ssp under GDB on Spike: break before and after a call, read ssp at each stop, and confirm that after each sspush the shadow top holds the saved ra and returns to its prior value after ret.',
      },
      {
        id: 'p1-m6',
        label:
          'Build the ra-smash variant: overwrite the saved ra on the normal stack so the return target diverges from the shadow copy. Run it and capture the fault log — software-check exception (cause 18) with xtval=3.',
      },
    ],
    acceptance:
      "You're done when the fault log reproduces from a clean boot — software-check, cause 18, xtval=3, with the ra vs shadow-top mismatch printed beside it — and the unmodified binary runs clean through the same prctl-enable path.",
    traps: [
      'prctl constants differ between header sets (74/75/76 vs 76/75/77): with the wrong tuple the enable call can fail or target the wrong operation. Print the numbers from your own headers and kernel patch instead of copying them from a blog post.',
      'Compiling with zicfiss flags is not the same as enabling the shadow stack: if prctl never turns it on, nothing is actually being pushed or checked. Confirm enablement by watching ssp move, not by flag inspection.',
      'Leaf functions push nothing — there is no jal to protect — so ssp not moving across a leaf call is expected, not a bug in your setup.',
      'Spike is a functional simulator: it proves the mechanism and reproduces the fault, but it has no timing model. Do not take any performance number from it.',
    ],
  },
  {
    id: 'p2',
    title: 'Weekend project — a 200-line shadow-stack unwinder',
    runsWhere:
      'Your laptop, in C, Rust, or Python — no kernel patch needed beyond the sample dumps you feed it.',
    deliverable:
      'A roughly 200-line tool that ingests (PC, ra, ssp_dump) samples and prints folded stacks, plus the four tricky fixture traces with their expected output.',
    why: 'You learn what a stack is when frames are copied instead of guessed: the dump is the truth, and its gaps — leaves, tail calls, longjmp — are the lesson.',
    milestones: [
      {
        id: 'p2-m1',
        label:
          'Define the input format: one sample is (PC, ra, ssp_dump), where ssp_dump is the shadow-stack contents bottom-to-top at sample time. Write a parser that rejects truncated dumps instead of guessing past the end.',
      },
      {
        id: 'p2-m2',
        label:
          'Implement reconstruction: the innermost frame comes from PC, the next frame from ra, and the remaining callers from the shadow dump below the top entry. Resolve addresses to names when symbols are available, and keep raw addresses when they are not.',
      },
      {
        id: 'p2-m3',
        label:
          'Emit folded stacks: one line per distinct stack, innermost-to-outermost semicolon-separated frames followed by a count, sorted so diffs against expected output are stable.',
      },
      {
        id: 'p2-m4',
        label:
          'Make the four tricky traces pass (listed below) by handling each gap in the dump on purpose — one mechanism per trace, no special-casing by trace name in the code.',
      },
      {
        id: 'p2-m5',
        label:
          'Add a small test harness: fixture files for the four traces, exact string comparison against expected folded output, and a line count check that the tool stays in the ~200-line budget.',
      },
    ],
    acceptance:
      "You're done when your tool reproduces the expected folded-stack output exactly for all four tricky traces — leaf, mid-prologue jal window, tail call, and setjmp/longjmp — from the same code path with no per-trace branches.",
    traps: [
      'Leaf invisibility: a leaf function never executes jal, so nothing was pushed for it. If you reconstruct frames only from pushes, the leaf frame simply vanishes — it has to come from PC plus its ra.',
      'The jal/sspush window: between jal landing in the callee and sspush executing, PC is already in the new frame but the shadow top still holds the caller\u2019s entry. A sample taken in that window will misattribute a frame unless you model the window explicitly.',
      'Tail calls elide a frame without any ret: the shadow dump is honestly shorter, and a walker that expects one entry per call in the source will over-read.',
      'setjmp/longjmp restores ssp in bulk without sspopchk per frame. Walking the dump as if every exit popped exactly one entry reads frames that are no longer live.',
    ],
    trickyTraces: [
      'Leaf function: the sample lands inside a leaf that made no call, so nothing was ever pushed for it. Correct output still includes the leaf frame, recovered from PC and its ra/shadow entry.',
      'Mid-prologue jal-not-yet-sspush: the sample lands after jal has entered the callee but before sspush executes. PC names the callee while the shadow top still belongs to the caller — do not drop or double-count either frame.',
      'Tail call: a sibling call replaces the current frame, so one expected frame is elided from the dump entirely. Correct output has the shorter stack, with no filler frame reconstructed from source-level intuition.',
      'setjmp/longjmp: a longjmp unwinds several frames and restores ssp in one step, with no sspopchk per frame. Correct output trusts the restored dump as-is instead of walking the dead frames.',
    ],
  },
  {
    id: 'p3',
    title: 'SLICE lab — perf shadow sampling vs frame-pointer and DWARF walks',
    runsWhere: 'The SLICE lab machine: patched Linux and perf on real RISC-V hardware.',
    deliverable:
      'A benchmark patchset, four workload builds, and one results table — overhead, sample-buffer bytes/sec, and accuracy — across three unwind methods.',
    why: 'You find out whether exact unwinding is affordable, workload by workload, and where guessing (frame pointers, DWARF) breaks compared with copying the stack in hardware.',
    milestones: [
      {
        id: 'p3-m1',
        label:
          'Build and install the perf shadow-sampling patchset on the lab machine. Confirm a sample record carries the shadow dump, and record kernel version, perf version, and config.',
      },
      {
        id: 'p3-m2',
        label:
          'Build the four workloads with fixed inputs: recursive call-heavy, parser/AST, bytecode interpreter, and a compute-bound dense loop. Each one needs a documented call-density knob so P5 can reuse it.',
      },
      {
        id: 'p3-m3',
        label:
          'For each workload, run the two guessing baselines — -fno-omit-frame-pointer stack walks and DWARF eh_frame unwinding — under the same optimization flags, and record each build\u2019s flags so the comparison is honest.',
      },
      {
        id: 'p3-m4',
        label:
          'Run shadow sampling on each workload and record three quantities: wall-clock overhead vs the unsampled baseline, sample-buffer bytes/sec (records/sec × record size), and accuracy (fraction of sampled stacks matching a ground-truth trace of the same run).',
      },
      {
        id: 'p3-m5',
        label:
          'Write the comparison table (4 workloads × 3 methods) plus one short paragraph per workload explaining where the methods separate and where they do not.',
      },
    ],
    acceptance:
      "You're done when one table covers all 4 workloads × 3 methods with overhead, sample-buffer bytes/sec, and accuracy filled in from your own runs — and you can say, per workload, which method was exact and what it cost.",
    traps: [
      'Spike gives you no timing: perf numbers taken there (or on a laptop simulator) are meaningless. All overhead and bytes/sec figures must come from the lab machine.',
      'The frame-pointer and DWARF baselines change code generation, not just unwinding. If the builds differ in optimization flags, you are comparing compilers, not unwinders — record the flags.',
      'A sampling buffer that fills faster than it drains drops samples silently. Check the dropped-sample counters before trusting an accuracy number.',
      'Inlining and tail calls remove frames identically for every method. Count those as missing-from-ground-truth in all three columns, not as a shadow-stack defect.',
    ],
  },
  {
    id: 'p4',
    title: 'Chipyard/Chisel — ssp CSR and sspush/sspopchk in Rocket and BOOM',
    runsWhere:
      'Chipyard/Chisel on your laptop under Verilator simulation: Rocket first, then BOOM.',
    deliverable:
      'A Chipyard patch implementing the ssp CSR (0x011) and the shadow-stack instructions in Rocket and BOOM, HPM counters for the shadow path, and Verilator unit tests.',
    why: 'You learn that a shadow stack is pipeline state, not just an ISA feature: commit, flush, and exception timing decide what "the stack" even is on a speculative core.',
    milestones: [
      {
        id: 'p4-m1',
        label:
          'Start from the NEORV32/DDCA 5-stage picture and map it onto Rocket: note where decode, execute, and commit will each touch ssp. Then add the ssp CSR at 0x011 to Rocket\u2019s CSR file, with a defined reset value.',
      },
      {
        id: 'p4-m2',
        label:
          'Decode sspush and sspopchk in Rocket and execute them as shadow-stack operations that take effect at commit: sspush writes ra to the shadow region and updates ssp; sspopchk compares ra against the shadow top and raises the software-check fault on mismatch.',
      },
      {
        id: 'p4-m3',
        label:
          'Write Verilator unit tests for Rocket: a call/ret sequence leaves ssp exactly as it started, the shadow top equals ra after each push, and a corrupted ra raises the fault instead of returning.',
      },
      {
        id: 'p4-m4',
        label:
          'Port the same semantics to BOOM: ssp updates happen only at commit, and a pipeline flush on mispredict or exception rolls ssp back along with the rest of the architectural state.',
      },
      {
        id: 'p4-m5',
        label:
          'Add HPM counters: shadow L1D misses, store-buffer forwarding stalls on shadow operations, and BOOM speculative ssp rollbacks. Log all three for one fixed trace.',
      },
      {
        id: 'p4-m6',
        label:
          'Extend the Verilator regression: exception taken mid-call (ssp restored to the handler\u2019s expected value), wrong-path call in BOOM (push never becomes architectural), and the counter log from m5 reproduced by the test run.',
      },
    ],
    acceptance:
      "You're done when the Verilator regression passes on both cores — call/ret round-trips, mismatch faults, mid-call exception restores ssp, and BOOM rollbacks are counted — with ssp visible in CSR traces at each step.",
    traps: [
      'Updating ssp in execute rather than at commit leaks wrong-path pushes into architectural state on BOOM: a mispredicted call would corrupt the shadow stack of the correct path. ssp is commit state, and flush must roll it back.',
      'An exception taken between jal and sspush, or mid-call, leaves ssp half-updated if you are not careful. The handler-facing ssp must be a deliberate architectural value, not wherever the pipeline happened to be.',
      'The ssp CSR needs a defined reset value and a context-switch story: a new process must not inherit another process\u2019s shadow pointer, or the first sspush writes into the wrong region.',
      'Counting a shadow L1D miss at access time vs at commit gives different numbers under speculation. Pick a point, name it in the counter documentation, and keep it consistent between Rocket and BOOM.',
    ],
  },
  {
    id: 'p5',
    title: 'FireSim FPGA — Linux + perf across call density and sample rate',
    runsWhere: 'FireSim on FPGA, running the Rocket/BOOM image with Linux and perf.',
    deliverable:
      'A filled call-density × sample-rate measurement grid with cycles attributed to their causes, and a lab-ready writeup another student can rerun.',
    why: 'You connect the laptop model to hardware counters — extra memory operations, cache misses, queue stalls, interrupt cost — instead of trusting a functional simulator\u2019s say-so.',
    milestones: [
      {
        id: 'p5-m1',
        label:
          'Boot Linux with perf on the FireSim FPGA Rocket/BOOM image and run one P3 workload end to end as a smoke test. Record image, bitstream/config, and perf version.',
      },
      {
        id: 'p5-m2',
        label:
          'Sweep call density: vary each workload\u2019s density knob (recursion/interpreter dispatch vs dense compute) while holding input size and the code path fixed, so density is the only moving part.',
      },
      {
        id: 'p5-m3',
        label:
          'At each density, sweep PMU sampling from 100 Hz to 10 kHz in logged steps, recording achieved rate and dropped samples at every step.',
      },
      {
        id: 'p5-m4',
        label:
          'Attribute the cycles at each grid point to four buckets: extra memory operations from sspush/sspopchk, shadow L1D misses, ROB/store-queue stalls, and PMU interrupt handling — using sampling on/off controls and the P4 counters to separate them.',
      },
      {
        id: 'p5-m5',
        label:
          'Write the lab-ready report: setup and rerun commands, the density × rate grid, the attribution argument per bucket, and the limits of the measurement. One cell must be reproducible from the writeup alone.',
      },
    ],
    acceptance:
      "You're done when every cell of the density × rate grid is filled, each cell\u2019s overhead is attributed across the four buckets (extra memory ops, L1D, ROB/store-queue, PMU interrupt) with the counter evidence named, and a second student can reproduce one cell from your writeup.",
    traps: [
      'PMU interrupt cost grows with sample rate and pollutes the very cycles you are measuring. Run a sampling-on, workload-idle control before attributing overhead to the shadow stack itself.',
      'Raising call density by recompiling a different workload also changes instruction-cache and branch behavior. Vary the knob inside one binary so density is the only changed variable.',
      'Store-queue stalls caused by shadow stores look like L1D stalls in a coarse profile. Read both counters before assigning a cycle to the cache bucket.',
      'FPGA results support relative, mechanism-level claims — which bucket grows with density or rate — not absolute product-performance claims. Write the report that way.',
    ],
  },
];

export type ProgressState = Record<string, boolean>;

export function toggleMilestone(state: ProgressState, id: string): ProgressState {
  return { ...state, [id]: !state[id] };
}

export function projectProgress(
  state: ProgressState,
  project: Project,
): { done: number; total: number } {
  const done = project.milestones.reduce(
    (n, m) => (state[m.id] ? n + 1 : n),
    0,
  );
  return { done, total: project.milestones.length };
}

export function ladderProgress(state: ProgressState): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const project of PROJECTS) {
    const p = projectProgress(state, project);
    done += p.done;
    total += p.total;
  }
  return { done, total };
}
