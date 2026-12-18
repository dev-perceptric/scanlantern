# Build plan: the next six features

We build them in this order, one at a time. Each one ships, gets tested and is deployed before the next starts.

| # | Feature | New migration | Plans |
| --- | --- | --- | --- |
| 1 | SOC 2 evidence pack | 017_evidence.sql | Starter and up |
| 2 | Ticket sync (Jira, Linear, GitHub) | 018_tickets.sql | Pro and up |
| 3 | Free tools | 019_free_tools.sql | Public, no account |
| 4 | Admin panel | 020_admin.sql | You only |
| 5 | Cloud checks (AWS, Azure, Google Cloud) | 021_cloud.sql | Pro and up |
| 6 | Trust page | 022_trust.sql | Starter and up |

Every feature follows the house rules: the TypeScript style hook, sealed secrets (`src/lib/crypto.ts`), `audit_log` rows for every change, rate limits, light and dark screenshots, and tests in `tests/`.

---

## 1. SOC 2 evidence pack

**Goal:** one button that makes a ZIP an auditor accepts as proof that the company scans for weak spots, fixes them, and does it on a schedule.

### What is in the ZIP

| File | What it holds |
| --- | --- |
| `summary.pdf` | Cover page, audit period, targets, scan cadence, counts by severity, time to fix by severity, open items with reasons |
| `scans.csv` | Every scan in the period: date, target, scan types, who started it (schedule or person), result, finding counts |
| `findings.csv` | Every finding open at any point in the period: first seen, fixed date, days to fix, severity, status, risk rule applied |
| `finding-history.csv` | Every status change and comment from `finding_events`, with who and when |
| `targets.csv` | Each target, how ownership was proven, when, and its schedule |
| `access.csv` | Team members, roles, 2FA on or off, join dates |
| `changes.csv` | `audit_log` rows for the period (schedule changes, risk rules, deletes) |
| `controls.md` | A short map of which file supports which common SOC 2 point (CC7.1 scanning, CC7.2 monitoring, CC4.1 review). Worded as "commonly used for", never "passes" |
| `manifest.json` | SHA-256 of every file, the workspace, the period and when the pack was made |

### Build steps

1. **Migration 017:**
   - `evidence_packs` table: id, workspace_id, period_start, period_end, status (queued, building, ready, failed), file_path, size, sha256, created_by, created_at, expires_at.
   - Add `archived_at` to `targets` (see the edge cases: deleting a target must keep its history).
2. **Soft delete for targets:** "Delete target" now sets `archived_at`, stops scans and hides it everywhere. A real delete runs only after 400 days or when the workspace is closed.
3. **Worker job:** `evidenceTick` builds packs one at a time. It renders `summary.pdf` through the existing report renderer, writes the CSVs with `src/lib/csv.ts`, then zips into `/data/evidence/<id>.zip`.
4. **App page:** `/app/evidence` with a period picker (last 3, 6 or 12 months, or custom dates), a "Build pack" button, and a list of past packs with download links.
5. **Download route:** session auth, same workspace, file streamed, link expires after 30 days.
6. **API:** `POST /api/v1/evidence` and `GET /api/v1/evidence/{id}` for MSPs who automate this.

### Edge cases

- **Period longer than the account:** the pack starts at the workspace's first scan and says so on the cover.
- **A target deleted during the period:** its scans and fixes still show, marked "Removed on <date>". This is why soft delete comes first.
- **No scans in the period:** the pack still builds, and the cover says "No scans ran in this period" in plain words. We never hide gaps.
- **Huge workspace (100,000+ findings):** CSVs are streamed row by row, never held in memory. A 500 MB cap stops a runaway pack and marks it failed with a reason.
- **Two packs at once:** one build per workspace at a time. A second click shows the one already running.
- **Time zones:** every date is UTC with a note on the cover. The period picker uses the person's browser zone and converts.
- **Accepted risks:** findings marked "accepted" or "false positive" list who did it, when and their note. Auditors ask about these first.
- **MSP parent:** the parent can build a pack for each client workspace. A client's pack never includes other clients.
- **Free plan:** the button shows the plan upgrade notice.
- **Disk:** packs expire after 30 days and a cleanup job deletes the files.

### Done when

A 12-month pack builds for the test workspace, every CSV opens in Excel, the manifest hashes match, and an archived target's history still appears.

---

