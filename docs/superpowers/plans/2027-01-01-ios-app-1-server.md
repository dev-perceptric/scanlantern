# iPhone App, Part 1: Server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the iPhone app a safe way to log in, read a person's workspaces, change findings and start scans.

**Architecture:** New Next.js routes under `/api/mobile/v1` sit on the queries and JSON shapes the public API already uses. Phones log in as a person with a bearer token kept in the existing `sessions` table. Rules that live inside web form actions move into shared functions, so the web and the app can't drift apart.

**Tech Stack:** Next.js 15 route handlers, TypeScript, postgres.js, PostgreSQL 16, zod, `node:test` through `tsx`.

**Spec:** `docs/superpowers/specs/2027-01-01-ios-app-design.md` (sections 4, 6, 8 and 12)

## Where this fits

The spec has six build stages. Each plan gives us something that works by itself.

| Plan | Spec stages | Written when |
|---|---|---|
| **1. Server (this one)** | 1 | Now |
| **2. App** | 2 and 3 | After this lands, so it's written against real responses |
| **3. Push alerts** | 4 | After plan 2, because it needs a real iPhone build |
| **4. Finish and release** | 5 and 6 | After plan 3 |

The spec describes one migration. We split it in two: sessions now, and the push tables in plan 3 with the code that uses them.

## Global Constraints

- Token prefix is `slm_`. Only the token's sha256 is stored.
- A full mobile session lasts 90 days from last use, recorded at most once a day. A pending two-factor session lasts 10 minutes.
- The mobile limit is 120 requests a minute per session.
- Login and two-factor checks share the web's rate-limit keys: `login:<email>` (10 in 15 minutes) and `2fa:<userId>` (6 in 15 minutes).
- The workspace comes from the `X-SL-Workspace` header, and is checked with `workspacesFor()` on every request. No access means `404`.
- The app works on every plan. Mobile routes never check `plan.api`.
- No mobile response mentions prices or upgrading.
- Errors use `apiError(status, code, message)`, and successes use `ok(data)`. Both set `Cache-Control: no-store`.
- Web and public API behavior stays the same.
- House style: `readonly` fields, explicit return types, named constants for numbers, `const` arrows for one-liners, no `any`.
- Error copy follows `brand/README.md`: say what went wrong and how to fix it, with no apology and no exclamation marks.

## Running the tests

Tests that touch the database need `DATABASE_URL`. Use a throwaway database, never a real one:

```bash
B=/usr/lib/postgresql/16/bin; D=/var/tmp/sl-pg
mkdir -p $D && chown postgres $D
runuser -u postgres -- $B/initdb -D $D/data -A trust
runuser -u postgres -- $B/pg_ctl -D $D/data -o "-p 55432 -k $D" -l $D/log -w start
$B/createdb -h 127.0.0.1 -p 55432 -U postgres sl_test
export DATABASE_URL=postgres://postgres@127.0.0.1:55432/sl_test SERVER_IP=149.56.19.140
npm run migrate
```

`SERVER_IP` is needed by one existing test in `tests/net.test.ts`. **Baseline before any change: 153 tests, all passing with both variables set.**

`headers()` from Next throws outside a real request, so `clientIp()` and `audit()` fail when a test calls a route directly. New code therefore reads the IP from the `Request` and passes it along.

## Review Focus

1. **A phone capitalizes or pads the email** (` Ana@Example.com `). Login works. Pinned in Task 2.
2. **Someone is removed from a team while the app is open.** The next request gets `404`, with no cached access. Pinned in Task 3.
3. **A workspace has targets but no finished scan.** The score is `null`, never a reassuring 100. Pinned in Tasks 3 and 4.
4. **"Scan now" is tapped twice.** The second tap returns the scan already running. Pinned in Task 5.
5. **A finding id from another workspace is sent to a change route.** The answer is `404`, and nothing is written. Pinned in Task 5.

## Files

