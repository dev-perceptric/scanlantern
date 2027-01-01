# ScanLantern for iPhone: design

**Status:** draft, waiting for approval. Nothing is built yet.

This spec explains what the iPhone app does, what it leaves out, and what has to change on the server, so we can plan the build without guessing. Anything marked **(our call)** is a choice made while writing this spec, and it's open to change.

## 1. Why we're making it

ScanLantern already finds security problems and explains how to fix them. Today, people hear about a problem by email or chat, then need a computer to do much about it. The app closes that gap: your phone tells you something is wrong, you read the fix in plain English, and you start a rescan once it's done.

**Who it's for, in order:**

1. **IT providers (MSPs)** who look after many clients and need to know which one needs help.
2. **Small teams and owners** who want to know their site is fine without opening a dashboard.

**It's working when** someone can go from a push alert to the fix steps in one tap, and when an MSP can see which client is worst off within a few seconds of opening the app.

## 2. Scope

### In version 1

- Log in with an existing account, including two-factor codes
- Switch between workspaces, with the ones that need help listed first
- Home screen with the health score and the worst open problems
- Findings list and finding detail, with fix steps
- Change a finding's status and add a comment
- Targets list and target detail
- Start a scan and follow its progress
- Push alerts
- Optional Face ID lock
- Light and dark looks that match the brand

### Left for later

- Adding targets and proving ownership
- Reports, evidence packs and file scans
- Editing schedules, risk rules, integrations, teams and billing
- Attack scans, which need the consent step on the web
- iPad layout, Android, widgets and Apple Watch
- Opening email alert links in the app

### What would make this a failure

- **One customer sees another customer's data.** Every request checks workspace access on the server.
- **Alerts reveal a weak spot on a locked phone.** Push text stays general (see section 7).
- **The phone buzzes so often that people turn alerts off.** The default is High and Critical only.
- **The app becomes a second copy of the web dashboard.** It's for seeing, understanding and acting, so setup stays on the web.

## 3. Approaches

| | How it works | Trade-off |
|---|---|---|
| **A. Expo (React Native), picked** | One TypeScript app with native controls, built in Expo's cloud | Same language as the web app and no Mac needed. Adds a second set of packages to keep up to date. |
| **B. Swift and SwiftUI** | A fully native app | The closest fit with iOS, but it needs a Mac and a second language, and none of our types carry over. |
| **C. Web app in a wrapper** | The website shown inside an app | Quickest to make. It feels like a website, and Apple can reject apps that are little more than a repackaged site. |

We picked Expo because no Mac is connected, the Expo account is ready, and nothing in version 1 needs custom Swift.

## 4. What we already have

| Need | Today | What's missing |
|---|---|---|
| Findings, targets and scans as JSON | `/api/v1` with API keys | A key belongs to one workspace, and the Free plan has no API access. Phones need to log in as a person. |
| Password and two-factor login | Cookie sessions in `src/lib/auth.ts` | A token login for the app |
| Roles and MSP clients | `workspacesFor()` | Nothing. We reuse it. |
| Starting a scan | `startScan()` in `src/lib/public-api-ops.ts` | It expects an API key as the caller. |
| Changing a finding's status | `setFindingStatus()` in `src/app/app/actions.ts` | It's tied to a web form. |
| Alerts | `notify()` and the worker's retry queue | Push alerts for a person's phone |

## 5. Screens

Three tabs: **Home**, **Findings** and **Targets**. The workspace switcher sits at the top of each tab, and settings open from Home.

### Log in

Email and password, then a six-digit code when two-factor is on. "Forgot password?" opens the web page. There's no sign-up form in version 1. New visitors see "ScanLantern for iPhone works with your existing account."

### Home

```
 Northwind Ltd  v                 (o)
 ------------------------------------
            72
        Fair health
   Down 8 from last month

 Fix these first
 [Critical] Database open to the
            internet
            db.northwind.io        >
 [High]     TLS certificate expires
            in 6 days
            shop.northwind.io      >

 Latest scan
 northwind.io     Running, 3 of 6  >
 ------------------------------------
   Home       Findings      Targets
```

