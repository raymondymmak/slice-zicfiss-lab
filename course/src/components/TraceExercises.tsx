import { useEffect, useState } from 'react';
import './TraceExercises.css';

export const FADED_EXPECTED: Record<string, string> = {
  'ssp-after-jal-fib2': '0x1ff0',
  'shadow-top-after-fib2-sspush2': '0x4058',
  'ssp-after-fib2-return': '0x1ff8',
};

const FADED_KEY = 'shadow-stack-lab-faded-v1';

function normalizeValue(raw: string): string {
  const t = raw.trim().toLowerCase().replace(/\s+/g, '');
  if (t.startsWith('0x')) {
    const body = t.slice(2);
    if (/^[0-9a-f]+$/.test(body)) return `0x${parseInt(body, 16).toString(16)}`;
    return t;
  }
  return t;
}

function matchesExpected(expected: string, raw: string | undefined): boolean {
  if (typeof raw !== 'string') return false;
  const exp = normalizeValue(expected);
  const ans = normalizeValue(raw);
  if (ans === exp) return true;
  const expNum = parseInt(exp, 16);
  if (Number.isNaN(expNum)) return false;
  if (/^-?\d+$/.test(ans) && parseInt(ans, 10) === expNum) return true;
  if (/^[0-9a-f]+$/.test(ans) && parseInt(ans, 16) === expNum) return true;
  return false;
}

export function gradeFaded(answers: Record<string, string>): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const key of Object.keys(FADED_EXPECTED)) {
    out[key] = matchesExpected(FADED_EXPECTED[key], answers[key]);
  }
  return out;
}

