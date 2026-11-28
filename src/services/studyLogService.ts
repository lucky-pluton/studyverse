import { FOCUS_PRESETS, FOCUS_TIMER_STORAGE_KEY, type StoredFocusTimerState } from '../types/focusTimer';
import { STOPWATCH_STORAGE_KEY, type StoredStopwatchState } from '../types/stopwatch';
import { isSharingOn, resetAnonymousId, sendSessions, type SharedSession } from './statsShareService';

/**
 * A student's study history, kept in their own browser (localStorage).
 *
 * Study time is the time a focus timer (Pomodoro, Deep Focus or Custom; breaks are left out) or the
 * stopwatch is running while the app is open. Once a second the log checks the timers' saved state
 * and adds the time since its last check to today's total, so it keeps counting whichever timer tab
 * is open, and time while the app is closed is never counted.
 *
 * Only the last 14 days are kept in detail (enough to compare this week with the last one); older
 * days are deleted, and a single all-time total remains. Finished sessions of a minute or more are
 * also kept for 14 days, and when sharing is on they are sent to the Google Sheet anonymously (see
 * statsShareService): a random ID, the date and hour, the minutes, the timer and the study spot.
 */
export const STUDY_LOG_STORAGE_KEY = 'studyverse_study_log';

/** days of detail each browser keeps */
export const KEEP_DAYS = 14;
/** shorter runs are counted in the day's total but not kept as sessions */
const MIN_SESSION_MS = 60_000;
/** a pause longer than this ends the session */
const SESSION_GAP_MS = 5_000;

export type StudyMode = 'focus' | 'stopwatch';

export interface StudySession {
  /** random, so a session sent twice is stored once in the Sheet */
  id: string;
  start: number;
  end: number;
  ms: number;
  mode: StudyMode;
  /** where the student was when it started: 'campus' or a study spot's id */
  spot: string;
  /** 0 waiting to be shared, 1 shared, 2 never shared (sharing was off) */
  shared: 0 | 1 | 2;
}

interface OpenSession {
  id: string;
  start: number;
  /** the last moment counted */
  last: number;
  ms: number;
  mode: StudyMode;
  spot: string;
}

/** days in a row with study time that earn the streak badge */
export const STREAK_GOAL = 14;
/** a day counts towards a streak once it has this much study time */
const STREAK_DAY_MS = 60_000;

/**
 * The run of study days, kept as a few numbers so a streak can outlast the 14 days of detail:
 * no extra day-by-day record is kept for it.
 */
interface StoredStreak {
  /** first and latest day of the current run (YYYY-MM-DD), or '' before the first study day */
  start: string;
  last: string;
  /** the longest run so far */
  best: number;
  /** how many runs have reached STREAK_GOAL */
  badges: number;
  /** the run (by its first day) whose badge has been celebrated */
  celebrated: string;
}

interface StoredStudyLog {
  /** milliseconds studied on each calendar day (the student's own time zone), keyed YYYY-MM-DD */
  days: Record<string, number>;
  /** time up to which study has been counted, so two open tabs never count the same moment twice */
  countedUntil: number;
  /** all study time ever, one number that stays when old days are deleted */
  totalMs: number;
  sessions: StudySession[];
  /** the session still running, if any */
  open: OpenSession | null;
  streak: StoredStreak;
}

export interface StudyStreak {
  /** days in a row up to today, or up to yesterday while today has no study yet; 0 once a day is missed */
  current: number;
  best: number;
  badges: number;
  goal: number;
  studiedToday: boolean;
  /** this run's badge has already been celebrated */
  celebrated: boolean;
}

export interface StudyDay {
  date: string;
  /** short weekday name, such as "Mon" */
  label: string;
  seconds: number;
}

export interface StudySummary {
  todaySec: number;
  last7DaysSec: number;
  /** the seven days before those */
  prev7DaysSec: number;
  allTimeSec: number;
  /** days in the last 7 with any study time */
  daysStudied: number;
  /** days in a row with study time, up to today (or yesterday, if today has none yet) */
  streakDays: number;
  streak: StudyStreak;
  /** the last seven days, oldest first, ending today */
  week: StudyDay[];
  /** the last fourteen days, oldest first, ending today */
  fortnight: StudyDay[];
  /** sessions of the last 7 days, the running one included */
  sessions: StudySession[];
}

const DAY_LABEL = new Intl.DateTimeFormat('en-IN', { weekday: 'short' });

