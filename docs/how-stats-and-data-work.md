# How Sahej-Shala shows stats and keeps data without a database of its own

*Research note, November 2026. Describes the code on `main` as of commit `a7dd939`.*

Sahej-Shala has no server code and no database. The site is a set of static files served by Vercel
and GitHub Pages. Everything a student's study stats are made of is created, kept and worked out by
**systems that already exist**: the student's own browser, Google's Sheets and Apps Script (only if
the project owner switches it on), and public relays that pass live messages along without keeping
them. This note explains each of those, what they hold, for how long, who can see it, and where the
limits and risks are.

## Summary

- **Study stats are made and kept in the student's browser.** The browser's `localStorage` holds the
  last 14 days of study time and sessions, a single all-time total, and the timer totals. Every
  number and note in Stats is worked out on the device from that data. None of it is sent to us.
- **The browser is a good fit.** About 20 KB of history sits far inside the roughly 5 MiB the browser
  allows per site. Unlike cookies, `localStorage` is never sent with page requests.
- **Optional, anonymous central stats go to a Google Sheet the owner controls.** When the build is
  given an Apps Script address, each finished session is sent with a random ID, date, hour,
  minutes, timer and spot. Nothing else is sent, and students can switch it off. Today the address
  is not set, so nothing is sent.
- **Live presence and chat pass through third-party relays.** They are not stored there, but while
  they are live, anyone listening on the public MQTT topics can read names, avatars, spots, study
  topics and chat. This is the most important privacy gap (finding 1).
- **Two other things to act on:**
  - Sharing is on by default. That is only right if the rows are truly anonymous (finding 2).
  - Safari deletes a site's stored data after 7 days of not being used (finding 3).

## 1. The picture

```mermaid
flowchart LR
  subgraph Device["Student's device"]
    T["Focus timer / stopwatch<br/>(saved state)"] --> L["Study log<br/>ticks every second"]
    L --> S[("localStorage<br/>14 days + sessions<br/>+ all-time total")]
    S --> I["Weekly notes<br/>worked out in the browser"]
    I --> UI["Stats → Your week<br/>Welcome card"]
    P[("sessionStorage<br/>this tab's profile")]
  end
  S -- "finished session, anonymous<br/>(only if a Sheet URL is set and sharing is on)" --> A["Google Apps Script<br/>web app"]
  A --> G[("Google Sheet<br/>Sessions + Summary")]
  P -- "live presence and chat<br/>(not stored)" --> R["Public relays<br/>MQTT brokers, Nostr signalling,<br/>then browser-to-browser WebRTC"]
  R --> O["Other students' browsers"]
  H["Vercel / GitHub Pages"] -. "serve the static site only" .-> Device
```

## 2. Where every piece of data lives

| Data | Kept in | Who can see it | How long | Stored by |
| --- | --- | --- | --- | --- |
| Study time per day, sessions (minutes, timer, spot) | `localStorage` · `studyverse_study_log` | Only this browser | 14 days; one all-time total stays | The browser |
| Pomodoro and stopwatch totals | `localStorage` · `studyverse_study_statistics` | Only this browser | Until reset in Stats | The browser |
| Running timers | `localStorage` · `studyverse_focus_timer`, `studyverse_stopwatch_state` | Only this browser | While in use | The browser |
| Preferences (DND, quiet study, chat sound, sharing switch) | `localStorage` | Only this browser | Until changed | The browser |
| Random sharing ID | `localStorage` · `studyverse_anon_id` | This browser; the Sheet owner sees the ID only | Until **Clear history** makes a new one | The browser |
| This tab's profile (name, avatar, seat, topic) | `sessionStorage` · `studyverse_session` | Only this tab | Until the tab closes | The browser |
| Other students seen in the last 2 minutes | `localStorage` · `studyverse_peer_registry` | Other tabs on this device | Pruned after 2 minutes without a heartbeat | The browser |
| Anonymous sessions (if switched on) | Google Sheet in the owner's Google account | The Sheet's owner and whoever they share it with | Until the owner deletes them | Google |
| Live presence: name, gender, avatar, spot, seat, topic, status | Not stored. It passes through public MQTT brokers and Nostr relays, then goes browser to browser | Everyone in the app; also anyone subscribed to the public MQTT topic | Only while live | Nobody |
| Chat messages | Not stored. Same transports as presence | Everyone in that spot; also anyone subscribed to the topic | Only while live | Nobody |
| Page requests | Hosting providers' request logs | Vercel, GitHub | Under their own policies | The host |

