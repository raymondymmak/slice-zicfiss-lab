import { useEffect, useState } from 'react';
import {
  PROJECTS,
  PROJECTS_KEY,
  ladderProgress,
  projectProgress,
  toggleMilestone,
  type ProgressState,
} from '../engine/projects';
import './ProjectLadder.css';

function loadProgress(): ProgressState {
  try {
    const raw = window.localStorage.getItem(PROJECTS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as ProgressState;
  } catch {
    return {};
  }
}

export default function ProjectLadder() {
  const [state, setState] = useState<ProgressState>({});

  useEffect(() => {
    setState(loadProgress());
  }, []);

  const onToggle = (id: string) => {
    setState((prev) => {
      const next = toggleMilestone(prev, id);
      try {
        window.localStorage.setItem(PROJECTS_KEY, JSON.stringify(next));
      } catch {
        // Storage unavailable (private mode, quota) — progress still works in memory.
      }
      return next;
    });
  };

  const overall = ladderProgress(state);

  return (
    <section id="projects" className="project-ladder">
      <h2>Project ladder</h2>
      <p className="pl-lead">
        Five projects, in order — from a Spike bring-up on your laptop to measurement on FPGA
        hardware. Check milestones off as you finish them; progress is stored in this browser.
      </p>
      <p className="pl-overall">
        {overall.done}/{overall.total} milestones
      </p>

      {PROJECTS.map((project) => {
        const p = projectProgress(state, project);
        return (
          <article key={project.id} className="pl-project">
            <h3>{project.title}</h3>
            <p className="pl-progress">
              {p.done}/{p.total} milestones
            </p>

            <dl className="pl-facts">
              <div>
                <dt>Runs where</dt>
                <dd>{project.runsWhere}</dd>
              </div>
              <div>
                <dt>Deliverable</dt>
                <dd>{project.deliverable}</dd>
              </div>
              <div>
                <dt>Why</dt>
                <dd>{project.why}</dd>
              </div>
            </dl>

            <ul className="pl-milestones">
              {project.milestones.map((m) => (
                <li key={m.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={Boolean(state[m.id])}
                      onChange={() => onToggle(m.id)}
                    />
                    <span>{m.label}</span>
                  </label>
                </li>
              ))}
            </ul>

            {project.trickyTraces ? (
              <>
                <h4>Tricky traces to pass</h4>
                <ul className="pl-list">
                  {project.trickyTraces.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </>
            ) : null}

            <p className="pl-acceptance">{project.acceptance}</p>

            <h4 className="pl-traps-head">Traps</h4>
            <ul className="pl-list pl-traps">
              {project.traps.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </article>
        );
      })}
    </section>
  );
}
