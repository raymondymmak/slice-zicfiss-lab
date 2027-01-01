import { useEffect, useState } from "react";
import "./Learning.css";
import { TEACHBACK_KEY, shakySpots, type Confidence, type ShakySpot } from "../engine/learning";

const PATH_KEY = "shadow-stack-lab-path-progress-v1";
const QUIZ_KEY = "shadow-stack-lab-quiz-progress-v1";

type PathStep = {
  id: string;
  title: string;
  goal: string;
  minutes: string;
  href: string;
  hrefLabel: string;
};

type ConceptCard = {
  id: string;
  title: string;
  oneSentence: string;
  mentalModel: string;
  notThis: [string, string, string];
  pipeline: string;
  searchText: string;
};

type QuizQuestion = {
  id: string;
  prompt: string;
  trace?: string;
  options: { id: string; label: string }[];
  correctId: string;
  explanation: string;
};

type QuizProgress = {
  answers: Record<string, string>;
  scores: { correct: number; attempted: number };
  completed: boolean;
};

// CALAS → SLICE tagging. "already" = foundations from CALAS/DDCA/NEORV32
// (PC & registers a0–a7/s0–s11/t0–t6, ra/sp, jal/jr, lw/sw, pipeline
// stages/hazards basics, caches/TLB/virtual memory), embodied here by the
// call-stack, return-address and leaf cards/steps — a leaf keeping ra in a
// register is the DDCA Ch6 jal/ra idea; its sspush consequence is new.
// "new" = everything SLICE-specific: frame pointers/FPO/DWARF unwinding,
// privilege levels/CSRs, zicfiss/sspush/sspopchk/ssp, shadow-stack PTE,
// CONFIG_RISCV_USER_CFI/prctl, perf callchains/flame graphs, and
// Spike/Chisel/Chipyard/Rocket/BOOM/FireSim.
type CalasTag = "already" | "new";

const PATH_CALAS_TAG: Record<string, CalasTag> = {
  "call-stack": "already",
  "return-addresses": "already",
  "shadow-idea": "new",
  "read-trace": "new",
  "break-attack": "new",
  "perf-sampling": "new",
  "flame-graphs": "new",
  pipeline: "new",
  "open-questions": "new",
};

const CONCEPT_CALAS_TAG: Record<string, CalasTag> = {
  "call-stack": "already",
  "return-address": "already",
  leaf: "already",
  "shadow-stack": "new",
  ssp: "new",
  sspush: "new",
  sspopchk: "new",
  zicfiss: "new",
  "frame-pointer": "new",
  "perf-sampling": "new",
  "flame-graph": "new",
  prctl: "new",
  spike: "new",
  firesim: "new",
};

function calasBadgeLabel(tag: CalasTag): string {
  return tag === "already"
    ? "Already know from CALAS (quick refresher)"
    : "New for SLICE (focus here)";
}

function CalasBadge({ tag }: { tag: CalasTag }) {
  return (
    <span
      className={`learn-chip learn-calas-badge is-calas-${tag}`}
      style={
        tag === "already"
          ? { background: "#edf5ef", borderColor: "#9db8a4", color: "#2f5d3c" }
          : { background: "#fbf3e4", borderColor: "#d9b87a", color: "#6b3d0a" }
      }
    >
      {calasBadgeLabel(tag)}
    </span>
  );
}

const PATH_STEPS: PathStep[] = [
  {
    id: "call-stack",
    title: "Start here: what is a call stack?",
    goal: "See a call stack as a pile of sticky notes: each call writes “come back here,” and each return peels the top note.",
    minutes: "8 min",
    href: "#concepts",
    hrefLabel: "Concept cards",
  },
  {
    id: "return-addresses",
    title: "Why return addresses matter",
    goal: "Learn that the return address is the CPU’s bookmark. If someone rewrites that bookmark, the program can jump somewhere it never meant to go.",
    minutes: "8 min",
    href: "#concepts",
    hrefLabel: "Concept cards",
  },
  {
    id: "shadow-idea",
    title: "The shadow stack idea",
    goal: "Meet the second stack that keeps a locked copy of those bookmarks, plus the ssp pointer that tracks its top.",
    minutes: "10 min",
    href: "#concepts",
    hrefLabel: "Concept cards",
  },
  {
    id: "read-trace",
    title: "Read a trace in the Debugger",
    goal: "Step a tiny program and watch the regular stack, the shadow stack, and ssp move together.",
    minutes: "12 min",
    href: "#debugger",
    hrefLabel: "Open Debugger",
  },
  {
    id: "break-attack",
    title: "Break it with attack toggles",
    goal: "Flip an attack on, corrupt a saved return address, and watch sspopchk refuse the mismatch.",
    minutes: "10 min",
    href: "#debugger",
    hrefLabel: "Open Debugger",
  },
  {
    id: "perf-sampling",
    title: "perf sampling",
    goal: "See how a profiler pauses a running program and asks, “who called whom right now?”",
    minutes: "12 min",
    href: "#perf-lab",
    hrefLabel: "Open perf lab",
  },
  {
    id: "flame-graphs",
    title: "Flame graphs",
    goal: "Read a flame graph as a picture of those sampled call stacks stacked by time.",
    minutes: "10 min",
    href: "#perf-lab",
    hrefLabel: "Open perf lab",
  },
  {
    id: "pipeline",
    title: "The 7-layer pipeline",
    goal: "Place every idea on one map: test program, compiler, Linux, Spike, perf, Rocket/BOOM RTL, then FireSim.",
    minutes: "12 min",
    href: "#pipeline",
    hrefLabel: "Open pipeline",
  },
  {
    id: "open-questions",
    title: "Open questions",
    goal: "Separate what the specs already settle from what this lab still needs to ask Lux.",
    minutes: "8 min",
    href: "#lux",
    hrefLabel: "Open questions for Lux",
  },
];