| File | Job |
|---|---|
| `db/migrations/021_mobile.sql` | New columns on `sessions` |
| `src/lib/mobile-session.ts` | Make, read, extend, end and clean up mobile sessions |
| `src/lib/credentials.ts` | Password and code checks, shared by web and app |
| `src/lib/mobile-api.ts` | Checks each request: session, rate limit, workspace, role |
| `src/lib/mobile-data.ts` | Scores per workspace, home data, `can_rescan` |
| `src/lib/finding-ops.ts` | Change a status or add a comment, shared by web and app |
| `src/app/api/mobile/v1/**/route.ts` | Thin routes |
| `tests/mobile-helpers.ts` | Fixtures shared by the three test files |
| `tests/mobile-auth.test.ts`, `tests/mobile-read.test.ts`, `tests/mobile-write.test.ts` | Tests |

---

### Task 1: Mobile sessions

**Files:**
- Create: `db/migrations/021_mobile.sql`, `src/lib/mobile-session.ts`, `tests/mobile-helpers.ts`, `tests/mobile-auth.test.ts`
- Modify: `src/lib/auth.ts` (`getSession`), `worker/index.ts` (`hourlyChores`), `docs/build-plan-next.md` (cloud becomes 022, trust becomes 023)

**Interfaces:**
- Produces:
  - `MOBILE_PREFIX = "slm_"`
  - `interface MobileSession { readonly id: string; readonly user: User; readonly pending2fa: boolean }` (`id` is the stored sha256)
  - `startMobileSession(userId: string, pending2fa: boolean, ip: string, userAgent: string): Promise<string>` returns the token
  - `readMobileSession(token: string): Promise<MobileSession | undefined>`
  - `endMobileSession(id: string): Promise<void>`
  - `deleteExpiredSessions(): Promise<number>`
  - `requestIp(request: Request): string`, the first `x-forwarded-for` entry or `"unknown"`
  - Helpers: `fixture(options?: { plan?: PlanId; role?: Role })` returning `{ workspaceId, userId, targetId, email, host, password }` with a real password hash and a verified target; `addFinding(workspaceId, targetId, fields?)` returning its id; `addDoneScan(workspaceId, targetId)` returning its id; `mobileRequest(path, { token?, workspaceId?, method?, body? })` returning a `Request`; `cleanUp()`. Follow `fixture()` in `tests/admin.test.ts`.

- [ ] **Step 1: Write the migration**

```sql
-- Phone logins. They share the sessions table, so a password reset logs phones out too.
alter table sessions
  add column kind text not null default 'web' check (kind in ('web', 'mobile')),
  add column last_used_at timestamptz not null default now();
create index sessions_expires on sessions (expires_at);
```

- [ ] **Step 2: Write the helpers and these failing tests in `tests/mobile-auth.test.ts`**

```ts
test("a mobile token reads back as its person, and is stored only as a hash", async () => {
  const { userId, email } = await fixture();
  const token = await startMobileSession(userId, false, "192.0.2.1", "test");
  assert.ok(token.startsWith("slm_"));
  assert.equal((await readMobileSession(token))?.user.email, email);
  assert.equal((await sql`select 1 from sessions where id = ${token}`).length, 0);
});

test("web sessions and expired sessions don't work as mobile tokens", async () => {
  const { userId } = await fixture();
  const token = await startMobileSession(userId, false, "192.0.2.1", "test");
  await sql`update sessions set kind = 'web' where id = ${sha256(token)}`;
  assert.equal(await readMobileSession(token), undefined);
  await sql`update sessions set kind = 'mobile', expires_at = now() - interval '1 second' where id = ${sha256(token)}`;
  assert.equal(await readMobileSession(token), undefined);
});

test("using a session extends it to 90 days, but a pending one is never extended", async () => {
  const { userId } = await fixture();
  const daysLeft = async (token: string): Promise<number> =>
    Number((await sql`select extract(epoch from expires_at - now()) / 86400 as days from sessions where id = ${sha256(token)}`)[0].days);
  const age = (token: string) => sql`update sessions set last_used_at = now() - interval '2 days', expires_at = now() + interval '5 minutes' where id = ${sha256(token)}`;
  const full = await startMobileSession(userId, false, "192.0.2.1", "test");
  await age(full);
  await readMobileSession(full);
  assert.ok((await daysLeft(full)) > 89);
  const pending = await startMobileSession(userId, true, "192.0.2.1", "test");
  await age(pending);
  await readMobileSession(pending);
  assert.ok((await daysLeft(pending)) < 1);
});

test("cleanup removes expired sessions only", async () => {
  const { userId } = await fixture();
  const old = await startMobileSession(userId, false, "192.0.2.1", "test");
  const live = await startMobileSession(userId, false, "192.0.2.1", "test");
  await sql`update sessions set expires_at = now() - interval '1 day' where id = ${sha256(old)}`;
  assert.ok((await deleteExpiredSessions()) >= 1);
  assert.equal((await sql`select 1 from sessions where id = ${sha256(old)}`).length, 0);
  assert.ok(await readMobileSession(live));
});
```

