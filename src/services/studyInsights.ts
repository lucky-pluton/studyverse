import { LOCATIONS } from '../constants/locations';
import { formatStudyTime, type StudySummary } from './studyLogService';

export type InsightKind = 'up' | 'down' | 'steady' | 'streak' | 'best-day' | 'spot' | 'time' | 'goal';

export interface Insight {
  kind: InsightKind;
  text: string;
}

const PARTS = [
  { name: 'morning', from: 5, to: 12 },
  { name: 'afternoon', from: 12, to: 17 },
  { name: 'evening', from: 17, to: 21 },
  { name: 'night', from: 21, to: 29 },
] as const;

function partOfDay(hour: number): string {
  const h = hour < 5 ? hour + 24 : hour;
  return PARTS.find((p) => h >= p.from && h < p.to)?.name ?? 'night';
}

function spotName(spot: string): string {
  if (spot === 'campus' || spot === 'city') return 'the campus map';
  return LOCATIONS[spot]?.name ?? spot;
}

/**
 * A few short notes on the student's week, worked out in their browser from the last 14 days:
 * the change on last week, a streak, the best day, where and when they study most, and how much is
 * left to reach their daily average today. Most useful first; at most four.
 */
export function weeklyInsights(s: StudySummary, now = new Date()): Insight[] {
  const out: Insight[] = [];
  if (s.last7DaysSec < 60) return out;

  // this week against the one before
  if (s.prev7DaysSec >= 60) {
    const change = Math.round(((s.last7DaysSec - s.prev7DaysSec) / s.prev7DaysSec) * 100);
    if (change >= 5) out.push({ kind: 'up', text: `Up ${change}% on last week` });
    else if (change <= -5) out.push({ kind: 'down', text: `Down ${-change}% on last week` });
    else out.push({ kind: 'steady', text: 'About the same as last week' });
  } else {
    out.push({ kind: 'up', text: 'Your first week here: keep going' });
  }

  if (s.streakDays >= 2) {
    const left = s.streak.goal - s.streakDays;
    out.push({ kind: 'streak', text: left > 0 ? `${s.streakDays}-day streak, ${left} to go for the 14-day badge` : `${s.streakDays}-day streak: 14-day badge earned` });
  }

  // how much is left today to match the average of the days studied this week
  const studied = s.week.slice(0, 6).filter((d) => d.seconds >= 60);
  if (studied.length >= 2) {
    const avg = studied.reduce((a, d) => a + d.seconds, 0) / studied.length;
    const left = avg - s.todaySec;
    if (left >= 5 * 60 && now.getHours() < 22) out.push({ kind: 'goal', text: `${formatStudyTime(left)} more today to reach your daily average` });
  }

  // when and where most of the week's study happened, from the sessions
  if (s.sessions.length >= 2) {
    const byPart = new Map<string, number>();
    const bySpot = new Map<string, number>();
    for (const x of s.sessions) {
      const part = partOfDay(new Date(x.start).getHours());
      byPart.set(part, (byPart.get(part) || 0) + x.ms);
      bySpot.set(x.spot, (bySpot.get(x.spot) || 0) + x.ms);
    }
    const [part] = [...byPart.entries()].sort((a, b) => b[1] - a[1])[0];
    out.push({ kind: 'time', text: `You study most in the ${part}` });
    const [spot] = [...bySpot.entries()].sort((a, b) => b[1] - a[1])[0];
    out.push({ kind: 'spot', text: `Most of it at ${spotName(spot)}` });
  }

  const best = s.week.reduce((a, d) => (d.seconds > a.seconds ? d : a), s.week[0]);
  if (best.seconds >= 60 && s.daysStudied >= 2) out.push({ kind: 'best-day', text: `Best day: ${best.date === s.week[6].date ? 'today' : best.label} (${formatStudyTime(best.seconds)})` });

  return out.slice(0, 4);
}