const CONCEPTS: ConceptCard[] = [
  {
    id: "call-stack",
    title: "Call Stack",
    oneSentence:
      "The call stack is the program’s working pile of unfinished function calls, including the bookmarks that say where each call should return.",
    mentalModel:
      "A stack of cafeteria trays. You put a tray on top when you start a new job, and you can only take the top tray off when that job is done.",
    notThis: [
      "It is not the whole program memory. It is only the slice used for active calls.",
      "It is not a list you can freely rearrange. Order matters: last call in, first call out.",
      "It is not automatically safe. Saved return addresses on this stack can be overwritten.",
    ],
    pipeline:
      "Step 1 (the test program). Step 2, the compiler, decides how each call uses this stack.",
    searchText:
      "call stack trays functions return unfinished program layer 1 layer 2",
  },
  {
    id: "return-address",
    title: "Return Address",
    oneSentence:
      "A return address is the bookmark that tells the CPU which instruction to run after the current function finishes.",
    mentalModel:
      "A sticky note on a recipe: “when this step is done, go back to page 12.” If someone swaps the note, you resume the wrong page.",
    notThis: [
      "It is not the function’s result value. The result usually comes back in a different register.",
      "It is not a suggestion. A return instruction jumps to whatever address it is given.",
      "It is not stored in only one place forever. A leaf may keep it in a register; a caller-of-others often spills it to the stack.",
    ],
    pipeline:
      "Step 1 for the idea, Step 2 for where the compiler keeps it, Steps 4 and 6 when a simulator or CPU actually jumps back.",
    searchText:
      "return address bookmark ra x1 sticky note jump layer 1 layer 2 layer 3",
  },
  {
    id: "shadow-stack",
    title: "Shadow Stack",
    oneSentence:
      "A shadow stack is a second stack that keeps a protected copy of spilled return addresses so a return can check that the ordinary copy was not rewritten.",
    mentalModel:
      "A locked diary next to a public whiteboard. Anyone can scribble on the whiteboard. Only a special pen can write in the diary. Before you trust a whiteboard note, you check the diary.",
    notThis: [
      "It is not a full copy of the regular stack. It mainly holds return-address copies, not every local variable.",
      "It is not ordinary writable memory. Everyday store instructions are blocked from changing it.",
      "It is not a profiler by itself. It was built as a safety check; this lab also asks whether a profiler can read it.",
    ],
    pipeline:
      "Step 2 emits the instructions, Step 3 gives the protected pages, Step 5 may copy the stack for profiling.",
    searchText:
      "shadow stack locked diary protected copy return address zicfiss layer 3 layer 4 layer 7",
  },
  {
    id: "ssp",
    title: "ssp / SSP CSR",
    oneSentence:
      "ssp is the shadow stack pointer: a special register that holds the address of the top entry on the active shadow stack.",
    mentalModel:
      "A finger resting on the top card of the locked diary. Push a card, the finger moves down. Pop a card, the finger moves up.",
    notThis: [
      "It is not the ordinary stack pointer sp. The two pointers walk two different stacks.",
      "It is not a general scratch register. Software should not treat it like a free place to stash random numbers.",
      "It is not the return address itself. It only points at where the saved copy lives.",
    ],
    pipeline:
      "Steps 4 and 6, where a simulator or CPU holds ssp. The chip keeps ssp as a CSR, a Control and Status Register. The ratified spec places this CSR at address 0x011. This lab’s Debugger shows ssp as a byte offset that starts at 0x2000.",
    searchText:
      "ssp ssp csr control status register shadow stack pointer 0x011 layer 3",
  },
  {
    id: "sspush",
    title: "sspush",
    oneSentence:
      "sspush is the instruction that saves a return-address value onto the shadow stack and then moves ssp down to that new top.",
    mentalModel:
      "Stamping today’s bookmark into the locked diary, then sliding the finger to that new stamp.",
    notThis: [
      "It is not a normal store. Ordinary stores to a shadow-stack page fault; sspush is one of the few writes that is allowed.",
      "It is not required for every call. A true leaf such as leafCalc never spills the return address, so this lab skips sspush on that call.",
      "It does not check anything. Checking happens later, at return time, with sspopchk.",
    ],
    pipeline:
      "Step 2, the compiler. In this lab’s Debugger the caller runs sspush just before jal on a non-leaf call. The ISA note also shows a callee saving ra in its own prologue when it spills the link register.",
    searchText:
      "sspush push shadow stack prologue non-leaf link register layer 2 layer 3",
  },
  {
    id: "sspopchk",
    title: "sspopchk",
    oneSentence:
      "sspopchk loads the top shadow-stack value, compares it with the link register, and raises a fault if the two are not the same.",
    mentalModel:
      "Checking the diary stamp against the sticky note in your hand before you walk back. If they disagree, you stop instead of following a forged note.",
    notThis: [
      "It is not a silent pop. A mismatch is a software-check exception, not a quiet “use the shadow copy anyway.”",
      "It does not compare two memory stacks by itself. It compares the shadow-stack top with the register you give it, usually the restored return address.",
      "It does not move ssp if the check fails. ssp advances only after a successful match.",
    ],
    pipeline:
      "Steps 4 and 6 at return time. Step 3 Linux then turns that hardware fault into a signal the program can see. In this lab the callee runs sspopchk just before ret.",
    searchText:
      "sspopchk pop check compare mismatch software-check exception layer 3 layer 5",
  },
  {
    id: "zicfiss",
    title: "zicfiss",
    oneSentence:
      "zicfiss is the RISC-V ISA extension that adds the shadow stack, the ssp pointer, and the sspush / sspopchk instructions.",
    mentalModel:
      "A new chapter in the chip’s rulebook. Without that chapter, the extra instructions act like no-ops and the locked diary is not enforced.",
    notThis: [
      "It is not the whole of control-flow integrity. Landing pads for indirect jumps live in a sibling extension, zicfilp.",
      "It is not a Linux feature. Linux can turn it on for a program, but the rules themselves are hardware/ISA rules.",
      "It is not automatically on for every program. The loader and kernel still have to enable it for a task.",
    ],
    pipeline:
      "Step 2 compilers emit zicfiss instructions. Steps 4, 6, and 7 run them. Step 3 Linux decides when a user program may use them. ISA means Instruction Set Architecture, the chip’s official instruction rulebook. RISC-V is the open chip architecture this lab uses.",
    searchText:
      "zicfiss isa instruction set architecture riscv shadow stack layer 2 layer 3 layer 5 zicfilp",
  },
  {
    id: "leaf",
    title: "Leaf Function",
    oneSentence:
      "A leaf function is a function that does not call any other function, so it often never needs to spill its return address.",
    mentalModel:
      "A helper who never hands the work to anyone else. They can keep the “go back here” note in their pocket instead of writing it on the shared pile.",
    notThis: [
      "It is not “a function with no work.” A leaf can still compute a lot; it just does not call further functions.",
      "It is not always free of stack use. A leaf may still use the regular stack for locals.",
      "It is not invisible to every profiler question. How a sample should treat a leaf that kept ra in a register is still an open lab question.",
    ],
    pipeline:
      "Step 2 decides leaf versus non-leaf. In this lab, leafCalc is the true leaf: plain ret, no sspush or sspopchk. fib stays a non-leaf even on the n < 2 path. Step 5 still has to decide how a real perf sample should show a leaf.",
    searchText:
      "leaf function no calls skip sspush ra register layer 2 layer 3 layer 7",
  },
  {
    id: "frame-pointer",
    title: "Frame Pointer",
    oneSentence:
      "A frame pointer is a register that marks the current function’s stack frame so a walker can hop from one caller frame to the next.",
    mentalModel:
      "Page tabs in a notebook. Each tab points to the previous tab, so you can flip backward through who called whom without reading every scribbled line.",
    notThis: [
      "It is not the shadow stack. Frame pointers live with the ordinary stack and can be omitted by the compiler.",
      "It is not required for a correct program. Many optimized builds drop frame pointers to save work.",
      "It is not free. Keeping frame pointers costs a little work on every call, which is why FPO, frame pointer omission, exists.",
    ],
    pipeline:
      "Step 2 chooses whether frames keep a pointer. Step 5 profilers often rely on those pointers unless they have another map, such as DWARF tables or a shadow-stack copy. DWARF is the usual debug-info format that can describe frames when tabs are missing.",
    searchText:
      "frame pointer fp fpo omission unwind dwarf layer 2 layer 7",
  },
  {
    id: "perf-sampling",
    title: "perf Sampling",
    oneSentence:
      "perf sampling means the profiler periodically interrupts a running program and records where it was, often including the chain of callers.",
    mentalModel:
      "A coach who glances at the field every few seconds and writes down who has the ball. Many glances become a picture of where time went.",
    notThis: [
      "It is not a full movie of every instruction. Samples are snapshots, so rare moments can be missed.",
      "It is not free. Each snapshot has to rebuild a call chain, and a clumsy rebuild can slow the program.",
      "It is not the same as the Debugger’s single-step trace. Sampling watches a live run; the Debugger walks one scripted execution.",
    ],
    pipeline:
      "Step 5. It depends on Step 2 unwind clues, Step 3 kernel help, and Step 4 machines such as Spike.",
    searchText:
      "perf sampling profiler interrupt callchain snapshot layer 7 layer 2 layer 5 layer 6",
  },
  {
    id: "flame-graph",
    title: "Flame Graph",
    oneSentence:
      "A flame graph is a picture of sampled call stacks, where wider bars mean “this path showed up in more samples.”",
    mentalModel:
      "A skyline of stacked nameplates. Each tower is one call path. A wide tower is a path the sampler saw often.",
    notThis: [
      "It is not a timeline from left to right. Left-to-right order is usually just sorted names, not clock time.",
      "It is not proof of a bug by itself. A wide bar means “often on the stack,” which may be normal work.",
      "It is not more accurate than the samples underneath. If unwinding guessed wrong, the skyline is wrong too.",
    ],
    pipeline:
      "Step 5, after sampling and unwinding. The Debugger and Pipeline sections help you trust the stacks that feed the graph.",
    searchText:
      "flame graph skyline samples width unwind layer 7",
  },
  {
    id: "prctl",
    title: "prctl",
    oneSentence:
      "prctl is a Linux system call that lets a program ask the kernel to change a per-thread setting, including turning shadow stacks on.",
    mentalModel:
      "A request window at the kernel’s front desk. The program slides a form through: “please enable the locked diary for this thread.”",
    notThis: [
      "It is not a RISC-V instruction. sspush is a chip instruction; prctl is an operating-system request.",
      "It is not something every function calls. Typically the loader asks once, after it checks that the program and its libraries support the feature.",
      "It is not a place to guess option numbers. The names matter; the numeric constants in one generated example do not match the kernel header, so ask Lux before hard-coding them.",
    ],
    pipeline:
      "Step 1 asks, and Step 3 Linux answers. Linux uses prctl names such as PR_SET_SHADOW_STACK_STATUS so a user task can enable shadow stacks when the CPU supports zicfiss.",
    searchText:
      "prctl linux kernel enable shadow stack PR_SET_SHADOW_STACK_STATUS layer 5",
  },
  {
    id: "spike",
    title: "Spike",
    oneSentence:
      "Spike is the reference RISC-V ISA simulator: a software model of the chip that runs RISC-V programs so you can watch instructions without real silicon.",
    mentalModel:
      "A flight simulator for the instruction set. You can freeze time, inspect registers, and try zicfiss before a real board is on the desk.",
    notThis: [
      "It is not a cycle-accurate model of a particular core’s wires and caches. It aims to get the instruction results right.",
      "It is not FireSim. Spike is the fast functional golden model; FireSim is FPGA-accelerated hardware simulation.",
      "It is not the Linux kernel. You can run a kernel on Spike, but Spike itself is the simulated machine.",
    ],
    pipeline:
      "Step 4. Joonho’s plan starts shadow-stack bring-up on Spike, which already implements zicfiss.",
    searchText:
      "spike simulator isa functional golden model layer 6 zicfiss",
  },
  {
    id: "firesim",
    title: "FireSim",
    oneSentence:
      "FireSim is an FPGA-accelerated simulator that runs RISC-V hardware designs much faster than ordinary software RTL simulation.",
    mentalModel:
      "A wind tunnel for a real wing design. Spike tells you the flight rules; FireSim flies a detailed model of a specific plane, fast enough to go deep into a long run.",
    notThis: [
      "It is not the first place to learn sspush. Start with the ISA story and Spike, then move to FireSim for end-to-end hardware runs.",
      "It is not a substitute for understanding the stacks. A fast simulation of a wrong mental model is still wrong.",
      "It is not required for the winter-break reading path. Joonho’s plan puts FireSim later, after Spike and the perf memcpy idea.",
    ],
    pipeline:
      "Step 7, later in the project. Step 6 is the Rocket / BOOM RTL that FireSim then runs. FPGA means Field-Programmable Gate Array, a chip you can rewire to act like the processor design under test. RTL means Register-Transfer Level, the hardware description of that design.",
    searchText:
      "firesim fpga rtl simulation rocket boom step 7",
  },
];

