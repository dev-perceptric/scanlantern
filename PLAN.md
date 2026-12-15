# ScanLantern: Product Plan

**Tagline:** See what hackers see.

**One line:** ScanLantern finds everything a business has on the internet, scans it for security holes on a schedule, and explains each problem in plain English with step-by-step fixes and audit-ready reports.

**Status:** Plan only. No code yet.

---

## 1. The problem

1. Small and mid-size businesses have websites, servers, and old subdomains they forgot about. Hackers find these first.
2. Rules like SOC 2, ISO 27001, HIPAA, and cyber insurance forms ask for regular vulnerability scans. Small teams have no security staff to run them.
3. Existing scanners spit out tech jargon. A non-expert can't tell what matters or how to fix it.
4. MSPs (IT service companies) manage dozens of small clients. They need one place to scan all of them and hand each client a branded report.

## 2. Who it's for

| Group | What they need | Plan they buy |
|---|---|---|
| **MSPs and MSSPs** (main focus) | Scan many clients from one dashboard, white-label reports, a client risk grade they can use to sell more services | MSP |
| **Startups getting SOC 2 or ISO 27001** | Proof of regular scans for the auditor, simple fixes | Starter or Pro |
| **Small SaaS and dev teams** | Catch flaws in websites and APIs without a security hire | Pro |
| **Small businesses and nonprofits** | Cheap, simple check of their website and email setup | Free or Starter |

## 3. What the app does

### 3.1 Accounts and workspaces
- Sign up with email and password, or Google login.
- Each account has a **workspace**. Team members can be invited with roles:
  - **Owner:** billing, delete workspace
  - **Admin:** manage targets, scans, members
  - **Member:** run scans, update findings
  - **Viewer:** read-only (for clients and auditors)
- MSP accounts get **client workspaces** under one parent account. Switching between clients is one click.
- Two-factor login (authenticator app) from day one, since this is a security product.

### 3.2 Targets (what gets scanned)
- A **target** is one domain name, subdomain, or public IP address.
- Users add targets one at a time or paste a list.
- **Ownership check is required before any active scan.** Three ways to prove ownership:
  1. **DNS record:** add a TXT record like `_scanlantern.example.com` → `scanlantern-verify=abc123`
  2. **File upload:** put a file at `https://example.com/.well-known/scanlantern-verify.txt`
  3. **IP addresses:** verified through a reverse DNS name or a file on a web server at that IP
- Verifying a root domain (example.com) covers all of its subdomains.
- ScanLantern re-checks ownership every 30 days. If the proof is gone, scans pause until it's back.
- Private and internal addresses (10.x, 192.168.x, 127.x, and similar) are always refused.

### 3.3 Attack surface discovery ("Surface")
- For each verified root domain, ScanLantern finds:
  - **Subdomains** from public certificate logs (crt.sh) and passive sources (subfinder)
  - **Live hosts** that answer on the web
  - **Tech in use** (web server, CMS, framework) where it can tell
- New subdomains show up in a "Discovered" list. Users click to add them as targets, or turn on auto-add.
- Alert when a new subdomain or new open port appears.

### 3.4 Scanners

Every scan type runs with safe settings by default. Nothing that could crash a site or flood a server runs unless the user turns on Deep Scan.

| Scanner | Tool | What it checks | Run time | Phase |
|---|---|---|---|---|
| **Port scan** | naabu | Open ports on the top 1,000 ports, flags risky ones (database, remote desktop, Redis, Docker API, and others left open to the internet) | 1–3 min | 1 |
| **SSL/TLS scan** | testssl.sh | Expired or soon-expiring certificates, weak protocols (SSL 3, TLS 1.0, TLS 1.1), weak ciphers, missing HSTS, known TLS flaws | 2–5 min | 1 |
| **Known-flaw scan** | Nuclei | Known CVEs, bad settings, exposed admin panels, exposed files (.git, .env, backups), subdomain takeover risks, default logins pages | 5–20 min | 1 |
| **Email security check** | Built in | SPF, DKIM, and DMARC records, plus whether the domain can be spoofed | under 1 min | 1 |
| **Website scan** | OWASP ZAP (baseline) | Missing security headers, cookie settings, mixed content, info leaks. Passive by default. | 5–15 min | 2 |
| **Website deep scan** | OWASP ZAP (active) | SQL injection, cross-site scripting, and other active attacks. Opt-in only, with a warning. | 20–90 min | 2 |
| **API scan** | OWASP ZAP + OpenAPI file | Tests each API endpoint from an uploaded OpenAPI/Swagger file | 10–60 min | 2 |
| **Network scan** | OpenVAS (Greenbone) | Deeper server checks for outdated software and known flaws | 30–120 min | 3 |
| **Internal network scan** | ScanLantern Agent | Scans inside a private office or cloud network | varies | 4 |

