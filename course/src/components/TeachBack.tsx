import { useState } from "react";
import { TEACHBACK_KEY, TEACHBACK_PROMPTS } from "../engine/learning";
import type { Confidence } from "../engine/learning";
import "./TeachBack.css";

function loadMarks(): Record<string, Confidence> {
  try {
    const raw = localStorage.getItem(TEACHBACK_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const marks: Record<string, Confidence> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (value === "Solid" || value === "Revisit") {
        marks[key] = value;
      }
    }
    return marks;
  } catch {
    return {};
  }
}

function saveMarks(marks: Record<string, Confidence>): void {
  try {
    localStorage.setItem(TEACHBACK_KEY, JSON.stringify(marks));
  } catch {
    // Storage unavailable (private mode, quota) — marks live in state only.
  }
}

export default function TeachBack({ chapter }: { chapter: string }) {
  const prompts = TEACHBACK_PROMPTS[chapter] ?? [];
  const [marks, setMarks] = useState<Record<string, Confidence>>(() => loadMarks());

  if (prompts.length === 0) {
    return null;
  }

  function mark(promptKey: string, confidence: Confidence): void {
    const next = { ...marks, [promptKey]: confidence };
    setMarks(next);
    saveMarks(next);
  }

  return (
    <section className="teachback" aria-label="Teach back">
      {prompts.map((prompt, index) => {
        const promptKey = `${chapter}:${index}`;
        const current = marks[promptKey];
        return (
          <article className="tb-prompt" key={promptKey}>
            <p className="tb-question">{prompt.question}</p>
            <div className="tb-toggle" role="group" aria-label={`Confidence for prompt ${index + 1}`}>
              <button
                type="button"
                className={"tb-btn" + (current === "Solid" ? " is-active" : "")}
                aria-pressed={current === "Solid"}
                onClick={() => mark(promptKey, "Solid")}
              >
                Solid
              </button>
              <button
                type="button"
                className={"tb-btn" + (current === "Revisit" ? " is-active" : "")}
                aria-pressed={current === "Revisit"}
                onClick={() => mark(promptKey, "Revisit")}
              >
                Revisit
              </button>
            </div>
            <details className="tb-rubric">
              <summary>Self-check</summary>
              <ul>
                {prompt.rubric.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </details>
          </article>
        );
      })}
    </section>
  );
}
