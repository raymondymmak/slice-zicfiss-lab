import { useState } from 'react';
import './HardwareBridge.css';

type JourneyId = 'sspush' | 'sspopchk';
type StageId = 0 | 1 | 2 | 3 | 4;

type StageCopy = {
  id: StageId;
  name: string;
  short: string;
  tokenLabel: string;
  autoText: string;
  ddca: string;
  zicfiss: string;
  keyStage?: boolean;
};

type Journey = {
  id: JourneyId;
  path: string;
  asm: string;
  summary: string;
  stages: StageCopy[];
};

const STAGES: { id: StageId; name: string }[] = [
  { id: 0, name: 'Fetch' },
  { id: 1, name: 'Decode' },
  { id: 2, name: 'Execute' },
  { id: 3, name: 'Memory' },
  { id: 4, name: 'Writeback' },
];

const JOURNEYS: Journey[] = [
  {
    id: 'sspush',
    path: 'Call path',
    asm: 'sspush ra',
    summary:
      'On a non-leaf call the compiler emits sspush ra just before jal. Hardware copies the return address onto the shadow stack and moves ssp down by one slot — 8 bytes in this lab’s RV64 model.',
    stages: [
      {
        id: 0,
        name: 'Fetch',
        short: 'Bring sspush in from the instruction stream.',
        tokenLabel: 'sspush',
        autoText:
          'Fetch: the PC (program counter) points at sspush ra. Sequential fetch is PC+4 on RV32. RV64 still uses 32-bit instruction words, so sequential PC is also +4 — not +8. The +8 in this lab is the shadow-slot size, not the fetch stride. Compressed 16-bit ops would use PC+2.',
        ddca:
          'Same Fetch you already know: the PC holds the address of the next instruction, instruction memory (or the I-cache) returns that word, and the PC normally advances by the instruction width. On NEORV32 RV32I that width is 4 bytes, so PC+4. A 64-bit register file does not make instructions 8 bytes wide.',
        zicfiss:
          'zicfiss is the RISC-V shadow-stack extension. Fetch does not yet treat this word as special — it only delivers the 32-bit encoding of sspush. The ssp CSR (Control and Status Register) lives at address 0x011; Fetch does not read it. The new work starts in Decode. If a taken branch or jal later redirects the PC, this fetched sspush must be squashed like any other wrong-path instruction.',
      },
      {
        id: 1,
        name: 'Decode',
        short: 'Recognize a shadow-stack op and read ssp.',
        tokenLabel: 'sspush',
        autoText:
          'Decode: opcode / funct3 / funct7 do not match any DDCA Chapter 6 RV32I instruction. The decoder raises a shadow-stack-op signal and reads the ssp CSR at 0x011 so Execute can compute ssp−8. sspush may name only x1 (ra) or x5 (t0).',
        ddca:
          'Chapter 6 decode splits the 32-bit word into opcode, funct3, and funct7, then the control unit picks the ALU op, register reads, memory read/write, and writeback. Branches and jumps are control hazards: Decode may already be looking at the next sequential instruction while Execute is still deciding whether to redirect the PC. The pipeline stalls or flushes those younger instructions.',
        zicfiss:
          'sspush, sspopchk, ssrdp, and ssamoswap are not base RV32I Chapter 6 ops. The original control unit would treat their encodings as illegal or as unrelated SYSTEM/CSR space. New decode must (1) signal “this is a shadow-stack instruction,” (2) read the ssp CSR at 0x011, and (3) mark sspush as a shadow-stack store rather than a normal sd/sw. sspush and sspopchk accept only two link registers: x1 (ra) and x5 (t0). Any other rs is an illegal encoding. Access also requires the SSE (Shadow Stack Enable) bits: menvcfg.SSE for S-mode, senvcfg.SSE for U-mode. If those bits are clear, the encoding falls back to Zimop/Zcmop behaviour or raises illegal-instruction. If Execute redirects the PC, this decoded sspush is flushed before Memory writes the shadow page.',
      },
      {
        id: 2,
        name: 'Execute',
        short: 'ALU computes the new ssp = ssp − 8.',
        tokenLabel: 'sspush',
        autoText:
          'Execute: the ALU (arithmetic logic unit) forms the store address and the next ssp. In this lab’s RV64 model a push does ssp − 8. The value to store is ra, the return address in x1.',
        ddca:
          'Execute is the ALU / branch stage: add, subtract, compare, and decide whether a branch or jump redirects the PC. For a normal store the ALU computes base + offset. Nothing is written to architectural state yet — that waits for Writeback, and stores wait for Memory.',
        zicfiss:
          'For sspush the ALU path is “new ssp = ssp − 8” in the RV64 model this lab uses (RV32 would subtract 4). The store address is that new ssp; the stack grows down. The store data is ra. There is no compare on the call path — that belongs to sspopchk. A mispredicted jal or branch must not let this ssp−8 leak into the ssp CSR.',
      },
      {
        id: 3,
        name: 'Memory',
        short: 'TLB/PTE allow a shadow-stack write; D-cache takes the line.',
        tokenLabel: 'sspush',
        autoText:
          'Memory is the key stage. The TLB looks up the shadow-stack page. The PTE encoding R=0, W=1, X=0 allows this sspush write. A normal sd/sw to the same page would fault. The same D-cache path as DDCA Chapter 8 then writes the shadow line — there is no separate shadow-stack bus.',
        keyStage: true,
        ddca:
          'Chapter 7 Memory is the data-memory stage: loads read, stores write. Chapter 8 adds virtual memory: the TLB translates the virtual address and checks the PTE. A D-cache hit returns quickly; a miss walks out to the next level. Load-use hazards appear when a later instruction needs a value still coming back from Memory — the pipeline stalls or forwards. Capacity and conflict misses happen when working sets fight for the same cache sets.',
        zicfiss:
          'Shadow-stack pages reuse a previously reserved PTE encoding: R=0, W=1, X=0. That encoding is live only when menvcfg.SSE (and, for user pages, senvcfg.SSE) is set; otherwise it stays reserved. Only shadow-stack instructions may write the page (sspush, ssamoswap). A normal sd or sw traps — the lab’s ILLEGAL_STORE case. Normal loads stay allowed, so a profiler can memcpy the shadow copy. There is no separate memory bus: the same D-cache, TLB, and PTE walk from DDCA Chapter 8 serve this page. The PTE permission is the lock. Each non-leaf call dirties a second stack line, which raises capacity and conflict pressure versus a single stack. Store-to-load forwarding still applies if a later sspopchk reads the same slot before it leaves the store buffer.',
      },
      {
        id: 4,
        name: 'Writeback',
        short: 'Commit the new ssp CSR. sspush writes no rd.',
        tokenLabel: 'sspush',
        autoText:
          'Writeback: ssp is committed to ssp − 8. sspush does not write a general-purpose rd. If Memory had faulted, Writeback would not commit ssp — the CSR stays at the old value.',
        ddca:
          'Writeback is where a result becomes architectural: the register file rd port updates, or a CSR write commits. Faults discovered in Memory must squash Writeback so a faulting instruction cannot retire. Precise exceptions mean earlier instructions have finished and later ones have not written state.',
        zicfiss:
          'sspush commits the new ssp CSR value (old ssp − 8) to CSR 0x011. It does not write rd — ra stays in x1; the shadow copy lives in memory. ssrdp is the sibling that does write rd. On this call path a TLB/PTE deny or access fault wins over any CSR commit. There is no return-address compare on sspush, so software-check exception cause 18 is a return-path event.',
      },
    ],
  },
  {
    id: 'sspopchk',
    path: 'Return path',
    asm: 'sspopchk ra',
    summary:
      'On return the callee runs sspopchk ra just before ret. Hardware pops the shadow slot, compares it with ra, and only then lets ret jump. A mismatch becomes a control-protection fault; Linux reports SIGSEGV with si_code SEGV_CPERR.',
    stages: [
      {
        id: 0,
        name: 'Fetch',
        short: 'Bring sspopchk in just before ret.',
        tokenLabel: 'sspopchk',
        autoText:
          'Fetch: the PC points at sspopchk ra, the instruction the compiler placed immediately before ret. Sequential PC is still +4 on RV32 and RV64. The fetched word is sspopchk, not a base load or branch.',
        ddca:
          'Fetch is unchanged from the textbook pipeline: use PC, read the instruction word, propose PC+4. After a correct ret, Fetch will later chase the restored return address. Until sspopchk retires, that ret has not been allowed to redirect the PC.',
        zicfiss:
          'Fetch only supplies the sspopchk encoding. sspopchk, like sspush, names only x1 (ra) or x5 (t0). The contract is ordering: sspopchk must finish its check before ret may commit a control transfer. If Fetch runs ahead and pulls ret while sspopchk is still in Decode or Execute, those younger instructions stay speculative until the compare succeeds.',
      },
      {
        id: 1,
        name: 'Decode',
        short: 'Decode the check; read ssp; note the ra operand.',
        tokenLabel: 'sspopchk',
        autoText:
          'Decode: sspopchk is not a Chapter 6 RV32I op. Decode raises the shadow-stack-op signal, reads the ssp CSR at 0x011, and reads ra (or t0) so the later compare can use the live return address. Only x1 and x5 are legal.',
        ddca:
          'Decode still splits opcode / funct3 / funct7 and reads the register file. A following ret is a control instruction: it will want the PC redirected to ra. Control-hazard logic must treat “sspopchk then ret” as a pair — ret’s redirect is trustworthy only after the check.',
        zicfiss:
          'Same new decode signalling as sspush: shadow-stack op, ssp CSR 0x011 read, SSE enable bits checked. sspopchk also names ra (x1) or t0 (x5), the return address the ordinary stack restored. ssrdp would decode as “read ssp into rd”; ssamoswap as an atomic shadow-stack swap. None of these match the Chapter 6 tables. A faulting or redirected older instruction must squash this Decode.',
      },
      {
        id: 2,
        name: 'Execute',
        short: 'Prepare the pop address; the compare waits on the load.',
        tokenLabel: 'sspopchk',
        autoText:
          'Execute: the ALU forms the shadow-slot address from ssp. The pop reads the top slot, then ssp will rise by 8. The compare “shadow value vs ra” cannot finish until Memory returns the loaded word — a classic load-use wait.',
        ddca:
          'Execute computes addresses and ALU results. A compare needs both inputs. If one input is a load, the compare cannot finish in the same cycle the load address is formed — that is the load-use hazard. A following ret is a jump whose target is ra.',
        zicfiss:
          'sspopchk’s Execute work is: form the address of the top shadow slot from ssp, and hold ra as the expected value. The “popped shadow vs ra” mismatch detect happens once Memory returns the load. ssp + 8 (RV64 model) is the candidate new ssp, but it must not commit if the compare fails. This is the return-path twin of sspush’s ssp − 8.',
      },
      {
        id: 3,
        name: 'Memory',
        short: 'Load the shadow slot; PTE allows the read; D-cache supplies the line.',
        tokenLabel: 'sspopchk',
        autoText:
          'Memory is the key stage. sspopchk loads the top shadow slot. The TLB/PTE check allows this shadow-stack read, and still allows ordinary loads for profiler memcpy. The D-cache returns the saved return address. A following compare sees a load-use stall unless forwarding covers it.',
        keyStage: true,
        ddca:
          'Memory performs the data-cache read. The TLB translates ssp’s page and the PTE must allow a load. D-cache hit versus miss dominates the latency. Load-use: the compare needs the loaded word; forwarding from Memory/Writeback or a stall covers it. Two stacks mean two hot lines — capacity and conflict misses show up here first when you measure overhead.',
        zicfiss:
          'sspopchk’s memory traffic is the load of the saved return address from the same D-cache/TLB path as any other load — DDCA Chapter 8, not a second bus. PTE encoding R=0, W=1, X=0: shadow-stack instructions may access the page; normal sd/sw still fault; normal loads remain legal so perf can copy the shadow stack. After the load, hardware compares that value with ra. The shadow line may already be warm from the matching sspush, or the callee may have evicted it — that miss is real overhead, and Spike will never show it. This lab does not quote a measured miss rate.',
      },
      {
        id: 4,
        name: 'Writeback',
        short: 'Match: commit ssp+8. Mismatch: control-protection fault.',
        tokenLabel: 'sspopchk',
        autoText:
          'Writeback: if the popped shadow value equals ra, ssp commits to ssp+8 and ret may proceed. If they differ, the hart raises a software-check exception, cause 18, with xtval=3 (shadow-stack fault). Linux delivers SIGSEGV with si_code SEGV_CPERR, and the lab trace stops before ret.',
        ddca:
          'Writeback would normally write rd or retire a store. Precise exceptions require that a faulting instruction not update architectural state, and that younger instructions not retire. A control instruction such as ret must not redirect the PC if an older instruction faulted.',
        zicfiss:
          'On a match, ssp CSR 0x011 commits to ssp+8 and sspopchk writes no rd. On a mismatch, the hart raises software-check exception cause 18 with xtval=3. That exception is lower priority than a load access-fault on the shadow slot. Linux maps the delivered fault to SIGSEGV with si_code SEGV_CPERR. The fault blocks ret and blocks the ssp increment. A Memory PTE fault would have been reported even earlier. After a clean check, ret may jump to the verified ra.',
      },
    ],
  },
];