function dayKey(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

function daysAgo(now: number, back: number): Date {
  const t = new Date(now);
  return new Date(t.getFullYear(), t.getMonth(), t.getDate() - back);
}

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

function keyDate(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function dayBefore(key: string): string {
  const d = keyDate(key);
  return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1));
}

/** calendar days from a to b (rounded, so a clock change does not matter) */
function daysBetween(a: string, b: string): number {
  return Math.round((keyDate(b).getTime() - keyDate(a).getTime()) / 86_400_000);
}

/** a streak worked out from the days kept, for histories saved before streaks were stored */
function streakFromDays(days: Record<string, number>): StoredStreak {
  const studied = Object.keys(days).filter((k) => days[k] >= STREAK_DAY_MS).sort();
  if (!studied.length) return { start: '', last: '', best: 0, badges: 0, celebrated: '' };
  const last = studied[studied.length - 1];
  let start = last;
  while ((days[dayBefore(start)] || 0) >= STREAK_DAY_MS) start = dayBefore(start);
  const run = daysBetween(start, last) + 1;
  return { start, last, best: run, badges: run >= STREAK_GOAL ? 1 : 0, celebrated: '' };
}

function loadStreak(saved: unknown, days: Record<string, number>): StoredStreak {
  const s = saved as Partial<StoredStreak> | undefined;
  const ok = (k: unknown): k is string => typeof k === 'string' && (k === '' || DAY_KEY.test(k));
  if (!s || !ok(s.start) || !ok(s.last) || typeof s.best !== 'number' || typeof s.badges !== 'number') return streakFromDays(days);
  return { start: s.start, last: s.last, best: s.best, badges: s.badges, celebrated: ok(s.celebrated) ? s.celebrated : '' };
}

function randomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function readJson<T>(key: string): T | null {
  try {
    const saved = localStorage.getItem(key);
    return saved ? (JSON.parse(saved) as T) : null;
  } catch {
    return null;
  }
}

const isMode = (m: unknown): m is StudyMode => m === 'focus' || m === 'stopwatch';

function loadLog(): StoredStudyLog {
  const saved = readJson<Partial<StoredStudyLog>>(STUDY_LOG_STORAGE_KEY);
  const days: Record<string, number> = {};
  if (saved?.days && typeof saved.days === 'object') {
    for (const [key, ms] of Object.entries(saved.days)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(key) && typeof ms === 'number' && ms > 0) days[key] = ms;
    }
  }
  const sessions = Array.isArray(saved?.sessions)
    ? saved.sessions
      .filter((s): s is StudySession => !!s && typeof s.id === 'string' && typeof s.start === 'number' && typeof s.end === 'number' && typeof s.ms === 'number' && isMode(s.mode) && typeof s.spot === 'string')
      .map((s): StudySession => ({ ...s, shared: s.shared === 0 || s.shared === 1 ? s.shared : 2 }))
    : [];
  const o = saved?.open;
  const open = o && typeof o.id === 'string' && typeof o.start === 'number' && typeof o.last === 'number' && typeof o.ms === 'number' && isMode(o.mode) ? o : null;
  // histories saved before the all-time total existed: start it from the days kept
  const totalMs = typeof saved?.totalMs === 'number' ? saved.totalMs : Object.values(days).reduce((a, b) => a + b, 0);
  return { days, countedUntil: typeof saved?.countedUntil === 'number' ? saved.countedUntil : 0, totalMs, sessions, open, streak: loadStreak(saved?.streak, days) };
}

/** deletes days and sessions older than KEEP_DAYS */
function prune(log: StoredStudyLog, now: number): void {
  const oldest = dayKey(daysAgo(now, KEEP_DAYS - 1));
  for (const key of Object.keys(log.days)) if (key < oldest) delete log.days[key];
  const cutoff = daysAgo(now, KEEP_DAYS - 1).getTime();
  log.sessions = log.sessions.filter((s) => s.end >= cutoff);
}