function loadAnswers(): Record<string, string> {
  try {
    if (typeof window === 'undefined') return {};
    const raw = window.localStorage.getItem(FADED_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string') out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

const WORKED_ROWS: { step: string; ssp: string; top: string }[] = [
  { step: 'main calls fib(2) — sspush + jal', ssp: '0x1ff8', top: '0x4018' },
  { step: 'fib(2) calls fib(1) — sspush + jal', ssp: '0x1ff0', top: '0x4048' },
  { step: 'fib(1) returns to fib(2) — sspopchk + ret', ssp: '0x1ff8', top: '0x4018' },
  { step: 'fib(2) calls fib(0) — sspush + jal', ssp: '0x1ff0', top: '0x4058' },
  { step: 'fib(0) returns to fib(2) — sspopchk + ret', ssp: '0x1ff8', top: '0x4018' },
  { step: 'fib(2) returns to main — sspopchk + ret', ssp: '0x2000', top: '— (empty)' },
];

const FADED_ROWS: {
  step: string;
  ssp: string | null;
  sspKey: string | null;
  top: string | null;
  topKey: string | null;
}[] = [
  { step: 'main calls fib(3) — sspush + jal', ssp: '0x1ff8', sspKey: null, top: '0x4018', topKey: null },
  { step: 'fib(3) calls fib(2) — sspush + jal', ssp: null, sspKey: 'ssp-after-jal-fib2', top: '0x4048', topKey: null },
  { step: 'fib(2) calls fib(1) — sspush + jal', ssp: '0x1fe8', sspKey: null, top: '0x4048', topKey: null },
  { step: 'fib(1) returns to fib(2) — sspopchk + ret', ssp: '0x1ff0', sspKey: null, top: '0x4048', topKey: null },
  { step: 'fib(2) calls fib(0) — sspush + jal', ssp: '0x1fe8', sspKey: null, top: null, topKey: 'shadow-top-after-fib2-sspush2' },
  { step: 'fib(0) returns to fib(2) — sspopchk + ret', ssp: '0x1ff0', sspKey: null, top: '0x4048', topKey: null },
  { step: 'fib(2) returns to fib(3) — sspopchk + ret', ssp: null, sspKey: 'ssp-after-fib2-return', top: '0x4018', topKey: null },
];

const FADED_LABELS: Record<string, string> = {
  'ssp-after-jal-fib2': 'ssp after jal fib(2) from fib(3)',
  'shadow-top-after-fib2-sspush2': 'shadow-stack top after fib(2) sspush2',
  'ssp-after-fib2-return': 'ssp after fib(2) returns to fib(3)',
};

const UNGUIDED_OPTIONS: { id: string; text: string }[] = [
  {
    id: 'overflow',
    text: "A buffer overflow overwrote fib(1)'s saved ra with 0xdeadbeef. The shadow stack still holds 0x4048, so sspopchk raises SIGSEGV (SEGV_CPERR) and the return is blocked.",
  },
  {
    id: 'ignore',
    text: 'The shadow stack pushed the wrong address. Ignore the mismatch and return to the normal saved ra (0xdeadbeef).',
  },
  {
    id: 'rebalance',
    text: 'ssp moved the wrong way. Push another shadow entry to rebalance ssp, then ret.',
  },
  {
    id: 'disable',
    text: 'The hardware shadow-stack copy failed. Disable sspopchk and continue — the normal stack is authoritative.',
  },
];

const UNGUIDED_FEEDBACK =
  'The normal saved ra (0xdeadbeef) was overwritten; the shadow copy still holds 0x4048, so sspopchk traps with SIGSEGV (SEGV_CPERR) and the bad ret never runs. Returning to 0xdeadbeef, pushing another entry, or disabling the check would turn a blocked attack into a hijacked return.';

export default function TraceExercises() {
  const [answers, setAnswers] = useState<Record<string, string>>(loadAnswers);
  const [checked, setChecked] = useState(false);
  const [unguided, setUnguided] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(FADED_KEY, JSON.stringify(answers));
    } catch {
      // Storage unavailable; answers still work in memory for this visit.
    }
  }, [answers]);

  const grades = gradeFaded(answers);

  function renderFadedCell(key: string) {
    const correct = grades[key] === true;
    return (
      <span className="te-cell">
        <input
          type="text"
          className="te-input"
          aria-label={FADED_LABELS[key] ?? key}
          placeholder="0x????"
          value={answers[key] ?? ''}
          onChange={(e) =>
            setAnswers((prev) => ({ ...prev, [key]: e.target.value }))
          }
        />
        {checked ? (
          <span className={`te-feedback-cell${correct ? ' is-correct' : ' is-incorrect'}`}>
            {correct ? 'Correct' : <>Incorrect — correct value <code>{FADED_EXPECTED[key]}</code></>}
          </span>
        ) : null}
      </span>
    );
  }

  return (
    <section className="te-root" aria-labelledby="te-title">
      <h2 className="te-title" id="te-title">
        Worked, faded, then unguided traces
      </h2>
      <p className="te-lead">
        Read a full fib(2) trace, fill in three blanks in a fib(3) trace, then debug a fault on
        your own. ssp starts at <code>0x2000</code>: each <code>sspush</code> moves it down by 8,
        each <code>sspopchk</code> moves it up by 8.
      </p>

      <h3 className="te-h3">Worked example — fib(2)</h3>
      <div className="te-table-wrap">
        <table className="te-table">
          <thead>
            <tr>
              <th scope="col">Step</th>
              <th scope="col">ssp</th>
              <th scope="col">Shadow-stack top</th>
            </tr>
          </thead>
          <tbody>
            {WORKED_ROWS.map((row) => (
              <tr key={row.step}>
                <td>{row.step}</td>
                <td className="te-mono">{row.ssp}</td>
                <td className="te-mono">{row.top}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="te-note">
        <code>jal</code> and <code>ret</code> move <code>sp</code>, not <code>ssp</code>. Only the{' '}
        <code>sspush</code> before a call and the <code>sspopchk</code> before its return change{' '}
        <code>ssp</code>.
      </p>

      <h3 className="te-h3">Faded — fib(3), your turn</h3>
      <p className="te-note">Fill in the three blank cells, then check.</p>
      <div className="te-table-wrap">
        <table className="te-table">
          <thead>
            <tr>
              <th scope="col">Step</th>
              <th scope="col">ssp</th>
              <th scope="col">Shadow-stack top</th>
            </tr>
          </thead>
          <tbody>
            {FADED_ROWS.map((row) => (
              <tr key={row.step}>
                <td>{row.step}</td>
                <td className="te-mono">
                  {row.sspKey ? renderFadedCell(row.sspKey) : row.ssp}
                </td>
                <td className="te-mono">
                  {row.topKey ? renderFadedCell(row.topKey) : row.top}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="te-note">
        Afterwards fib(3) calls fib(1) and returns to main: <code>ssp = 0x2000</code>, shadow
        stack empty.
      </p>
      <button type="button" className="te-check" onClick={() => setChecked(true)}>
        Check answers
      </button>
      {checked ? (
        <p className="te-check-summary" role="status">
          {Object.values(grades).every(Boolean)
            ? 'All three cells correct.'
            : 'Not yet — cells marked incorrect above show the correct value. Fix them and check again.'}
        </p>
      ) : null}

      <h3 className="te-h3">Unguided — debug this fault</h3>
      <pre className="te-snippet">
{`main -> fib(3) -> fib(2) -> fib(1)
step 9  sspopchk ra    shadow=0x4048   normal ra=0xdeadbeef   ssp 0x1fe8 -> 0x1ff8
fault: SIGSEGV (SEGV_CPERR) at sspopchk`}
      </pre>
      <p className="te-note">What happened, and what should happen next?</p>
      <div className="te-options" role="radiogroup" aria-label="Unguided debugging options">
        {UNGUIDED_OPTIONS.map((opt) => (
          <label key={opt.id} className="te-option">
            <input
              type="radio"
              name="te-unguided"
              value={opt.id}
              checked={unguided === opt.id}
              onChange={() => setUnguided(opt.id)}
            />
            <span>{opt.text}</span>
          </label>
        ))}
      </div>
      {unguided ? (
        <p
          className={`te-unguided-feedback${unguided === 'overflow' ? ' is-correct' : ' is-incorrect'}`}
          role="status"
        >
          {unguided === 'overflow' ? 'Correct. ' : 'Not quite. '}
          {UNGUIDED_FEEDBACK}
        </p>
      ) : null}
    </section>
  );
}