**Safety settings on every scan:**
- Nuclei runs without templates tagged `dos`, `fuzz`, `intrusive`, or `bruteforce`, and without out-of-band callbacks.
- Rate limits per target (for example, 50 requests per second for Nuclei).
- One running scan per target at a time.
- A global kill switch to stop all scans at once.

### 3.5 Findings
Each problem found becomes a **finding** with:
- **Severity:** Critical, High, Medium, Low, or Info
- **Plain-English title:** "Your database is open to the whole internet" in place of "PostgreSQL 5432/tcp open"
- **What it means:** 2–3 sentences on why it matters, written for a business owner
- **How to fix it:** numbered steps, with tabs for common setups (Nginx, Apache, Cloudflare, AWS, cPanel, WordPress)
- **Evidence:** the exact URL, port, or response that proves it, for the tech team
- **References:** CVE numbers and links
- **Status:** Open, Accepted (risk is known and okay), False positive, or Fixed
- **History:** first seen, last seen, and every status change with who made it

Rules:
- The same problem found again is merged into one finding, so lists don't fill with repeats.
- If a later full scan no longer finds an open problem, it's marked **Fixed** on its own.
- A fixed problem that comes back is reopened and flagged as "came back."
- Every finding has a **Rescan this** button to check a fix right away.

### 3.6 Risk grade
- Each target and each workspace gets a grade from **A to F**.
- Starting rule:
  - Any open Critical → **F**
  - Any open High → **D**
  - Any open Medium → **C**
  - Only Low left → **B**
  - Nothing open → **A**
- A trend chart shows the grade over time, so MSPs can show clients progress.

### 3.7 Schedules and alerts
- Scan schedules per target: off, daily, weekly, or monthly. Users pick the day and hour.
- Alert channels: email, Slack, Microsoft Teams, and webhooks.
- Alert rules users can turn on or off:
  - New Critical or High finding
  - Certificate expires in 14 days or less
  - New open port
  - New subdomain discovered
  - A fixed problem came back
  - Ownership proof is missing
- Weekly summary email with the grade and top problems.

### 3.8 Reports
- **Executive report (PDF):** grade, trend, top 5 risks, in plain English for managers and clients
- **Technical report (PDF and CSV):** every finding with evidence and fix steps
- **Compliance report (PDF):** maps scans and findings to:
  - SOC 2 (CC7.1: finding and tracking weak spots)
  - ISO 27001:2022 (Annex A 8.8: technical vulnerability management)
  - HIPAA (risk analysis under the Security Rule)
  - Cyber insurance forms (external scanning questions)
- **Note on PCI DSS:** quarterly external scans for PCI (requirement 11.3.2) must come from an Approved Scanning Vendor (ASV). ScanLantern is not an ASV, and the app will say so clearly.
- Reports can be scheduled to email out monthly.

### 3.9 MSP features
- **White-label:** the MSP's logo, colors, and company name on reports, emails, and the client portal
- **Custom portal address:** for example `security.mspname.com`
- **Client portal:** read-only login for each client to see their grade and reports
- **All-clients dashboard:** every client's grade, open Critical/High count, and last scan in one table
- **Bulk setup:** add many clients and targets from a CSV
- **Per-client usage** so the MSP can bill each client
- Later: connections to ConnectWise, HaloPSA, NinjaOne, and Autotask to open tickets from findings

### 3.10 API and integrations
- REST API with API keys: add targets, start scans, pull findings
- Webhooks for scan finished and new finding events
- Slack and Teams alerts (phase 1–2)
- Jira tickets from findings (phase 3)
- Vanta and Drata evidence sync (phase 3)

## 4. Main user flows

### 4.1 First-time user (goal: first results in under 10 minutes)
1. Lands on scanlantern.com, runs the **free quick check** (SSL, email security, and headers, which are passive and safe on any site).
2. Sees a grade and 3 top problems. Signs up to see the rest.
3. Adds their domain. Gets the DNS record or file to prove ownership.
4. Clicks Verify. On success, the first full scan starts by itself.
5. Watches progress live: ports → SSL → known flaws.
6. Sees findings with fixes. Fixes one, clicks Rescan, sees it marked Fixed.
7. Turns on a weekly schedule and email alerts.

