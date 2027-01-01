import "./CalasBridge.css";

type BridgeRow = {
  id: string;
  title: string;
  calas: string;
  slice: string;
  soWhat: string;
};

const ROWS: BridgeRow[] = [
  {
    id: "isa",
    title: "The chip core: 32-bit bare metal → 64-bit + shadow stack",
    calas:
      "NEORV32: a soft RV32I core (32-bit RISC-V Integer instruction set) running bare-metal — your code talks straight to the hardware. One return-address register (ra), one stack pointer (sp).",
    slice:
      "RV64 + zicfiss (the RISC-V Instruction Set Architecture extension for shadow stacks): 64-bit addresses, +8-byte shadow entries (versus a 4-byte RV32 entry as in DDCA), a new ssp CSR (Control and Status Register — a special hardware register), the instructions sspush / sspopchk / ssrdp / ssamoswap, and privilege levels U/S/M (User / Supervisor / Machine mode).",
    soWhat:
      "So what changes: ra still points home, but non-leaf calls now make a second, hardware-only copy of ra on the shadow stack.",
  },
  {
    id: "memory-os",
    title: "Memory map: fixed addresses → Linux virtual memory",
    calas:
      "neorv32.ld (the linker script) pins a static map: DMEM (on-chip data memory) at 0x8000_0000 and DDR3 (Double Data Rate 3 memory) at 0x9000_0000. You run make clean_all exe to build neorv32_exe.bin, then send it over UART (Universal Asynchronous Receiver-Transmitter, the serial link) to the UART bootloader on a PYNQ-Z2 board.",
    slice:
      "Linux virtual memory: addresses are translated per process, CONFIG_RISCV_USER_CFI (the kernel switch for RISC-V user-mode Control-Flow Integrity) is enabled, and prctl (the Linux process-control request) asks the kernel to allocate a protected shadow-stack region for each process.",
    soWhat:
      "So what changes: no fixed map to memorize — the kernel hands each program its own protected shadow region at startup.",
  },
  {
    id: "pte",
    title: "Protection: PTE/TLB permissions → shadow-stack page trick",
    calas:
      "DDCA Ch8: a PTE (Page Table Entry — the table row that maps a virtual page to a physical page and its permissions) and the TLB (Translation Lookaside Buffer — the fast cache of recent PTEs) decide who may read or write a page.",
    slice:
      "The same idea, aimed at one special kind of page (shadow-stack PTE encoding): normal sd/sw stores (store doubleword / store word on RV64) fault, sspush/sspopchk succeed, and normal loads are allowed — so perf can memcpy (copy memory) the shadow stack to read it.",
    soWhat:
      "So what changes: the permission bit is the lock — writable only by shadow-stack instructions, readable by tools like perf.",
  },
  {
    id: "cache",
    title: "Cache cost: misses you already know → why shadow stacks aren't free",
    calas:
      "DDCA Ch8 caches: compulsory misses (first touch of a line), capacity misses (the cache is simply too small), and conflict misses (lines fight over the same cache slot), plus write-back (dirty lines are written to memory later, not instantly).",
    slice:
      "Every non-leaf call adds an extra write to a second memory region. That write competes for L1D (Level-1 Data cache) lines with the normal stack, adding write-back and capacity pressure on top of the misses you already know.",
    soWhat:
      "So what changes: safety is not free — the second stack costs extra cache traffic on every non-leaf call.",
  },
  {
    id: "simulation",
    title: "Waiting on hardware: bitstream builds → Spike",
    calas:
      "make + UART + a Vivado bitstream wait: change the VHDL (hardware description language), rebuild the bitstream (the FPGA configuration file), reprogram the board, then watch the UART console. Slow, but it is real silicon (even if soft-core).",
    slice:
      "Spike, the RISC-V ISA simulator: a fast software model that runs the same instructions with no board, no bitstream, and — important caveat — no cycle timing (it gets instruction results right, not how many clock cycles they take).",
    soWhat:
      "So what changes: iterate in seconds on Spike to learn the instructions; save the slow hardware runs for timing questions.",
  },
  {
    id: "rtl",
    title: "The core in hardware: NEORV32 VHDL → Rocket + BOOM in Chipyard",
    calas:
      "NEORV32 in VHDL: a 5-stage in-order pipeline you built and ran in Vivado (Xilinx's FPGA tool) on the PYNQ-Z2 — close in spirit to the simple pipelined datapath from DDCA Ch7.",
    slice:
      "Rocket (in-order, closest to DDCA Ch7) and BOOM (OoO — Out-of-Order — superscalar: it starts later instructions early and issues several per cycle), both written in Chisel (a hardware-construction language) inside Chipyard, the open FPGA research platform that assembles them.",
    soWhat:
      "So what changes: same ISA story, bigger cores — Rocket for the textbook pipeline, BOOM when you want modern out-of-order speed.",
  },
  {
    id: "doom-firesim",
    title: "The big demo: DOOM on the board → FireSim in lab/cloud",
    calas:
      "DOOM on the PYNQ-Z2: the Zynq chip splits into the ARM PS (Processing System — the hard ARM cores running Linux) plus PL (Programmable Logic — the FPGA fabric). Graphics data flows over AXI (the on-chip bus): m_axi → SmartConnect → S_AXI_HP0 → DDR3 memory.",
    slice:
      "FireSim on lab or cloud FPGAs (Field-Programmable Gate Arrays): cycle-accurate timing of the whole Rocket/BOOM system, fast enough for long runs — so you can measure the true overhead of shadow stacks versus frame pointers.",
    soWhat:
      "So what changes: DOOM proved the board could run real software; FireSim tells you what the shadow stack actually costs, cycle by cycle.",
  },
];

