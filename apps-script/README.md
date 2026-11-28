# Anonymous study stats in Google Sheets

Each student's study history lives in their own browser (localStorage, last 14 days). When a study
session of a minute or more ends, the app can also send it to a Google Sheet so you can see how the
campus is used as a whole. Nothing personal is sent:

| Sent | Not sent |
| --- | --- |
| A random ID made in the browser | Name, avatar, chat messages |
| Session ID (random), date, hour it started | Exact start and end times |
| Minutes, timer (focus or stopwatch), study spot | Seat, study topic, presence or chat IDs |

Sharing is **off until the student turns it on** in **Stats → Your week**, next to a note of exactly
what is sent. Switching it on is the student's own clear action, the kind of consent India's DPDP Act
asks for. They can switch it off again at any time. Sessions recorded while it is off are never sent,
including ones from before it was first switched on. **Clear history** deletes the local history and starts a new random
ID, so later rows cannot be linked to earlier ones.

```
Browser (localStorage)  ──POST, anonymous rows──▶  Apps Script web app  ──▶  Google Sheet
  14 days of history                                 (Code.gs)               Sessions + Summary
```

## Setup (about 5 minutes)

1. Create a new Google Sheet in your Google account, for example "Sahej-Shala study stats".
2. In the Sheet, open **Extensions → Apps Script**. Replace everything in `Code.gs` with
   [`Code.gs`](./Code.gs) from this folder and save.
3. In the editor, choose the `setup` function and press **Run**. Allow the permissions it asks for
   (it only touches this spreadsheet). This creates the **Sessions** and **Summary** sheets.
4. **Deploy → New deployment → Select type: Web app.** Set **Execute as: Me** and
   **Who has access: Anyone**, then **Deploy**. Copy the **Web app URL** (it ends in `/exec`).
5. Give the URL to the builds as `VITE_STATS_SHEET_URL`:
   - local: add `VITE_STATS_SHEET_URL=https://script.google.com/macros/s/…/exec` to `.env.local`
   - GitHub Pages: `gh secret set VITE_STATS_SHEET_URL --repo lucky-pluton/studyverse`, then re-run the
     **Deploy Studyverse to GitHub Pages** workflow
   - Vercel: Project → Settings → Environment Variables → add `VITE_STATS_SHEET_URL`, then redeploy

Until the URL is set, the app sends nothing and the sharing switch does not appear.

When you change `Code.gs` later, use **Deploy → Manage deployments → Edit → New version** so the URL
stays the same.

## What the Sheet shows

- **Sessions**: one row per session: received, anonymous student ID, session ID, date, hour,
  minutes, timer, spot. A session that arrives twice is stored once.
- **Summary**: anonymous students, sessions, hours studied, average session length, the share of
  focus-timer time, and minutes by day, by study spot and by hour of the day.

The web app accepts at most 50 well-formed sessions per request and ignores anything else. Its URL
ships inside the public site, though, so someone could still post made-up rows in the right shape:
read the totals as a good picture of use, not an audited record.