## 3. How the stats are made and shown

All of this happens in [`studyLogService.ts`](../src/services/studyLogService.ts),
[`studyInsights.ts`](../src/services/studyInsights.ts) and
[`StudyHistoryCard.tsx`](../src/components/study/StudyHistoryCard.tsx).

1. **The timers save their own state.** The focus timer and the stopwatch write whether they are
   running, and since when, to `localStorage`.
2. **The study log checks once a second.** It reads that saved state. If a focus timer (breaks
   excluded) or the stopwatch is running, it adds the time since its last check to today. Time that
   crosses midnight is split between the two days.
3. **Only time with the app open counts.** The first check starts when the page loads, so time while
   the app is closed is never counted.
4. **Two tabs never count the same moment.** A shared `countedUntil` mark makes sure of that. Other
   tabs pick up changes through the browser's `storage` event.
5. **Sessions:**
   - A run of study becomes a session.
   - A pause of more than 5 seconds ends it.
   - Sessions of a minute or more are kept with their minutes, timer and the spot where they started.
   - A session left running when the app closed is ended the next time the app opens.
6. **Old data is deleted on every save.** Days and sessions older than 14 days go. A single
   all-time total keeps counting.
7. **The weekly notes are simple rules run on the device:**

   | Note | Rule |
   | --- | --- |
   | "Up 35% on last week" | Last 7 days compared with the 7 before (needs 14 days of history) |
   | "3-day streak" | Days in a row with at least a minute, up to today or yesterday |
   | "20m more today to reach your daily average" | Average of this week's study days, minus today, shown before 10 pm |
   | "You study most in the evening" | Session minutes grouped by the hour they started |
   | "Most of it at Central Library" | Session minutes grouped by spot |
   | "Best day: Tue (2h 10m)" | The largest day of the week |

   The panel shows the first four that apply. The welcome screen shows the first.

Because the numbers are worked out where the data lives, the app needs no server to show
someone their own progress. There is also nothing on a server to leak.

## 4. Why the browser, and not cookies or a database of our own

| | `localStorage` (used) | Cookies | `sessionStorage` | IndexedDB | Our own server database |
| --- | --- | --- | --- | --- | --- |
| Leaves the device? | No | **Yes, sent with every request** | No | No | Yes, always |
| Size | About 5 MiB per site | About 4 KB per cookie | About 5 MiB per site | Large (a share of the disk) | Unlimited |
| Lasts | Until cleared, no expiry | Until it expires | Until the tab closes | Until cleared | Until we delete it |
| Effort | Tiny synchronous key–value API | Awkward string API | Same as `localStorage` | Asynchronous, more code | Servers, accounts, security, backups |
| Privacy | Stays with the student | Travels to the server | Stays in the tab | Stays with the student | We hold everyone's data |

What we actually store is small. A session is about 130 bytes of JSON, so even ten sessions a day for
14 days is around 20 KB. That is well under 1% of the space the browser allows. Cookies would be
the wrong tool: they are limited to a few KB and are sent along with every request to the site, so
the student's history would travel to the host on each page load. That is exactly what we wanted to
avoid.

### What "kept by the browser" means in practice

- **One browser, one device, one site address.**
  - Storage belongs to an *origin*. https://sahej-shala.vercel.app and
    https://lucky-pluton.github.io/studyverse/ are different origins, so a student who uses both
    has two separate histories.
  - There is no sync between a phone and a laptop.
- **The student is in control.**
  - **Clear history** in Stats deletes it.
  - Clearing the site's data in browser settings deletes everything.
  - A private or incognito window keeps it only until the window closes.
- **Safari deletes it after 7 days without a visit.** Safari's tracking prevention deletes all
  script-writable storage, including `localStorage`, for a site the user has not interacted with
  for 7 days of Safari use. Web apps added to the home screen are exempt. A Safari student who skips
  a week can lose their 14-day history.
- **Other browsers rarely delete it.** Storage is "best effort": a browser may clear it when the disk
  is nearly full, but MDN notes this very rarely happens for regularly visited sites.
- **It is not secret storage.**
  - Anyone with the device can read it in the browser's developer tools.
  - Any script running on the site could too.
  - That is acceptable for study minutes. It would not be for passwords.

## 5. The central Google Sheet (optional, anonymous)

The code is [`statsShareService.ts`](../src/services/statsShareService.ts) and
[`apps-script/Code.gs`](../apps-script/Code.gs). Setup is in [`apps-script/README.md`](../apps-script/README.md).

