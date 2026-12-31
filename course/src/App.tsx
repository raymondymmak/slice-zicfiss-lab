import { useEffect, useState } from 'react';
import CalasBridge from './components/CalasBridge';
import TeachBack from './components/TeachBack';
import Debugger from './components/Debugger';
import TraceExercises from './components/TraceExercises';
import PerfLab from './components/PerfLab';
import OverheadModel from './components/OverheadModel';
import Pipeline from './components/Pipeline';
import HardwareBridge from './components/HardwareBridge';
import ProjectLadder from './components/ProjectLadder';
import ResearchFrontier from './components/ResearchFrontier';
import CourseTracker from './components/CourseTracker';
import Learning from './components/Learning';

/**
 * Single linear waterfall: one top-to-bottom scroll, five chapters, every
 * chapter always visible — no tabs, no mode switches, nothing hidden.
 * The sticky bar only reports scroll progress and jumps between chapters;
 * it never hides content.
 */

const CHAPTERS = [
  { n: 1, label: '1 · Calas → SLICE', href: '#calas-bridge' },
  { n: 2, label: '2 · The Problem', href: '#debugger' },
  { n: 3, label: '3 · Profiling', href: '#perf-lab' },
  { n: 4, label: '4 · Laptop → Chip', href: '#pipeline' },
  { n: 5, label: '5 · Trace Check', href: '#learning' },
] as const;

const CHAPTER_BY_ID: Record<string, number> = {
  'calas-bridge': 1,
  debugger: 2,
  'perf-lab': 3,
  pipeline: 4,
  'hardware-bridge': 4,
  learning: 5,
};

function ChapterHead({ n, title, blurb }: { n: number; title: string; blurb: string }) {
  return (
    <div className="chapter-head">
      <h2>
        {n}. {title}
      </h2>
      <p className="chapter-blurb">{blurb}</p>
    </div>
  );
}

export default function App() {
  const [pct, setPct] = useState(0);
  const [active, setActive] = useState(1);

  // Scroll progress for the sticky bar.
  useEffect(() => {
    const onScroll = () => {
      const el = document.documentElement;
      const max = el.scrollHeight - el.clientHeight;
      setPct(max > 0 ? Math.min(100, Math.round((el.scrollTop / max) * 100)) : 0);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Highlight the chapter currently in view (styling only — nothing hidden).
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const ch = CHAPTER_BY_ID[entry.target.id];
            if (ch) setActive(ch);
          }
        }
      },
      { rootMargin: '-40% 0px -55% 0px' },
    );
    for (const id of Object.keys(CHAPTER_BY_ID)) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  return (
    <div className="app">
      <header className="hero">
        <h1>Shadow-Stack Profiler Interactive Lab</h1>
        <p className="hero-sub">
          Raymond — one scroll: where you start (Calas), the problem, profiling, the path from
          laptop to chip, then a trace check and open questions. Performance numbers are
          simulated; the mechanisms are real.
        </p>
      </header>

      <div className="waterfall-progress">
        <nav className="wp-links" aria-label="Chapters">
          {CHAPTERS.map((c) => (
            <a key={c.n} href={c.href} className={active === c.n ? 'is-active' : undefined}>
              {c.label}
            </a>
          ))}
        </nav>
        <div className="wp-bar" aria-hidden="true">
          <span style={{ width: `${pct}%` }} />
        </div>
        <nav className="wp-parts" aria-label="Course parts">
          <a href="#part1">Part I · Foundations</a>
          <a href="#projects">Part II · Build-to-Learn Projects</a>
          <a href="#research">Part III · Research Frontier &amp; Reading Map</a>
          <a href="#learning">Review &amp; Open Questions</a>
        </nav>
      </div>

      <CourseTracker />

      <main>
        <section id="part1">
        {/* Chapter 1 — CalasBridge renders its own #calas-bridge root + title. */}
        <CalasBridge />
        <TeachBack chapter="calas" />

        <div id="debugger" className="lab-anchor">
          <ChapterHead
            n={2}
            title="The Problem & The Shadow Stack"
            blurb="Step through fib(n) call by call: sspush before jal, sspopchk before ret — then corrupt the saved ra and try a normal store to the shadow page, inline."
          />
          <Debugger />
          <TraceExercises />
          <TeachBack chapter="debugger" />
        </div>

        <div id="perf-lab" className="lab-anchor">
          <ChapterHead
            n={3}
            title="Turning Security into Profiling"
            blurb="The same protected copy that stops attackers also lets a profiler unwind exactly — compare guessed, walked, and hardware-copied stacks."
          />
          <PerfLab />
          <OverheadModel />
          <TeachBack chapter="perf" />
        </div>

        <div id="pipeline" className="lab-anchor">
          <ChapterHead
            n={4}
            title="From Laptop to Chip"
            blurb="Seven layers from source to running silicon (Steps 1–2 are your winter-break moves), then the DDCA 5-stage pipeline reaching Rocket + zicfiss, and finally FireSim measurement."
          />
          <Pipeline />
        </div>
        {/* HardwareBridge renders its own #hardware-bridge root, in-flow after Pipeline. */}
        <HardwareBridge />
        <TeachBack chapter="pipeline" />
        </section>

        <div className="lab-anchor">
          <div className="chapter-head">
            <h2>Part II · Build-to-Learn Projects</h2>
            <p className="chapter-blurb">
              Five projects in order, from a Spike bring-up you can run this winter break to a
              FireSim overhead study. Check milestones off as the evidence exists, not before.
            </p>
          </div>
          <ProjectLadder />
        </div>

        <div className="lab-anchor">
          <div className="chapter-head">
            <h2>Part III · Research Frontier &amp; Reading Map</h2>
            <p className="chapter-blurb">
              Where profiling research is moving, what the SLICE lab space looks like, and the
              seven readings that anchor the rest — in the order to read them.
            </p>
          </div>
          <ResearchFrontier />
        </div>

        <div className="lab-anchor">
          <div className="chapter-head">
            <h2>Review &amp; Open Questions</h2>
            <p className="chapter-blurb">
              Course totals first, then the quick trace check — and the open questions for Lux
              at the very bottom.
            </p>
          </div>
          <CourseTracker variant="review" />
          {/* Learning renders its own root with id="learning" (last on the page, Lux last inside it). */}
          <Learning />
        </div>
      </main>
    </div>
  );
}