- The score uses `healthScore()`, the same as the web, over the last 30 days.
- "Fix these first" shows up to five open findings, worst first.
- If nothing is open, it says "No open problems found" with the time of the last scan.
- If there are no targets, it explains that targets are added at scanlantern.com.

### Workspaces

```
 Workspaces
 Acme Dental        41   2 critical  >
 Northwind Ltd      72   1 high      >
 Our own company    96               >
```

The lowest score comes first, so an MSP sees who needs help. Workspaces with no completed scan say "Not scanned yet" and go last. Search appears when there are more than ten.

### Findings

A list sorted worst first, loading more as you scroll. Filters: status (Open by default), severity and target.

### Finding detail

```
 < Findings
 [Critical]  db.northwind.io
 Your database is open to the
 whole internet

 What it means
 Anyone can try to log in to ...

 How to fix it
 1. Open your firewall settings.
 2. Block port `5432` ...   [Copy]

 Evidence                          >
 History                           >
 ------------------------------------
 [ Rescan ]   [ Change status ]
```

- Steps show in the order the server sends them, and code can be copied.
- **Change status** offers Open, Accepted and False positive, with an optional note. Only a scan can mark something Fixed, the same as on the web.
- **Rescan** starts a normal scan of the target, then opens the scan screen.
- **Some findings can't be re-checked by a normal scan.** Website attack scans and API scans need consent on the web, and Nessus results are imported. For those, the button says "Re-check on the web" and opens the finding there **(our call)**. Otherwise a scan would finish and the problem would stay Open with no reason given. The server sends a `can_rescan` field, so the rule lives in one place.
- The share button sends a link to the finding on the web. People still need to log in to read it.

### Targets

The list shows the host, its grade and the last scan. The detail screen adds open problems, recent scans, the schedule (read-only) and **Scan now**. A target that hasn't been verified says so and links to its web page.

### Scan

Each step shows as waiting, running, done or failed. The screen checks for news every 5 seconds while it's open and the scan is active, then stops. Closing the app doesn't affect the scan.

### Settings

Push alerts, Face ID lock, theme (Auto, Day or Night), the signed-in email, privacy and support links, "Delete my account" and "Log out". Deleting opens an email to `privacy@scanlantern.com`, which is how the privacy policy handles it today.

### States every screen handles

- **Loading:** grey placeholder shapes.
- **Offline:** the last loaded data from this session, with "You're offline. Last updated 10:42." Buttons that change something are off.
- **Error:** what went wrong, plus "Try again".
- **Viewer role:** change buttons are hidden, and the server refuses changes too.
- **Suspended workspace:** the same message as the web, with changes off.
- **Logged out elsewhere:** back to login with "Please log in again."

## 6. Server: the mobile API

New routes live under `/api/mobile/v1`. They stay separate from the public API because their login, limits and plan rules differ. They reuse the same queries and JSON shapes (`findingJson`, `targetJson`, `scanJson`) and the same error format.

| Route | What it does |
|---|---|
| `POST /session` | Email and password. Returns a token and whether a two-factor code is needed. |
| `POST /session/2fa` | Checks the code, then swaps the pending token for a full one. |
| `DELETE /session` | Logs out and removes this phone's push registration. |
| `GET /me` | The person, plus each workspace with its role, score and open counts. |
| `GET /home` | Score, change over 30 days, top findings and latest scan. |
| `GET /findings`, `GET /findings/:id` | List and detail. Detail includes history. |
| `POST /findings/:id/status` | `{ "status", "note" }` |
| `POST /findings/:id/comments` | `{ "note" }` |
| `GET /targets`, `GET /targets/:id` | List and detail. |
| `GET /scans?target_id=`, `GET /scans/:id` | Recent scans, or one scan's progress. |
| `POST /targets/:id/scans` | Starts a scan. |
| `PUT /push` | Registers or refreshes this phone's push token. |
| `GET /push/settings`, `PUT /push/settings` | Alert choices for a workspace. |

### Login and tokens

