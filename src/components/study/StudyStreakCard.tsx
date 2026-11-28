import React, { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import { Award, Flame } from 'lucide-react';
import { formatStudyTime, studyLogService, type StudySummary } from '../../services/studyLogService';

const DATE_LABEL = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const SHORT_DATE = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });

/**
 * The 14-day streak: a day counts once the student studies at least a minute in it. Fourteen days in
 * a row earns the badge, celebrated once per run. Read from the student's own browser.
 */
export const StudyStreakCard: React.FC = () => {
  const [summary, setSummary] = useState<StudySummary>(() => studyLogService.getSummary());
  useEffect(() => studyLogService.subscribe(setSummary), []);

  const { current, best, badges, goal, studiedToday, celebrated } = summary.streak;
  const reached = current >= goal;

  // a burst of confetti the first time this run reaches the goal
  useEffect(() => {
    if (!reached || celebrated) return;
    studyLogService.markStreakCelebrated();
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    confetti({ particleCount: 90, spread: 75, origin: { y: 0.35 }, colors: ['#2d5a43', '#84a98c', '#e0742f', '#f2c14e'] });
  }, [reached, celebrated]);

  // the run ends today, or yesterday while today has no study yet
  const days = summary.fortnight;
  const runEnd = studiedToday ? days.length - 1 : days.length - 2;
  const runStart = runEnd - Math.min(current, days.length) + 1;
  const inRun = (i: number): boolean => current > 0 && i >= runStart && i <= runEnd;
  const shown = Math.min(current, goal);

  let message: string;
  if (reached) message = `${current} days in a row. You earned the 14-day badge${badges > 1 ? ` (${badges} times so far)` : ''}.`;
  else if (current > 0 && !studiedToday) message = `Study a minute today to keep your ${current}-day streak.`;
  else if (current > 0) message = `${goal - current} more ${goal - current === 1 ? 'day' : 'days'} to your 14-day badge.`;
  else message = 'Study at least a minute a day, 14 days in a row, to earn the badge.';

  return (
    <section
      data-testid="study-streak"
      className={`p-3.5 rounded-2xl border space-y-3 text-left ${reached ? 'bg-[#fdf1e4] border-[#efc9a0]' : 'bg-[#f6efe6] border-[#e5dacb]'}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${current > 0 ? 'bg-[#e0742f] text-white' : 'bg-[#e9e0d4] text-[#8a7a68]'}`}>
            <Flame className="w-4 h-4" />
          </span>
          <h3 className="font-serif-title font-bold text-xs sm:text-sm text-[#2b241e] truncate">14-day streak</h3>
          {reached && (
            <span data-testid="streak-badge" className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#2d5a43] text-white text-[10px] font-semibold shrink-0">
              <Award className="w-3 h-3" /> Badge earned
            </span>
          )}
        </div>
        <div className="text-right shrink-0" aria-label={`${current} days in a row`}>
          <span data-testid="streak-count" className="font-mono-timer text-base font-bold text-[#204a35]">{current > goal ? current : shown}</span>
          <span className="text-[11px] text-[#736353]">{current > goal ? ' days' : ` / ${goal}`}</span>
        </div>
      </div>

      {/* the last fourteen days, today on the right; the current run is filled */}
      <ol className="grid gap-1" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }} aria-label="Study days in the last 14 days">
        {days.map((d, i) => {
          const studied = d.seconds >= 60;
          const isToday = i === days.length - 1;
          const cls = inRun(i)
            ? 'bg-[#e0742f]'
            : studied
              ? 'bg-[#84a98c]'
              : isToday
                ? 'bg-transparent border border-dashed border-[#c9b8a4]'
                : 'bg-[#e9e0d4]';
          return (
            <li
              key={d.date}
              className={`h-5 rounded-md ${cls}`}
              title={`${DATE_LABEL.format(new Date(`${d.date}T12:00:00`))}: ${studied ? formatStudyTime(d.seconds) : 'no study'}`}
            >
              <span className="sr-only">{`${d.date}: ${studied ? 'studied' : 'no study'}${inRun(i) ? ', in the streak' : ''}`}</span>
            </li>
          );
        })}
      </ol>
      <div className="flex justify-between text-[9px] text-[#786b5c] -mt-1.5">
        <span>{SHORT_DATE.format(new Date(`${days[0].date}T12:00:00`))}</span>
        <span className="font-bold text-[#2d5a43]">Today</span>
      </div>

      <div className="flex items-center justify-between gap-2">
        <p data-testid="streak-message" className="text-[11px] sm:text-xs text-[#3d342b]">{message}</p>
        {best > 0 && (
          <span className="text-[10px] text-[#716353] shrink-0">Best: {best} {best === 1 ? 'day' : 'days'}</span>
        )}
      </div>
    </section>
  );
};