/** the span the running study timers cover (from when they started until now), or null when none is running */
function runningStudySpan(now: number): { since: number; until: number; mode: StudyMode } | null {
  let since = Infinity;
  let until = -Infinity;
  let mode: StudyMode = 'stopwatch';
  const stopwatch = readJson<StoredStopwatchState>(STOPWATCH_STORAGE_KEY);
  if (stopwatch?.isRunning) {
    since = Math.min(since, stopwatch.startTime ?? 0);
    until = now;
  }
  const focus = readJson<StoredFocusTimerState>(FOCUS_TIMER_STORAGE_KEY);
  if (focus?.isRunning && focus.endTimestamp && FOCUS_PRESETS[focus.mode]?.category === 'focus') {
    since = Math.min(since, focus.startTimestamp ?? 0);
    // a focus timer that ran out while the tab was in the background stops counting when it ended
    until = Math.max(until, Math.min(now, focus.endTimestamp));
    mode = 'focus';
  }
  return until === -Infinity ? null : { since, until, mode };
}

class StudyLogService {
  private log: StoredStudyLog = loadLog();
  /** starts at page load, so time while the app was closed is never counted */
  private lastCheck = Date.now();
  private listeners = new Set<(summary: StudySummary) => void>();
  /** where the student is now, recorded on the sessions they start */
  private spot = 'campus';
  private syncing = false;

  constructor() {
    if (typeof window === 'undefined') return;
    window.setInterval(() => this.tick(), 1000);
    window.addEventListener('pagehide', () => this.tick());
    document.addEventListener('visibilitychange', () => this.tick());
    // another open tab updated the history
    window.addEventListener('storage', (e) => {
      if (e.key === STUDY_LOG_STORAGE_KEY) {
        this.log = loadLog();
        this.notify();
      }
    });
    // send what is waiting: shortly after the app opens, when the connection comes back, and every 10 minutes
    window.setTimeout(() => void this.syncShared(), 5000);
    window.addEventListener('online', () => void this.syncShared());
    window.setInterval(() => void this.syncShared(), 10 * 60_000);
  }

  setSpot(spot: string): void {
    this.spot = spot === 'city' ? 'campus' : spot;
  }

  /** adds the study time since the last check */
  tick(now = Date.now()): void {
    const since = this.lastCheck;
    this.lastCheck = now;
    const span = runningStudySpan(now);
    if (!span) {
      // a session ends once its timers have stopped (or the app was closed during it)
      if (this.log.open && now - this.log.open.last > SESSION_GAP_MS) {
        this.log = loadLog();
        if (this.log.open && now - this.log.open.last > SESSION_GAP_MS) {
          this.closeSession();
          this.save(now);
          void this.syncShared();
        }
      }
      return;
    }
    this.log = loadLog(); // pick up what other tabs counted
    const counted = this.log.countedUntil <= now ? this.log.countedUntil : 0; // ignore a clock set back
    const from = Math.max(since, counted, span.since);
    if (span.until <= from) return;
    this.addTime(from, span.until, span.mode);
    this.save(now);
  }

  private addTime(from: number, to: number, mode: StudyMode): void {
    // split at midnight so each day gets its own share
    for (let t = from; t < to; ) {
      const day = new Date(t);
      const nextMidnight = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
      const end = Math.min(to, nextMidnight);
      const key = dayKey(day);
      this.log.days[key] = (this.log.days[key] || 0) + (end - t);
      if (this.log.days[key] >= STREAK_DAY_MS) this.noteStudyDay(key);
      t = end;
    }
    this.log.totalMs += to - from;
    this.log.countedUntil = to;
    // carry on the running session, or start a new one after a pause
    const open = this.log.open;
    if (open && from - open.last <= SESSION_GAP_MS) {
      open.ms += to - from;
      open.last = to;
    } else {
      if (open) this.closeSession();
      this.log.open = { id: randomId(), start: from, last: to, ms: to - from, mode, spot: this.spot };
    }
  }

  /** a day reached a minute of study: it carries the run on from yesterday, or starts a new one */
  private noteStudyDay(key: string): void {
    const s = this.log.streak;
    if (s.last && key <= s.last) return;
    if (s.last && s.last === dayBefore(key)) s.last = key;
    else {
      s.start = key;
      s.last = key;
    }
    const run = daysBetween(s.start, s.last) + 1;
    s.best = Math.max(s.best, run);
    if (run === STREAK_GOAL) s.badges += 1;
  }

  /** the badge for this run has been celebrated on screen */
  markStreakCelebrated(): void {
    this.log = loadLog();
    this.log.streak.celebrated = this.log.streak.start;
    this.save();
  }

  private closeSession(): void {
    const o = this.log.open;
    this.log.open = null;
    if (!o || o.ms < MIN_SESSION_MS) return;
    this.log.sessions.push({ id: o.id, start: o.start, end: o.last, ms: o.ms, mode: o.mode, spot: o.spot, shared: isSharingOn() ? 0 : 2 });
  }