## 2. Ticket sync

**Goal:** findings become tickets in the customer's tracker, and the ticket closes when our next scan proves the fix.

### How it connects (v1)

| Tracker | How the customer connects | What we store |
| --- | --- | --- |
| Jira Cloud | Site URL, email, API token | Sealed token, site, project key, issue type, "done" transition |
| Linear | Personal API key | Sealed key, team id, "done" state id |
| GitHub Issues | Fine-grained token with Issues read and write on one repo | Sealed token, owner/repo |

OAuth apps come in v2 once there are customers asking. Tokens work today with no app review.

### Build steps

1. **Migration 018:**
   - `ticket_links` table: one per tracker per workspace, with sealed credentials, settings (min severity, auto or manual, include evidence yes or no), status (ok, broken), last_error.
   - `finding_tickets` table: finding_id, link_id, external_id, external_url, state (open, closed), last_synced_at. Unique on (finding_id, link_id).
   - `ticket_jobs` queue: action (create, comment, close, reopen), attempts, next_try_at.
2. **Connect screen** at `/app/integrations`: pick tracker, paste details, "Test connection" makes a read call and lists projects or repos so the person picks one from a list.
3. **Rules:** auto-create for new findings at or above a severity, or manual only. A "Create ticket" button sits on every finding page either way.
4. **Worker:** `ticketTick` works the queue with the same backoff as alerts (2^n minutes, max 6 tries).
5. **Scan hooks:**
   - New finding that matches the rule → create.
   - Finding fixed and verified by a scan → comment "Verified fixed by scan on <date>" and close.
   - Finding reopened → reopen the ticket with a comment.
6. **Ticket body:** title, severity, host and port, what we found, how to fix, a link back to the finding. Jira gets Atlassian Document Format; Linear and GitHub get Markdown.

### Edge cases

- **First connect with 400 open findings:** we never flood the tracker. The connect screen asks "Create tickets for the 400 open findings?" with a count, and the default is new findings only.
- **Token revoked or expired (401 or 403):** the link turns "broken", jobs pause, and workspace admins get one email. Fixing the token resumes the queue.
- **Rate limits (429, GitHub secondary limits):** honor `Retry-After`, slow the whole link and keep order.
- **Project or repo deleted (404):** mark broken with "The project no longer exists. Pick a new one."
- **Jira required fields:** before saving, we read the create screen for the issue type. If it has required fields we can't fill, we show which ones and stop.
- **Jira workflows differ:** the person picks the "done" transition from a list we fetch. If the transition isn't allowed from the ticket's current state, we comment instead of failing.
- **Someone closes the ticket by hand while the finding is still open:** we never reopen it on our own. The next scan adds one comment "Still seen on <date>", once per week at most.
- **Someone deletes the ticket:** next sync gets 404, we clear the link, and the finding shows "Ticket was deleted".
- **Duplicates:** the unique key and a check before create stop two tickets for one finding, even if two jobs race.
- **Secrets in evidence:** evidence is left out by default. The person can turn it on.
- **Self-hosted Jira URL:** must be https and pass `resolvePublic`, so it can't point at our own network.
- **Target or finding deleted:** the ticket stays and gets a comment saying so.
- **Finding merged or rescored by a risk rule:** severity changes update the ticket's priority and add a comment.

### Done when

In a test Jira, Linear and GitHub repo: a new finding makes a ticket, a fix closes it, a reopen reopens it, a revoked token pauses cleanly, and no duplicates appear after 3 runs.

---

## 3. Free tools

**Goal:** public pages that rank on Google and turn visitors into sign-ups.

### The tools

| Page | Checks |
| --- | --- |
| `/tools/ssl-checker` | Certificate, expiry, chain, TLS versions, weak ciphers |
| `/tools/email-security` | SPF, DKIM (common selectors), DMARC, MX, MTA-STS |
| `/tools/security-headers` | HSTS, CSP, X-Frame-Options and the rest, with a grade |
| `/tools/open-ports` (later) | Top 20 ports only, and only for the visitor's own IP |

These reuse `src/lib/checks/`. They are passive: one connection or one DNS lookup, so no ownership check is needed.

### Build steps

