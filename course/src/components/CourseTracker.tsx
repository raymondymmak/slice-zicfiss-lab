import { useCallback, useEffect, useState } from 'react';
import { loadCourseProgress } from '../engine/courseProgress';
import type { CourseProgress } from '../engine/courseProgress';
import './CourseTracker.css';

export default function CourseTracker({
  variant = 'strip',
}: {
  variant?: 'strip' | 'review';
}) {
  const [progress, setProgress] = useState<CourseProgress>(() =>
    loadCourseProgress(),
  );

  useEffect(() => {
    setProgress(loadCourseProgress());
  }, []);

  const refresh = useCallback(() => {
    setProgress(loadCourseProgress());
  }, []);

  const segments = [
    `Part I · Teach-back Solid ${progress.part1.solid}/${progress.part1.total}`,
    `Part II · Project milestones ${progress.part2.done}/${progress.part2.total}`,
    `Part III · Readings ${progress.part3.read}/${progress.part3.total}`,
  ];

  if (variant === 'review') {
    return (
      <div className="ct-root ct-review" aria-label="Course progress">
        {segments.map((segment) => (
          <p className="ct-segment" key={segment}>
            {segment}
          </p>
        ))}
        <button type="button" className="ct-refresh" onClick={refresh}>
          Refresh
        </button>
      </div>
    );
  }

  return (
    <div className="ct-root ct-strip" aria-label="Course progress">
      {segments.map((segment) => (
        <span className="ct-segment" key={segment}>
          {segment}
        </span>
      ))}
      <button type="button" className="ct-refresh" onClick={refresh}>
        Refresh
      </button>
    </div>
  );
}
