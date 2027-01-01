/**
 * Primary reading map for the Shadow-Stack Lab research frontier.
 *
 * Titles follow the assignment labels exactly: no invented years,
 * venues, or page numbers. Progress is a plain id → checked map
 * stored under READING_KEY.
 */

export const READING_KEY='shadow-stack-lab-reading-v1';

export interface Reading{id:string;title:string;detail:string;extract:string}

export const READINGS:Reading[]=[
  {
    id:'r1',
    title:'RISC-V Control-Flow Integrity (zicfiss/zicfilp) Specification',
    detail:
      'The ISA rules for backward-edge shadow stacks (zicfiss) and forward-edge landing pads (zicfilp): sspush / sspopchk, the ssp CSR, shadow-stack page encodings, and the software-check trap.',
    extract:
      'ssp CSR, PTE R=0,W=1,X=0, exception causes 18/xtval.',
  },
  {
    id:'r2',
    title:
      'Linux Kernel RISC-V User CFI Documentation (Documentation/arch/riscv/zicfiss.rst & prctl headers)',
    detail:
      'How Linux exposes user shadow stacks: CONFIG_RISCV_USER_CFI, the PR_*_SHADOW_STACK_STATUS prctls, shadow-stack VMAs, and signal-frame restore. Check the prctl headers of the kernel you actually build.',
    extract:
      'ABI constants 74/75/76 vs example 76/75/77, VMA/signal rules.',
  },
  {
    id:'r3',
    title:"Joonho Whangbo's Shadow-Stack Sampling Profiler Writeup",
    detail:
      'The project writeup for using zicfiss shadow stacks to unwind sampling profilers by memcpy. URL: https://joonho3020.github.io/shadow-stack-profiler/',
    extract:
      'baseline architecture + what proof Spike can/cannot give.',
  },
  {
    id:'r4',
    title:
      'Abadi et al., "Control-Flow Integrity: Principles, Implementations, and Applications"',
    detail:
      'The CFI paper that separates forward-edge from backward-edge control transfers and introduces a protected shadow call stack as the backward-edge complement to a static CFG.',
    extract:
      'backward vs forward edge definitions, shadow stack origin.',
  },
  {
    id:'r5',
    title:
      'Google-Wide Profiling (GWP): A Continuous Profiling Infrastructure for Data Centers',
    detail:
      'A fleet-scale continuous profiler: sample a subset of machines, keep per-machine overhead small, and still recover stacks that operators can trust.',
    extract:
      'why <1-2% overhead + accurate stacks at fleet scale.',
  },
  {
    id:'r6',
    title:'FireSim (ISCA) & Chipyard Documentation',
    detail:
      'FireSim is FPGA-accelerated, cycle-exact full-system simulation. Chipyard documents the Spike / Verilator / FireSim split used to bring up RISC-V hardware and software.',
    extract:
      'deterministic FPGA sim vs Spike inaccuracy / Verilator slowness for Linux+perf sweeps.',
  },
  {
    id:'r7',
    title:'SLICE Lab Profiling Papers (e.g. TACIT / CHIA / ATT)',
    detail:
      'SLICE Lab work on hardware/software CPU profiling and co-design. Ask Lux for the exact PDFs/links to read next.',
    extract:'ask Lux.',
  },
];

export type ReadState=Record<string,boolean>

export function toggleReading(state:ReadState,id:string):ReadState{
  return {...state,[id]:!state[id]};
}

export function readingProgress(state:ReadState):{read:number;total:number}{
  let read=0;
  for(const item of READINGS){
    if(state[item.id]) read+=1;
  }
  return {read,total:READINGS.length};
}