1. **Migration 019:** `tool_results` table: id (short random slug), tool, host, result jsonb, created_at. Results kept 30 days.
2. **Pages:** server-rendered, fast, with real text about each check under the tool so Google has words to rank.
3. **Result page:** `/tools/<tool>/r/<slug>` is shareable and shows "Scan this site every week. Start free."
4. **Cache:** the same host and tool within 10 minutes returns the saved result.
5. **SEO:** titles, meta descriptions, a sitemap, and FAQ schema on each tool page.

### Edge cases

- **Abuse:** 10 checks per minute per IP and 100 per day. Per host, 30 checks per hour from all visitors combined.
- **Private or internal hosts:** `resolvePublic` refuses `localhost`, 10.x, metadata IPs and DNS names that point to them. Checks run on the resolved IP, so a second DNS answer can't change it (DNS rebinding).
- **Bad input:** we accept a domain or a URL and strip it to the host. IP addresses are refused for the email tool. Unicode domains are turned into punycode.
- **Slow or dead hosts:** 8-second timeout, with a plain result: "We could not connect on port 443."
- **Hosts with no HTTPS:** the SSL tool says so and the headers tool checks HTTP and flags the missing HTTPS.
- **Share links for private names:** result pages are `noindex` so customer names don't show up on Google.
- **Bots:** if abuse grows, add Cloudflare Turnstile. It is planned for, but not built in v1.

### Done when

All three tools work for 10 real domains, the limits trigger, private addresses are refused, and Lighthouse SEO scores 95 or more.

---

## 4. Admin panel

**Goal:** you can see and manage every customer from one place without touching the database.

### Screens at `/admin`

| Screen | What it shows |
| --- | --- |
| Overview | Sign-ups, paying workspaces, revenue by plan, scans today, failed scans, queue length |
| Workspaces | Search by name or email; plan, targets, members, last scan, Stripe link |
| Workspace detail | Targets, recent scans, usage against plan limits, audit log; actions below |
| Scans | Running and failed scans across everyone, with the worker log line |
| Abuse | Reports logged by hand, linked to a target, with status |
| System | Worker heartbeat, OpenVAS feed date, ClamAV version, disk use |

### Actions

Suspend or unsuspend a workspace, pause a target, change a plan by hand (for deals), cancel a stuck scan, resend a verification email, and view as the customer (read only).

### Build steps

1. **Migration 020:**
   - `users.is_admin` boolean.
   - `workspaces.suspended_at` and `suspended_reason`.
   - `abuse_reports` table: id, target_id, reporter, received_at, notes, status (open, paused, closed).
2. **Make yourself admin** with a script on the server: `scripts/make-admin.ts <email>`. There is no button for it.
3. **Guard:** every `/admin` route checks `is_admin` and that 2FA is on. Admin pages are never cached.
4. **Suspended workspaces:** the worker skips their scans, the API returns 403 `workspace_suspended`, and the app shows a notice with the reason.

### Edge cases

- **Admin without 2FA:** admin pages refuse and send them to set up 2FA first.
- **View as customer:** read-only, with a lamp banner across the top. Every view is written to `audit_log`. Server actions refuse while viewing as.
- **Suspend during a running scan:** the running scan is stopped and marked "Stopped by ScanLantern".
- **Plan change by hand vs Stripe:** a manual plan sets `plan_override`. A Stripe webhook can't undo it until the override is cleared.
- **Search with odd input:** queries are parameterized and capped at 100 rows.
- **Admin link exposure:** `/admin` returns 404 to everyone who isn't an admin, so its existence isn't advertised.

### Done when

You can find any workspace by email, suspend it, see its scans stop, view as it, and every action shows in the audit log.

---

## 5. Cloud checks

**Goal:** connect a cloud account with read-only access and find risky settings: public storage, open databases, admin keys with no MFA, logging turned off.

### Engine

Prowler (open source, Apache-2.0) runs inside the worker image. It supports AWS, Azure and Google Cloud and writes JSON results. We map its results into our `findings` with the `cloud` scanner name, using our severities and fix steps.

### How customers connect

| Cloud | Method | What we store |
| --- | --- | --- |
| AWS | A role in their account that trusts our AWS account, with an external ID unique to them. We give a one-click CloudFormation link that makes it with `SecurityAudit` and `ViewOnlyAccess` | Role ARN, external ID |
| Azure | An app registration with the Reader and Security Reader roles on the subscription | Tenant id, client id, sealed client secret, subscription ids |
| Google Cloud | A service account with Viewer and Security Reviewer roles | Sealed JSON key, project ids |

