/**
 * Shares finished study sessions with the project's Google Sheet, anonymously.
 *
 * The browser posts them to a Google Apps Script web app (see apps-script/README.md), whose URL is
 * the VITE_STATS_SHEET_URL build variable; without it nothing is ever sent. Each row carries only a
 * random ID made in this browser (not the student's name, avatar or chat ID), the date and hour the
 * session started, its minutes, the timer and the study spot.
 *
 * Sharing is off until the student turns it on in Stats, next to a note of exactly what is sent: a
 * clear action of their own, as India's DPDP Act asks for consent. Sessions from before that are
 * never sent. The student's own history stays in their browser either way.
 */
const ENDPOINT = ((import.meta.env.VITE_STATS_SHEET_URL as string | undefined) || '').trim();
const SHARE_KEY = 'studyverse_share_stats';
const ANON_ID_KEY = 'studyverse_anon_id';

export interface SharedSession {
  /** the session's random ID, so a resent session is stored once */
  id: string;
  /** YYYY-MM-DD, the student's own calendar day */
  date: string;
  /** 0–23, the hour the session started */
  hour: number;
  minutes: number;
  mode: 'focus' | 'stopwatch';
  spot: string;
}

const listeners = new Set<(on: boolean) => void>();

/** true when this build has a Google Sheet to share with */
export const sharingAvailable = /^https:\/\/script\.google(usercontent)?\.com\//.test(ENDPOINT);

export function isSharingOn(): boolean {
  if (!sharingAvailable) return false;
  try {
    // only an explicit 'on' counts; a new student shares nothing
    return localStorage.getItem(SHARE_KEY) === 'on';
  } catch {
    return false;
  }
}

export function setSharingOn(on: boolean): void {
  try {
    localStorage.setItem(SHARE_KEY, on ? 'on' : 'off');
  } catch {
    /* storage full or blocked: sharing simply stays as it was */
  }
  listeners.forEach((l) => l(isSharingOn()));
}

export function subscribeSharing(listener: (on: boolean) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** a random ID for this browser, unrelated to the student's name or chat ID */
function anonymousId(): string {
  let id = localStorage.getItem(ANON_ID_KEY);
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
    id = crypto.randomUUID();
    localStorage.setItem(ANON_ID_KEY, id);
  }
  return id;
}

/** a fresh random ID, so rows sent from now on cannot be linked to earlier ones */
export function resetAnonymousId(): void {
  try {
    localStorage.removeItem(ANON_ID_KEY);
  } catch {
    /* nothing to reset */
  }
}

/**
 * Posts sessions to the Sheet. Apps Script web apps take a plain-text POST without a CORS check, and
 * the answer cannot be read from the page, so a request that reaches Google counts as sent.
 */
export async function sendSessions(sessions: SharedSession[]): Promise<boolean> {
  if (!isSharingOn() || !sessions.length) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  try {
    await fetch(ENDPOINT, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ v: 1, student: anonymousId(), sessions }),
      keepalive: true,
    });
    return true;
  } catch (e) {
    console.warn('[StatsShare] Could not reach the Google Sheet; will try again later.', e);
    return false;
  }
}