const QUIZZES: QuizQuestion[] = [
  {
    id: "ssp-after-calls",
    prompt:
      "Pen and paper. This lab’s Debugger starts ssp at 0x2000. Each shadow slot is 8 bytes, and the stack grows toward lower addresses. In this lab the caller runs sspush just before jal on a non-leaf call. main calls fib(3), then fib(3) calls fib(2), then fib(2) calls fib(1). After those three sspush instructions, what is ssp?",
    trace:
      "ssp start: 0x2000\nmain   sspush  then jal fib(3)\nfib(3) sspush  then jal fib(2)\nfib(2) sspush  then jal fib(1)",
    options: [
      { id: "a", label: "0x2000 — calls do not move ssp" },
      { id: "b", label: "0x1FF8 — only main pushed" },
      { id: "c", label: "0x1FF0 — main and fib(3) each pushed 8 bytes" },
      { id: "d", label: "0x1FE8 — three non-leaf calls, three pushes of 8 bytes" },
    ],
    correctId: "d",
    explanation:
      "Each successful sspush subtracts 8 from ssp. Three non-leaf calls means three pushes: 0x2000 → 0x1FF8 → 0x1FF0 → 0x1FE8. fib(1) has not returned yet, so those three entries are still on the shadow stack.",
  },
  {
    id: "fib3-entries",
    prompt:
      "Count shadow-stack pushes for fib(3) in this lab. main calls fib(3). fib is treated as a non-leaf function even on the n < 2 path, so every call to fib gets an sspush. How many sspush operations happen in a full, fault-free fib(3) run?",
    trace:
      "main → fib(3)\n  fib(3) → fib(2)\n    fib(2) → fib(1)\n    fib(2) → fib(0)\n  fib(3) → fib(1)",
    options: [
      { id: "a", label: "2 — only fib(3) and fib(2) ever push" },
      { id: "b", label: "3 — one push per distinct function name" },
      { id: "c", label: "5 — one push for each call to fib in the tree" },
      { id: "d", label: "0 — recursion never uses a shadow stack" },
    ],
    correctId: "c",
    explanation:
      "This lab counts shadow pushes as non-leaf calls to fib: main→fib(3), fib(3)→fib(2), fib(3)→fib(1), fib(2)→fib(1), and fib(2)→fib(0). That is 5 pushes, and 5 matching sspopchk checks on the way back. A true leaf helper such as leafCalc would add a call with no push.",
  },
  {
    id: "spot-mismatch",
    prompt:
      "Spot the mismatch. A function is about to return. The regular stack restored ra = 0x4010. The shadow stack top holds the values below, top first. Which row is the corrupted one that sspopchk should reject?",
    trace:
      "Shadow stack, top first:\n  [0] 0x4010\n  [1] 0x4000\n  [2] 0x3FF0\n\nNow imagine an attacker rewrote only the regular-stack copy.\nRestored ra from the regular stack: 0x4BAD\nShadow top still: 0x4010",
    options: [
      { id: "a", label: "No mismatch: 0x4010 still sits on the shadow stack" },
      { id: "b", label: "The restored ra 0x4BAD does not match shadow top 0x4010" },
      { id: "c", label: "Row [2] is wrong because 0x3FF0 is an older caller" },
      { id: "d", label: "sspopchk compares shadow row [1] with ra, so 0x4000 is the bug" },
    ],
    correctId: "b",
    explanation:
      "sspopchk checks the current top of the shadow stack against the link register the function is about to use. After the attack, ra is 0x4BAD and the shadow top is still 0x4010. That pair is the mismatch. Older rows are previous callers, not this return.",
  },
  {
    id: "store-vs-read",
    prompt:
      "Why does a normal store to a shadow-stack page fail, while a normal read from that same page is allowed?",
    options: [
      {
        id: "a",
        label: "Shadow pages are invisible, so both reads and writes always fail",
      },
      {
        id: "b",
        label:
          "Ordinary stores are blocked so attackers cannot rewrite the locked copy; ordinary loads are allowed so tools can inspect it",
      },
      {
        id: "c",
        label: "Reads fail and writes succeed, because the stack must stay secret",
      },
      {
        id: "d",
        label: "Only the kernel may read or write; user loads always fault",
      },
    ],
    correctId: "b",
    explanation:
      "The privileged spec and the Linux zicfiss notes agree: a shadow-stack page cannot be written by ordinary stores, which raises a store access fault. Loads are allowed, so a debugger or a future profiler can read the true saved return addresses. sspush is a special write that those pages do accept.",
  },
  {
    id: "leaf-skips",
    prompt: "Why can a true leaf function such as leafCalc skip sspush?",
    options: [
      {
        id: "a",
        label: "Leaves are untrusted, so the hardware ignores them",
      },
      {
        id: "b",
        label:
          "A leaf does not call anyone else, so it can keep the return address in the link register and never spill it",
      },
      {
        id: "c",
        label: "sspush only works in the kernel, and leaves always run in user mode",
      },
      {
        id: "d",
        label: "Leaves write the shadow stack with a normal store instead",
      },
    ],
    correctId: "b",
    explanation:
      "A leaf does not call anyone else, so the return address can stay in ra for the whole function. No spill means no shadow copy is required, and this lab’s leafCalc returns with a plain ret. In this Debugger, fib is still treated as non-leaf even when n < 2, so those base-case calls still get a push and a check.",
  },
  {
    id: "perf-no-fp",
    prompt:
      "This lab compares three unwind modes: frame-pointer walk, FPO (frame pointer omission) heuristics, and shadow-stack copy. The program was built with no frame pointers. Which mode is designed to stay accurate without frame pointers?",
    options: [
      { id: "a", label: "Frame-pointer walk — it invents tabs when they are missing" },
      { id: "b", label: "FPO heuristics — guessing is always exact" },
      {
        id: "c",
        label:
          "Shadow-stack copy — spilled return addresses are already listed, and ordinary loads may read them",
      },
      { id: "d", label: "None — without frame pointers a sample cannot name any caller" },
    ],
    correctId: "c",
    explanation:
      "A frame-pointer walk needs those tabs. FPO means the tabs were omitted, so a profiler falls back to harder unwinding. The shadow stack already stores spilled return addresses, and ordinary reads of those pages are allowed. Copying that list is the mode meant to stay accurate when frame pointers are gone. How a real perf build finds the shadow-stack base is still an open question for Lux.",
  },
  {
    id: "sspopchk-compares",
    prompt: "What does sspopchk compare?",
    options: [
      { id: "a", label: "The program counter with the stack pointer sp" },
      {
        id: "b",
        label:
          "The value loaded from the top of the shadow stack with the link register you name, usually the restored return address",
      },
      { id: "c", label: "Every regular-stack local with every shadow-stack local" },
      { id: "d", label: "The frame pointer with ssp" },
    ],
    correctId: "b",
    explanation:
      "sspopchk loads mem[ssp] and checks that it is bitwise equal to the source register, which may be x1 or x5. If they differ, the chip raises a software-check exception. ssp moves up only after a successful match.",
  },
  {
    id: "prctl-enables",
    prompt: "What does the shadow-stack prctl enable?",
    options: [
      {
        id: "a",
        label: "It rewrites the RISC-V ISA so every chip suddenly has zicfiss",
      },
      {
        id: "b",
        label:
          "It asks Linux to turn on shadow stacks for the current task, allocating the shadow stack if the CPU supports zicfiss",
      },
      { id: "c", label: "It compiles the program with frame pointers" },
      { id: "d", label: "It starts FireSim" },
    ],
    correctId: "b",
    explanation:
      "Linux documents PR_SET_SHADOW_STACK_STATUS as the request that enables shadow stacks for a task when the CPU supports zicfiss. The loader typically makes that request. prctl does not add instructions to the chip, and it does not launch a simulator. Do not memorize option numbers from a generated example; those numbers are an open question for Lux.",
  },
  {
    id: "ssp-after-return",
    prompt:
      "Follow-up arithmetic. After main→fib(3) and fib(3)→fib(2), ssp is 0x1FF0. fib(2) then returns successfully: sspopchk matches, and ssp moves. What is ssp just after that successful sspopchk?",
    options: [
      { id: "a", label: "0x1FF0 — a successful check leaves ssp still" },
      { id: "b", label: "0x1FF8 — sspopchk adds 8 after the match" },
      { id: "c", label: "0x2000 — both frames vanish at once" },
      { id: "d", label: "0x1FE8 — a return pushes one more entry" },
    ],
    correctId: "b",
    explanation:
      "A successful sspopchk pops one 8-byte entry, so ssp increases by 8. 0x1FF0 + 8 = 0x1FF8. main’s entry for the call to fib(3) is still on the shadow stack until fib(3) itself returns.",
  },
  {
    id: "who-may-write",
    prompt:
      "Which action is allowed to change a shadow-stack page in user code that has zicfiss enabled?",
    options: [
      { id: "a", label: "A normal sd store from the program" },
      { id: "b", label: "sspush of the link register" },
      { id: "c", label: "A CBO cache-block wipe of that page" },
      { id: "d", label: "Fetching instructions from the shadow-stack page" },
    ],
    correctId: "b",
    explanation:
      "Shadow-stack pages accept writes from the special shadow-stack operations, including sspush. Ordinary stores fault. Instruction fetch from those pages is also forbidden. That is why a normal store cannot plant a fake return address there.",
  },
];