- [ ] **Step 3: Run them and see them fail**

Run: `npm run migrate && npx tsx --test tests/mobile-auth.test.ts`
Expected: FAIL, cannot find module `../src/lib/mobile-session`.

- [ ] **Step 4: Implement `src/lib/mobile-session.ts`** with the signatures above. `readMobileSession` refuses tokens without the prefix before it queries. The extension is one `update` that only runs when `last_used_at` is over a day old and `pending_2fa` is false.

- [ ] **Step 5: Keep the two kinds apart on the web.** Add `and s.kind = 'web'` to the query in `getSession()`. `setViewAs`, `pickWorkspace` and `endSession` only run with a cookie `getSession()` accepted, so they don't change.

- [ ] **Step 6: Clean up.** Add `deleteExpiredSessions()` to the `Promise.all` in the worker's `hourlyChores()`. That's more often than the daily cleanup in the spec, and it needs no timer of its own.

- [ ] **Step 7: Run the tests and the type check**

Run: `npx tsx --test tests/mobile-auth.test.ts & npm run typecheck & wait`
Expected: 4 pass, and no type errors.

- [ ] **Step 8: Commit** with the message `Add mobile sessions`.

---

### Task 2: Login, two-factor and logout

**Files:**
- Create: `src/lib/credentials.ts`, `src/lib/mobile-api.ts`, `src/app/api/mobile/v1/session/route.ts`, `src/app/api/mobile/v1/session/2fa/route.ts`
- Modify: `src/app/(auth)/actions.ts` (`logIn`, `checkTwoFactor`), `src/lib/auth.ts` (`audit`)
- Test: `tests/mobile-auth.test.ts`

**Interfaces:**
- Consumes: everything Task 1 produces.
- Produces:
  - `checkPassword(email: string, password: string): Promise<PasswordCheck>`, where `PasswordCheck` is `{ ok: true; userId: string; totpEnabled: boolean }` or `{ ok: false; reason: "limited" | "mismatch" }`. It trims and lowercases the email.
  - `checkCode(userId: string, code: string): Promise<"ok" | "limited" | "wrong">`. `codeMatches()` already ignores spaces in the code.
  - `audit(workspaceId, userId, action, detail?, ip?: string)`. Without `ip` it calls `clientIp()` as today.
  - `mobileSession(request: Request, allowPending?: boolean): Promise<MobileSession | NextResponse>`, which reads the bearer token and applies the rate limit under the key `mobile:<session id>`.

| Case | Status | Code | Message |
|---|---|---|---|
| Body isn't valid | 400 | `bad_login` | Enter your email and password. |
| Wrong email or password | 401 | `mismatch` | That email and password don't match. |
| Too many logins | 429 | `rate_limited` | Too many tries. Wait 15 minutes and try again. |
| Wrong code | 401 | `bad_code` | That code didn't work. Check the time on your phone and try again. |
| Too many codes | 429 | `rate_limited` | Too many wrong codes. Wait 15 minutes. |
| No token, or an old one | 401 | `unauthorized` | Please log in again. |
| Pending token on another route | 401 | `code_required` | Enter your six-digit code to finish logging in. |