**How a row gets there**

1. A session of a minute or more ends in the browser.
2. If the build has `VITE_STATS_SHEET_URL` and the student has sharing on, the browser sends a short
   plain-text request to the Apps Script web app.
   - Plain text avoids the browser's cross-site permission check (CORS), which Apps Script web apps
     don't answer.
   - The cost is that the page can't read the reply.
3. The script then:
   1. checks every field;
   2. takes a lock, so simultaneous requests don't clash;
   3. skips session IDs it has already stored;
   4. adds the rest to the **Sessions** sheet.
4. The **Summary** sheet totals them with formulas: students, sessions, hours, average length, and
   minutes by day, spot and hour.
5. Sessions recorded while sharing is off are marked never to send. Without the URL the app sends
   nothing and hides the switch. That is the state of both live sites today.

**What one row contains**

| Sent | Example | Not sent |
| --- | --- | --- |
| Random student ID, made in the browser | `68be46a4-…` | Name, avatar, gender |
| Random session ID | `0c1f…` | Exact start and end times |
| Date and the hour it started | `2026-11-28`, `19` | Seat, study topic, status |
| Minutes, timer, spot | `48.5`, `focus`, `library` | Chat, presence or device IDs |

**Is it anonymous?**

- **The ID itself:** it is random and is never stored next to a name anywhere the project holds data.
- **The pattern of rows can still point to one person.** The same ID appears across days, spots and
  hours. In a small group, that pattern could identify someone, for example the only student who
  studies at the Open Air Theatre at 6 am. Data like that is better called *pseudonymous* than
  anonymous.
- **The law draws the line there.**
  - GDPR Recital 26 keeps pseudonymised data that can be linked back to a person within data
    protection, and leaves truly anonymous data outside it.
  - India's DPDP Act 2023, section 2(t), defines personal data by whether the individual is
    identifiable from the data or in relation to it.
- **How to keep the risk low:**
  - Keep the **Sessions** sheet private to the owner.
  - Share only **Summary** totals.
  - Pressing **Clear history** starts a new ID, which breaks the link with earlier rows.

*This is a design note, not legal advice.*

**Limits of the Google side**

- **Concurrent requests:**
  - The web app runs as its owner, so every student's request counts against the owner's Apps
    Script quota.
  - The quota allows 30 simultaneous executions per user, and each execution may run for 6 minutes.
  - Requests are tiny, so this is fine for a class or a department. A campus-wide surge could see
    some requests refused.
- **Sheet size:** a spreadsheet holds up to 20 million cells (or 100 MB). At 8 columns, that is
  about 2.5 million sessions.
- **Lost rows:** the browser can't read Google's reply, so a request that reaches Google but fails
  inside the script is treated as sent. A rare row may be lost; duplicates cannot happen.
- **Made-up rows:** the URL ships inside the public site, so anyone who finds it can post
  well-formed fake rows. Read the totals as a good picture of use, not an audited record.

## 6. Live presence and chat: passed along, not kept

To show who is studying where, each open app sends a small presence message every few seconds:
- name and gender
- avatar
- spot and seat
- entry times
- study topic, status and DND

Chat messages travel the same way. The project stores none of this. It is relayed by systems that
already exist:

| Transport | What it does | Stores the data? | Who can read it in transit |
| --- | --- | --- | --- |
| Trystero (WebRTC) | Public Nostr relays only introduce browsers to each other. Those connection offers are encrypted with AES-256-GCM. The data then flows directly browser to browser, encrypted. | No, the relays only see encrypted handshakes | Only the browsers in the room |
| Public MQTT brokers (`broker.emqx.io`, `broker.hivemq.com`) | Fallback transport on the topics `studyverse/global/v2/presence` and `studyverse/global/v2/chat/<spot>` | No. Messages are sent with QoS 0 and are not retained | **Anyone who subscribes to those topics** |
| `BroadcastChannel` and `localStorage` | Between tabs on the same device | Only the 2-minute peer list | The same device |
| Supabase Realtime | Optional. Used only if the build has Supabase keys, or a student enters a Supabase project in the Connection window | Presence only | Whoever owns that Supabase project |

The GitHub repository has no Supabase secrets, so the GitHub Pages build does not use Supabase. The
Vercel project's settings were not checked for this note.

The MQTT row matters. HiveMQ describes its public broker as shared and not meant for private data. The
messages are plain JSON on fixed, guessable topics, so anyone running an MQTT client can watch names,
avatars, spots, study topics and chat while they happen. They are not kept, but they are not private
either.