### 4.2 MSP
1. Signs up on the MSP plan, uploads logo and colors.
2. Adds clients from a CSV, each with their domains.
3. Sends each client the verification steps (or verifies domains they already manage).
4. Sets weekly scans for all clients at once.
5. Uses the all-clients dashboard to spot who needs help.
6. Sends each client a branded monthly report.

### 4.3 SOC 2 startup
1. Adds its app domains and API.
2. Runs scans monthly on a schedule.
3. Marks findings Fixed or Accepted with notes.
4. Downloads the compliance report for the auditor at the end of the audit window.

## 5. Screens

**Public site**
- Home page with the free quick check
- Pricing
- Features pages (Surface monitoring, Vulnerability scanning, Reports, For MSPs, For SOC 2)
- Compare pages (vs HostedScan, vs Intruder, vs Detectify)
- Docs, API reference, Security and trust page, Terms, Privacy, Acceptable use policy

**App**
- Sign up, log in, two-factor setup, password reset
- Dashboard (grade, trend, top risks, recent scans)
- Targets list and target detail (verify, schedule, scan history, findings)
- Discovered assets (Surface)
- Scans list and live scan view
- Findings list (filter by severity, status, target, scanner) and finding detail
- Reports (create, schedule, download)
- Alerts (channels and rules)
- Settings: workspace, members, branding, API keys, billing, audit log
- MSP: all-clients dashboard, client list, client portal settings

## 6. Pricing and limits

| Plan | Price | Targets | Scan schedule | Includes |
|---|---|---|---|---|
| **Free** | $0 | 1 | Monthly | Ports, SSL, email security, known-flaw scan, basic report |
| **Starter** | $39/month | 10 | Weekly | Everything in Free, Slack and email alerts, compliance report |
| **Pro** | $129/month | 50 | Daily | Everything in Starter, website and API scans, API access, webhooks |
| **MSP** | $299/month and up | 100+, priced per client | Daily | Everything in Pro, white-label, client workspaces, client portal, custom portal address |

- Annual billing saves about 20%.
- 14-day free trial of Pro with no credit card.
- A **target** is one hostname or IP. Subdomains found by Surface count as targets only once they're added.
- Deep Scan and Network Scan run on Pro and MSP plans with a monthly hour limit.

## 7. Safety and legal

Scanning sites a customer doesn't own can be illegal and gets servers banned. These rules are built in from day one:

1. **Ownership check** before any active scan, re-checked every 30 days.
2. **Authorization click-through:** before the first scan, the user confirms they own or have written permission to test each target. Stored with time and IP.
3. **No internal addresses:** every scan re-checks the target's IP right before it runs and refuses private, loopback, link-local, and cloud metadata addresses. This blocks tricks where a domain is pointed at an internal address after it's verified.
4. **Scanner network lockdown:** the scanner containers can't reach private networks or ScanLantern's own servers, enforced by firewall rules inside the container.
5. **Safe defaults:** passive and non-destructive checks only, unless Deep Scan is turned on.
6. **Rate limits** per target and per account.
7. **Scan logs** kept for 12 months: who scanned what, when, and from which IP.
8. **Abuse contact:** `abuse@scanlantern.com`, plus a public page explaining what ScanLantern traffic looks like and how site owners can report it.
9. **Kill switch** to stop all scanning at once.
10. **Terms of service and acceptable use policy** before launch.

**Hosting risk to know about:** scan traffic leaves from the server's IP address. Site owners and their security tools sometimes send abuse reports to the hosting company. Your OVH server (srv1) runs about 140 containers for your other products. If OVH acts on abuse reports against that IP, all of those products could be hit, not only ScanLantern. Running the scanner workers on a separate small OVH server with its own IP keeps that risk away from your other apps. The website and database can still live on srv1.

## 8. How it's built

