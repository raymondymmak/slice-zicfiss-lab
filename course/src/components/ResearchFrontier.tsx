import { useEffect, useState } from 'react';
import {
  READING_KEY,
  READINGS,
  readingProgress,
  toggleReading,
  type ReadState,
} from '../engine/reading';
import './ResearchFrontier.css';

const JOONHO_URL = 'https://joonho3020.github.io/shadow-stack-profiler/';

const LANDSCAPE_ROWS: {
  name: string;
  overhead: string;
  fidelity: string;
  silicon: string;
  wins: string;
}[] = [
  {
    name: 'PC sampling',
    overhead:
      'Low at modest rates: a timer or PMU interrupt plus a short kernel path. Cost climbs if each sample must unwind a deep stack in software.',
    fidelity:
      'A snapshot of the program counter, optionally a rebuilt call chain. Rare stacks between samples are missed. Unwind quality depends on frame pointers, DWARF, or guesses.',
    silicon:
      'Almost none beyond a timer and a basic PMU. The heavy work is software.',
    wins:
      'Wins when the question is “where is time going?” at fleet or laptop scale and a reconstructed stack is good enough.',
  },
  {
    name: 'Shadow-Stack zicfiss sampling',
    overhead:
      'Pays extra writes on non-leaf calls (sspush / sspopchk) for the whole run, then a cheap memcpy of the protected return-address stack at sample time. This lab’s overhead figures are analytical, not measured.',
    fidelity:
      'Spilled return addresses are listed in order and ordinary loads may read them, so the chain of non-leaf callers can stay exact even when frame pointers are omitted. A leaf that kept ra in a register still needs PC and ra.',
    silicon:
      'Needs zicfiss: ssp CSR, sspush / sspopchk, and shadow-stack PTEs. Smaller than a full trace unit; more than a software-only sampler.',
    wins:
      'Wins when the profiler must stay accurate under FPO and the chip already (or can) keep a protected return stack for security.',
  },
  {
    name: 'Hardware Branch Recording (Intel LBR, ARM BRBE)',
    overhead:
      'Low at sample time: the last N taken branches already sit in on-core buffers, so the kernel copies a short hardware log instead of walking memory.',
    fidelity:
      'Recent control-flow edges, not a full unbounded call stack. Depth is the buffer size. Good for the last branches; weak for a deep caller chain unless software still unwinds.',
    silicon:
      'A modest set of branch-record registers or a small buffer on the core.',
    wins:
      'Wins when you need the last taken branches with little sample-time work, and a bounded history is enough.',
  },
  {
    name: 'Instruction-Based Sampling (AMD IBS, ARM SPE, Intel PEBS)',
    overhead:
      'Event-based: the core tags selected instructions or ops and later writes a sample record. Overhead tracks the sample rate and how rich each record is.',
    fidelity:
      'The sampled instruction plus hardware context (latency, data source, and similar fields, depending on the unit). Stronger attribution than a bare PC; still a sample, not a continuous movie.',
    silicon:
      'Dedicated sampling logic in the pipeline / PMU, more than a timer, less than a full trace encoder.',
    wins:
      'Wins when the question is why an instruction stalled, not only which function was on the stack.',
  },
  {
    name: 'Full-speed execution tracing (Intel PT, RISC-V N-Trace / E-Trace)',
    overhead:
      'The core can run near full speed while a compressed control-flow stream is written out. Cost shows up as trace bandwidth, buffer memory, and offline decode — not as a heavy per-sample unwind.',
    fidelity:
      'A continuous control-flow record: branches, calls, returns, often with optional timestamps. Highest fidelity of the five; analysis is a decode problem.',
    silicon:
      'A trace encoder, on-chip or system buffers, and a path off the core. Largest silicon and system cost of this list.',
    wins:
      'Wins when you need the whole control-flow history (or precise timing of that history), and you can afford the encoder, bandwidth, and decode.',
  },
];

function loadReadState(): ReadState {
  try {
    const raw = localStorage.getItem(READING_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const next: ReadState = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'boolean') next[key] = value;
    }
    return next;
  } catch {
    return {};
  }
}