- Tokens start with `slm_`. They're random, and only their sha256 is stored, in the existing `sessions` table.
- `sessions` gets a `kind` column: `web` (the default) or `mobile`. A cookie can't be used as a mobile token, and a mobile token can't be used as a cookie.
- A full token lasts 90 days from its last use **(our call)**. Use is recorded at most once a day. A pending two-factor token lasts 10 minutes, as on the web.
- Expired sessions get no pushes. Nothing clears old sessions today, so the worker deletes expired ones once a day.
- Seven days before a phone's login expires, it gets one push: "Open ScanLantern to keep getting alerts." That way, someone whose sites stay healthy doesn't lose alerts without knowing **(our call)**.
- A pending token works only on `/session/2fa` and `DELETE /session`.
- Login and two-factor checks share the web's rate-limit keys, so switching to the app gives nobody extra guesses.
- A password reset already deletes every session, so it logs phones out too.
- The phone keeps its token in the iOS Keychain, on that device only.

### Access on every request

- The app sends the chosen workspace in an `X-SL-Workspace` header, on every route except `/session`, `/me` and `PUT /push`.
- The server checks it with `workspacesFor()` each time. If the person can't open it, the answer is `404`.
- Changes need `canEdit()`, and suspended workspaces can be read but not changed.
- A staff member's "view as customer" mode never applies to the app.
- The limit is 120 requests a minute per session.
- The app works on every plan, including Free **(our call)**. Each plan's scan limits still apply.

### Shared code to pull out

These changes keep one set of rules for the web, the public API and the app:

1. **Password check:** move the lookup, rate limit and password check out of `logIn()`.
2. **Finding status and comments:** move the database work out of `setFindingStatus()` and `addComment()`, keeping the risk rule check, the history entry, the ticket comment and `applyRules()`.
3. **Scan caller:** let `startScan()` take a caller that is either an API key or a mobile session, and write the right source to `audit_log`. The hourly scan limit stays shared.

The web and public API should behave exactly as they do now. The existing tests must still pass.

### Database

One new migration, using the next free number when it's built. Cloud checks and the trust page have plans for 021 and 022, so check first.

- `sessions`: add `kind` and `last_used_at`
- `push_devices`: one row per mobile session, with the Expo push token. It's deleted with its session. A push token is unique, so a phone that changes accounts moves to the new session.
- `push_settings`: one row per person and workspace, with on or off, lowest severity and events
- `push_deliveries`: a queue with the same retry fields as `alert_deliveries`, plus the Expo ticket id. Rows waiting for the same phone are merged when the worker picks them up

## 7. Push alerts

- We send through Expo's push service, which passes messages to Apple **(our call)**. It saves us from running our own connection to Apple.
- `notify()` stays the single starting point. Besides filling alert channels, it queues a push for each person who can open the workspace, wants the event and has a phone registered. Push doesn't count toward a plan's alert channels.
- The worker checks access again right before sending, so someone removed from a team stops getting alerts.
- **Defaults:** on for "New problems" at High and above, and off for fixed problems, failed scans and new subdomains. MSP members get alerts for client workspaces too, and can turn each one off.
- **A phone gets at most one alert every 15 minutes (our call).** The first one goes out right away. Anything that arrives during the wait is merged into the next one. An MSP with 100 targets scanning overnight would otherwise get dozens.
- We ask for permission after the first login, with a short explanation first. If the answer is no, Settings explains how to turn alerts on later.

**What the message says.** It can appear on a locked screen and it passes through Expo and Apple, so it names the workspace and the worst severity. It never includes the host, the problem or the evidence.

> **Northwind Ltd**
> 2 new problems, worst is Critical. Open ScanLantern to see them.

A merged alert that covers several workspaces reads:

> **3 workspaces have new problems**
> The worst is Critical. Open ScanLantern to see them.

Tapping it switches to that workspace. One problem opens its detail screen, and several open that workspace's findings list. An alert that covers several workspaces opens the Workspaces screen. The message carries only ids, which are useless without a login.

