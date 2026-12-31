import { useState } from 'react';
import './Pipeline.css';

type Acronym = {
  term: string;
  def: string;
};

type BadgeKind = 'now' | 'later' | 'stage';

type LayerNote = {
  heading: string;
  body: string;
};

type Layer = {
  id: number;
  title: string;
  short: string;
  badge: string;
  badgeKind: BadgeKind;
  what: string;
  inputs: string;
  outputs: string;
  acronyms: Acronym[];
  laptop: string;
  watchOut?: string;
  notes?: LayerNote[];
};

const LAYERS: Layer[] = [
  {
    id: 1,
    title: 'Test program — fib + prctl',
    short: 'A tiny program that calls fib() and switches the shadow stack on.',
    badge: 'Winter break — start here',
    badgeKind: 'now',
    what:
      'Everything starts with a small RISC-V C program. Its fib() function matters because recursion is a chain of calls and returns — exactly what a shadow stack protects. The program also calls prctl() to ask Linux: “please turn the shadow stack on for this process.” That is the light switch the program flips itself. If the program then returns to the wrong place, the protection should catch it.',
    inputs: 'C source code for fib(), plus the plan to enable protection at runtime with prctl().',
    outputs:
      'A RISC-V executable (after the next step compiles it) whose output is the fib result — and a clear pass/fail signal for whether shadow-stack protection was actually on.',
    acronyms: [
      { term: 'prctl', def: '“Process control” — a Linux syscall (a request from a program to the kernel). Here the program uses it to ask for shadow-stack protection.' },
      { term: 'syscall', def: 'System call — how a program asks the kernel to do something privileged, like changing memory protection.' },
      { term: 'ABI', def: 'Application Binary Interface — the agreed rules for how functions call each other: which registers hold arguments, who saves what, and so on.' },
    ],
    laptop:
      'This is winter-break work. You write and edit this file on your laptop — no special hardware needed yet.',
    watchOut:
      'Keep the test tiny and boring on purpose. fib() is ideal: lots of calls and returns, easy to check by hand, and easy to break on purpose to prove the protection fires.',
  },
  {
    id: 2,
    title: 'Compiler flags — Zicfiss',
    short: 'Teach the compiler to use the shadow stack on every call and check it on return.',
    badge: 'Winter break — start here',
    badgeKind: 'now',
    what:
      'Ordinary compiled code does not use a shadow stack at all — return addresses just live on the normal stack, where an attacker (or a bug) could overwrite them. With the Zicfiss compiler flags, the compiler emits extra instructions: save the return address into the protected shadow stack when a function is called, and check it again when the function returns. If the two disagree, something is wrong and the program stops instead of returning to the wrong place.',
    inputs: 'The C source from Step 1, and a RISC-V compiler that understands the Zicfiss flags (exact flag spelling can vary by toolchain version).',
    outputs:
      'Machine code that uses the shadow stack — plus, crucially, the same program compiled without the flags as a “before” baseline to compare against.',
    acronyms: [
      { term: 'CFI', def: 'Control-Flow Integrity — making sure a program only ever jumps/returns to places it is supposed to go.' },
      { term: 'Zicfiss', def: 'The RISC-V extension that defines shadow stacks: a protected stack just for return addresses, separate from normal memory.' },
      { term: 'RISC-V', def: 'A free, open instruction set architecture (ISA) — the shared “language” that RISC-V software and hardware both speak.' },
    ],
    laptop:
      'Also winter-break work: install the RISC-V toolchain on your laptop, compile with and without the flags, and compare the two binaries.',
    watchOut:
      'Always keep the no-flags build. “Same program, protection off vs. on” is the cleanest experiment in the whole pipeline.',
  },
  {
    id: 3,
    title: 'Linux kernel — CONFIG_RISCV_USER_CFI',
    short: 'Kernel support that gives each process a protected shadow stack.',
    badge: 'Later',
    badgeKind: 'later',
    what:
      'A user program cannot invent a protected shadow stack by itself. The kernel has to allocate the pages, mark them, and keep the shadow-stack pointer (ssp) straight across context switch, fork, exec, and signals. CONFIG_RISCV_USER_CFI is the build switch for that user-mode Control-Flow Integrity (CFI) support. The kernel does not turn the feature on for every binary by default: the dynamic loader, or a small test program, asks at runtime with prctl. When sspopchk reports a mismatch, the hart raises a software-check exception; Linux delivers SIGSEGV with si_code SEGV_CPERR.',
    inputs:
      'Kernel source built with CONFIG_RISCV_USER_CFI=y, running on a hart or simulator that implements zicfiss, plus a userspace enable via prctl after the Step 2 binary is loaded.',
    outputs:
      'A Linux that can run the Step 1–2 program with enforcement on, allocate a shadow-stack VMA (Virtual Memory Area) for the thread, and fault when a return address has been tampered with.',
    acronyms: [
      { term: 'CONFIG_RISCV_USER_CFI', def: 'Kernel build option for RISC-V user shadow stacks (and related CFI). Off means the prctl and the shadow-stack VMA path are absent.' },
      { term: 'prctl', def: 'Process-control syscall. PR_SET_SHADOW_STACK_STATUS asks the kernel to enable, disable, or query the thread’s shadow stack.' },
      { term: 'VMA', def: 'Virtual Memory Area — a contiguous mapped range in a process. The kernel records the shadow stack as its own VMA with shadow-stack page type.' },
      { term: 'map_shadow_stack', def: 'Linux syscall that maps extra shadow-stack memory (for example a second context in one thread). Not an mmap MAP_* flag in current mainline headers.' },
      { term: 'sigreturn', def: 'The kernel path that restores user state after a signal handler. With a shadow stack it must restore ssp from a verified token.' },
      { term: 'SEGV_CPERR', def: 'SIGSEGV si_code for a control-protection error. Linux uses it when sspopchk reports a shadow-stack mismatch.' },
    ],
    laptop:
      'Later. Building a kernel is possible on a laptop, but it only means something on a platform that implements Zicfiss — which is why this step waits. Steps 1–2 stay the winter-break laptop target.',
    notes: [
      {
        heading: 'CONFIG_RISCV_USER_CFI',
        body:
          'Selecting CONFIG_RISCV_USER_CFI builds the RISC-V user CFI path: shadow-stack VMAs, the ssp save/restore on context switch, copy-on-write handling for shadow pages, and delivery of the software-check fault. The option is typically offered only when the toolchain can emit zicfiss. Without it, prctl for shadow-stack status returns an error and the Step 2 binary cannot enable protection.',
      },
      {
        heading: 'prctl(PR_SET_SHADOW_STACK_STATUS, …)',
        body:
          'Enable is a runtime opt-in, not a side effect of loading a zicfiss binary. prctl(PR_SET_SHADOW_STACK_STATUS, PR_SHADOW_STACK_ENABLE) asks the kernel to allocate a shadow stack if needed and turn enforcement on for the calling thread. Sibling calls are PR_GET_SHADOW_STACK_STATUS and PR_LOCK_SHADOW_STACK_STATUS. Current mainline include/uapi/linux/prctl.h numbers GET/SET/LOCK as 74/75/76. A Joonho course example used 76/75/77. Those two triples disagree. Check the headers of the kernel you actually build before hard-coding a number. The dynamic loader is the usual caller: it enables the feature only after every loaded object advertises zicfiss support.',
      },
      {
        heading: 'Shadow-stack VMA allocation',
        body:
          'On enable, the kernel maps a shadow-stack VMA for that thread and points ssp at the top of the range. Internally the mapping is a shadow-stack VMA (VM_SHADOW_STACK in kernel code), with the PTE encoding that ordinary stores cannot write. Course notes sometimes call this MAP_SHADOW_STACK. Mainline Linux does not expose that name as an mmap flag. Extra stacks for a second user context are requested with the map_shadow_stack syscall. Size follows the thread’s ordinary stack budget unless userspace asks for a different map. fork copies the VMA; the first later sspush or sspopchk takes the copy-on-write fault.',
      },
      {
        heading: 'Signal frame and sigreturn token',
        body:
          'On signal delivery the kernel writes a shadow-stack token onto the thread’s current shadow stack: a pointer that names that stack itself. The updated pointer is saved in sigcontext as ss_ptr inside __sc_riscv_cfi_state. The existing shadow-stack allocation is reused; the kernel does not invent a second signal shadow stack for this path. On sigreturn the kernel reads ss_ptr, checks that the token still names the same shadow stack, and only then restores ssp. A forged sigreturn without a matching token cannot pivot ssp to an attacker-chosen stack. Token writes use a shadow-stack store path (ssamoswap from the kernel’s point of view), because ordinary stores to the page fault.',
      },
    ],
  },
  {
    id: 4,
    title: 'Spike — ISA simulator',
    short: 'A software RISC-V CPU that runs your program instruction by instruction.',
    badge: 'Later',
    badgeKind: 'later',
    what:
      'Spike is the reference RISC-V simulator written in C++. It pretends to be a RISC-V CPU: it executes your compiled program one instruction at a time and models the Zicfiss shadow stack in ordinary software. Teachers call this kind of thing a “golden model” because its behaviour is the trusted answer everything else gets compared against.',
    inputs: 'The RISC-V binary from Step 2 (bare-metal first; a kernel image from Step 3 later), fed to Spike on your laptop.',
    outputs:
      'A trustworthy pass/fail run: fib() prints the right answer, shadow-stack pushes and checks happen as expected, and tampering gets caught. Slow, but correct — the perfect reference.',
    acronyms: [
      { term: 'ISA', def: 'Instruction Set Architecture — the complete contract of what instructions a CPU must understand. Spike implements the ISA in software.' },
      { term: 'Simulator', def: 'A program that imitates hardware. Spike imitates a RISC-V CPU faithfully, just much more slowly than real chips.' },
      { term: 'Bare-metal', def: 'Running with no operating system at all — the program talks straight to the (simulated) machine.' },
    ],
    laptop:
      'Spike itself runs on a laptop. Per the plan it comes after Steps 1–2, as the first place those binaries actually run.',
    watchOut:
      'If Spike and real hardware ever disagree, assume Spike is right first and go hunting for what the hardware model missed. That is the whole point of a golden model.',
  },
  {
    id: 5,
    title: 'perf sampling & call chains',
    short: 'Measure where time goes — and whether the profiler can still see the stack.',
    badge: 'Later stage',
    badgeKind: 'stage',
    what:
      'If the program runs, the next question is cost: how much time does protection add, and can a profiler still reconstruct who called whom? The perf tool interrupts the running program many times per second (sampling) and records where it was each time. The call chain — the stack of callers — can be rebuilt three ways: frame pointers (breadcrumbs), a shadow-stack copy, or guessing when frame pointers were optimised away. That guessing is exactly what the Perf Lab in this project simulates.',
    inputs: 'A running RISC-V program from the stack below (Steps 1–4), plus kernel/perf support for RISC-V call-chain unwinding.',
    outputs:
      'Sample counts per function (who burns the time), flame graphs, and an accuracy-vs-overhead comparison for each unwinding method.',
    acronyms: [
      { term: 'perf', def: 'Linux’s built-in profiling tool. It samples running programs so you can see where time is spent.' },
      { term: 'PC', def: 'Program Counter — the register holding the address of the instruction about to execute. Sampling mostly asks: “what is the PC right now?”' },
      { term: 'Sampling', def: 'Taking occasional snapshots instead of recording every event. Cheap, and good enough to find hot spots. Contrast with tracing every call.' },
      { term: 'Overhead', def: 'The slowdown caused by the thing you are measuring — or by the protection itself. Lower is better.' },
      { term: 'Unwinding', def: 'Walking back up the stack from the current function to all its callers.' },
    ],
    laptop:
      'You can play with perf on laptop x86 today, and with the Perf Lab simulation in this project. Real RISC-V numbers wait for Steps 3–4 to exist.',
  },
  {
    id: 6,
    title: 'Rocket / BOOM — Chisel RTL',
    short: 'Real CPU designs in hardware description code, with the shadow stack built in.',
    badge: 'Later stage',
    badgeKind: 'stage',
    what:
      'Rocket is a simple in-order RISC-V CPU and BOOM is a faster out-of-order one; both are written in Chisel, a hardware design language embedded in Scala. Here the shadow stack stops being software trickery and becomes actual circuitry: extra storage for saved return addresses, logic that pushes on calls, compares on returns, and diverts the pipeline if a check fails. You simulate this RTL in software first and diff it against Spike.',
    inputs: 'The Chisel RTL for Rocket or BOOM, your Zicfiss modifications, and Spike (Step 4) as the golden reference to match.',
    outputs:
      'A simulated CPU that should agree with Spike instruction by instruction — plus first performance numbers such as CPI, measured in the simulation.',
    acronyms: [
      { term: 'RTL', def: 'Register-Transfer Level — a cycle-by-cycle description of hardware: registers, wires, and what moves between them each clock tick. RTL is what chips are built from.' },
      { term: 'Chisel', def: 'A hardware design language embedded in Scala. Writing Chisel generates RTL you can simulate or turn into a real chip/FPGA design.' },
      { term: 'CPI', def: 'Cycles Per Instruction — how many clock cycles a CPU needs per instruction on average. Lower is faster. IPC (instructions per cycle) is its reciprocal.' },
      { term: 'In-order vs out-of-order', def: 'In-order (Rocket) finishes instructions strictly in sequence. Out-of-order (BOOM) executes ahead and reorders — faster, but much trickier to make check return addresses correctly.' },
    ],
    laptop:
      'Simulation runs on a laptop, but this is heavyweight work: big builds, long simulation times, and a lot of hardware detail. A later stage, not winter break.',
    watchOut:
      'Out-of-order execution is where shadow stacks get genuinely hard — a return might be predicted and executed before the check completes. That tension is a great research question, and a terrible place to start.',
  },
  {
    id: 7,
    title: 'FireSim — FPGA, cycle-accurate',
    short: 'Run the CPU design on real reconfigurable hardware, every cycle counted.',
    badge: 'Later stage',
    badgeKind: 'stage',
    what:
      'FireSim takes the RTL from Step 6 and runs it on FPGA machines (typically rented cloud FPGAs) at speeds close to real hardware. “Cycle-accurate” means it models every single clock cycle — pipelines, caches, stalls and all — so the timings you measure are the timings the design would really have. This is where you boot full Linux with your Step 1–2 program, turn protection on, and measure the true overhead: extra cycles, cache pressure, and all.',
    inputs: 'The Step 6 RTL compiled into an FPGA configuration, plus the RISC-V software stack from Steps 1–3 running on top.',
    outputs:
      'Cycle-accurate performance numbers you could put in a results table: CPI with and without protection, cache effects, and end-to-end sampling behaviour on a real design.',
    acronyms: [
      { term: 'FPGA', def: 'Field-Programmable Gate Array — a chip you can reconfigure into almost any digital circuit. FireSim turns FPGAs into fast CPU simulators.' },
      { term: 'Cycle-accurate', def: 'The model matches real hardware cycle for cycle, not just instruction for instruction. Slower to run than Spike, far more believable for performance.' },
      { term: 'Bitstream', def: 'The configuration file that programs an FPGA to become your CPU design.' },
      { term: 'CPI', def: 'Cycles Per Instruction (again — it is the headline number here). Compare CPI with protection on vs. off to price the shadow stack.' },
    ],
    laptop:
      'Not laptop work: FireSim normally runs on rented cloud FPGAs. It is the final stage — the “does it actually hold up?” test.',
  },
];

