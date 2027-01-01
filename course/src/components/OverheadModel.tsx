import { useMemo, useState } from "react";
import { estimateOverheads } from "../engine/overhead";
import "./OverheadModel.css";

export default function OverheadModel() {
  const [cyclesPerCall, setCyclesPerCall] = useState(200);
  const [l1HitPct, setL1HitPct] = useState(95);
  const [samplingHz, setSamplingHz] = useState(999);

  const estimate = useMemo(
    () =>
      estimateOverheads({
        cyclesPerCall,
        l1HitRate: l1HitPct / 100,
        samplingHz,
      }),
    [cyclesPerCall, l1HitPct, samplingHz],
  );

  const rows = [
    {
      key: "frame-pointer",
      label: "Frame pointers",
      pct: estimate.framePointerPct,
      fillClass: "om-bar-fill om-bar-fill--fp",
    },
    {
      key: "dwarf",
      label: "DWARF unwinding",
      pct: estimate.dwarfPct,
      fillClass: "om-bar-fill om-bar-fill--dwarf",
    },
    {
      key: "shadow",
      label: "Shadow stack",
      pct: estimate.shadowPct,
      fillClass: "om-bar-fill om-bar-fill--shadow",
    },
  ];

  const maxPct = Math.max(estimate.framePointerPct, estimate.dwarfPct, estimate.shadowPct, 0.01);

  return (
    <section className="overhead-model" aria-labelledby="om-title">
      <h2 className="om-title" id="om-title">
        Overhead model (analytical, not measured)
      </h2>
      <p className="om-disclaimer">Analytical estimates from the formulas below — not measured on silicon.</p>

      <div className="om-controls">
        <div className="om-control">
          <label className="om-label" htmlFor="om-cycles">
            Cycles per call <span className="om-value">{cyclesPerCall}</span>
          </label>
          <input
            id="om-cycles"
            aria-label="Cycles per call"
            type="range"
            min={50}
            max={2000}
            step={50}
            value={cyclesPerCall}
            onChange={(event) => setCyclesPerCall(Number(event.target.value))}
          />
        </div>

        <div className="om-control">
          <label className="om-label" htmlFor="om-l1hit">
            L1 hit rate <span className="om-value">{l1HitPct}%</span>
          </label>
          <input
            id="om-l1hit"
            aria-label="L1 hit rate"
            type="range"
            min={50}
            max={100}
            step={1}
            value={l1HitPct}
            onChange={(event) => setL1HitPct(Number(event.target.value))}
          />
        </div>

        <div className="om-control">
          <label className="om-label" htmlFor="om-sampling">
            Sampling rate <span className="om-value">{samplingHz} Hz</span>
          </label>
          <input
            id="om-sampling"
            aria-label="Sampling rate"
            type="range"
            min={99}
            max={4000}
            step={1}
            value={samplingHz}
            onChange={(event) => setSamplingHz(Number(event.target.value))}
          />
        </div>
      </div>

      <div className="om-bars">
        {rows.map((row) => {
          const width = Math.min(100, Math.max(0, (row.pct / maxPct) * 100));
          return (
            <div className="om-bar-row" key={row.key}>
              <span className="om-bar-label">{row.label}</span>
              <span className="om-bar-track" aria-hidden="true">
                <span className={row.fillClass} style={{ width: `${width}%` }} />
              </span>
              <span className="om-bar-value">{row.pct.toFixed(2)}%</span>
            </div>
          );
        })}
      </div>

      <ul className="om-assumptions">
        {estimate.assumptions.map((assumption) => (
          <li key={assumption}>{assumption}</li>
        ))}
      </ul>
    </section>
  );
}
