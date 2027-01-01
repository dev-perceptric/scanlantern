import { after, test } from "node:test";
import assert from "node:assert/strict";
import * as OTPAuth from "otpauth";
import { DELETE, POST as login } from "../src/app/api/mobile/v1/session/route";
import { POST as twoFactor } from "../src/app/api/mobile/v1/session/2fa/route";
import { encrypt, sha256 } from "../src/lib/crypto";
import { sql } from "../src/lib/db";
import { mobileSession } from "../src/lib/mobile-api";
import { deleteExpiredSessions, readMobileSession, startMobileSession } from "../src/lib/mobile-session";
import { TEST_IP, cleanUp, fixture, mobileRequest } from "./mobile-helpers";

const ALMOST_FULL_DAYS = 89;

after(cleanUp);

const start = (userId: string, pending = false): Promise<string> => startMobileSession(userId, pending, TEST_IP, "test");

test("a mobile token reads back as its person, and is stored only as a hash", async () => {
  const { userId, email } = await fixture();
  const token = await start(userId);
  assert.ok(token.startsWith("slm_"));
  assert.equal((await readMobileSession(token))?.user.email, email);
  assert.equal((await sql`select 1 from sessions where id = ${token}`).length, 0);
});

test("web sessions and expired sessions don't work as mobile tokens", async () => {
  const { userId } = await fixture();
  const token = await start(userId);
  await sql`update sessions set kind = 'web' where id = ${sha256(token)}`;
  assert.equal(await readMobileSession(token), undefined);
  await sql`update sessions set kind = 'mobile', expires_at = now() - interval '1 second' where id = ${sha256(token)}`;
  assert.equal(await readMobileSession(token), undefined);
});

test("using a session extends it to 90 days, but a pending one is never extended", async () => {
  const { userId } = await fixture();
  const daysLeft = async (token: string): Promise<number> =>
    Number((await sql`select extract(epoch from expires_at - now()) / 86400 as days from sessions where id = ${sha256(token)}`)[0].days);
  const age = async (token: string): Promise<void> => {
    await sql`update sessions set last_used_at = now() - interval '2 days', expires_at = now() + interval '5 minutes' where id = ${sha256(token)}`;
  };
  const full = await start(userId);
  await age(full);
  await readMobileSession(full);
  assert.ok((await daysLeft(full)) > ALMOST_FULL_DAYS);
  const pending = await start(userId, true);
  await age(pending);
  await readMobileSession(pending);
  assert.ok((await daysLeft(pending)) < 1);
});

test("cleanup removes expired sessions only", async () => {
  const { userId } = await fixture();
  const old = await start(userId);
  const live = await start(userId);
  await sql`update sessions set expires_at = now() - interval '1 day' where id = ${sha256(old)}`;
  assert.ok((await deleteExpiredSessions()) >= 1);
  assert.equal((await sql`select 1 from sessions where id = ${sha256(old)}`).length, 0);
  assert.ok(await readMobileSession(live));
});

const logIn = (email: string, password: string): Promise<Response> => login(mobileRequest("/session", { method: "POST", body: { email, password } }));
const sendCode = (token: string, code: string): Promise<Response> => twoFactor(mobileRequest("/session/2fa", { method: "POST", token, body: { code } }));

/** Turns two-factor on and returns a way to make the current code. */
async function turnOnCodes(userId: string): Promise<() => string> {
  const secret = new OTPAuth.Secret();
  await sql`update users set totp_enabled = true, totp_secret = ${encrypt(secret.base32)} where id = ${userId}`;
  return () => new OTPAuth.TOTP({ secret }).generate();
}

test("login accepts a capitalized, padded email", async () => {
  const { email, password } = await fixture();
  const response = await logIn(` ${email.toUpperCase()} `, password);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.needs_code, false);
  assert.equal((await readMobileSession(body.token))?.user.email, email);
});

test("wrong password and unknown email give the same answer", async () => {
  const { email } = await fixture();
  const wrong = await logIn(email, "not-the-password");
  const unknown = await logIn(`unknown-${email}`, "not-the-password");
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.deepEqual(await wrong.json(), await unknown.json());
});

test("the eleventh login try is refused, even with the right password", async () => {
  const { email, password } = await fixture();
  for (let count = 0; count < 10; count += 1) assert.equal((await logIn(email, "not-the-password")).status, 401);
  const response = await logIn(email, password);
  assert.equal(response.status, 429);
  assert.equal((await response.json()).error.code, "rate_limited");
});

test("two-factor gives a pending token, then swaps it", async () => {
  const { userId, email, password } = await fixture();
  const code = await turnOnCodes(userId);
  const first = await (await logIn(email, password)).json();
  assert.equal(first.needs_code, true);
  const refused = await mobileSession(mobileRequest("/me", { token: first.token }));
  assert.ok("status" in refused);
  assert.equal(refused.status, 401);
  assert.equal((await refused.json()).error.code, "code_required");
  const digits = code();
  const second = await sendCode(first.token, `${digits.slice(0, 3)} ${digits.slice(3)}`);
  assert.equal(second.status, 200);
  const body = await second.json();
  assert.equal(body.needs_code, false);
  assert.equal((await readMobileSession(body.token))?.pending2fa, false);
  assert.equal(await readMobileSession(first.token), undefined);
});

test("a wrong code keeps the pending session", async () => {
  const { userId, email, password } = await fixture();
  await turnOnCodes(userId);
  const { token } = await (await logIn(email, password)).json();
  const response = await sendCode(token, "abcdef");
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error.code, "bad_code");
  assert.equal((await readMobileSession(token))?.pending2fa, true);
});

test("logout ends the session", async () => {
  const { userId } = await fixture();
  const token = await start(userId);
  assert.equal((await DELETE(mobileRequest("/session", { method: "DELETE", token }))).status, 200);
  assert.equal(await readMobileSession(token), undefined);
});

test("a login is written to the audit log with its IP", async () => {
  const { userId, email, password } = await fixture();
  await logIn(email, password);
  const [row] = await sql`select ip, detail from audit_log where user_id = ${userId} and action = 'user.login'`;
  assert.equal(row.ip, TEST_IP);
  assert.equal(row.detail.source, "app");
});