const COMPARE_ROWS: {
  name: string;
  kind: string;
  body: string;
}[] = [
  {
    name: 'NEORV32',
    kind: '5-stage VHDL, DDCA-like',
    body:
      'In-order Fetch → Decode → Execute → Memory → Writeback, close to the Chapter 7 diagram you already ran in VHDL. A teaching port would add the same hooks: Decode for the new ops, an ssp CSR, Memory PTE checks, Writeback commit. Use it as the mental model, then map those stages onto Rocket.',
  },
  {
    name: 'Rocket',
    kind: 'In-order Chisel — closest to DDCA Ch.7',
    body:
      'Rocket is an in-order RISC-V core written in Chisel. It is the nearest production cousin of the five-stage DDCA Chapter 7 picture: Decode recognizes sspush/sspopchk, Execute forms ssp−8 or the pop address, Memory talks to TLB and D-cache, Writeback commits ssp CSR 0x011 or takes the fault. ssp updates stay in pipeline order. Measure extra cycles per call/return here first. Cycle counts from a Rocket simulation are measurements; this page does not invent them.',
  },
  {
    name: 'BOOM',
    kind: 'OoO superscalar',
    body:
      'BOOM is out-of-order and superscalar: later instructions may start before earlier ones finish, then retire in order from the ROB (Reorder Buffer). A return may be predicted before sspopchk’s compare has finished, so ssp needs a speculative checkpoint and recovery on a ROB mispredict. Rapid sspush/sspopchk pairs depend on store-buffer forwarding of the shadow slot. The second stack is a second L1D (Level-1 Data cache) stream beside the normal stack. Same architectural rules as Rocket; harder timing. Start measurements on Rocket. The checkpoint, forwarding, and L1D notes are microarchitectural expectations, not FireSim numbers.',
  },
];