  private save(now = Date.now()): void {
    prune(this.log, now);
    try {
      localStorage.setItem(STUDY_LOG_STORAGE_KEY, JSON.stringify(this.log));
    } catch (e) {
      console.warn('[StudyLog] Could not save the study history:', e);
    }
    this.notify();
  }

  /** sends finished sessions to the Google Sheet while sharing is on; once off, waiting ones are never sent */
  async syncShared(): Promise<void> {
    if (this.syncing) return;
    this.log = loadLog();
    const waiting = this.log.sessions.filter((s) => s.shared === 0);
    if (!waiting.length) return;
    if (!isSharingOn()) {
      for (const s of waiting) s.shared = 2;
      this.save();
      return;
    }
    this.syncing = true;
    try {
      const rows: SharedSession[] = waiting.slice(0, 50).map((s) => {
        const start = new Date(s.start);
        return { id: s.id, date: dayKey(start), hour: start.getHours(), minutes: Math.round(s.ms / 6000) / 10, mode: s.mode, spot: s.spot };
      });
      if (!(await sendSessions(rows))) return;
      const sent = new Set(rows.map((r) => r.id));
      this.log = loadLog();
      for (const s of this.log.sessions) if (sent.has(s.id)) s.shared = 1;
      this.save();
    } finally {
      this.syncing = false;
    }
    // more than one batch was waiting
    if (waiting.length > 50) window.setTimeout(() => void this.syncShared(), 1000);
  }

  private notify(): void {
    const summary = this.getSummary();
    this.listeners.forEach((listener) => listener(summary));
  }

  getSummary(now = Date.now()): StudySummary {
    const secOn = (back: number): number => Math.floor((this.log.days[dayKey(daysAgo(now, back))] || 0) / 1000);
    const week: StudyDay[] = [];
    for (let back = 6; back >= 0; back--) {
      const date = daysAgo(now, back);
      week.push({ date: dayKey(date), label: DAY_LABEL.format(date), seconds: secOn(back) });
    }
    const fortnight: StudyDay[] = [];
    for (let back = KEEP_DAYS - 1; back >= 0; back--) {
      const date = daysAgo(now, back);
      fortnight.push({ date: dayKey(date), label: DAY_LABEL.format(date), seconds: secOn(back) });
    }
    let prev7DaysSec = 0;
    for (let back = 7; back <= 13; back++) prev7DaysSec += secOn(back);
    // the run counts while its latest day is today or yesterday; a missed day ends it
    const s = this.log.streak;
    const today = dayKey(daysAgo(now, 0));
    const live = !!s.last && (s.last === today || s.last === dayKey(daysAgo(now, 1)));
    const current = live ? daysBetween(s.start, s.last) + 1 : 0;
    const streak: StudyStreak = {
      current,
      best: s.best,
      badges: s.badges,
      goal: STREAK_GOAL,
      studiedToday: s.last === today,
      celebrated: !!s.start && s.celebrated === s.start,
    };
    const streakDays = current;
    const weekStart = daysAgo(now, 6).getTime();
    const sessions = this.log.sessions.filter((s) => s.end >= weekStart);
    const o = this.log.open;
    if (o && o.ms >= MIN_SESSION_MS) sessions.push({ id: o.id, start: o.start, end: o.last, ms: o.ms, mode: o.mode, spot: o.spot, shared: 0 });
    return {
      todaySec: week[6].seconds,
      last7DaysSec: week.reduce((sum, d) => sum + d.seconds, 0),
      prev7DaysSec,
      allTimeSec: Math.floor(this.log.totalMs / 1000),
      daysStudied: week.filter((d) => d.seconds >= 60).length,
      streakDays,
      streak,
      week,
      fortnight,
      sessions,
    };
  }

  subscribe(listener: (summary: StudySummary) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSummary());
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** deletes the whole study history from this browser, and starts a new anonymous ID for sharing */
  clear(): void {
    this.log = { days: {}, countedUntil: Date.now(), totalMs: 0, sessions: [], open: null, streak: { start: '', last: '', best: 0, badges: 0, celebrated: '' } };
    resetAnonymousId();
    this.save();
  }
}

export const studyLogService = new StudyLogService();

/** "2h 05m", "45m" or "30s" */
export function formatStudyTime(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m`;
  return sec > 0 ? `${sec}s` : '0m';
}