Login returns `{ token, needs_code }`. Two-factor returns `{ token, needs_code: false }` with a new token and ends the pending one. Logout returns `{ ok: true }`.

- [ ] **Step 1: Write these failing tests.** Call the exported route functions directly.
  - `login accepts a capitalized, padded email`: sends `" " + email.toUpperCase() + " "`; expects 200, `needs_code === false`, and a token that `readMobileSession` accepts.
  - `wrong password and unknown email give the same answer`: both 401, and the two bodies are `deepEqual`.
  - `the eleventh login try is refused, even with the right password`: ten wrong tries, then the right password; expects 429.
  - `two-factor gives a pending token, then swaps it`: sets `totp_enabled` and a secret sealed with `encrypt()`. The pending token gets 401 `code_required` from `mobileSession(request)`. Posting a valid code written as `"123 456"` style, with a space, gives a new working token, and the old one reads as `undefined`.
  - `a wrong code keeps the pending session`: 401 `bad_code`, and the pending token still reads back.
  - `logout ends the session`: after `DELETE`, `readMobileSession` gives `undefined`.
  - `a login is written to the audit log with its IP`: a `user.login` row whose `ip` matches the request's `x-forwarded-for` and whose `detail.source` is `"app"`.

- [ ] **Step 2: Run them and see them fail**

Run: `npx tsx --test tests/mobile-auth.test.ts`
Expected: FAIL, the route modules don't exist.

- [ ] **Step 3: Write `credentials.ts`, then make the web use it.** Move the rate-limit constants with the checks. `logIn` and `checkTwoFactor` keep their messages and redirects exactly as they are.

- [ ] **Step 4: Write `mobileSession()` and the two route files** to match the table. A full token sent to `/session/2fa` gets 401 `unauthorized`.

- [ ] **Step 5: Run the tests and the type check**

Run: `npx tsx --test tests/mobile-auth.test.ts & npm run typecheck & wait`
Expected: 11 pass, and no type errors.

- [ ] **Step 6: Commit** with the message `Add mobile login and two-factor`.

---

### Task 3: Workspace access and `/me`

**Files:**
- Modify: `src/lib/mobile-api.ts`
- Create: `src/lib/mobile-data.ts`, `src/app/api/mobile/v1/me/route.ts`, `tests/mobile-read.test.ts`

**Interfaces:**
- Consumes: `mobileSession()`, and `workspacesFor()`, `canEdit()` from `src/lib/auth.ts`.
- Produces:
  - `interface MobileCaller { readonly session: MobileSession; readonly workspace: Workspace; readonly plan: Plan; readonly ip: string }`
  - `mobileCaller(request: Request, need: "read" | "write"): Promise<MobileCaller | NextResponse>`
  - `interface WorkspaceHealth { readonly score: number | null; readonly open: Readonly<Record<Severity, number>>; readonly lastScanAt: Date | null }`
  - `workspaceHealth(ids: readonly string[]): Promise<ReadonlyMap<string, WorkspaceHealth>>`, one query for all ids, with an entry for every id. `score` is `null` until a scan with status `done` exists.
  - `workspaceJson(workspace: Workspace, health: WorkspaceHealth): Record<string, unknown>` with `id`, `name`, `role`, `can_edit`, `parent_id`, `parent_name`, `suspended`, `suspended_reason`, `score`, `band`, `open_findings`, `last_scan_at`. `band` is the label from `healthBand()`, or `null`. `can_edit` is false when suspended.