function saveReadState(state: ReadState): void {
  try {
    localStorage.setItem(READING_KEY, JSON.stringify(state));
  } catch {
    // Storage unavailable — checks live in component state only.
  }
}

function ReadingDetail({ id, detail }: { id: string; detail: string }) {
  if (id !== 'r3') {
    return <p className="rf-read-detail">{detail}</p>;
  }
  const marker = JOONHO_URL;
  const at = detail.indexOf(marker);
  if (at < 0) {
    return (
      <p className="rf-read-detail">
        {detail}{' '}
        <a href={JOONHO_URL}>{JOONHO_URL}</a>
      </p>
    );
  }
  return (
    <p className="rf-read-detail">
      {detail.slice(0, at)}
      <a href={JOONHO_URL}>{JOONHO_URL}</a>
      {detail.slice(at + marker.length)}
    </p>
  );
}

export default function ResearchFrontier() {
  const [readState, setReadState] = useState<ReadState>({});
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReadState(loadReadState());
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    saveReadState(readState);
  }, [readState, ready]);

  const progress = readingProgress(readState);

  function onToggle(id: string) {
    setReadState((prev) => toggleReading(prev, id));
  }

  return (
    <section className="research-frontier" id="research">
      <header className="rf-head">
        <h2>Research frontier</h2>
        <p className="rf-lead">
          After the lab’s baseline — shadow stacks as a security check, then as a
          sampling unwind — the open map is how profilers actually gather stacks
          on real silicon, where SLICE Lab sits, and which papers to read next.
          Numbers in this lab stay labelled as simulated or analytical.
        </p>
      </header>

      <section className="rf-block" aria-labelledby="rf-landscape">
        <h3 id="rf-landscape">1. Modern hardware profiling landscape</h3>
        <p>
          Five families show up once you leave a teaching unwinder. They trade
          overhead, fidelity, and silicon area. None of the cells below are
          measured results from this lab.
        </p>
        <div className="rf-table-wrap">
          <table className="rf-table">
            <caption>
              When each family wins on overhead, fidelity, and silicon area.
            </caption>
            <thead>
              <tr>
                <th scope="col">Family</th>
                <th scope="col">Overhead</th>
                <th scope="col">Fidelity</th>
                <th scope="col">Silicon area</th>
                <th scope="col">When it wins</th>
              </tr>
            </thead>
            <tbody>
              {LANDSCAPE_ROWS.map((row) => (
                <tr key={row.name}>
                  <th scope="row">{row.name}</th>
                  <td>{row.overhead}</td>
                  <td>{row.fidelity}</td>
                  <td>{row.silicon}</td>
                  <td>{row.wins}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ol className="rf-plain-list">
          <li>
            <strong>PC sampling</strong> is the default cheap glance: interrupt,
            record the PC, unwind if you can. It wins on overhead and silicon;
            fidelity is only as good as the unwind.
          </li>
          <li>
            <strong>Shadow-Stack zicfiss sampling</strong> spends silicon on a
            protected return stack so sample-time unwind can memcpy spilled
            return addresses. It wins when FPO would otherwise force guesses.
          </li>
          <li>
            <strong>Hardware Branch Recording (Intel LBR, ARM BRBE)</strong>{' '}
            keeps the last branches in hardware. It wins for recent edges;
            buffer depth caps how far back you can see.
          </li>
          <li>
            <strong>Instruction-Based Sampling (AMD IBS, ARM SPE, Intel PEBS)</strong>{' '}
            tags selected instructions with hardware context. It wins for
            stall and data-source questions, at the cost of sampling logic.
          </li>
          <li>
            <strong>Full-speed execution tracing (Intel PT, RISC-V N-Trace/E-Trace)</strong>{' '}
            records control flow continuously. It wins on fidelity and loses on
            encoder area, bandwidth, and decode.
          </li>
        </ol>
      </section>

      <section className="rf-block" aria-labelledby="rf-slice">
        <h3 id="rf-slice">2. SLICE Lab space</h3>
        <p>
          SLICE Lab works on hardware/software co-designed CPU profiling and
          FPGA-accelerated simulation: the profiler, the core, and the
          simulation platform are designed together, then run fast enough on
          FPGAs to boot Linux and collect real stacks.
        </p>
        <p>
          Three names to treat as areas, not as citations you invent from
          memory:
        </p>
        <ul>
          <li>
            <strong>TACIT</strong> — a hardware/software control-flow
            instruction tracing system for CPU profiling. Ask Lux what TACIT
            covers and which writeup to read.
          </li>
          <li>
            <strong>CHIA</strong> — a hardware/software co-design framework
            whose flows include profiling of the tools and loops themselves.
            Ask Lux how CHIA relates to this shadow-stack profiler path.
          </li>
          <li>
            <strong>ATT</strong> — a timestamped trace format aimed at
            high-fidelity CPU profiling. Ask Lux how ATT sits next to TACIT
            and next to zicfiss sampling.
          </li>
        </ul>
        <p className="rf-note">
          Ask Lux for the exact PDFs/links to read next. This page does not
          attach years, venues, or claimed results to those names.
        </p>
      </section>

      <section className="rf-block" aria-labelledby="rf-codesign">
        <h3 id="rf-codesign">3. Security-to-observability co-design</h3>
        <p>
          Several security primitives already keep a second, harder-to-forge
          record of control flow or of pointers. A profiler can sometimes read
          that record. The theme is that security primitives double as
          observability primitives.
        </p>
        <ul>
          <li>
            <strong>zicfiss (backward-edge)</strong> keeps spilled return
            addresses on a shadow stack. sspopchk uses that copy to stop a
            corrupted return; a sampler can memcpy the same copy to rebuild
            callers.
          </li>
          <li>
            <strong>zicfilp (forward-edge landing pads)</strong> requires an
            lpad at valid indirect-call and indirect-jump targets. Landing pads
            police where a transfer may land. They do not themselves record a
            call chain; they still belong on the same CFI map as the shadow
            stack.
          </li>
          <li>
            <strong>ARM Pointer Authentication (PAC)</strong> signs pointers,
            including return addresses, with a key and modifier. The check is a
            security primitive; the signed pointer is also extra structure a
            tool might later observe, subject to what the ABI actually stores.
          </li>
          <li>
            <strong>CHERI capabilities</strong> carry bounds and permissions
            with the pointer. Capability checks are a memory-safety primitive;
            the extra metadata is also a possible observability surface, not a
            drop-in replacement for a call-stack sampler.
          </li>
        </ul>
      </section>

      <section className="rf-block" aria-labelledby="rf-loop">
        <h3 id="rf-loop">4. Closed-loop optimization</h3>
        <p className="rf-note">
          Stage 2, after the baseline. Not baseline scope.
        </p>
        <p>
          Once a trustworthy chain exists — Spike for ISA checks, Linux with
          user CFI, perf for samples, Rocket/BOOM RTL, then FireSim for
          cycle-exact runs — the profiler can become an objective scorer.
          Automated microarchitecture tuning could then search shadow-stack
          and cache parameters, and compiler flags, against that score, and
          triage overhead spikes instead of guessing from a functional run.
        </p>
        <p>
          Spike can prove that sspush / sspopchk and the memcpy unwind behave.
          Spike cannot prove cycle cost. Verilator-class RTL simulation is
          cycle-aware and too slow for Linux plus perf sweeps. FireSim is the
          stage that can score those sweeps. Until that loop is built and
          measured, treat closed-loop tuning as a later research step.
        </p>
      </section>

      <section className="rf-block" aria-labelledby="rf-reading">
        <h3 id="rf-reading">5. Primary reading sequence</h3>
        <p>
          Seven items, in order. Check Read when you have finished an item.
          Checks stay in this browser under <code>{READING_KEY}</code>.
        </p>
        <p className="rf-progress">
          {progress.read}/{progress.total} read
        </p>
        <ol className="rf-readings">
          {READINGS.map((item) => {
            const checked = Boolean(readState[item.id]);
            return (
              <li key={item.id} className="rf-reading">
                <label className="rf-read-label">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggle(item.id)}
                  />
                  <span>Read</span>
                </label>
                <div>
                  <h4>{item.title}</h4>
                  <ReadingDetail id={item.id} detail={item.detail} />
                  <p className="rf-extract">
                    <strong>What to extract while reading:</strong> {item.extract}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </section>
  );
}