### 8.1 Parts
| Part | Tech | Where it runs |
|---|---|---|
| **Web app and API** | Next.js + TypeScript | srv1, behind Traefik (HTTPS by Let's Encrypt) |
| **Database** | PostgreSQL 16 | srv1, its own container |
| **Job queue** | A jobs table in Postgres (no Redis needed at the start) | srv1 |
| **Scan workers** | Node.js worker plus naabu, testssl.sh, Nuclei, and later ZAP and OpenVAS in Docker | srv1 at first, or a separate scanner server (see section 7) |
| **Scheduler** | Runs inside the worker, checks every minute for scans that are due | same as workers |
| **Email** | Resend | outside service |
| **Billing** | Stripe | outside service |
| **PDF reports** | Server-side PDF from HTML (headless Chromium) | worker |
| **File storage** | Local disk for reports at first, S3-compatible storage later | srv1 |

### 8.2 Data (main tables)
- `users`, `sessions`, `two_factor`
- `workspaces`, `memberships` (role per user per workspace), `msp_clients` (parent → client workspace)
- `targets` (host, type, ownership status, schedule, next run time)
- `verifications` (method, token, checked times, result)
- `assets` (subdomains and hosts found by Surface)
- `scans` (target, status, which scanners, start and end time, error)
- `scan_jobs` (one row per scanner per scan, the queue)
- `findings` (target, scanner, fingerprint for merging repeats, severity, title, plain-English text, fix steps, evidence, status, first seen, last seen)
- `finding_events` (status changes and comments)
- `alert_channels`, `alert_rules`, `notifications`
- `reports` (type, file, created time, schedule)
- `api_keys`, `audit_log`, `subscriptions`

### 8.3 Plain-English fixes
- A built-in library of fixes for the most common findings: risky open ports, every testssl.sh check, missing security headers, exposed files, and email records.
- For Nuclei findings outside the library, use the template's own description and fix, then clean up the wording.
- Later: an AI step that rewrites any technical finding into plain English with setup-specific fix steps, reviewed against the library.

### 8.4 Deploy
- Code lives in `dev-perceptric/scanlantern`.
- On srv1, it runs from `/docker/scanlantern` with Docker Compose, the same way as your other apps.
- Traefik routes `scanlantern.com` and `app.scanlantern.com` to it using labels.
- **DNS needed:** scanlantern.com currently points to a parking page (192.64.119.133). It needs A records for `scanlantern.com`, `www`, and `app` pointing to `149.56.19.140`.
- Backups: nightly Postgres dump kept for 14 days.
- Uptime check added to your existing `uptime` container.

## 9. Build phases

### Phase 1: MVP (about 4 weeks)
- Accounts, workspaces, two-factor login
- Targets with DNS and file ownership checks
- Port scan, SSL scan, known-flaw scan (safe mode), email security check
- Findings with plain-English fixes, statuses, auto-fix detection
- Risk grade A–F
- Schedules and email alerts
- Simple HTML/PDF report
- Free quick check on the home page
- Deployed on scanlantern.com

### Phase 2: Paid launch (weeks 5–8)
- Stripe billing and plan limits
- Surface monitoring (subdomain discovery)
- Website and API scanning with ZAP
- Slack, Teams, and webhook alerts
- Compliance report (SOC 2, ISO 27001, HIPAA, insurance)
- Public API with keys

### Phase 3: MSP (weeks 9–12)
- Client workspaces and all-clients dashboard
- White-label reports, emails, and portal
- Client portal with custom address
- CSV bulk setup
- Network scanning with OpenVAS
- Jira, Vanta, and Drata connections

### Phase 4: Later
- Internal network agent
- PSA connections (ConnectWise, HaloPSA, NinjaOne, Autotask)
- AI plain-English rewriting for every finding
- Dark web leak alerts
- File upload scanning API (the Scanii-style product) as a second product

## 10. Getting customers

1. **Free quick check** on the home page: anyone enters a domain and gets an SSL, email, and header grade. This is the main lead magnet.
2. **SEO pages:** "free SSL checker," "DMARC checker," "open port checker," "SOC 2 vulnerability scanning," and compare pages against HostedScan, Intruder, and Detectify.
3. **MSP outreach:** cold email and LinkedIn to small MSPs, with a free MSP trial.
4. **MSP communities:** r/msp, MSPGeek, and local IT groups.
5. **Listings:** G2, Capterra, Product Hunt, AWS Marketplace later.
6. **Partners:** SOC 2 auditors and compliance consultants who can recommend it.

## 11. Numbers to track
- Free checks run per week
- Sign-ups, and the share who verify a domain
- Time from sign-up to first scan results
- Free to paid conversion
- Monthly recurring revenue and churn
- MSP accounts and clients per MSP
- False positive reports (keep this low)
- Abuse reports received (keep this at zero)

## 12. Decisions needed before building
1. **Domain:** confirm it's `scanlantern.com`, and where it's registered, so the DNS records can be added.
2. **Scanner server:** run scan workers on srv1, or on a separate small OVH server with its own IP (see section 7).
3. **First audience for launch:** MSPs first, or SOC 2 startups first. This changes which Phase 2 and 3 features come first.
4. **Email:** use Resend for login and alert emails, and which sending address (for example `alerts@scanlantern.com`).
5. **Billing:** which Stripe account to use.
6. **Repo visibility:** `dev-perceptric/scanlantern` is public right now. Decide whether to keep the code public.