## 7. Findings and recommendations

1. **Presence and chat are readable on public MQTT brokers (high).**
   - *Option A:* encrypt the MQTT messages with a key shared only inside the app, as Trystero already
     does for its handshakes.
   - *Option B:* move the fallback to a private broker or to Supabase Realtime.
   - *Option C:* drop MQTT and keep Trystero alone.
   - Until one of these is done, tell students in the app that chat is public.
2. **"On by default" fits only truly anonymous data (high if the rows count as personal data).**
   - The DPDP Act's section 6(1) asks for consent that is free, specific, informed, unconditional
     and unambiguous, given by a clear affirmative action. Inaction does not count.
   - If the Sheet rows are treated as pseudonymous personal data, switch sharing to **off until the
     student turns it on**, with the one-line notice as the request.
   - Either way: keep **Sessions** private and publish only **Summary** totals.
3. **Safari's 7-day deletion (medium).** Suggest **Add to Home Screen** to Safari users, since home
   screen web apps are exempt. A one-line hint in Stats would also stop the loss being a surprise.
4. **Two site addresses mean two histories (low).** Choose one public address, for example the Vercel
   site, and redirect the other to it.
5. **Moving devices (low).** An **Export / Import history** button, a small JSON file the student
   keeps, would let them move their 14 days without any server.
6. **More room or durability, if ever needed (low).** Moving the log to IndexedDB and asking for
   `navigator.storage.persist()` would make the data less likely to be cleared when the disk is full.
   It is not needed at today's size, and reports suggest it does not override Safari's 7-day rule.

## Appendix: every key the app keeps in the browser

| Key | Storage | Holds |
| --- | --- | --- |
| `studyverse_study_log` | local | Days (14), sessions (14 days), the running session, all-time total, `countedUntil` |
| `studyverse_study_statistics` | local | Pomodoro and stopwatch totals |
| `studyverse_focus_timer` | local | Focus timer state |
| `studyverse_stopwatch_state` | local | Stopwatch state and laps |
| `studyverse_share_stats` | local | `off` once the student switches sharing off |
| `studyverse_anon_id` | local | The random sharing ID |
| `studyverse_dnd_enabled`, `studyverse_quiet_study_mode`, `studyverse_chat_sound_enabled` | local | Preferences |
| `studyverse_peer_registry` | local | Students seen in the last 2 minutes, shared between tabs |
| `studyverse_custom_supabase_url`, `studyverse_custom_supabase_anon_key` | local | Optional Supabase project typed in by the student |
| `studyverse_session`, `studyverse_tab_window_id` | session | This tab's profile and tab ID |

## Sources

- MDN, [Storage quotas and eviction criteria](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria): 5 MiB of local storage per origin, `QuotaExceededError`, best-effort eviction, `navigator.storage.persist()`.
- MDN, [Window: localStorage property](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage): no expiry, unlike `sessionStorage`.
- MDN, [Using HTTP cookies](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Cookies): about 4 KB per cookie, sent with every request.
- WebKit, [Tracking Prevention in WebKit](https://webkit.org/tracking-prevention/) and [Full Third-Party Cookie Blocking and More](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/): 7-day cap on script-writable storage; home screen web apps exempt.
- Google, [Quotas for Google Services (Apps Script)](https://developers.google.com/apps-script/guides/services/quotas): 6 minutes per execution, 30 simultaneous executions per user.
- Google, [Files you can store in Google Drive](https://support.google.com/drive/answer/37603?hl=en): Sheets up to 20 million cells or 100 MB.
- Google, [Class LockService](https://developers.google.com/apps-script/reference/lock/lock-service): the lock used to serialise writes.
- HiveMQ, [Public MQTT broker](https://www.hivemq.com/public-mqtt-broker/): a shared broker, not for private or production data.
- Trystero README (in `node_modules/trystero`, v0.27.0) and [github.com/dmotz/trystero](https://github.com/dmotz/trystero): AES-256-GCM encrypted signalling; data browser to browser.
- GDPR, [Recital 26](https://gdpr-info.eu/recitals/no-26/): pseudonymised data stays personal data; anonymous data is outside the regulation.
- DPDP Act 2023, [section 2](https://dpdpa.com/dpdpa2023/chapter-1/section2.html) (personal data) and [section 6](https://dpdpa.com/dpdpa2023/chapter-2/section6.html) (consent); official text at [India Code](https://www.indiacode.nic.in/bitstream/123456789/22037/2/a2023-22.pdf).