function emptyQuiz(): QuizProgress {
  return { answers: {}, scores: { correct: 0, attempted: 0 }, completed: false };
}

function scoreFromAnswers(answers: Record<string, string>): QuizProgress["scores"] {
  let correct = 0;
  let attempted = 0;
  for (const q of QUIZZES) {
    const picked = answers[q.id];
    if (!picked) continue;
    attempted += 1;
    if (picked === q.correctId) correct += 1;
  }
  return { correct, attempted };
}

function loadPath(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(PATH_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, boolean>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function loadQuiz(): QuizProgress {
  try {
    const raw = localStorage.getItem(QUIZ_KEY);
    if (!raw) return emptyQuiz();
    const parsed = JSON.parse(raw) as Partial<QuizProgress>;
    const answers =
      parsed.answers && typeof parsed.answers === "object" ? parsed.answers : {};
    const scores = scoreFromAnswers(answers);
    return {
      answers,
      scores,
      completed: Boolean(parsed.completed) || scores.attempted === QUIZZES.length,
    };
  } catch {
    return emptyQuiz();
  }
}

function loadShakySpots(): ShakySpot[] {
  let teachback: Record<string, Confidence> = {};
  try {
    const raw = localStorage.getItem(TEACHBACK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        teachback = parsed as Record<string, Confidence>;
      }
    }
  } catch {
    teachback = {};
  }

  let quizRecord: Record<string, unknown> = {};
  try {
    const raw = localStorage.getItem(QUIZ_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const quizRaw = parsed as Record<string, unknown>;
        const derived: Record<string, unknown> = {};
        const answers = quizRaw.answers;
        if (answers && typeof answers === "object" && !Array.isArray(answers)) {
          const answerMap = answers as Record<string, unknown>;
          for (const q of QUIZZES) {
            const picked = answerMap[q.id];
            if (typeof picked === "string") {
              derived[q.id] = { correct: picked === q.correctId };
            } else if (picked && typeof picked === "object") {
              derived[q.id] = picked;
            }
          }
          for (const [key, value] of Object.entries(answerMap)) {
            if (!(key in derived)) derived[key] = value;
          }
        }
        for (const [key, value] of Object.entries(quizRaw)) {
          if (key !== "answers" && key !== "scores" && key !== "completed" && !(key in derived)) {
            derived[key] = value;
          }
        }
        quizRecord = derived;
      }
    }
  } catch {
    quizRecord = {};
  }

  return shakySpots(teachback, quizRecord);
}

