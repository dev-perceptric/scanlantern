import { after, test } from "node:test";
import assert from "node:assert/strict";
import { sha256 } from "../src/lib/crypto";
import { sql } from "../src/lib/db";
import { deleteExpiredSessions, readMobileSession, startMobileSession } from "../src/lib/mobile-session";
import { TEST_IP, cleanUp, fixture } from "./mobile-helpers";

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
