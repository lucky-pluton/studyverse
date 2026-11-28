import React, { useEffect, useState } from 'react';
import { CalendarDays, Clock, Flame, Lock, MapPin, Minus, Share2, Target, TrendingDown, TrendingUp, Trophy, type LucideIcon } from 'lucide-react';
import { formatStudyTime, KEEP_DAYS, studyLogService, type StudySummary } from '../../services/studyLogService';
import { weeklyInsights, type InsightKind } from '../../services/studyInsights';
import { isSharingOn, setSharingOn, sharingAvailable, subscribeSharing } from '../../services/statsShareService';

interface StudyHistoryCardProps {
  /** 'welcome' greets a returning student on the first screen; 'panel' sits in the Stats tab and can clear the history */
  variant: 'welcome' | 'panel';
}

const INSIGHT_ICON: Record<InsightKind, LucideIcon> = {
  up: TrendingUp,
  down: TrendingDown,
  steady: Minus,
  streak: Flame,
  'best-day': Trophy,
  spot: MapPin,
  time: Clock,
  goal: Target,
};

/** How much the student has studied today, this week and in all, with notes on their week, read from their own browser. */
export const StudyHistoryCard: React.FC<StudyHistoryCardProps> = ({ variant }) => {
  const [summary, setSummary] = useState<StudySummary>(() => studyLogService.getSummary());
  const [sharing, setSharing] = useState(isSharingOn);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => studyLogService.subscribe(setSummary), []);
  useEffect(() => subscribeSharing(setSharing), []);

  // nothing to welcome back to on a first visit
  if (variant === 'welcome' && summary.allTimeSec < 60) return null;

  const busiest = Math.max(...summary.week.map((d) => d.seconds), 1);
  const totals = [
    { label: 'Today', value: summary.todaySec },
    { label: 'Last 7 days', value: summary.last7DaysSec },
    { label: 'All time', value: summary.allTimeSec },
  ];
  // the welcome screen shows the headline note and the streak; in Stats the streak has its own card
  const all = weeklyInsights(summary);
  const insights = variant === 'welcome'
    ? [all[0], all.find((n) => n.kind === 'streak')].filter((n, i, list): n is NonNullable<typeof n> => !!n && list.indexOf(n) === i)
    : all.filter((n) => n.kind !== 'streak').slice(0, 4);

  return (
    <section
      data-testid={`study-history-${variant}`}
      className="p-3.5 bg-[#f6efe6] rounded-2xl border border-[#e5dacb] space-y-3 text-left"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarDays className="w-4 h-4 text-[#2d5a43] shrink-0" />
          <h3 className="font-serif-title font-bold text-xs sm:text-sm text-[#2b241e] truncate">
            {variant === 'welcome' ? 'Welcome back! Your study time' : 'Your week'}
          </h3>
        </div>
        {summary.daysStudied > 0 && (
          <span className="text-[10px] text-[#716353] shrink-0">
            {summary.daysStudied} of 7 days studied
          </span>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2">
        {totals.map((t) => (
          <div key={t.label} className="p-2 bg-[#fffdfa] rounded-xl border border-[#e5dacb] text-center">
            <div className="font-mono-timer text-sm sm:text-base font-bold text-[#204a35]">{formatStudyTime(t.value)}</div>
            <span className="text-[9px] sm:text-[10px] uppercase tracking-wider font-semibold text-[#736353]">{t.label}</span>
          </div>
        ))}
      </div>

      {/* the last seven days, today on the right */}
      <div className="flex items-end justify-between gap-1.5 h-16" aria-label="Study time on each of the last 7 days">
        {summary.week.map((d, i) => (
          <div key={d.date} className="flex-1 flex flex-col items-center justify-end h-full gap-1" title={`${d.label}: ${formatStudyTime(d.seconds)}`}>
            <div
              className={`w-full max-w-7 rounded-t-md ${i === 6 ? 'bg-[#2d5a43]' : 'bg-[#84a98c]'}`}
              style={{ height: `${d.seconds > 0 ? Math.max(6, (d.seconds / busiest) * 100) : 3}%`, opacity: d.seconds > 0 ? 1 : 0.35 }}
            />
            <span className={`text-[9px] ${i === 6 ? 'font-bold text-[#2d5a43]' : 'text-[#786b5c]'}`}>{i === 6 ? 'Today' : d.label}</span>
          </div>
        ))}
      </div>

      {/* notes on the week, worked out in this browser */}
      {insights.length > 0 && (
        <ul data-testid={`study-insights-${variant}`} className="grid gap-1.5" aria-label="Your week at a glance">
          {insights.map((n) => {
            const Icon = INSIGHT_ICON[n.kind];
            const tone = n.kind === 'down' ? 'text-[#9a5b2e] bg-[#f8e7d6]' : 'text-[#2d5a43] bg-[#e3eee6]';
            return (
              <li key={n.kind} className="flex items-center gap-2 text-[11px] sm:text-xs text-[#3d342b]">
                <span className={`w-5 h-5 rounded-lg flex items-center justify-center shrink-0 ${tone}`}>
                  <Icon className="w-3 h-3" />
                </span>
                <span className="min-w-0">{n.text}</span>
              </li>
            );
          })}
        </ul>
      )}

      <div className="pt-2 border-t border-[#e5dacb] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10px] text-[#716353] flex items-center gap-1">
            <Lock className="w-3 h-3 shrink-0" />
            Your history stays in this browser ({KEEP_DAYS} days).
          </p>
          {variant === 'panel' && summary.allTimeSec > 0 && (
            confirmClear ? (
              <span className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    studyLogService.clear();
                    setConfirmClear(false);
                  }}
                  className="px-2 py-0.5 rounded-lg bg-[#8b4343] hover:bg-[#703333] text-white text-[10px] font-semibold cursor-pointer"
                >
                  Delete history
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-2 py-0.5 rounded-lg bg-neutral-200 hover:bg-neutral-300 text-neutral-800 text-[10px] font-medium cursor-pointer"
                >
                  Keep
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="text-[10px] text-[#857463] hover:text-[#524436] underline shrink-0 cursor-pointer"
              >
                Clear history
              </button>
            )
          )}
        </div>

        {/* anonymous sharing with the project's Google Sheet: off until the student turns it on, next to what is sent */}
        {variant === 'panel' && sharingAvailable && (
          <div className="flex items-center justify-between gap-3">
            <p className="text-[10px] text-[#716353] flex items-start gap-1">
              <Share2 className="w-3 h-3 shrink-0 mt-px" />
              <span>
                <span className="font-semibold text-[#524436]">Help improve Sahej-Shala.</span> When on, each finished session is
                sent to the project&apos;s Google Sheet with a random ID, date, hour, minutes, timer and spot, never your name.
                Off unless you turn it on; turn it off any time.
              </span>
            </p>
            <button
              type="button"
              role="switch"
              aria-checked={sharing}
              aria-label="Share anonymous study sessions with the project's Google Sheet"
              data-testid="share-stats-switch"
              onClick={() => setSharingOn(!sharing)}
              className={`relative w-9 h-5 rounded-full shrink-0 transition-colors cursor-pointer ${sharing ? 'bg-[#2d5a43]' : 'bg-[#cfc4b6]'}`}
            >
              <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${sharing ? 'translate-x-4' : ''}`} />
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