| Case | Status | Code | Message |
|---|---|---|---|
| No header | 400 | `workspace_required` | Pick a workspace first. |
| No access, or not an id | 404 | `not_found` | You can't open that workspace. Pick another one. |
| Viewer tries to change something | 403 | `view_only` | Your role can only view this workspace. |
| Suspended, and a change | 403 | `workspace_suspended` | `SUSPENDED_TEXT` from `src/lib/scans.ts` |

`GET /me` returns `{ user: { email, name }, workspaces: [...] }`, sorted by lowest score first, with `null` scores last, then by name.

- [ ] **Step 1: Write these failing tests in `tests/mobile-read.test.ts`**
  - `me lists the worst workspace first and unscanned ones last`: three workspaces (one critical finding with a done scan, no findings with a done scan, no scan); scores are `[75, 100, null]`.
  - `an MSP member sees client workspaces, and loses them when removed`: a member of the parent reads a client through `mobileCaller`; after deleting the membership, the same request gives 404.
  - `a stranger gets 404`, and `a malformed workspace id gets 404`.
  - `a viewer can read but not write`: read gives a caller, write gives 403 `view_only`.
  - `a suspended workspace can be read but not changed`.
  - `the free plan works`: a `free` workspace returns a caller.
  - `staff get no special access`: `is_admin = true` without a membership gives 404.

- [ ] **Step 2: Run them and see them fail**

Run: `npx tsx --test tests/mobile-read.test.ts`
Expected: FAIL, `mobileCaller` isn't exported.

- [ ] **Step 3: Implement** `mobileCaller`, `workspaceHealth`, `workspaceJson` and the route.

- [ ] **Step 4: Run the tests and the type check**

Run: `npx tsx --test tests/mobile-read.test.ts & npm run typecheck & wait`
Expected: 8 pass, and no type errors.

- [ ] **Step 5: Commit** with the message `Add mobile workspace access`.

---

### Task 4: Read routes

**Files:**
- Modify: `src/lib/mobile-data.ts`
- Create, under `src/app/api/mobile/v1/`: `home/route.ts`, `findings/route.ts`, `findings/[id]/route.ts`, `targets/route.ts`, `targets/[id]/route.ts`, `scans/route.ts`, `scans/[id]/route.ts`
- Test: `tests/mobile-read.test.ts`

**Interfaces:**
- Consumes: `mobileCaller()`, `workspaceHealth()`, and from the existing code `listFindings`, `getFinding`, `findingEvents`, `listTargets`, `getTarget`, `listScans`, `getScan`, `dashboardData`, `findingJson`, `targetJson`, `scanJson`, `paging`, `notFound`.
- Produces:
  - `canRescan(scanner: string, plan: Plan): boolean`. True for `agent`, and for a step that `isPickable`, isn't in `OPT_IN_STEPS` and passes `stepAllowed`. False for everything else, including `nessus`.
  - `homeData(caller: MobileCaller): Promise<Record<string, unknown>>`

Response shapes:

| Route | Body |
|---|---|
| `/home` | `{ workspace, change_30d, top_findings, latest_scan, target_count }` |
| `/findings` | `{ data, next_offset }`, with the public API's filters: `status`, `severity`, `target_id`, `limit`, `offset` |
| `/findings/:id` | `{ data: { ...findingJson, can_rescan, history } }` |
| `/targets`, `/targets/:id` | `{ data }` |
| `/scans`, `/scans/:id` | `{ data }` |

- `change_30d` is today's score minus `healthScore(openThen)` from `dashboardData`. It's `null` when the score is `null`, or when the workspace's first done scan is less than 30 days old, because there's nothing fair to compare with.
- `top_findings` holds up to five open findings, worst first, leaving out `info`.
- Each `history` entry is `{ kind, from, to, note, who, at }`, newest first.