Failed sends retry like other alerts. The worker also checks Expo's delivery receipts, and removes the phone when Expo says it's no longer registered.

## 8. Security on the phone

- **Face ID lock** is off by default. When it's on, the app asks on opening and after one minute in the background, with the phone passcode as a backup.
- **App switcher:** the screen is covered, so findings don't show in the preview.
- **Storage:** findings stay in memory and are never written to disk. Logging out clears them.
- **Connections:** HTTPS only. There's no tracking or advertising code.
- **Crash reports:** we rely on Apple's own in version 1, so no customer data goes to another company.

## 9. Look and feel

- Follow `brand/README.md`: the Night and Day themes, the lamp as the only accent, and the severity word always next to its color.
- Use native navigation, sheets and menus, so the app feels at home on iPhone.
- The brand fonts are web files (`.woff2`), which iOS can't load. We'll make static `.ttf` files in the weights we need, including DINish at its wide setting, and ship the font licenses in the app.
- Support larger text sizes, VoiceOver and reduced motion. Touch areas are at least 44 points.
- Copy follows `CLAUDE.md` and the brand voice.

## 10. Where the code goes

The app lives in `mobile/` with its own `package.json`, so the web build doesn't install its packages. Add `mobile/` to `.dockerignore`, and check that the web's Tailwind build skips it.

The app uses the current stable Expo SDK, TypeScript in strict mode, and Expo Router. The lowest iOS version is whatever that SDK supports. The JSON types are written once in `mobile/` and checked against real server responses in tests.

The app ID is `com.scanlantern.app` **(our call)**. It can't be changed after launch.

## 11. App Store

- **No prices, upgrade buttons or links to buy.** Plans are sold on the web. Apple allows free companion apps for paid web tools when the app doesn't sell or point to a purchase. If a plan limit is reached, the message says what the limit is and stops there.
- **No sign-up in the app.** Apple requires full in-app account deletion when an app lets people create accounts. Leaving sign-up on the web keeps version 1 smaller.
- **A demo account for Apple's reviewers,** with sample findings, no two-factor and no real customer data.
- **The privacy policy needs an update** to cover push tokens, Expo and Apple. The App Store privacy answers must match it.
- **Explain scanning in the review notes:** scans run on our servers, and only on targets whose ownership was proven.

## 12. Testing

**Server tests, in `tests/`:**

- Wrong password, rate limits, two-factor, expired tokens and logout
- A pending token is refused everywhere else
- Web and mobile tokens can't stand in for each other
- Someone outside a workspace gets `404` on every route
- Viewers and suspended workspaces can't make changes
- MSP members can open client workspaces, and lose access when removed
- Push text never includes a host or finding title
- Push goes to the right people, retries, and drops dead phones
- Alerts inside the 15-minute window merge, and expired logins get none
- Findings from attack, API and Nessus scans come back with `can_rescan: false`

**App tests:** the API client, error states, and tapping an alert while the app is closed, open or locked.

**On a real iPhone, before release:** login with two-factor, a real push from a real scan, Face ID, going offline, large text, VoiceOver and both themes.

## 13. Build order

Each stage ends with something we can check.

1. **Server:** migration, login, read routes, changes and tests.
2. **App, reading:** login, workspaces, Home, Findings, Targets and Scan. First build on a real iPhone.
3. **App, acting:** status, comments and starting scans.
4. **Push:** settings, sending, receipts and opening from an alert.
5. **Finish:** Face ID, accessibility, App Store page and privacy update.
6. **TestFlight, then release.** TestFlight is Apple's beta testing app. Try it with a few MSPs first.

**Done when** a real scan finds a test problem, the phone gets the alert, one tap opens the fix, a rescan starts from the phone, and the finding is marked Fixed without touching a computer.

## 14. What we need from you

- **An Apple Developer account** ($99 a year). It's needed before stage 2 can run on an iPhone. The seller name on the App Store comes from this account, so a company account shows the company's name.
- **Which Expo account should own the app.** A new one for ScanLantern keeps it apart from other projects.
- **An iPhone** for testing.

The server work in stage 1 can start before any of these are ready.