export default function Learning() {
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [quiz, setQuiz] = useState<QuizProgress>(emptyQuiz);
  const [shaky, setShaky] = useState<ShakySpot[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setChecked(loadPath());
    setQuiz(loadQuiz());
    setShaky(loadShakySpots());
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(PATH_KEY, JSON.stringify(checked));
  }, [checked, ready]);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(QUIZ_KEY, JSON.stringify(quiz));
  }, [quiz, ready]);

  const doneCount = PATH_STEPS.filter((step) => checked[step.id]).length;
  const pathPct = Math.round((doneCount / PATH_STEPS.length) * 100);
  const quizPct =
    QUIZZES.length === 0
      ? 0
      : Math.round((quiz.scores.attempted / QUIZZES.length) * 100);

  function toggleStep(id: string) {
    setChecked((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function answerQuiz(questionId: string, optionId: string) {
    setQuiz((prev) => {
      if (prev.answers[questionId]) return prev;
      const answers = { ...prev.answers, [questionId]: optionId };
      const scores = scoreFromAnswers(answers);
      return {
        answers,
        scores,
        completed: scores.attempted === QUIZZES.length,
      };
    });
  }

  function resetQuiz() {
    const fresh = emptyQuiz();
    setQuiz(fresh);
    localStorage.setItem(QUIZ_KEY, JSON.stringify(fresh));
  }

  function refreshShakySpots() {
    setShaky(loadShakySpots());
  }

  function renderQuiz(question: QuizQuestion, index: number) {
    const picked = quiz.answers[question.id];
    const locked = Boolean(picked);
    const isCorrect = picked === question.correctId;
    return (
      <article className="learn-quiz" key={question.id}>
        <div className="learn-quiz-top">
          <h3>
            Q{index + 1}. {question.prompt}
          </h3>
        </div>
        {question.trace ? (
          <pre className="learn-trace">{question.trace}</pre>
        ) : null}
        <div className="learn-options">
          {question.options.map((option) => {
            let extra = "";
            if (locked && option.id === question.correctId) {
              extra = " is-correct";
            } else if (locked && option.id === picked) {
              extra = " is-wrong";
            }
            return (
              <button
                key={option.id}
                type="button"
                className={`learn-option${extra}`}
                disabled={locked}
                onClick={() => answerQuiz(question.id, option.id)}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        {locked ? (
          <div className={`learn-feedback ${isCorrect ? "ok" : "bad"}`}>
            {isCorrect ? "Correct. " : "Not quite. "}
            {question.explanation}
          </div>
        ) : null}
      </article>
    );
  }

  return (
    <div className="learning" id="learning">
      <header className="learn-hero">
        <h1>Learning path</h1>
        <p className="learn-lead">
          A plain-language tour of call stacks, locked return-address copies, and
          why a profiler might read that locked copy. Check steps off as you go.
          Your checks and quiz answers stay in this browser.
        </p>
        <p className="learn-muted">
          Badges use your CALAS background:{" "}
          <strong>Already know from CALAS (quick refresher)</strong> means skim it — you
          met this in DDCA/NEORV32.{" "}
          <strong>New for SLICE (focus here)</strong> means slow down — this is new.
        </p>
        <nav className="learn-jump" aria-label="Learning sections">
          <a href="#path">Guided path</a>
          <a href="#concepts">Concept cards</a>
          <a href="#quizzes">Quick Trace Check</a>
          <a href="#lux">Questions for Lux</a>
          <a href="#debugger">Debugger</a>
          <a href="#perf-lab">perf lab</a>
          <a href="#pipeline">Pipeline</a>
        </nav>
      </header>

      <section className="learn-section" id="path">
        <div className="learn-section-head">
          <div>
            <h2>1. Guided learning path</h2>
            <p className="learn-muted">
              Nine steps, in order. Each step has a goal, a time guess, and a
              jump link.
            </p>
          </div>
          <div>
            <p className="learn-muted">
              {doneCount} / {PATH_STEPS.length} checked
            </p>
            <div
              className="learn-progress"
              role="progressbar"
              aria-valuenow={pathPct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <span style={{ width: `${pathPct}%` }} />
            </div>
          </div>
        </div>
        <ol className="learn-path">
          {PATH_STEPS.map((step, index) => (
            <li
              key={step.id}
              className={`learn-step${checked[step.id] ? " is-done" : ""}`}
            >
              <input
                type="checkbox"
                checked={Boolean(checked[step.id])}
                onChange={() => toggleStep(step.id)}
                aria-label={`Mark step ${index + 1} done`}
              />
              <div>
                <h3>
                  {index + 1}. {step.title}
                </h3>
                <p>{step.goal}</p>
                <div className="learn-step-meta">
                  <CalasBadge tag={PATH_CALAS_TAG[step.id] ?? "new"} />
                  <span className="learn-chip">{step.minutes}</span>
                  <a className="learn-chip" href={step.href}>
                    {step.hrefLabel}
                  </a>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="learn-section" id="concepts">
        <div className="learn-section-head">
          <div>
            <h2>2. Plain-language concept cards</h2>
            <p className="learn-muted">
              Fourteen cards. Each one has a one-sentence version, a mental
              model, three “what it is not” notes, and a pipeline home.
            </p>
          </div>
        </div>
        <div className="learn-cards learn-cards--compact">
            {CONCEPTS.map((card) => (
              <article className="learn-card" key={card.id} id={`card-${card.id}`}>
                <h3>{card.title}</h3>
                <div className="learn-step-meta" style={{ marginTop: 0, marginBottom: "0.55rem" }}>
                  <CalasBadge tag={CONCEPT_CALAS_TAG[card.id] ?? "new"} />
                </div>
                <p className="learn-one">{card.oneSentence}</p>
                <h4>Mental model</h4>
                <p>{card.mentalModel}</p>
                <h4>What it is not</h4>
                <ul>
                  {card.notThis.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                <h4>Where it sits in the pipeline</h4>
                <p>{card.pipeline}</p>
              </article>
            ))}
        </div>
      </section>

      <section className="learn-section" id="quizzes">
        <div className="learn-section-head">
          <div>
            <h2>3. Quick Trace Check</h2>
            <p className="learn-muted">
              Four trace checks up front — pick once, read the explanation, keep
              going. The rest are tucked under “More practice traces” below (same
              progress). Progress uses localStorage key{" "}
              <code>shadow-stack-lab-quiz-progress-v1</code>.
            </p>
          </div>
          <div>
            <p className="learn-score">
              Score {quiz.scores.correct} / {QUIZZES.length}
            </p>
            <p className="learn-muted">
              Answered {quiz.scores.attempted} / {QUIZZES.length}
              {quiz.completed ? " · completed" : ""}
            </p>
            <div
              className="learn-progress"
              role="progressbar"
              aria-valuenow={quizPct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <span style={{ width: `${quizPct}%` }} />
            </div>
          </div>
        </div>
        <div className="learn-toolbar">
          <button type="button" className="learn-btn" onClick={resetQuiz}>
            Reset quiz progress
          </button>
        </div>
        {QUIZZES.slice(0, 4).map((question, index) => renderQuiz(question, index))}
        {QUIZZES.length > 4 ? (
          <details className="learn-more">
            <summary>More practice traces ({QUIZZES.length - 4} more)</summary>
            {QUIZZES.slice(4).map((question, index) => renderQuiz(question, index + 4))}
          </details>
        ) : null}
      </section>

      <section className="learn-section" id="shaky-spots">
        <div className="learn-section-head">
          <div>
            <h2>Shaky spots</h2>
            <p className="learn-muted">
              Prompts you marked Revisit and trace checks you missed, from this browser.
            </p>
          </div>
          <button type="button" className="learn-btn" onClick={refreshShakySpots}>
            Refresh
          </button>
        </div>
        {shaky.length === 0 ? (
          <p className="learn-muted">Nothing marked Revisit and no missed checks yet.</p>
        ) : (
          <ul className="learn-shaky-list">
            {shaky.map((spot, index) => (
              <li key={`${spot.label}-${spot.reason}-${index}`}>
                <strong>{spot.label}</strong> — {spot.reason}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="learn-section" id="lux">
        <div className="learn-section-head">
          <div>
            <h2>4. Open questions for Lux</h2>
            <p className="learn-muted">
              Verified notes sit apart from unknowns. If a number is not settled,
              this page does not invent one.
            </p>
          </div>
        </div>
        <div className="learn-lux">
          <details open>
            <summary>Verified details we can teach today</summary>
            <div className="learn-verified">
              <ul>
                <li>
                  <strong>zicfiss sspush / sspopchk.</strong> sspush stores the
                  link register at ssp minus the entry width, then lowers ssp,
                  and only if that store succeeds. sspopchk loads the top of the
                  shadow stack, compares it with x1 or x5, faults on mismatch,
                  and raises ssp only after a match. A leaf that never spills
                  the link register can skip sspush.
                </li>
                <li>
                  <strong>Shadow pages.</strong> Ordinary stores to a
                  shadow-stack page are write-restricted and fault. Ordinary
                  reads are allowed, which is why a trace tool can inspect the
                  locked copy.
                </li>
                <li>
                  <strong>Linux CONFIG_RISCV_USER_CFI.</strong> This kernel
                  option builds user-mode control-flow integrity support for
                  RISC-V, including the zicfiss shadow stack. User programs
                  still enable the feature through the documented prctl names,
                  such as PR_SET_SHADOW_STACK_STATUS.
                </li>
                <li>
                  <strong>ssp CSR.</strong> The unprivileged spec names ssp as
                  CSR 0x011.
                </li>
              </ul>
            </div>
          </details>

          <details open>
            <summary>Real open questions — ask Lux</summary>
            <div className="learn-unknown">
              <ul>
                <li>
                  <strong>prctl numbers.</strong> The Linux kernel header lists
                  GET / SET / LOCK as 74 / 75 / 76. Joonho’s generated example
                  lists 76 / 75 / 77. Those two lists disagree. Do not treat
                  either numeric triple as lab gospel until Lux confirms which
                  header the Spike kernel image actually ships.
                </li>
                <li>
                  <strong>Leaf handling in perf samples.</strong> A leaf may
                  keep its return address in ra and leave no shadow-stack entry.
                  It is not yet settled how a shadow-stack memcpy sample should
                  show that leaf, or whether the sampler must also record ra.
                </li>
                <li>
                  <strong>How perf finds the shadow-stack base.</strong> Copying
                  the shadow stack needs a start pointer and a length or end.
                  ssp marks the current top. The lab still needs Lux to say how
                  perf, or the kernel helper beside it, should discover the
                  other end of that stack.
                </li>
              </ul>
              <p className="learn-note">
                Ask Lux before coding these three items into the engine or the
                perf lab. Until then, teach the verified ISA and Linux names,
                and keep the unknowns labeled as unknowns.
              </p>
            </div>
          </details>
        </div>
      </section>
    </div>
  );
}