- [ ] **Step 1: Write these failing tests**
  - `home shows the five worst open findings`: seven findings (one `critical`, one `high`, four `medium`, one `info`); five come back, the first is `critical`, and none is `info`.
  - `home has no score before the first finished scan`: `workspace.score` and `change_30d` are both `null`.
  - `home has no 30-day change in the first month`: a done scan from today gives a score, and `change_30d === null`.
  - `home with no targets`: `target_count === 0`, `latest_scan === null`, `top_findings` is `[]`.
  - `findings page through without repeats`: three findings with `limit=2` give `next_offset === 2`, then `null`, with three different ids.
  - `a bad filter gets 400`: `status=nope` gives `bad_status`.
  - `finding detail has history and can_rescan`.
  - `canRescan is false for attack, api and nessus scans`: also false for `openvas` on the free plan, and true for `ports`.
  - `ids from another workspace get 404`: a finding, a target and a scan.

- [ ] **Step 2: Run them and see them fail**

Run: `npx tsx --test tests/mobile-read.test.ts`
Expected: FAIL, the route modules don't exist.

- [ ] **Step 3: Implement** the two functions and the seven routes. The filter check in `/api/v1/findings` moves into `findingFilter(url: URL): FindingFilter | NextResponse` in `src/lib/public-api.ts`, and both routes use it.

- [ ] **Step 4: Run the tests and the type check**

Run: `npx tsx --test tests/mobile-read.test.ts & npx tsx --test tests/public-api.test.ts & npm run typecheck & wait`
Expected: 17 pass in the first file, 4 in the second, and no type errors.

- [ ] **Step 5: Commit** with the message `Add mobile read routes`.

---

### Task 5: Status, comments and scans

**Files:**
- Create: `src/lib/finding-ops.ts`, `tests/mobile-write.test.ts`, and under `src/app/api/mobile/v1/`: `findings/[id]/status/route.ts`, `findings/[id]/comments/route.ts`, `targets/[id]/scans/route.ts`
- Modify: `src/app/app/actions.ts` (`setFindingStatus`, `addComment`), `src/lib/public-api-ops.ts` (`startScan`)

**Interfaces:**
- Consumes: `mobileCaller()`, `audit(…, ip)`.
- Produces:
  - `changeFindingStatus(input: { workspaceId: string; userId: string; findingId: string; status: string; note: string }): Promise<FindingChange>`, where `FindingChange` is `{ ok: true }` or `{ ok: false; reason: "bad_status" | "not_found" | "held_by_rule" }`
  - `commentOnFinding(input: { workspaceId: string; userId: string; findingId: string; note: string }): Promise<boolean>`, false when the finding isn't in the workspace
  - `MAX_NOTE = 1000`. Longer notes are cut to this length, as on the web.
  - `HELD_BY_RULE_TEXT`, the message `setFindingStatus` uses today
  - `interface ScanCaller { readonly workspaceId: string; readonly userId: string | null; readonly plan: Plan; readonly keyId?: string; readonly ip?: string }`, and `startScan(caller: ScanCaller, targetId, body)`. `ApiCaller` already fits this shape.

In `audit_log`, a scan from a key keeps `trigger: "api"` and `key`. A scan from a phone gets `trigger: "app"` and no `key`.

| Case | Status | Code | Message |
|---|---|---|---|
| Status is `fixed` or unknown | 400 | `bad_status` | Pick Open, Accepted or False positive. |
| Held by a risk rule | 409 | `held_by_rule` | `HELD_BY_RULE_TEXT` |
| Empty comment | 400 | `empty_note` | Write a comment first. |
| Body isn't a JSON object | 400 | `bad_json` | From `badJson()` |

Status and comment routes return the updated finding in the same shape as `GET /findings/:id`. Starting a scan returns `202` with `scanJson`. If a scan is already queued or running, the route returns it with `200`. The scan route ignores any body, so the app can't pick attack scans.