### Build steps

1. **Before coding:** a ScanLantern AWS account with one IAM user whose only right is `sts:AssumeRole`. You create it; I give you the exact policy.
2. **Migration 021:**
   - `cloud_accounts` table: workspace_id, provider, display name, sealed credentials, status, last_checked_at, last_error.
   - Allow `scanner = 'cloud'` and a `cloud_account_id` on findings, alongside `target_id`.
3. **Connect flow** at `/app/cloud`: pick a provider, follow the steps, then "Test connection" runs one read call before saving.
4. **Scans:** cloud checks use the same schedules (daily, weekly, monthly). The worker runs Prowler with a 60-minute cap and maps results.
5. **Findings page:** filter by cloud account. Each cloud finding shows the resource (bucket name, region) and the fix in console steps and CLI.

### Edge cases

- **Too much access given:** before saving, we test a harmless write call. If it works, we warn "This role can change your account. Use read-only access." and refuse to save.
- **Wrong or reused external ID (AWS):** each workspace gets its own; we never accept one typed by the customer. This blocks the "confused deputy" trick where someone points us at another company's role.
- **Role deleted or secret expired:** status turns "broken", scans pause, admins get one email.
- **Azure secrets expire** (max 2 years): we read the expiry and warn 30 days early.
- **Huge accounts:** many regions and thousands of resources. Prowler runs per region in parallel up to a cap, and a scan that hits 60 minutes saves what it found and marks itself partial.
- **Disabled regions (AWS opt-in regions):** skipped with no error.
- **Same account connected by two workspaces:** allowed, since an MSP and its client may both do it. Each gets its own findings.
- **Findings that vanish because a resource was deleted:** treated as fixed, with the note "Resource no longer exists".
- **Cost to the customer:** read calls are free in all three clouds. We still list the API calls in our docs.
- **Credentials safety:** keys are sealed and never shown again. The Azure and Google keys are decrypted only inside the worker job, and the temp file is deleted after the run.

### Done when

A test AWS account with a public S3 bucket and an Azure test subscription each show the right findings, a write-capable role is refused, and a deleted role marks the account broken.

---

## 6. Trust page

**Goal:** a public page a customer links from their website or sends to buyers, showing they scan and fix.

### What the page shows

- The company name and logo (from white-label settings).
- Each target they choose to list, with its grade, scan cadence ("Scanned weekly") and last scan date.
- Optional: open finding counts by severity.
- A line at the bottom: "Monitored by ScanLantern" linking to the home page.
- Never: finding titles, hosts not chosen, ports, evidence or anything an attacker could use.

### Build steps

1. **Migration 022:**
   - `trust_pages` table: workspace_id, slug, enabled, show_counts, title, intro, noindex, created_at.
   - `trust_page_targets` table: page_id, target_id, sort order.
2. **Settings screen** at `/app/trust`: turn on, choose a slug, pick targets, preview.
3. **Public route:** `/trust/<slug>`, server-rendered, cached for 5 minutes.
4. **Badge:** `/trust/<slug>/badge.svg` showing the grade, for their website footer, cached for 1 hour.

### Edge cases

- **Grade drops:** the page shows the real grade. Customers can hide counts, but they can't pick an old grade or freeze it. This keeps the page honest and protects our name.
- **No recent scan:** if the last scan is older than twice the schedule, the target shows "Not scanned recently" in place of a grade.
- **Target loses verification or gets archived:** it drops off the page.
- **Slug rules:** 3 to 40 lowercase letters, numbers and dashes. Reserved words (admin, api, app, login, scanlantern) are refused. Taken slugs show "That name is taken".
- **Slug change:** the old slug redirects for 90 days, so links people shared keep working.
- **Plan downgrade to free:** the page turns off and shows a simple "This page is not available".
- **Suspended workspace:** the page returns 404.
- **Logo files:** we serve the stored copy, never a link to the customer's server.
- **Search engines:** indexed by default so buyers can find it. `noindex` is one checkbox.

### Done when

A page with two targets shows the right grades, the badge updates after a scan, a stale target shows "Not scanned recently", and hiding counts hides them.

---

## Before we start

- **For #2:** a free Jira Cloud site, a Linear workspace and a GitHub test repo, to test against.
- **For #5:** a ScanLantern AWS account, plus Azure and Google Cloud test accounts.
- Everything else can be built now.