export default function Pipeline() {
  const [selectedId, setSelectedId] = useState<number>(1);
  const selectedIndex = Math.max(
    0,
    LAYERS.findIndex((layer) => layer.id === selectedId),
  );
  const selected = LAYERS[selectedIndex];

  const goTo = (index: number) => {
    const clamped = Math.min(Math.max(index, 0), LAYERS.length - 1);
    setSelectedId(LAYERS[clamped].id);
  };

  return (
    <section className="pp-wrap" aria-labelledby="pp-title">
      <header className="pp-header">
        <h2 id="pp-title">From a tiny fib() program to an FPGA that counts every cycle</h2>
        <p className="pp-intro">
          Each layer below hands something to the next: a program, a binary, a kernel, a simulated CPU, a
          measurement, real hardware logic, and finally real hardware. Click any step to see what it does, what
          goes in and out, and the words worth knowing.
        </p>
        <div className="pp-summary" aria-label="Where to start">
          <span className="pp-summary-chip pp-summary-chip--now">Steps 1–2 · winter-break laptop target (start here)</span>
          <span className="pp-summary-arrow" aria-hidden="true">→</span>
          <span className="pp-summary-chip">Steps 3–4 · later</span>
          <span className="pp-summary-arrow" aria-hidden="true">→</span>
          <span className="pp-summary-chip">Steps 5–7 · later stages</span>
        </div>
      </header>

      <div className="pp-layout">
        <ol className="pp-flow" aria-label="Pipeline steps">
          {LAYERS.map((layer, index) => {
            const isSelected = layer.id === selected.id;
            return (
              <li key={layer.id} className="pp-flow-item">
                <button
                  type="button"
                  className={'pp-step' + (isSelected ? ' pp-step--selected' : '')}
                  aria-pressed={isSelected}
                  aria-current={isSelected ? 'step' : undefined}
                  onClick={() => setSelectedId(layer.id)}
                >
                  <span className="pp-step-number" aria-hidden="true">{layer.id}</span>
                  <span className="pp-step-body">
                    <span className="pp-step-title">{layer.title}</span>
                    <span className="pp-step-short">{layer.short}</span>
                  </span>
                  <span className={'pp-when pp-when--' + layer.badgeKind}>{layer.badge}</span>
                </button>
                {index < LAYERS.length - 1 && (
                  <span className="pp-connector" aria-hidden="true">
                    <span className="pp-connector-line" />
                    <span className="pp-connector-arrow">▼</span>
                  </span>
                )}
              </li>
            );
          })}
        </ol>

        <article className="pp-detail" aria-live="polite" aria-label={`Step ${selected.id}: ${selected.title}`}>
          <div className="pp-detail-head">
            <h3>
              {selected.id}. {selected.title}
            </h3>
            <span className={'pp-when pp-when--' + selected.badgeKind}>{selected.badge}</span>
          </div>

          <h4>What happens here</h4>
          <p>{selected.what}</p>

          {selected.notes && selected.notes.length > 0 && (
            <div className="pp-notes">
              {selected.notes.map((note) => (
                <section key={note.heading} className="pp-note">
                  <h4>{note.heading}</h4>
                  <p>{note.body}</p>
                </section>
              ))}
            </div>
          )}

          <div className="pp-io">
            <div className="pp-io-box">
              <h5>Goes in</h5>
              <p>{selected.inputs}</p>
            </div>
            <div className="pp-io-arrow" aria-hidden="true">→</div>
            <div className="pp-io-box">
              <h5>Comes out</h5>
              <p>{selected.outputs}</p>
            </div>
          </div>

          <h4>Words to know</h4>
          <dl className="pp-acronyms">
            {selected.acronyms.map((acronym) => (
              <div key={acronym.term} className="pp-acronym">
                <dt>{acronym.term}</dt>
                <dd>{acronym.def}</dd>
              </div>
            ))}
          </dl>

          <h4>On your laptop?</h4>
          <p>{selected.laptop}</p>

          {selected.watchOut && (
            <p className="pp-watchout">
              <strong>Keep in mind:</strong> {selected.watchOut}
            </p>
          )}

          <div className="pp-nav">
            <button
              type="button"
              className="pp-btn"
              disabled={selectedIndex === 0}
              onClick={() => goTo(selectedIndex - 1)}
            >
              ← Previous step
            </button>
            <span className="pp-nav-status">
              Step {selected.id} of {LAYERS.length}
            </span>
            <button
              type="button"
              className="pp-btn"
              disabled={selectedIndex === LAYERS.length - 1}
              onClick={() => goTo(selectedIndex + 1)}
            >
              Next step →
            </button>
          </div>
        </article>
      </div>

      <p className="pp-footnote">
        Read it like a relay race: no layer has to be perfect before the next one starts — but each layer&apos;s
        output is the next layer&apos;s input, so a mistake early shows up everywhere later. Winter break is
        Steps 1–2; everything after that builds on a program-and-compiler pair you already trust.
      </p>
    </section>
  );
}