function clampStage(index: number): StageId {
  if (index <= 0) return 0;
  if (index >= 4) return 4;
  return index as StageId;
}

export default function HardwareBridge() {
  const [journeyId, setJourneyId] = useState<JourneyId>('sspush');
  const [stageIndex, setStageIndex] = useState<StageId>(0);

  const journey = JOURNEYS.find((item) => item.id === journeyId) ?? JOURNEYS[0];
  const stage = journey.stages[stageIndex];
  const atCallEnd = journey.id === 'sspush' && stageIndex === 4;
  const atReturnEnd = journey.id === 'sspopchk' && stageIndex === 4;

  const selectJourney = (id: JourneyId) => {
    setJourneyId(id);
    setStageIndex(0);
  };

  const goTo = (index: number) => {
    setStageIndex(clampStage(index));
  };

  const stepForward = () => {
    if (stageIndex < 4) {
      goTo(stageIndex + 1);
      return;
    }
    if (journey.id === 'sspush') {
      setJourneyId('sspopchk');
      setStageIndex(0);
    }
  };

  const stepBack = () => {
    if (stageIndex > 0) {
      goTo(stageIndex - 1);
      return;
    }
    if (journey.id === 'sspopchk') {
      setJourneyId('sspush');
      setStageIndex(4);
    }
  };

  const resetWalk = () => {
    setJourneyId('sspush');
    setStageIndex(0);
  };

  return (
    <section id="hardware-bridge" className="hb-root" aria-labelledby="hb-title">
      <header className="hb-header">
        <h2 id="hb-title">Hardware Bridge: DDCA 5-stage pipeline → Rocket + zicfiss</h2>
        <p className="hb-intro">
          The seven layers above end at Rocket / BOOM RTL and FireSim. This stretch stays in the
          same scroll: walk one instruction through the DDCA Chapter 7 pipeline you already know —
          Fetch, Decode, Execute, Memory, Writeback — and see where zicfiss hooks in. DDCA is
          Digital Design and Computer Architecture. zicfiss is the RISC-V shadow-stack extension.
          Words used below: CSR (Control and Status Register — ssp, the shadow-stack pointer, is
          CSR 0x011), PTE (Page Table Entry), TLB (Translation Lookaside Buffer), SSE (Shadow
          Stack Enable bits in menvcfg and senvcfg), and OoO (Out-of-Order).
        </p>
      </header>

      <p className="hb-path-line">
        Walk the call path, then the return path, in that order.{' '}
        <button
          type="button"
          className={'hb-path' + (journey.id === 'sspush' ? ' hb-path--current' : '')}
          aria-pressed={journey.id === 'sspush'}
          onClick={() => selectJourney('sspush')}
        >
          sspush ra
        </button>
        {' · '}
        <button
          type="button"
          className={'hb-path' + (journey.id === 'sspopchk' ? ' hb-path--current' : '')}
          aria-pressed={journey.id === 'sspopchk'}
          onClick={() => selectJourney('sspopchk')}
        >
          sspopchk ra
        </button>
      </p>
      <p className="hb-journey-summary">{journey.summary}</p>

      <div className="hb-controls">
        <button
          type="button"
          className="hb-btn"
          onClick={stepBack}
          disabled={journey.id === 'sspush' && stageIndex === 0}
        >
          Back
        </button>
        <button
          type="button"
          className="hb-btn hb-btn--primary"
          onClick={stepForward}
          disabled={atReturnEnd}
        >
          {atCallEnd ? 'Step to return path' : 'Step'}
        </button>
        <button type="button" className="hb-btn" onClick={resetWalk}>
          Reset
        </button>
        <p className="hb-step-status" aria-live="polite">
          {journey.path} · {journey.asm} · {stage.name} ({stageIndex + 1} of 5)
        </p>
      </div>

      <div className="hb-pipe" aria-label="Five-stage pipeline">
        <div
          className="hb-token"
          style={{ ['--hb-stage' as string]: String(stageIndex) }}
          aria-hidden="true"
        >
          <span className="hb-token">{stage.tokenLabel}</span>
        </div>
        <ol className="hb-stages">
          {STAGES.map((item) => {
            const selected = item.id === stageIndex;
            const passed = item.id < stageIndex;
            return (
              <li key={item.id} className="hb-stage-item">
                {item.id > 0 ? (
                  <span className="hb-stage-arrow" aria-hidden="true">
                    →
                  </span>
                ) : null}
                <button
                  type="button"
                  className={
                    'hb-chip' +
                    (selected ? ' hb-chip--current' : '') +
                    (passed ? ' hb-chip--passed' : '') +
                    (item.id === 3 ? ' hb-chip--key' : '')
                  }
                  aria-pressed={selected}
                  aria-current={selected ? 'step' : undefined}
                  onClick={() => goTo(item.id)}
                >
                  <span className="hb-chip-index">{item.id + 1}</span>
                  <span className="hb-chip-name">{item.name}</span>
                  {item.id === 3 ? <span className="hb-chip-key">key</span> : null}
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <p className="hb-auto" aria-live="polite">
        {stage.autoText}
      </p>

      <article
        className={'hb-detail' + (stage.keyStage ? ' hb-detail--key' : '')}
        aria-labelledby="hb-detail-title"
      >
        <div className="hb-detail-head">
          <p className="hb-detail-label">
            {journey.path} · {journey.asm}
          </p>
          <h3 id="hb-detail-title">
            {stage.name}
            {stage.keyStage ? ' · key stage' : ''}
          </h3>
          <p className="hb-detail-short">{stage.short}</p>
        </div>
        <div className="hb-columns">
          <section className="hb-col hb-col--ddca" aria-labelledby="hb-ddca-title">
            <h4 id="hb-ddca-title">DDCA Ch.7 refresher (you know this)</h4>
            <p>{stage.ddca}</p>
          </section>
          <section className="hb-col hb-col--hook" aria-labelledby="hb-hook-title">
            <h4 id="hb-hook-title">zicfiss hook (new)</h4>
            <p>{stage.zicfiss}</p>
          </section>
        </div>
      </article>

      <section className="hb-compare" aria-labelledby="hb-compare-title">
        <h3 id="hb-compare-title">Where the same five stages show up in real cores</h3>
        <p className="hb-compare-lead">
          NEORV32 is the DDCA-shaped core you already know. Rocket is the closest in-order Chisel
          cousin. BOOM is the OoO superscalar. Spike, the ISA simulator from the layers above, runs
          sspush and sspopchk correctly and reports faults, but it has no pipeline, no TLB walk
          timing, and no D-cache — Spike has none of the cycle cost.
        </p>
        <div className="hb-compare-list">
          {COMPARE_ROWS.map((row) => (
            <article key={row.name} className="hb-compare-row">
              <h4>
                {row.name}
                <span className="hb-compare-kind">{row.kind}</span>
              </h4>
              <p>{row.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="hb-contrast" aria-labelledby="hb-contrast-title">
        <h3 id="hb-contrast-title">What zicfiss is, and what it is not</h3>
        <p className="hb-contrast-lead">
          Two contrasts keep the pipeline story honest. The first is architectural:
          backward-edge versus forward-edge control-flow integrity. The second is
          architectural versus microarchitectural: a protected return stack versus a
          branch-predictor cache of return addresses.
        </p>
        <div className="hb-table-wrap">
          <table className="hb-table">
            <caption>
              Architectural contrast. zicfilp landing-pad faults use software-check
              xtval=2; zicfiss shadow-stack faults use xtval=3.
            </caption>
            <thead>
              <tr>
                <th scope="col">Mechanism</th>
                <th scope="col">Protects</th>
                <th scope="col">Hardware check</th>
                <th scope="col">What a profiler sees</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">zicfiss (backward-edge)</th>
                <td>Returns. The callee must jump back to the address the caller saved.</td>
                <td>
                  sspush on the call, sspopchk on the return. Mismatch: software-check
                  cause 18, xtval=3.
                </td>
                <td>
                  The shadow stack is a readable return-address stack. Leaf frames
                  still need PC and ra.
                </td>
              </tr>
              <tr>
                <th scope="row">zicfilp (forward-edge)</th>
                <td>
                  Indirect calls and jumps. The target must be a landing pad (lpad),
                  not an arbitrary instruction in the middle of a function.
                </td>
                <td>
                  The hart tracks an expected landing-pad label. A missing or wrong
                  lpad raises software-check with xtval=2.
                </td>
                <td>
                  Landing pads do not record a call chain. They police where an
                  indirect transfer may land.
                </td>
              </tr>
              <tr>
                <th scope="row">Architectural shadow stack</th>
                <td>The committed return-address history for this privilege mode.</td>
                <td>
                  ssp CSR 0x011 plus shadow-stack pages (PTE R=0, W=1, X=0). Ordinary
                  stores cannot rewrite the history.
                </td>
                <td>
                  Kernel memcpy of those pages is a valid unwind source, subject to
                  the leaf and prologue edge cases in the Perf Lab.
                </td>
              </tr>
              <tr>
                <th scope="row">Microarchitectural RAS</th>
                <td>
                  Nothing architectural. The Return Address Stack is a branch
                  predictor that guesses the next ret target.
                </td>
                <td>
                  Speculative and overwritten. A wrong RAS guess is repaired by the
                  pipeline; it does not raise SIGSEGV.
                </td>
                <td>
                  Not a security log and not a sample payload. Do not unwind from
                  predictor state.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="hb-contrast-note">
          Simplified on purpose: this lab’s five-stage walk is a teaching pipeline.
          Rocket and BOOM keep the same architectural checks with different timing.
          RAS depth, ROB size, and store-buffer latency vary by core. Quote those
          figures from a FireSim run.
        </p>
      </section>

      <aside className="hb-firesim" aria-labelledby="hb-firesim-title">
        <h3 id="hb-firesim-title">Then FireSim counts the cycles</h3>
        <p>
          FireSim runs Rocket or BOOM RTL on FPGA machines and is cycle-accurate: every stall,
          TLB check, and D-cache miss on the shadow line is counted. That is where zicfiss timing
          overhead becomes a real number — extra cycles per call/return, cache pressure from the
          second stack, and, on BOOM, replay after a failed check. Spike answers “did the check
          fire?” FireSim answers “how many cycles did the check cost?” Memory is usually the stage
          that moves that count.
        </p>
      </aside>
    </section>
  );
}