export default function CalasBridge() {
  return (
    <section className="calas-bridge" id="calas-bridge" aria-labelledby="calas-bridge-title">
      <header className="calas-bridge-head">
        <h2 className="calas-bridge-title" id="calas-bridge-title">
          1. Where you&apos;re starting from (CALAS → SLICE in 60 seconds)
        </h2>
        <p className="calas-bridge-lead">
          Most of this lab is CALAS ideas you already own — NEORV32 on the PYNQ-Z2
          and DDCA (Digital Design and Computer Architecture) Ch6–Ch8. Only a
          handful of pieces are genuinely new. Skim the left column; focus on
          the right.
        </p>
        <div className="calas-bridge-summary">
          <div className="calas-bridge-summary-card is-calas">
            <h3>Already know (CALAS) — quick refresher</h3>
            <ul>
              <li>NEORV32 RV32I bare-metal core: <code>jal</code>/<code>ra</code>/<code>sp</code>, <code>lw</code>/<code>sw</code>.</li>
              <li>DDCA Ch6 calls &amp; returns · Ch7 pipeline basics · Ch8 caches, TLB, virtual memory, PTEs.</li>
              <li><code>neorv32.ld</code> static map (DMEM <code>0x8000_0000</code> / DDR3 <code>0x9000_0000</code>), <code>make clean_all exe</code> → bootloader over UART on PYNQ-Z2.</li>
            </ul>
          </div>
          <div className="calas-bridge-summary-card is-slice">
            <h3>New for SLICE — focus here</h3>
            <ul>
              <li>RV64 + zicfiss: <code>ssp</code> CSR, <code>sspush</code>/<code>sspopchk</code>, +8-byte shadow entries.</li>
              <li>Linux virtual memory + <code>CONFIG_RISCV_USER_CFI</code> + <code>prctl</code>: a protected shadow region per process.</li>
              <li>Spike to learn fast · Rocket/BOOM in Chipyard · FireSim to measure true overhead vs frame pointers.</li>
            </ul>
          </div>
        </div>
        <p className="calas-bridge-lead calas-bridge-rows-lead">
          The same bridge, row by row — each row ends with the one thing that changes:
        </p>
        <div className="calas-bridge-acronyms" aria-label="Acronyms used on this page">
          <span>
            <strong>PTE</strong> Page Table Entry
          </span>
          <span>
            <strong>CSR</strong> Control and Status Register
          </span>
          <span>
            <strong>L1D</strong> Level-1 Data cache
          </span>
          <span>
            <strong>OoO</strong> Out-of-Order
          </span>
        </div>
      </header>

      <div className="calas-bridge-colheads" aria-hidden="true">
        <span className="calas-bridge-colhead is-calas">What you already know (CALAS)</span>
        <span className="calas-bridge-arrow-head">→</span>
        <span className="calas-bridge-colhead is-slice">What&apos;s new here (SLICE)</span>
      </div>

      <ol className="calas-bridge-rows">
        {ROWS.map((row, index) => (
          <li className="calas-bridge-row" key={row.id}>
            <h3 className="calas-bridge-row-title">
              <span className="calas-bridge-row-num" aria-hidden="true">
                {index + 1}
              </span>
              {row.title}
            </h3>
            <div className="calas-bridge-cells">
              <p className="calas-bridge-cell is-calas">
                <span className="calas-bridge-cell-label">CALAS</span>
                {row.calas}
              </p>
              <span className="calas-bridge-arrow" aria-hidden="true">
                →
              </span>
              <p className="calas-bridge-cell is-slice">
                <span className="calas-bridge-cell-label">SLICE</span>
                {row.slice}
              </p>
            </div>
            <p className="calas-bridge-sowhat">{row.soWhat}</p>
          </li>
        ))}
      </ol>

      <p className="calas-bridge-foot">
        Reading tip: left column = quick refresher, right column = where to focus.
        The Learning cards use the same split — look for the{" "}
        <em>Already know from CALAS</em> and <em>New for SLICE</em> badges there.
      </p>
    </section>
  );
}
