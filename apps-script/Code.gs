/**
 * Sahej-Shala study stats.
 *
 * Receives anonymous study sessions from students' browsers and adds them to this spreadsheet:
 * a random student ID made in the browser (never a name), the date and hour the session started,
 * its minutes, the timer (focus or stopwatch) and the study spot. The Summary sheet totals them.
 *
 * Setup: see apps-script/README.md in the Sahej-Shala repository. In short, paste this file into
 * Extensions > Apps Script of a new Google Sheet, run setup() once, then Deploy > New deployment >
 * Web app (Execute as: Me, Who has access: Anyone) and put the web app URL in VITE_STATS_SHEET_URL.
 */

const SESSIONS = 'Sessions';
const SUMMARY = 'Summary';
const HEADERS = ['Received', 'Student (anonymous)', 'Session', 'Date', 'Hour', 'Minutes', 'Timer', 'Spot'];
const MODES = ['focus', 'stopwatch'];
const SPOTS = ['campus', 'library', 'lhc', 'banyan', 'oat', 'cafe', 'park', 'gc'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** sessions accepted in one request */
const MAX_BATCH = 50;

function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return reply({ ok: false, error: 'The request is not JSON.' });
  }
  if (!body || !UUID.test(String(body.student)) || !Array.isArray(body.sessions)) {
    return reply({ ok: false, error: 'Expected { student, sessions }.' });
  }
  const now = new Date();
  const rows = body.sessions
    .slice(0, MAX_BATCH)
    .filter(isValidSession)
    .map((s) => [now, body.student, s.id, s.date, s.hour, Math.round(s.minutes * 10) / 10, s.mode, s.spot]);
  if (!rows.length) return reply({ ok: true, added: 0 });

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sheet = sessionsSheet();
    const seen = recentSessionIds(sheet);
    const fresh = rows.filter((r) => !seen.has(r[2]));
    if (fresh.length) {
      const start = sheet.getLastRow() + 1;
      // keep the date as written (YYYY-MM-DD) instead of letting Sheets turn it into a date in its own time zone
      sheet.getRange(start, 4, fresh.length, 1).setNumberFormat('@');
      sheet.getRange(start, 1, fresh.length, HEADERS.length).setValues(fresh);
    }
    return reply({ ok: true, added: fresh.length });
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return reply({ ok: true, service: 'Sahej-Shala study stats' });
}

function isValidSession(s) {
  return !!s
    && UUID.test(String(s.id))
    && /^\d{4}-\d{2}-\d{2}$/.test(String(s.date))
    && Number.isInteger(s.hour) && s.hour >= 0 && s.hour <= 23
    && typeof s.minutes === 'number' && s.minutes >= 1 && s.minutes <= 720
    && MODES.indexOf(s.mode) >= 0
    && SPOTS.indexOf(s.spot) >= 0;
}

/** session IDs in the most recent rows, so a session sent twice is stored once */
function recentSessionIds(sheet) {
  const last = sheet.getLastRow();
  if (last < 2) return new Set();
  const n = Math.min(5000, last - 1);
  return new Set(sheet.getRange(last - n + 1, 3, n, 1).getValues().map((r) => String(r[0])));
}

function sessionsSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(SESSIONS) || setup().getSheetByName(SESSIONS);
}

/** Run once from the Apps Script editor: creates the Sessions and Summary sheets. */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sessions = ss.getSheetByName(SESSIONS);
  if (!sessions) sessions = ss.insertSheet(SESSIONS);
  sessions.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
  sessions.setFrozenRows(1);
  sessions.getRange('D:D').setNumberFormat('@');

  let summary = ss.getSheetByName(SUMMARY);
  if (!summary) summary = ss.insertSheet(SUMMARY, 0);
  summary.clear();
  summary.getRange('A1:B5').setValues([
    ['Students (anonymous)', '=COUNTUNIQUE(Sessions!B2:B)'],
    ['Sessions', '=COUNTA(Sessions!C2:C)'],
    ['Hours studied', '=ROUND(SUM(Sessions!F2:F)/60, 1)'],
    ['Average session (minutes)', '=IFERROR(ROUND(AVERAGE(Sessions!F2:F), 1), 0)'],
    ['Focus timer share', '=IFERROR(TEXT(SUMIF(Sessions!G2:G, "focus", Sessions!F2:F)/SUM(Sessions!F2:F), "0%"), "-")'],
  ]);
  summary.getRange('A1:A5').setFontWeight('bold');
  summary.getRange('A7:G7').setValues([['By day', '', '', '', 'By spot', '', 'By hour']]).setFontWeight('bold');
  summary.getRange('A8').setFormula('=QUERY(Sessions!A:H, "select D, sum(F), count(C) where D is not null group by D order by D desc label sum(F) \'Minutes\', count(C) \'Sessions\'", 1)');
  summary.getRange('E8').setFormula('=QUERY(Sessions!A:H, "select H, sum(F) where H is not null group by H order by sum(F) desc label sum(F) \'Minutes\'", 1)');
  summary.getRange('G8').setFormula('=QUERY(Sessions!A:H, "select E, sum(F) where E is not null group by E order by E label sum(F) \'Minutes\'", 1)');
  summary.setFrozenRows(0);
  return ss;
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