- [ ] **Step 1: Write these failing tests in `tests/mobile-write.test.ts`**
  - `accepting a finding saves the status, note and history`: 200; the row is `accepted`; one `finding_events` row has the user, `from_status` `open`, `to_status` `accepted` and the note.
  - `nobody can mark a finding fixed`: 400 `bad_status`, and the row is still `open`.
  - `a finding held by a risk rule can't be reopened`: 409 `held_by_rule`. Insert the `risk_rules` row with the columns in `db/migrations/011_risk.sql`.
  - `a finding in another workspace gets 404 and isn't changed`: status and comment routes, with no new `finding_events` rows.
  - `a comment is saved, and an empty one is refused`: also check that 1,500 characters are stored as 1,000.
  - `a viewer can't change a status, comment or scan`: three 403s.
  - `starting a scan is logged as coming from the app`: 202; the `audit_log` row has `detail.trigger === "app"`, no `key`, and the request's IP.
  - `tapping scan twice returns the same scan`: 202 then 200, with the same id, and one row in `scans`.
  - `an unverified target can't be scanned`: 409 `not_verified`.
  - `a body can't pick an attack scan`: sending `{ "checks": ["attack"] }` queues a scan whose `checks` is `null`.
  - `an API key scan is still logged as api`: call `startScan` with a key caller that includes an `ip`; `detail.trigger === "api"`, and `detail.key` is set.

- [ ] **Step 2: Run them and see them fail**

Run: `npx tsx --test tests/mobile-write.test.ts`
Expected: FAIL, the modules don't exist.

- [ ] **Step 3: Move the finding rules into `finding-ops.ts`**, keeping their order: the rule check, the update and history in one transaction, `queueFindingComment`, then `applyRules`. The web actions keep their own redirects, messages and `revalidatePath`.

- [ ] **Step 4: Update `startScan` and write the three routes.** For a double tap, look for the active scan before calling `startScan`, so it doesn't use up the hourly limit. If `startScan` still answers `scan_in_progress` because of a race, look again and return that scan.

- [ ] **Step 5: Run the tests and the type check**

Run: `npx tsx --test tests/mobile-write.test.ts & npx tsx --test tests/risk.test.ts tests/tickets.test.ts & npm run typecheck & wait`
Expected: 11 pass in the new file, the others still pass, and no type errors.

- [ ] **Step 6: Commit** with the message `Let the app change findings and start scans`.

---

### Task 6: Check it all over real HTTP

Direct calls skip Next itself, so this task proves the routes work on a running server and that the web still logs in.

**Files:**
- Create: `scripts/mobile-smoke.ts`
- Modify: `README.md` (add the mobile API to "Parts", and the smoke check to "Run locally")

**Interfaces:**
- Consumes: the finished routes.
- Produces: `npx tsx scripts/mobile-smoke.ts <base url>`, which exits 0 when every check passes. It makes its own person and workspace through `DATABASE_URL`, deletes them at the end, and refuses to run unless the database host is `localhost` or `127.0.0.1`.

- [ ] **Step 1: Write the script.** It prints one line per check, in this order: log in, `/me`, `/home`, findings list, finding detail, accept a finding, comment, start a scan, read the scan, log out, and then `/me` gives 401. It also checks that the mobile token sent as the `sl_session` cookie to `/app` redirects to `/login`.

- [ ] **Step 2: Build and run it**

```bash
export APP_SECRET=$(openssl rand -hex 32)
npm run build && { npx next start -p 3100 & WEB=$!; }
until curl -sf -o /dev/null http://127.0.0.1:3100/login; do sleep 1; done
npx tsx scripts/mobile-smoke.ts http://127.0.0.1:3100
```

Expected: every line says `ok`, and the exit code is 0. Then stop the server with `kill $WEB`.

- [ ] **Step 3: Check web login by hand** in a browser at `/login`: a right password opens `/app`, a wrong one shows "That email and password don't match.", and a two-factor account asks for its code. Task 2 changed this path, and no existing test covers it.

- [ ] **Step 4: Run the whole suite**

Run: `npm test`
Expected: 192 tests, 0 failures. That's the 153 from before plus 39 new ones.

- [ ] **Step 5: Commit** with the message `Add a smoke check for the mobile API`, then push the branch.

Deploying to the live server isn't part of this plan. It changes a running product, so it needs its own go-ahead.
